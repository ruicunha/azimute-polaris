import { describe, expect, it } from "vitest";
import { destinationPoint, inverseGeodesic } from "./geodesy";
import type { GeographicPoint, LineOfPosition } from "./geodesy";
import { advanceSightGeometry, intersectLinesOfPosition } from "./position-fix";
import { buildSightPlotGeometry } from "./geodesy";

function lineThrough(point: GeographicPoint, bearing: number, halfLength = 40): LineOfPosition {
  return {
    start: destinationPoint(point, bearing + 180, halfLength),
    end: destinationPoint(point, bearing, halfLength),
    bearing,
    lengthNauticalMiles: halfLength * 2,
  };
}

describe("multiple LOP position fix", () => {
  const expected = { latitude: 38.8, longitude: -9.1 };

  it("solves the intersection of two crossing LOPs", () => {
    const result = intersectLinesOfPosition([
      lineThrough(expected, 90),
      lineThrough(expected, 0),
    ], expected);
    expect(result.status).toBe("solved");
    if (result.status !== "solved") return;
    expect(result.fix.position.latitude).toBeCloseTo(expected.latitude, 7);
    expect(result.fix.position.longitude).toBeCloseTo(expected.longitude, 7);
    expect(result.fix.rmsResidualNauticalMiles).toBeLessThan(1e-6);
  });

  it("uses least squares for three or more LOPs and reports cross-track residuals", () => {
    const offsetCentre = destinationPoint(expected, 0, 0.3);
    const result = intersectLinesOfPosition([
      lineThrough(expected, 90),
      lineThrough(expected, 0),
      lineThrough(offsetCentre, 45),
    ], expected);
    expect(result.status).toBe("solved");
    if (result.status !== "solved") return;
    expect(result.fix.observationCount).toBe(3);
    expect(result.fix.residualsNauticalMiles).toHaveLength(3);
    expect(result.fix.maxResidualNauticalMiles).toBeGreaterThan(0.001);
    expect(result.fix.maxResidualNauticalMiles).toBeLessThan(0.3);
  });

  it("reports crossing angles, conditioning, uncertainty and a cocked-hat polygon for redundant sights", () => {
    const offsetCentre = destinationPoint(expected, 0, 0.3);
    const result = intersectLinesOfPosition([
      lineThrough(expected, 90),
      lineThrough(expected, 0),
      lineThrough(offsetCentre, 45),
    ], expected);
    expect(result.status).toBe("solved");
    if (result.status !== "solved") return;
    expect(result.fix.crossingAnglesDegrees).toHaveLength(3);
    expect(result.fix.crossingAnglesDegrees.every((angle) => angle > 0 && angle <= 90)).toBe(true);
    expect(result.fix.conditionNumber).toBeGreaterThanOrEqual(1);
    expect(result.fix.uncertainty).not.toBeNull();
    expect(result.fix.uncertainty?.degreesOfFreedom).toBe(1);
    expect(result.fix.uncertainty?.semiMajorAxisNauticalMiles).toBeGreaterThanOrEqual(
      result.fix.uncertainty?.semiMinorAxisNauticalMiles ?? 0,
    );
    expect(result.fix.cockedHat?.length).toBeGreaterThanOrEqual(3);
  });

  it("flags a solvable but poorly conditioned near-parallel geometry as weak", () => {
    const result = intersectLinesOfPosition([
      lineThrough(expected, 90),
      lineThrough(destinationPoint(expected, 0, 0.2), 85),
      lineThrough(destinationPoint(expected, 0, 0.1), 87),
    ], expected);
    expect(result.status).toBe("solved");
    if (result.status !== "solved") return;
    expect(result.fix.quality).toBe("weak");
    expect(result.fix.conditionNumber).toBeGreaterThan(100);
  });

  it("does not claim residual-derived uncertainty from exactly two LOPs", () => {
    const result = intersectLinesOfPosition([
      lineThrough(expected, 90),
      lineThrough(expected, 0),
    ], expected);
    expect(result.status).toBe("solved");
    if (result.status !== "solved") return;
    expect(result.fix.uncertainty).toBeNull();
    expect(result.fix.cockedHat).toBeNull();
  });

  it("rejects parallel LOPs", () => {
    const result = intersectLinesOfPosition([
      lineThrough(expected, 90),
      lineThrough(destinationPoint(expected, 0, 5), 90),
    ], expected);
    expect(result.status).toBe("parallel");
  });

  it("rejects an intersection outside the finite plotted LOP segments", () => {
    const result = intersectLinesOfPosition([
      lineThrough(expected, 90, 2),
      lineThrough(destinationPoint(expected, 0, 10), 0, 2),
    ], expected);
    expect(result.status).toBe("outside-segments");
  });

  it("transfers an earlier LOP along the DR course and speed", () => {
    const origin = { latitude: 38.7, longitude: -9.2 };
    const geometry = buildSightPlotGeometry(origin, 90, 5, "toward");
    const advanced = advanceSightGeometry(geometry, 0, 6, 2);
    const shift = inverseGeodesic(geometry.determinativePoint, advanced.determinativePoint);
    expect(shift.distanceNauticalMiles).toBeCloseTo(12, 6);
    expect(shift.initialBearing).toBeCloseTo(0, 6);
    expect(advanced.lineOfPosition.lengthNauticalMiles).toBeCloseTo(
      geometry.lineOfPosition.lengthNauticalMiles, 5,
    );
  });

  it("rejects invalid DR inputs", () => {
    const geometry = buildSightPlotGeometry(expected, 90, 5, "toward");
    expect(() => advanceSightGeometry(geometry, 360, 5, 1)).toThrow(/Course/);
    expect(() => advanceSightGeometry(geometry, 90, -1, 1)).toThrow(/Speed/);
  });
});
