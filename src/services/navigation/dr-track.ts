import { destinationPoint, inverseGeodesic } from "./geodesy";
import type { GeographicPoint, SightPlotGeometry } from "./geodesy";

const normalizeBearing = (bearing: number) => ((bearing % 360) + 360) % 360;

export interface DRTrackLeg {
  startTimestamp: number;
  endTimestamp: number;
  headingTrueDegrees: number;
  speedThroughWaterKnots: number;
  currentSetTrueDegrees: number | null;
  currentDriftKnots: number | null;
}

export type DRTrackErrorCode =
  | "invalid-interval" | "invalid-heading" | "invalid-speed"
  | "incomplete-current" | "invalid-current" | "track-gap" | "track-overlap";

export class DRTrackError extends Error {
  constructor(public readonly code: DRTrackErrorCode, message: string) {
    super(message);
    this.name = "DRTrackError";
  }
}

function validateLeg(leg: DRTrackLeg): void {
  if (!Number.isFinite(leg.startTimestamp) || !Number.isFinite(leg.endTimestamp) ||
      leg.endTimestamp <= leg.startTimestamp) {
    throw new DRTrackError("invalid-interval", "DR leg end time must be after its start time.");
  }
  if (!Number.isFinite(leg.headingTrueDegrees) || leg.headingTrueDegrees < 0 || leg.headingTrueDegrees >= 360) {
    throw new DRTrackError("invalid-heading", "True heading must be in [0°, 360°).");
  }
  if (!Number.isFinite(leg.speedThroughWaterKnots) || leg.speedThroughWaterKnots < 0) {
    throw new DRTrackError("invalid-speed", "Speed through water cannot be negative.");
  }
  const hasSet = leg.currentSetTrueDegrees !== null;
  const hasDrift = leg.currentDriftKnots !== null;
  if (hasSet !== hasDrift) {
    throw new DRTrackError("incomplete-current", "Current set and drift must either both be provided or both be omitted.");
  }
  if (hasSet && (!Number.isFinite(leg.currentSetTrueDegrees) || leg.currentSetTrueDegrees! < 0 || leg.currentSetTrueDegrees! >= 360 ||
      !Number.isFinite(leg.currentDriftKnots) || leg.currentDriftKnots! < 0)) {
    throw new DRTrackError("invalid-current", "Current set must be in [0°, 360°) and drift cannot be negative.");
  }
}

function translatePoint(point: GeographicPoint, eastNm: number, northNm: number): GeographicPoint {
  const distance = Math.hypot(eastNm, northNm);
  if (distance < 1e-12) return { ...point };
  const bearing = normalizeBearing(Math.atan2(eastNm, northNm) * 180 / Math.PI);
  return destinationPoint(point, bearing, distance);
}

/**
 * Transfers a sight construction through a complete, piecewise DR track.
 * Each leg's ground velocity is the vector sum of heading/STW and optional
 * current set/drift. Bearings are true; speeds are knots; timestamps are epoch ms.
 * A missing current is explicitly treated as zero current.
 */
export function transferSightGeometry(
  geometry: SightPlotGeometry,
  legs: readonly DRTrackLeg[],
  startTimestamp: number,
  endTimestamp: number,
): SightPlotGeometry {
  if (!Number.isFinite(startTimestamp) || !Number.isFinite(endTimestamp) || endTimestamp < startTimestamp) {
    throw new DRTrackError("invalid-interval", "DR transfer end time must not precede its start time.");
  }
  if (endTimestamp === startTimestamp) return geometry;
  const ordered = [...legs].sort((a, b) => a.startTimestamp - b.startTimestamp);
  if (!ordered.length) throw new DRTrackError("track-gap", "No DR legs cover the required observation interval.");

  let cursor = startTimestamp;
  for (const leg of ordered) {
    validateLeg(leg);
    if (leg.endTimestamp <= startTimestamp || leg.startTimestamp >= endTimestamp) continue;
    const clippedStart = Math.max(leg.startTimestamp, startTimestamp);
    const clippedEnd = Math.min(leg.endTimestamp, endTimestamp);
    if (clippedStart > cursor) throw new DRTrackError("track-gap", "The DR track contains a time gap.");
    if (clippedStart < cursor) throw new DRTrackError("track-overlap", "The DR track contains overlapping time intervals.");
    const hours = (clippedEnd - clippedStart) / 3_600_000;
    const heading = leg.headingTrueDegrees * Math.PI / 180;
    let eastVelocity = leg.speedThroughWaterKnots * Math.sin(heading);
    let northVelocity = leg.speedThroughWaterKnots * Math.cos(heading);
    if (leg.currentSetTrueDegrees !== null && leg.currentDriftKnots !== null) {
      const current = leg.currentSetTrueDegrees * Math.PI / 180;
      eastVelocity += leg.currentDriftKnots * Math.sin(current);
      northVelocity += leg.currentDriftKnots * Math.cos(current);
    }
    const east = eastVelocity * hours;
    const north = northVelocity * hours;
    const move = (point: GeographicPoint) => translatePoint(point, east, north);
    const lineStart = move(geometry.lineOfPosition.start);
    const lineEnd = move(geometry.lineOfPosition.end);
    const transferredLine = inverseGeodesic(lineStart, lineEnd);
    geometry = {
      ...geometry,
      assumedPosition: move(geometry.assumedPosition),
      determinativePoint: move(geometry.determinativePoint),
      lineOfPosition: {
        start: lineStart,
        end: lineEnd,
        bearing: transferredLine.initialBearing,
        lengthNauticalMiles: transferredLine.distanceNauticalMiles,
      },
    };
    cursor = clippedEnd;
    if (cursor >= endTimestamp) break;
  }
  if (cursor < endTimestamp) throw new DRTrackError("track-gap", "The DR track does not cover the full interval to the fix epoch.");
  return geometry;
}
