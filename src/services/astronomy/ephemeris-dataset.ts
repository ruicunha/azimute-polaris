export type EphemerisBodyKind = "sun" | "moon" | "planet" | "star";

export interface EphemerisSample {
  /** ISO-like wall-clock value whose scale is explicitly UT1, e.g. 2026-01-01T00:00:00 UT1. */
  timeUt1: string;
  body: string;
  kind: EphemerisBodyKind;
  ghaDeg: number;
  declinationDeg: number;
  /** Geocentric distance in astronomical units. */
  distanceAu: number;
  /** Geocentric distance in kilometres, retained for auditability. */
  distanceKm?: number;
  /** Equatorial horizontal parallax derived from geocentric distance, in degrees. */
  horizontalParallaxDeg?: number;
  /** Geocentric semidiameter in degrees; currently supplied for Sun and Moon. */
  semidiameterDeg?: number;
  /** TT - UT1 model value used when generating this sample, in seconds. */
  deltaTSeconds: number;
}

export interface InterpolatedEphemeris {
  timeUt1: string;
  body: string;
  kind: EphemerisBodyKind;
  ghaDeg: number;
  declinationDeg: number;
  distanceAu: number;
  distanceKm?: number;
  horizontalParallaxDeg?: number;
  semidiameterDeg?: number;
  deltaTSeconds: number;
}

export const DEFAULT_MAX_SAMPLE_GAP_MS = 2 * 60 * 60 * 1000;

function ut1EpochMilliseconds(value: string): number {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))? UT1$/.exec(value);
  if (!match) throw new Error("Ephemeris timestamp must be an explicit UT1 value.");
  const iso = match[1] + "T" + match[2] + ":" + match[3] + ":" + match[4]
    + (match[5] ? "." + match[5].padEnd(3, "0") : "") + "Z";
  const epoch = Date.parse(iso);
  if (!Number.isFinite(epoch) || new Date(epoch).toISOString().slice(0, 10) !== match[1]) {
    throw new Error("Ephemeris timestamp is invalid.");
  }
  return epoch;
}

function normalizeDegrees(value: number): number {
  return ((value % 360) + 360) % 360;
}

/** Interpolates the shortest angular arc, so GHA remains continuous across 0°/360°. */
export function interpolateAngleDegrees(start: number, end: number, fraction: number): number {
  if (![start, end, fraction].every(Number.isFinite) || fraction < 0 || fraction > 1) {
    throw new Error("Angular interpolation inputs must be finite and the fraction must be between 0 and 1.");
  }
  const normalizedStart = normalizeDegrees(start);
  const normalizedEnd = normalizeDegrees(end);
  const signedDelta = ((normalizedEnd - normalizedStart + 540) % 360) - 180;
  return normalizeDegrees(normalizedStart + signedDelta * fraction);
}

/**
 * Interpolates one body's geocentric almanac quantities at a UT1 instant.
 * It deliberately rejects out-of-coverage requests and large gaps rather than extrapolating.
 */
