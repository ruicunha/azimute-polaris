import { afterEach, describe, expect, it, vi } from "vitest";
import { UsnoCelnavProvider } from "./usno-celnav-provider";

const record = (object: string, nav_star_number?: number, overrides: Record<string, unknown> = {}) => ({
  object,
  ...(nav_star_number === undefined ? {} : { nav_star_number }),
  almanac_data: { dec: 12.5, gha: 123.4, hc: 35.6, zn: 210.2 },
  altitude_corrections: { isCorrected: true, refr: -0.01, sd: 0.26, pa: 0.002, sum: 0.252 },
  ...overrides,
});

describe("USNO CelNav provider", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("normalizes the Sun, Moon, navigation planets and named navigation stars", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      properties: { data: [
        record("Sun"), record("Moon"), record("Venus"), record("Jupiter"),
        record("Polaris", 57), record("Alpheratz", 1), record("Aries"),
      ] },
    }), { status: 200, headers: { "Content-Type": "application/json" } }));
    vi.stubGlobal("fetch", fetchMock);

    const bodies = await new UsnoCelnavProvider().getCelestialBodies({
      date: "2026-12-29", timeUt1: "12:00:00", latitude: 38.7, longitude: -9.1,
    });

    expect(bodies.map((body) => body.kind)).toEqual(["sun", "moon", "planet", "planet", "star", "star"]);
    expect(bodies.find((body) => body.object === "Polaris")?.id).toBe("star:polaris");
    expect(bodies.find((body) => body.object === "Alpheratz")?.navigationStarNumber).toBe(1);
    expect(bodies[0].altitudeCorrections.sum).toBeCloseTo(0.252);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("omits a body for which USNO says corrections are not available", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      properties: { data: [record("Sun", undefined, {
        altitude_corrections: { isCorrected: false },
      }), record("Sirius", 18)] },
    }), { status: 200 })));
    const bodies = await new UsnoCelnavProvider().getCelestialBodies({
      date: "2026-12-29", timeUt1: "12:00:00", latitude: 0, longitude: 0,
    });
    expect(bodies.map((body) => body.object)).toEqual(["Sirius"]);
  });

  it("rejects incomplete correction data instead of inventing zero corrections", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      properties: { data: [record("Sun", undefined, {
        altitude_corrections: { isCorrected: true, refr: -0.01, sd: 0.26, pa: 0.002 },
      })] },
    }), { status: 200 })));
    await expect(new UsnoCelnavProvider().getCelestialBodies({
      date: "2026-12-29", timeUt1: "12:00:00", latitude: 0, longitude: 0,
    })).rejects.toThrow(/incomplete/);
  });

  it("reports an empty result when no navigational body is available", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      properties: { data: [record("Aries")] },
    }), { status: 200 })));
    await expect(new UsnoCelnavProvider().getCelestialBodies({
      date: "2026-12-29", timeUt1: "12:00:00", latitude: 0, longitude: 0,
    })).rejects.toThrow(/no usable/);
  });
});
