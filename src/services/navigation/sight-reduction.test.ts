import { describe, expect, it } from "vitest";
import { calculateIntercept, reduceSunSight } from "./sight-reduction";
import { buildSightPlotGeometry, destinationPoint } from "./geodesy";

const corrections = { refraction: -0.01, semidiameter: 0.266, parallax: 0.001, sum: 0.257 };

describe("reduceSunSight", () => {
  it("calculates Ho and a Toward intercept from lower-limb data", () => {
    const result = reduceSunSight({
      sextantAltitude: 40,
      indexCorrection: 0.02,
      heightOfEyeMetres: 0,
      limb: "lower",
      computedAltitude: 40.2,
      azimuth: 123.4,
      altitudeCorrections: corrections,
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
    // Published worked example: Ho 63°17.5', Hc 63°23.0', Zn 119°.
    // The source reports an intercept of 5.5 NM Away.
    const ho = 63 + 17.5 / 60;
    const hc = 63 + 23 / 60;
    const result = calculateIntercept(ho, hc);
    expect(result.interceptMinutes).toBeCloseTo(-5.5, 8);
    expect(result.interceptNauticalMiles).toBeCloseTo(5.5, 8);
    expect(result.direction).toBe("away");
  });
});

describe("geodesy", () => {
  it("moves one degree of latitude for a 60 NM due-north run at the equator", () => {
    const point = destinationPoint({ latitude: 0, longitude: 0 }, 0, 60);
    expect(point.latitude).toBeCloseTo(0.9993, 3);
    expect(point.longitude).toBeCloseTo(0, 8);
  });

  it("moves approximately one degree of longitude for a 60 NM eastward run at the equator", () => {
    const point = destinationPoint({ latitude: 0, longitude: 0 }, 90, 60);
    expect(point.latitude).toBeCloseTo(0, 8);
    expect(point.longitude).toBeCloseTo(0.9993, 3);
  });

  it("wraps longitude across the antimeridian", () => {
    const point = destinationPoint({ latitude: 0, longitude: 179.5 }, 90, 60);
    expect(point.longitude).toBeLessThan(-179);
  });

  it("places a Toward determinative point on Zn and an Away point opposite Zn", () => {
    const ap = { latitude: 0, longitude: 0 };
    const toward = buildSightPlotGeometry(ap, 90, 60, "toward");
    const away = buildSightPlotGeometry(ap, 90, 60, "away");
    expect(toward.determinativePoint.longitude).toBeGreaterThan(0);
    expect(away.determinativePoint.longitude).toBeLessThan(0);
    expect(toward.lineOfPosition.lengthNauticalMiles).toBe(60);
  });
});