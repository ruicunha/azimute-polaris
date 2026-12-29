import { describe, expect, it } from "vitest";
import { buildSightPlotGeometry, inverseGeodesic } from "./geodesy";
import { DRTrackError, transferSightGeometry } from "./dr-track";
import type { DRTrackLeg } from "./dr-track";

const start = Date.UTC(2026, 0, 1, 10);
const hour = 3_600_000;
const origin = { latitude: 38.7, longitude: -9.2 };
const geometry = () => buildSightPlotGeometry(origin, 90, 5, "toward");
const leg = (overrides: Partial<DRTrackLeg> = {}): DRTrackLeg => ({
  startTimestamp: start,
  endTimestamp: start + hour,
  headingTrueDegrees: 0,
  speedThroughWaterKnots: 6,
  currentSetTrueDegrees: null,
  currentDriftKnots: null,
  ...overrides,
});

describe("piecewise through-water DR transfer", () => {
  it("transfers one leg using true heading and speed through water", () => {
    const original = geometry();
    const moved = transferSightGeometry(original, [leg()], start, start + hour);
    const shift = inverseGeodesic(original.determinativePoint, moved.determinativePoint);
    expect(shift.distanceNauticalMiles).toBeCloseTo(6, 5);
    expect(shift.initialBearing).toBeCloseTo(0, 5);
    expect(original.determinativePoint).toEqual(geometry().determinativePoint);
  });

  it("integrates multiple legs with course and speed changes", () => {
    const original = geometry();
    const moved = transferSightGeometry(original, [
      leg(),
      leg({ startTimestamp: start + hour, endTimestamp: start + 2 * hour, headingTrueDegrees: 90, speedThroughWaterKnots: 4 }),
    ], start, start + 2 * hour);
    const shift = inverseGeodesic(original.determinativePoint, moved.determinativePoint);
    expect(shift.distanceNauticalMiles).toBeCloseTo(Math.hypot(6, 4), 2);
    expect(shift.initialBearing).toBeCloseTo(Math.atan2(4, 6) * 180 / Math.PI, 1);
  });

  it("adds current set/drift vectorially to heading/STW", () => {
    const original = geometry();
    const moved = transferSightGeometry(original, [
      leg({ headingTrueDegrees: 0, speedThroughWaterKnots: 6, currentSetTrueDegrees: 90, currentDriftKnots: 2 }),
    ], start, start + hour);
    const shift = inverseGeodesic(original.determinativePoint, moved.determinativePoint);
    expect(shift.distanceNauticalMiles).toBeCloseTo(Math.hypot(6, 2), 2);
    expect(shift.initialBearing).toBeCloseTo(Math.atan2(2, 6) * 180 / Math.PI, 1);
  });

  it("treats omitted current as zero and supports zero vessel speed", () => {
    const original = geometry();
    const moved = transferSightGeometry(original, [
      leg({ speedThroughWaterKnots: 0, currentSetTrueDegrees: 90, currentDriftKnots: 1 }),
    ], start, start + hour);
    const shift = inverseGeodesic(original.determinativePoint, moved.determinativePoint);
    expect(shift.distanceNauticalMiles).toBeCloseTo(1, 5);
    expect(shift.initialBearing).toBeCloseTo(90, 5);
    const still = transferSightGeometry(original, [leg({ speedThroughWaterKnots: 0 })], start, start + hour);
    expect(inverseGeodesic(original.determinativePoint, still.determinativePoint).distanceNauticalMiles).toBeCloseTo(0, 8);
  });

  it("clips a leg to the requested observation interval boundaries", () => {
    const original = geometry();
    const moved = transferSightGeometry(original, [leg()], start + hour / 4, start + 3 * hour / 4);
    expect(inverseGeodesic(original.determinativePoint, moved.determinativePoint).distanceNauticalMiles).toBeCloseTo(3, 5);
  });

  it("rejects gaps and overlaps instead of assuming constant motion", () => {
    expect(() => transferSightGeometry(geometry(), [leg({ endTimestamp: start + hour / 2 })], start, start + hour))
      .toThrowError(DRTrackError);
    expect(() => transferSightGeometry(geometry(), [
      leg({ endTimestamp: start + hour * 0.75 }),
      leg({ startTimestamp: start + hour * 0.5, endTimestamp: start + hour }),
    ], start, start + hour)).toThrow(/overlapping/);
  });

  it("rejects invalid headings, speeds and incomplete current input", () => {
    expect(() => transferSightGeometry(geometry(), [leg({ headingTrueDegrees: 360 })], start, start + hour)).toThrow(/heading/);
    expect(() => transferSightGeometry(geometry(), [leg({ speedThroughWaterKnots: -1 })], start, start + hour)).toThrow(/negative/);
    expect(() => transferSightGeometry(geometry(), [leg({ currentSetTrueDegrees: 90 })], start, start + hour)).toThrow(/both be provided/);
  });

  it("does not mutate the original observation geometry", () => {
    const original = geometry();
    const snapshot = structuredClone(original);
    transferSightGeometry(original, [leg()], start, start + hour);
    expect(original).toEqual(snapshot);
  });
});
