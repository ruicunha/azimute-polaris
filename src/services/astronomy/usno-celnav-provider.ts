import type {
  AstronomicalDataProvider,
  CelestialBodyData,
  CelestialNavigationRequest,
} from "./astronomical-data-provider";

const USNO_CELNAV_ENDPOINT = "https://aa.usno.navy.mil/api/celnav";

interface UsnoBody {
  object?: string;
  almanac_data?: { dec?: number; gha?: number; hc?: number; zn?: number };
  altitude_corrections?: { refr?: number; sd?: number; pa?: number; sum?: number };
}

interface UsnoResponse {
  error?: string;
  properties?: { data?: UsnoBody[] };
}

export class UsnoCelnavProvider implements AstronomicalDataProvider {
  async getSunData(request: CelestialNavigationRequest): Promise<CelestialBodyData> {
    const query = new URLSearchParams({
      date: request.date,
      time: request.timeUt1,
      coords: String(request.latitude) + ", " + String(request.longitude),
    });
    const response = await fetch(USNO_CELNAV_ENDPOINT + "?" + query.toString(), {
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new Error("USNO request failed (HTTP " + response.status + ").");
    }

    const payload = (await response.json()) as UsnoResponse;
    if (payload.error) throw new Error("USNO calculation error: " + payload.error);

    const sun = payload.properties?.data?.find(
      (body) => body.object?.trim().toLowerCase() === "sun",
    );
    if (!sun?.almanac_data || !sun.altitude_corrections) {
      throw new Error("The USNO response did not contain Sun data. The Sun may be outside the service reporting altitude range for this time and position.");
    }

    const { dec, gha, hc, zn } = sun.almanac_data;
    const { refr, sd, pa, sum } = sun.altitude_corrections;
    const required = [dec, gha, hc, zn, refr, sd, pa, sum];
    if (required.some((value) => typeof value !== "number" || !Number.isFinite(value))) {
      throw new Error("The USNO response contained incomplete or invalid numerical data.");
    }

    return {
      object: sun.object ?? "Sun",
      declination: dec!,
      gha: gha!,
      computedAltitude: hc!,
      azimuth: zn!,
      altitudeCorrections: { refraction: refr!, semidiameter: sd!, parallax: pa!, sum: sum! },
    };
  }
}

export const usnoCelnavProvider = new UsnoCelnavProvider();