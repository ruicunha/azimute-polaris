import type {
  AstronomicalDataProvider,
  CelestialBodyData,
  CelestialBodyKind,
  CelestialNavigationRequest,
} from "./astronomical-data-provider";

const USNO_CELNAV_ENDPOINT = "https://aa.usno.navy.mil/api/celnav";
const NAVIGATION_PLANETS = new Set(["mercury", "venus", "mars", "jupiter", "saturn"]);

interface UsnoBody {
  object?: string;
  nav_star_number?: number;
  almanac_data?: { dec?: number; gha?: number; hc?: number; zn?: number };
  altitude_corrections?: {
    isCorrected?: boolean;
    refr?: number;
    sd?: number;
    pa?: number;
    sum?: number;
  };
}

interface UsnoResponse {
  error?: string;
  properties?: { data?: UsnoBody[] };
}

function classifyBody(body: UsnoBody): CelestialBodyKind | null {
  const name = body.object?.trim().toLowerCase();
  if (!name) return null;
  if (name === "sun") return "sun";
  if (name === "moon") return "moon";
  if (NAVIGATION_PLANETS.has(name)) return "planet";
  if (typeof body.nav_star_number === "number") return "star";
  return null;
}

function finiteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function normalizeBody(body: UsnoBody): CelestialBodyData | null {
  const kind = classifyBody(body);
  if (!kind || !body.object || !body.almanac_data || !body.altitude_corrections) return null;

  const { dec, gha, hc, zn } = body.almanac_data;
  const { refr, sd, pa, sum, isCorrected } = body.altitude_corrections;
  // USNO explicitly marks records for which altitude corrections are unavailable.
  if (isCorrected === false) return null;
  if (![dec, gha, hc, zn, refr, sd, pa, sum].every(finiteNumber)) {
    throw new Error("USNO returned incomplete navigation or altitude-correction data for " + body.object + ".");
  }

  const object = body.object.trim();
  return {
    id: kind + ":" + object.toLowerCase(),
    object,
    kind,
    ...(typeof body.nav_star_number === "number" ? { navigationStarNumber: body.nav_star_number } : {}),
    declination: dec,
    gha,
    computedAltitude: hc,
    azimuth: zn,
    altitudeCorrections: { refraction: refr, semidiameter: sd, parallax: pa, sum },
  };
}

export class UsnoCelnavProvider implements AstronomicalDataProvider {
  async getCelestialBodies(request: CelestialNavigationRequest): Promise<CelestialBodyData[]> {
    const query = new URLSearchParams({
      date: request.date,
      time: request.timeUt1,
      coords: String(request.latitude) + ", " + String(request.longitude),
    });
    const response = await fetch(USNO_CELNAV_ENDPOINT + "?" + query.toString(), {
      headers: { Accept: "application/json" },
    });

    if (!response.ok) throw new Error("USNO request failed (HTTP " + response.status + ").");

    const payload = (await response.json()) as UsnoResponse;
    if (payload.error) throw new Error("USNO calculation error: " + payload.error);
    const records = payload.properties?.data;
    if (!Array.isArray(records)) throw new Error("USNO response did not contain a celestial-object data list.");

    const bodies = records.map(normalizeBody).filter((body): body is CelestialBodyData => body !== null);
    if (bodies.length === 0) {
      throw new Error("USNO returned no usable Sun, Moon, navigation-planet or navigation-star data for this time and position.");
    }
    return bodies;
  }
}

export const usnoCelnavProvider = new UsnoCelnavProvider();
