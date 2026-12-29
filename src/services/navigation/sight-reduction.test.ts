import { describe, expect, it } from "vitest";
import { calculateIntercept, reduceCelestialSight, reduceSunSight } from "./sight-reduction";
import {
  buildSightPlotGeometry,
  destinationPoint,
  sampleGeodesicLine,
  splitLineAtAntimeridian,
  unwrapLongitudeNear,
} from "./geodesy";

const corrections = { refraction: -0.01, semidiameter: 0.266, parallax: 0.001, sum: 0.257 };

describe("reduceSunSight", () => {
  it("calculates Ho and a Toward intercept from lower-limb data", () => {
    const result = reduceSunSight({
      sextantAltitude: 40, indexCorrection: 0.02, heightOfEyeMetres: 0, limb: "lower",
      computedAltitude: 40.2, azimuth: 123.4, altitudeCorrections: corrections,
    });
    expect(result.apparentAltitude).toBeCloseTo(40.02, 8);
    expect(result.observedAltitude).toBeCloseTo(40.277, 8);
    expect(result.interceptMinutes).toBeCloseTo(4.62, 8);
    expect(result.direction).toBe("toward");
  });

  it("reverses semidiameter for upper limb and omits it for centre", () => {
    const base = {
      sextantAltitude: 40, indexCorrection: 0, heightOfEyeMetres: 0,
      computedAltitude: 40, azimuth: 0, altitudeCorrections: corrections,
    };
    const lower = reduceSunSight({ ...base, limb: "lower" });
    const upper = reduceSunSight({ ...base, limb: "upper" });
    const centre = reduceSunSight({ ...base, limb: "centre" });
    expect(lower.semidiameterCorrection).toBeCloseTo(0.266, 8);
    expect(upper.semidiameterCorrection).toBeCloseTo(-0.266, 8);
    expect(centre.semidiameterCorrection).toBe(0);
    expect(lower.observedAltitude - upper.observedAltitude).toBeCloseTo(0.532, 8);
  });

  it("applies dip as a negative correction for height of eye", () => {
    const result = reduceSunSight({
      sextantAltitude: 30, indexCorrection: 0, heightOfEyeMetres: 2,
      limb: "centre", computedAltitude: 30, azimuth: 0,
      altitudeCorrections: { refraction: 0, semidiameter: 0, parallax: 0, sum: 0 },
    });
    expect(result.dipCorrection).toBeCloseTo(-0.04149, 4);
    expect(result.direction).toBe("away");
  });

  it("identifies an Away intercept when Ho is below Hc", () => {
    const result = reduceSunSight({
      sextantAltitude: 39, indexCorrection: 0, heightOfEyeMetres: 0,
      limb: "centre", computedAltitude: 40, azimuth: 359,
      altitudeCorrections: { refraction: 0, semidiameter: 0, parallax: 0, sum: 0 },
    });
    expect(result.interceptMinutes).toBe(-60);
    expect(result.direction).toBe("away");
    expect(result.azimuth).toBe(359);
  });

  it("rejects invalid input rather than returning a plausible result", () => {
    expect(() => reduceSunSight({
      sextantAltitude: 91, indexCorrection: 0, heightOfEyeMetres: 0,
      limb: "lower", computedAltitude: 20, azimuth: 0, altitudeCorrections: corrections,
    })).toThrow(/Sextant altitude/);
  });
});

describe("published sight-reduction reference", () => {
  it("reproduces the 5.5 NM Away intercept in the American Nautical Services Pub. 249 example", () => {
    const result = calculateIntercept(63 + 17.5 / 60, 63 + 23 / 60);
    expect(result.interceptMinutes).toBeCloseTo(-5.5, 8);
    expect(result.interceptNauticalMiles).toBeCloseTo(5.5, 8);
    expect(result.direction).toBe("away");
  });
});