export function interpolateEphemeris(
  samples: EphemerisSample[],
  body: string,
  timeUt1: string,
  maxGapMilliseconds = DEFAULT_MAX_SAMPLE_GAP_MS,
): InterpolatedEphemeris {
  const targetEpoch = ut1EpochMilliseconds(timeUt1);
  if (!Number.isFinite(maxGapMilliseconds) || maxGapMilliseconds <= 0) {
    throw new Error("Maximum ephemeris sample gap must be positive.");
  }
  const matching = samples
    .filter((sample) => sample.body === body)
    .map((sample) => ({ sample, epoch: ut1EpochMilliseconds(sample.timeUt1) }))
    .sort((a, b) => a.epoch - b.epoch);

  if (matching.length === 0) throw new Error("No ephemeris data is available for " + body + ".");
  for (let index = 1; index < matching.length; index += 1) {
    if (matching[index].epoch === matching[index - 1].epoch) {
      throw new Error("Duplicate ephemeris samples exist for " + body + ".");
    }
  }

  const exact = matching.find((entry) => entry.epoch === targetEpoch);
  if (exact) {
    const sample = exact.sample;
    if (![sample.ghaDeg, sample.declinationDeg, sample.distanceAu, sample.deltaTSeconds].every(Number.isFinite)
      || sample.distanceAu <= 0
      || (sample.distanceKm !== undefined && (!Number.isFinite(sample.distanceKm) || sample.distanceKm <= 0))
      || (sample.horizontalParallaxDeg !== undefined
        && (!Number.isFinite(sample.horizontalParallaxDeg) || sample.horizontalParallaxDeg <= 0))
      || (sample.semidiameterDeg !== undefined
        && (!Number.isFinite(sample.semidiameterDeg) || sample.semidiameterDeg <= 0))) {
      throw new Error("Ephemeris sample contains invalid numeric values.");
    }
    return { ...sample, ghaDeg: normalizeDegrees(sample.ghaDeg) };
  }

  let upperIndex = matching.findIndex((entry) => entry.epoch > targetEpoch);
  if (upperIndex <= 0) throw new Error("Requested UT1 instant is outside the ephemeris coverage.");
  const lower = matching[upperIndex - 1];
  const upper = matching[upperIndex];
  const gap = upper.epoch - lower.epoch;
  if (gap > maxGapMilliseconds) throw new Error("Ephemeris sample gap exceeds the permitted interpolation interval.");

  const fraction = (targetEpoch - lower.epoch) / gap;
  const a = lower.sample;
  const b = upper.sample;
  if (a.kind !== b.kind || ![a.ghaDeg, a.declinationDeg, a.distanceAu, a.deltaTSeconds,
    b.ghaDeg, b.declinationDeg, b.distanceAu, b.deltaTSeconds].every(Number.isFinite)
    || a.distanceAu <= 0 || b.distanceAu <= 0
    || (a.distanceKm !== undefined && (!Number.isFinite(a.distanceKm) || a.distanceKm <= 0))
    || (b.distanceKm !== undefined && (!Number.isFinite(b.distanceKm) || b.distanceKm <= 0))
    || (a.horizontalParallaxDeg !== undefined && (!Number.isFinite(a.horizontalParallaxDeg) || a.horizontalParallaxDeg <= 0))
    || (b.horizontalParallaxDeg !== undefined && (!Number.isFinite(b.horizontalParallaxDeg) || b.horizontalParallaxDeg <= 0))
    || (a.semidiameterDeg !== undefined && (!Number.isFinite(a.semidiameterDeg) || a.semidiameterDeg <= 0))
    || (b.semidiameterDeg !== undefined && (!Number.isFinite(b.semidiameterDeg) || b.semidiameterDeg <= 0))
    || ((a.horizontalParallaxDeg === undefined) !== (b.horizontalParallaxDeg === undefined))
    || ((a.semidiameterDeg === undefined) !== (b.semidiameterDeg === undefined))
    || ((a.distanceKm === undefined) !== (b.distanceKm === undefined))) {
    throw new Error("Ephemeris samples are inconsistent or contain invalid numeric values.");
  }
  return {
    timeUt1,
    body,
    kind: a.kind,
    ghaDeg: interpolateAngleDegrees(a.ghaDeg, b.ghaDeg, fraction),
    declinationDeg: a.declinationDeg + (b.declinationDeg - a.declinationDeg) * fraction,
    distanceAu: a.distanceAu + (b.distanceAu - a.distanceAu) * fraction,
    ...(a.distanceKm !== undefined && b.distanceKm !== undefined
      ? { distanceKm: a.distanceKm + (b.distanceKm - a.distanceKm) * fraction } : {}),
    ...(a.horizontalParallaxDeg !== undefined && b.horizontalParallaxDeg !== undefined
      ? { horizontalParallaxDeg: a.horizontalParallaxDeg
        + (b.horizontalParallaxDeg - a.horizontalParallaxDeg) * fraction } : {}),
    ...(a.semidiameterDeg !== undefined && b.semidiameterDeg !== undefined
      ? { semidiameterDeg: a.semidiameterDeg
        + (b.semidiameterDeg - a.semidiameterDeg) * fraction } : {}),
    deltaTSeconds: a.deltaTSeconds + (b.deltaTSeconds - a.deltaTSeconds) * fraction,
  };
}
