import { describe, expect, it } from "vitest";
import { normalizeUsnoAlmanacData } from "./usno-celnav-provider";
import { shiftUt1 } from "./nautical-almanac";

describe("USNO nautical almanac normalization", () => {
  it("keeps GHA and declination when altitude or correction fields are unavailable", () => {
    const bodies = normalizeUsnoAlmanacData({
      properties: { data: [
        { object: "Sun", almanac_data: { gha: 359.5, dec: -12.25 } },
        { object: "Vega", nav_star_number: 10, almanac_data: { gha: 12.5, dec: 38.75, hc: 22.1, zn: 310.2 } },
        { object: "ARIES", almanac_data: { gha: 10, dec: 0 } },
      ] },
    });
    expect(bodies).toHaveLength(2);
    expect(bodies[0]).toMatchObject({ object: "Sun", gha: 359.5, declination: -12.25 });
    expect(bodies[0].computedAltitude).toBeUndefined();
    expect(bodies[0].azimuth).toBeUndefined();
    expect(bodies[1]).toMatchObject({ object: "Vega", kind: "star", computedAltitude: 22.1, azimuth: 310.2 });
  });

  it("does not fabricate missing values or accept non-finite almanac values", () => {
    const bodies = normalizeUsnoAlmanacData({
      properties: { data: [
        { object: "Mars", almanac_data: { gha: 1, dec: 2, hc: Number.NaN, zn: 5 } },
        { object: "Jupiter", almanac_data: { gha: Number.POSITIVE_INFINITY, dec: 2 } },
      ] },
    });
    expect(bodies).toHaveLength(1);
    expect(bodies[0].computedAltitude).toBeUndefined();
    expect(bodies[0].azimuth).toBe(5);
  });

  it("propagates provider calculation errors", () => {
    expect(() => normalizeUsnoAlmanacData({ error: "Date outside supported range" }))
      .toThrow("USNO calculation error: Date outside supported range");
  });
});

describe("UT1 almanac time navigation", () => {
  it("moves by the selected interval across midnight and year boundaries", () => {
    expect(shiftUt1("2026-12-31", "23:30:00", "hour", 1))
      .toEqual({ date: "2027-01-01", timeUt1: "00:30:00" });
    expect(shiftUt1("2027-01-01", "00:00:00", "day", -1))
      .toEqual({ date: "2026-12-31", timeUt1: "00:00:00" });
  });

  it("supports minute, ten-minute, six-hour and day steps", () => {
    expect(shiftUt1("2026-01-01", "12:00:00", "minute", 1).timeUt1).toBe("12:01:00");
    expect(shiftUt1("2026-01-01", "12:00:00", "ten-minutes", -1).timeUt1).toBe("11:50:00");
    expect(shiftUt1("2026-01-01", "12:00:00", "six-hours", 1).timeUt1).toBe("18:00:00");
    expect(shiftUt1("2026-01-01", "12:00:00", "day", 1).date).toBe("2026-01-02");
  });

  it("rejects invalid date or time input", () => {
    expect(() => shiftUt1("not-a-date", "12:00:00", "hour", 1)).toThrow("Enter a valid UT1 date and time.");
    expect(() => shiftUt1("2026-02-31", "12:00:00", "hour", 1)).toThrow("Enter a valid UT1 date and time.");
    expect(() => shiftUt1("2026-02-28", "24:00:00", "hour", 1)).toThrow("Enter a valid UT1 date and time.");
  });
});
