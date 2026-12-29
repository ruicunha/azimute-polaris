import { describe, expect, it } from "vitest";
import { normalizeUsnoCelestialData } from "./usno-celnav-provider";

const response = {
  properties: {
    data: [
      {
        object: "Sun",
        almanac_data: { dec: 8.754095, gha: 62.626561, hc: 59.646941, zn: 154.619034 },
        altitude_corrections: { isCorrected: true, pa: 0.001215, refr: -0.009808, sd: 0.264048, sum: 0.255455 },
      },
      {
        object: "Moon",
        almanac_data: { dec: 22.638608, gha: 151.871882, hc: 23.714523, zn: 281.312787 },
        altitude_corrections: { isCorrected: true, pa: 0.832863, refr: -0.039346, sd: 0.248016, sum: 1.041532 },
      },
      {
        object: "Venus",
        almanac_data: { dec: -6.770459, gha: 26.165459, hc: 26.702109, zn: 122.813007 },
        altitude_corrections: { isCorrected: true, pa: 0.001949, refr: -0.032736, sd: 0, sum: -0.030787 },
      },
      {
        object: "Schedar",
        nav_star_number: 3,
        almanac_data: { dec: 56.653077, gha: 211.38107, hc: 10.606598, zn: 337.180601 },
        altitude_corrections: { isCorrected: true, pa: 0, refr: -0.084306, sd: 0, sum: -0.084306 },
      },
      {
        object: "POLARIS",
        nav_star_number: "",
        almanac_data: { dec: 89.349402, gha: 176.953348, hc: 36.716581, zn: 359.20514 },
        altitude_corrections: { isCorrected: true, pa: 0, refr: -0.022169, sd: 0, sum: -0.022169 },
      },
      { object: "ARIES", almanac_data: { gha: 221.820576 }, altitude_corrections: {} },
      {
        object: "Mars",
        almanac_data: { dec: 1, gha: 2, hc: 3, zn: 4 },
        altitude_corrections: { isCorrected: false, pa: 0, refr: 0, sd: 0, sum: 0 },
      },
    ],
  },
};

describe("USNO celestial-navigation response normalization", () => {
  it("normalizes Sun, Moon, planets and navigational stars", () => {
    const bodies = normalizeUsnoCelestialData(response);
    expect(bodies.map((body) => [body.object, body.kind])).toEqual([
      ["Sun", "sun"],
      ["Moon", "moon"],
      ["Venus", "planet"],
      ["Schedar", "star"],
      ["POLARIS", "star"],
    ]);
    expect(bodies.find((body) => body.object === "Schedar")?.navigationStarNumber).toBe(3);
    expect(bodies.find((body) => body.object === "POLARIS")?.navigationStarNumber).toBeUndefined();
  });

  it("preserves the Moon's augmented semidiameter and parallax corrections", () => {
    const moon = normalizeUsnoCelestialData(response).find((body) => body.kind === "moon");
    expect(moon?.altitudeCorrections.semidiameter).toBeCloseTo(0.248016, 8);
    expect(moon?.altitudeCorrections.parallax).toBeCloseTo(0.832863, 8);
  });

  it("excludes Aries GHA and records without usable corrections", () => {
    const bodies = normalizeUsnoCelestialData(response);
    expect(bodies.some((body) => body.object === "ARIES")).toBe(false);
    expect(bodies.some((body) => body.object === "Mars")).toBe(false);
  });

  it("rejects USNO calculation errors", () => {
    expect(() => normalizeUsnoCelestialData({ error: "Invalid date" })).toThrow("USNO calculation error: Invalid date");
  });
  it("recognizes all five navigational planets when returned by USNO", () => {
    const names = ["Mercury", "Venus", "Mars", "Jupiter", "Saturn"];
    const bodies = normalizeUsnoCelestialData({
      properties: {
        data: names.map((object) => ({
          object,
          almanac_data: { dec: 1, gha: 2, hc: 3, zn: 4 },
          altitude_corrections: { isCorrected: true, pa: 0, refr: -0.01, sd: 0, sum: -0.01 },
        })),
      },
    });
    expect(bodies.map((body) => body.kind)).toEqual(names.map(() => "planet"));
    expect(bodies.map((body) => body.object)).toEqual(names);
  });

});
