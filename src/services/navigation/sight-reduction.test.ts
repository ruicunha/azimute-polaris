import { describe, expect, it } from "vitest";
import { calculateIntercept, reduceCelestialSight, reduceSunSight } from "./sight-reduction";

const corrections = { refraction: -0.01, semidiameter: 0.266, parallax: 0.001, sum: 0.257 };
const base = {
  sextantAltitude: 40, indexCorrection: 0.02, heightOfEyeMetres: 0,
  computedAltitude: 40.2, azimuth: 123.4, altitudeCorrections: corrections,
};

describe("celestial sight reduction", () => {
  it("preserves the existing Sun lower-limb result", () => {
    const result = reduceSunSight({ ...base, limb: "lower" });
    expect(result.apparentAltitude).toBeCloseTo(40.02, 8);
    expect(result.observedAltitude).toBeCloseTo(40.277, 8);
    expect(result.interceptMinutes).toBeCloseTo(4.62, 8);
    expect(result.direction).toBe("toward");
  });

  it("applies the selected limb to Sun and Moon", () => {
    for (const celestialBodyKind of ["sun", "moon"] as const) {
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
      const result = reduceCelestialSight({ ...base, celestialBodyKind, limb: "lower" });
      expect(result.semidiameterCorrection).toBe(0);
      expect(result.totalAltitudeCorrection).toBeCloseTo(corrections.sum, 8);
      expect(result.observedAltitude).toBeCloseTo(40.02 + corrections.sum, 8);
    }
  });

  it("retains the dip, intercept and azimuth conventions", () => {
    const result = reduceCelestialSight({
      ...base, celestialBodyKind: "star", limb: "centre", heightOfEyeMetres: 2,
      computedAltitude: 40, azimuth: 359,
      altitudeCorrections: { refraction: -0.01, semidiameter: 0, parallax: 0, sum: -0.01 },
    });
    expect(result.dipCorrection).toBeCloseTo(-0.04149, 4);
    expect(result.direction).toBe("away");
    expect(result.azimuth).toBe(359);
  });

  it("rejects invalid Hs", () => {
    expect(() => reduceCelestialSight({
      ...base, celestialBodyKind: "moon", limb: "lower", sextantAltitude: 91,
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
