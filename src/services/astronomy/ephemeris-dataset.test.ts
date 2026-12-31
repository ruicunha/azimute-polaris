import { describe, expect, it } from "vitest";
import {
  interpolateAngleDegrees,
  interpolateEphemeris,
  type EphemerisSample,
} from "./ephemeris-dataset";

const sample = (timeUt1: string, ghaDeg: number, declinationDeg = 10): EphemerisSample => ({
  timeUt1, body: "Sun", kind: "sun", ghaDeg, declinationDeg,
  distanceAu: 1, distanceKm: 149_000_000,
  horizontalParallaxDeg: 0.00246, semidiameterDeg: 0.266,
  deltaTSeconds: 70,
});

describe("ephemeris dataset interpolation", () => {
  const samples = [
    sample("2026-01-01T00:00:00 UT1", 359, 10),
    sample("2026-01-01T01:00:00 UT1", 14, 12),
  ];

  it("interpolates GHA continuously across 0°/360°", () => {
    expect(interpolateAngleDegrees(359, 1, 0.5)).toBeCloseTo(0, 10);
    expect(interpolateEphemeris(samples, "Sun", "2026-01-01T00:30:00 UT1").ghaDeg).toBeCloseTo(6.5, 8);
  });

  it("interpolates declination, distance and Delta-T linearly between samples", () => {
    const result = interpolateEphemeris(samples, "Sun", "2026-01-01T00:30:00 UT1");
    expect(result.declinationDeg).toBeCloseTo(11, 10);
    expect(result.distanceAu).toBe(1);
    expect(result.distanceKm).toBe(149_000_000);
    expect(result.horizontalParallaxDeg).toBeCloseTo(0.00246, 10);
    expect(result.semidiameterDeg).toBeCloseTo(0.266, 10);
    expect(result.deltaTSeconds).toBe(70);
  });


  it("interpolates lunar horizontal parallax and semidiameter with the ephemeris samples", () => {
    const lunarSamples: EphemerisSample[] = [
      { ...sample("2026-01-01T00:00:00 UT1", 10), body: "Moon", kind: "moon",
        distanceAu: 0.0024, distanceKm: 358000, horizontalParallaxDeg: 1.02, semidiameterDeg: 0.277 },
      { ...sample("2026-01-01T01:00:00 UT1", 20), body: "Moon", kind: "moon",
        distanceAu: 0.0025, distanceKm: 374000, horizontalParallaxDeg: 0.98, semidiameterDeg: 0.265 },
    ];
    const result = interpolateEphemeris(lunarSamples, "Moon", "2026-01-01T00:30:00 UT1");
    expect(result.horizontalParallaxDeg).toBeCloseTo(1.0, 10);
    expect(result.semidiameterDeg).toBeCloseTo(0.271, 10);
    expect(result.distanceKm).toBeCloseTo(366000, 10);
  });

  it("rejects interpolation when optional solar/lunar correction fields are missing on one endpoint", () => {
    const incomplete = { ...samples[1], semidiameterDeg: undefined };
    expect(() => interpolateEphemeris([samples[0], incomplete], "Sun", "2026-01-01T00:30:00 UT1"))
      .toThrow("Ephemeris samples are inconsistent or contain invalid numeric values.");
  });

  it("returns exact samples without interpolation", () => {
    expect(interpolateEphemeris(samples, "Sun", "2026-01-01T01:00:00 UT1").ghaDeg).toBe(14);
  });

  it("rejects requests outside coverage instead of extrapolating", () => {
    expect(() => interpolateEphemeris(samples, "Sun", "2025-12-31T23:59:00 UT1"))
      .toThrow("Requested UT1 instant is outside the ephemeris coverage.");
    expect(() => interpolateEphemeris(samples, "Sun", "2026-01-01T01:01:00 UT1"))
      .toThrow("Requested UT1 instant is outside the ephemeris coverage.");
  });

  it("rejects large gaps between samples", () => {
    expect(() => interpolateEphemeris(samples, "Sun", "2026-01-01T00:30:00 UT1", 10 * 60 * 1000))
      .toThrow("Ephemeris sample gap exceeds the permitted interpolation interval.");
  });

  it("rejects missing bodies and malformed/non-UT1 timestamps", () => {
    expect(() => interpolateEphemeris(samples, "Moon", "2026-01-01T00:30:00 UT1"))
      .toThrow("No ephemeris data is available for Moon.");
    expect(() => interpolateEphemeris(samples, "Sun", "2026-01-01T00:30:00Z"))
      .toThrow("Ephemeris timestamp must be an explicit UT1 value.");
  });

  it("rejects duplicate timestamps for the same body", () => {
    expect(() => interpolateEphemeris([
      ...samples, sample("2026-01-01T01:00:00 UT1", 14),
    ], "Sun", "2026-01-01T00:30:00 UT1")).toThrow("Duplicate ephemeris samples exist for Sun.");
  });
});
