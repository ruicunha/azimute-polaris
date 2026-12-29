import type {
  AstronomicalDataProvider,
  CelestialBodyData,
  CelestialBodyKind,
  CelestialNavigationRequest,
} from "./astronomical-data-provider";
import type { AlmanacBodyData, AlmanacDataProvider } from "./nautical-almanac";

const USNO_CELNAV_ENDPOINT = "https://aa.usno.navy.mil/api/celnav";
const PLANET_NAMES = new Set(["mercury", "venus", "mars", "jupiter", "saturn"]);

interface UsnoBody {
  object?: string;
  nav_star_number?: number | string;
  almanac_data?: { dec?: number; gha?: number; hc?: number; zn?: number };
  altitude_corrections?: {
    isCorrected?: boolean;
    refr?: number;
    sd?: number;
    pa?: number;
    sum?: number;
  };
}

export interface UsnoCelnavResponse {
  error?: string;
  properties?: { data?: UsnoBody[] };
}

function finite(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function classifyBody(body: UsnoBody): CelestialBodyKind | null {
  const name = body.object?.trim().toLowerCase();
  if (!name) return null;
  if (name === "sun") return "sun";
  if (name === "moon") return "moon";
  if (PLANET_NAMES.has(name)) return "planet";
  // Polaris is returned with an empty catalogue number; property presence matters.
  if (body.nav_star_number !== undefined && body.nav_star_number !== null) return "star";
  return null;
}

/** Normalizes the documented USNO payload and excludes non-sight entries such as Aries GHA. */
export function normalizeUsnoCelestialData(payload: UsnoCelnavResponse): CelestialBodyData[] {
  if (payload.error) throw new Error("USNO calculation error: " + payload.error);
  const bodies: CelestialBodyData[] = [];
  for (const body of payload.properties?.data ?? []) {
    const kind = classifyBody(body);
    const almanac = body.almanac_data;
    const corrections = body.altitude_corrections;
    if (!kind || !body.object || !almanac || !corrections) continue;

    const { dec, gha, hc, zn } = almanac;
    const { refr, sd, pa, sum, isCorrected } = corrections;
    // A sight is only reducible when all required almanac and correction values exist.
    if (![dec, gha, hc, zn, refr, sd, pa, sum].every(finite)) continue;
    if (isCorrected === false) continue;

    const navigationStarNumber =
      typeof body.nav_star_number === "number" && Number.isFinite(body.nav_star_number)
        ? body.nav_star_number
        : undefined;

    bodies.push({
      object: body.object.trim(),
      kind,
      ...(navigationStarNumber === undefined ? {} : { navigationStarNumber }),
      declination: dec!,
      gha: gha!,
      computedAltitude: hc!,
      azimuth: zn!,
      altitudeCorrections: {
        refraction: refr!,
        semidiameter: sd!,
        parallax: pa!,
        sum: sum!,
        isCorrected: isCorrected ?? true,
      },
    });
  }
  return bodies;
}

export function normalizeUsnoAlmanacData(payload: UsnoCelnavResponse): AlmanacBodyData[] {
  if (payload.error) throw new Error("USNO calculation error: " + payload.error);
  const bodies: AlmanacBodyData[] = [];
  for (const body of payload.properties?.data ?? []) {
    const kind = classifyBody(body);
    const almanac = body.almanac_data;
    if (!kind || !body.object || !almanac || !finite(almanac.gha) || !finite(almanac.dec)) continue;
    const corrections = body.altitude_corrections;
    const optionalFinite = (value: unknown) => finite(value) ? value : undefined;
    const computedAltitude = optionalFinite(almanac.hc);
    const azimuth = optionalFinite(almanac.zn);
    bodies.push({
      object: body.object.trim(), kind,
      ...(typeof body.nav_star_number === "number" && Number.isFinite(body.nav_star_number)
        ? { navigationStarNumber: body.nav_star_number } : {}),
      gha: almanac.gha, declination: almanac.dec,
      ...(computedAltitude === undefined ? {} : { computedAltitude }),
      ...(azimuth === undefined ? {} : { azimuth }),
      ...(corrections && [corrections.refr, corrections.sd, corrections.pa, corrections.sum].every(finite)
        ? { altitudeCorrections: { refraction: corrections.refr!, semidiameter: corrections.sd!, parallax: corrections.pa!, sum: corrections.sum!, isCorrected: corrections.isCorrected ?? true } }
        : {}),
    });
  }
  return bodies;
}

export class UsnoCelnavProvider implements AstronomicalDataProvider, AlmanacDataProvider {
  private async request(request: CelestialNavigationRequest): Promise<UsnoCelnavResponse> {
    const query = new URLSearchParams({ date: request.date, time: request.timeUt1, coords: String(request.latitude) + ", " + String(request.longitude) });
    const response = await fetch(USNO_CELNAV_ENDPOINT + "?" + query.toString(), { headers: { Accept: "application/json" } });
    if (!response.ok) throw new Error("USNO request failed (HTTP " + response.status + ").");
    return await response.json() as UsnoCelnavResponse;
  }

  async getAlmanacData(request: CelestialNavigationRequest): Promise<AlmanacBodyData[]> {
    const bodies = normalizeUsnoAlmanacData(await this.request(request));
    if (bodies.length === 0) throw new Error("USNO returned no almanac data for this time and position.");
    return bodies;
  }

  async getCelestialBodies(request: CelestialNavigationRequest): Promise<CelestialBodyData[]> {
    const payload = await this.request(request);
    const bodies = normalizeUsnoCelestialData(payload);
    if (bodies.length === 0) {
      throw new Error("USNO returned no navigational celestial bodies with complete altitude data for this time and position.");
    }
    return bodies;
  }
}

export const usnoCelnavProvider = new UsnoCelnavProvider();