describe("WGS84 geodesy", () => {
  it("matches the published GeographicLib WGS84 direct example", () => {
    // GeographicLib reference: 20,000 km SW of Perth.
    const distanceNm = 20_000_000 / 1852;
    const point = destinationPoint({ latitude: -32.06, longitude: 115.74 }, 225, distanceNm);
    expect(point.latitude).toBeCloseTo(32.11195529, 7);
    expect(point.longitude).toBeCloseTo(-63.95925278, 7);
  });

  it("uses ellipsoidal distances for a 60 NM northward run", () => {
    const point = destinationPoint({ latitude: 0, longitude: 0 }, 0, 60);
    expect(point.latitude).toBeCloseTo(1.00493432818, 8);
    expect(point.longitude).toBeCloseTo(0, 8);
  });

  it("crosses the antimeridian while normalizing longitude", () => {
    const point = destinationPoint({ latitude: 0, longitude: 179.5 }, 90, 60);
    expect(point.longitude).toBeLessThan(-179);
  });

  it("builds Toward and Away determinative points and a 60 NM LOP", () => {
    const ap = { latitude: 0, longitude: 0 };
    const toward = buildSightPlotGeometry(ap, 90, 60, "toward");
    const away = buildSightPlotGeometry(ap, 90, 60, "away");
    expect(toward.determinativePoint.longitude).toBeGreaterThan(0);
    expect(away.determinativePoint.longitude).toBeLessThan(0);
    expect(toward.lineOfPosition.lengthNauticalMiles).toBe(60);
  });

  it("splits an eastbound line at +180/-180 instead of joining across the map", () => {
    const points = sampleGeodesicLine({ latitude: 0, longitude: 179.5 }, 90, 0, 120, 10);
    const segments = splitLineAtAntimeridian(points);
    expect(segments).toHaveLength(2);
    expect(segments[0].at(-1)?.[0]).toBe(180);
    expect(segments[1][0][0]).toBe(-180);
    for (const segment of segments) {
      for (let index = 1; index < segment.length; index += 1) {
        expect(Math.abs(segment[index][0] - segment[index - 1][0])).toBeLessThanOrEqual(180);
      }
    }
  });

  it("splits a westbound line at -180/+180", () => {
    const points = sampleGeodesicLine({ latitude: 0, longitude: -179.5 }, 270, 0, 120, 10);
    const segments = splitLineAtAntimeridian(points);
    expect(segments).toHaveLength(2);
    expect(segments[0].at(-1)?.[0]).toBe(-180);
    expect(segments[1][0][0]).toBe(180);
  });

  it("unwraps longitudes near the assumed position for map framing", () => {
    expect(unwrapLongitudeNear(-179.5, 179.5)).toBe(180.5);
    expect(unwrapLongitudeNear(179.5, -179.5)).toBe(-180.5);
  });
});


describe("celestial sight reduction", () => {
  it("preserves the existing Sun lower-limb result", () => {
    const result = reduceSunSight({
      sextantAltitude: 40, indexCorrection: 0.02, heightOfEyeMetres: 0, limb: "lower",
      computedAltitude: 40.2, azimuth: 123.4, altitudeCorrections: corrections,
    });
    expect(result.apparentAltitude).toBeCloseTo(40.02, 8);
    expect(result.observedAltitude).toBeCloseTo(40.277, 8);
    expect(result.interceptMinutes).toBeCloseTo(4.62, 8);
    expect(result.direction).toBe("toward");
  });

  it("applies the selected limb to Sun and Moon", () => {
    for (const celestialBodyKind of ["sun", "moon"] as const) {
      const base = { sextantAltitude: 40, indexCorrection: 0, heightOfEyeMetres: 0,
        computedAltitude: 40, azimuth: 0, altitudeCorrections: corrections };
      const lower = reduceCelestialSight({ ...base, celestialBodyKind, limb: "lower" });
      const upper = reduceCelestialSight({ ...base, celestialBodyKind, limb: "upper" });
      const centre = reduceCelestialSight({ ...base, celestialBodyKind, limb: "centre" });
      expect(lower.semidiameterCorrection).toBeCloseTo(0.266, 8);
      expect(upper.semidiameterCorrection).toBeCloseTo(-0.266, 8);
      expect(centre.semidiameterCorrection).toBe(0);
    }
  });

  it("uses the provider sum for planets and stars and ignores limb input", () => {
    for (const celestialBodyKind of ["planet", "star"] as const) {
      const result = reduceCelestialSight({
        sextantAltitude: 40, indexCorrection: 0.02, heightOfEyeMetres: 0, limb: "lower",
        computedAltitude: 40.2, azimuth: 123.4, altitudeCorrections: corrections, celestialBodyKind,
      });
      expect(result.semidiameterCorrection).toBe(0);
      expect(result.totalAltitudeCorrection).toBeCloseTo(corrections.sum, 8);
      expect(result.observedAltitude).toBeCloseTo(40.02 + corrections.sum, 8);
    }
  });

  it("retains the dip, intercept and azimuth conventions for a star sight", () => {
    const result = reduceCelestialSight({
      sextantAltitude: 39, indexCorrection: 0, heightOfEyeMetres: 2, limb: "centre",
      computedAltitude: 40, azimuth: 359, celestialBodyKind: "star",
      altitudeCorrections: { refraction: 0, semidiameter: 0, parallax: 0, sum: 0 },
    });
    expect(result.dipCorrection).toBeCloseTo(-0.04149, 4);
    expect(result.direction).toBe("away");
    expect(result.azimuth).toBe(359);
  });
});
