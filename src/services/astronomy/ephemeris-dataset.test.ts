import { describe, expect, it } from "vitest";
import {
  interpolateAngleDegrees,
  interpolateEphemeris,
  type EphemerisSample,
} from "./ephemeris-dataset";

const sample = (timeUt1: string, ghaDeg: number, declinationDeg = 10): EphemerisSample => ({
  timeUt1, body: "Sun", kind: "sun", ghaDeg, declinationDeg, distanceAu: 1, deltaTSeconds: 70,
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
    expect(result.deltaTSeconds).toBe(70);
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
