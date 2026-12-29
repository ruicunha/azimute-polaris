import type { CelestialBodyKind, CelestialNavigationRequest, AltitudeCorrections } from "./astronomical-data-provider";

export interface AlmanacBodyData {
  object: string;
  kind: CelestialBodyKind;
  navigationStarNumber?: number;
  /** Greenwich hour angle, degrees clockwise from Greenwich meridian. */
  gha: number;
  /** Declination, degrees north-positive. */
  declination: number;
  /** Geocentric/observed-position dependent quantities are optional. */
  computedAltitude?: number;
  azimuth?: number;
  altitudeCorrections?: AltitudeCorrections;
}

export interface AlmanacDataProvider {
  getAlmanacData(request: CelestialNavigationRequest): Promise<AlmanacBodyData[]>;
}

export type AlmanacTimeStep = "minute" | "ten-minutes" | "hour" | "six-hours" | "day";

const STEP_MILLISECONDS: Record<AlmanacTimeStep, number> = {
  minute: 60_000,
  "ten-minutes": 600_000,
  hour: 3_600_000,
  "six-hours": 21_600_000,
  day: 86_400_000,
};

/** Advances a UT1 wall-clock value without interpreting it as the browser's local timezone. */
export function shiftUt1(date: string, timeUt1: string, step: AlmanacTimeStep, direction: -1 | 1): { date: string; timeUt1: string } {
  const dateParts = /^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(date);
  const validTime = /^(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d$/.test(timeUt1);
  if (!dateParts || !validTime) throw new Error("Enter a valid UT1 date and time.");
  const timestamp = Date.parse(date + "T" + timeUt1 + "Z");
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) {
    throw new Error("Enter a valid UT1 date and time.");
  }
  const shifted = new Date(timestamp + STEP_MILLISECONDS[step] * direction);
  return { date: shifted.toISOString().slice(0, 10), timeUt1: shifted.toISOString().slice(11, 19) };
}
