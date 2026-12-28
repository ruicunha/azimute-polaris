import {
  destinationPoint,
  inverseGeodesic,
} from "./geodesy";
import type { GeographicPoint, LineOfPosition, SightPlotGeometry } from "./geodesy";

const normalizeBearing = (bearing: number) => ((bearing % 360) + 360) % 360;

export interface PositionFix {
  position: GeographicPoint;
  observationCount: number;
  rmsResidualNauticalMiles: number;
  maxResidualNauticalMiles: number;
  residualsNauticalMiles: number[];
}

export type PositionFixResult =
  | { status: "solved"; fix: PositionFix }
  | { status: "insufficient-lines"; message: string }
  | { status: "parallel"; message: string }
  | { status: "outside-segments"; message: string };

/**
 * Advances a sight's geographic construction along the vessel's DR track.
 * This is the conventional parallel-LOP transfer approximation, applied to
 * the DP and both endpoints using WGS84 direct geodesics.
 */
export function advanceSightGeometry(
  geometry: SightPlotGeometry,
  courseOverGround: number,
  speedOverGroundKnots: number,
  elapsedHours: number,
): SightPlotGeometry {
  if (!Number.isFinite(courseOverGround) || courseOverGround < 0 || courseOverGround >= 360) {
    throw new Error("Course over ground must be in [0°, 360°).");
  }
  if (!Number.isFinite(speedOverGroundKnots) || speedOverGroundKnots < 0) {
    throw new Error("Speed over ground cannot be negative.");
  }
  if (!Number.isFinite(elapsedHours) || elapsedHours < 0) {
    throw new Error("Elapsed time cannot be negative.");
  }

  const distance = speedOverGroundKnots * elapsedHours;
  if (distance === 0) return geometry;

  const determinativePoint = destinationPoint(geometry.determinativePoint, courseOverGround, distance);
  const start = destinationPoint(geometry.lineOfPosition.start, courseOverGround, distance);
  const end = destinationPoint(geometry.lineOfPosition.end, courseOverGround, distance);
  const line = inverseGeodesic(start, end);

  return {
    ...geometry,
    determinativePoint,
    lineOfPosition: {
      start,
      end,
      bearing: normalizeBearing(line.initialBearing),
      lengthNauticalMiles: line.distanceNauticalMiles,
    },
  };
}

interface LocalPoint { east: number; north: number }
interface LocalLine { start: LocalPoint; end: LocalPoint }

function toLocal(point: GeographicPoint, origin: GeographicPoint): LocalPoint {
  const inverse = inverseGeodesic(origin, point);
  const radians = inverse.initialBearing * Math.PI / 180;
  return {
    east: inverse.distanceNauticalMiles * Math.sin(radians),
    north: inverse.distanceNauticalMiles * Math.cos(radians),
  };
}

function toGeographic(point: LocalPoint, origin: GeographicPoint): GeographicPoint {
  const distance = Math.hypot(point.east, point.north);
  if (distance === 0) return { ...origin };
  const bearing = Math.atan2(point.east, point.north) * 180 / Math.PI;
  return destinationPoint(origin, normalizeBearing(bearing), distance);
}

/**
 * Computes a least-squares intersection of two or more finite LOP segments.
 * The short sight area is projected into a WGS84-centred local tangent plane.
 * A fix is rejected when the lines are near-parallel or the solution falls
 * outside any supplied LOP segment.
 */
export function intersectLinesOfPosition(
  lines: LineOfPosition[],
  origin: GeographicPoint,
): PositionFixResult {
  if (lines.length < 2) {
    return { status: "insufficient-lines", message: "At least two independent lines of position are required." };
  }

  const localLines: LocalLine[] = lines.map((line) => ({
    start: toLocal(line.start, origin),
    end: toLocal(line.end, origin),
  }));

  let a = 0, b = 0, c = 0, rhsX = 0, rhsY = 0;
  const normals: { x: number; y: number; offset: number; length: number; start: LocalPoint; end: LocalPoint }[] = [];

  for (const line of localLines) {
    const dx = line.end.east - line.start.east;
    const dy = line.end.north - line.start.north;
    const length = Math.hypot(dx, dy);
    if (length < 1e-8) {
      return { status: "parallel", message: "A line of position has zero usable length." };
    }
    const nx = -dy / length;
    const ny = dx / length;
    const offset = nx * line.start.east + ny * line.start.north;
    a += nx * nx;
    b += nx * ny;
    c += ny * ny;
    rhsX += nx * offset;
    rhsY += ny * offset;
    normals.push({ x: nx, y: ny, offset, length, start: line.start, end: line.end });
  }

  const determinant = a * c - b * b;
  if (determinant < 1e-6 * lines.length * lines.length) {
    return { status: "parallel", message: "The lines of position are parallel or too close to parallel for a reliable fix." };
  }

  const east = (rhsX * c - rhsY * b) / determinant;
  const north = (a * rhsY - b * rhsX) / determinant;
  const position = { east, north };

  for (const line of normals) {
    const dx = line.end.east - line.start.east;
    const dy = line.end.north - line.start.north;
    const fraction = ((east - line.start.east) * dx + (north - line.start.north) * dy) /
      (line.length * line.length);
    if (fraction < -0.02 || fraction > 1.02) {
      return { status: "outside-segments", message: "The estimated intersection falls outside at least one plotted LOP segment." };
    }
  }

  const residuals = normals.map((line) => Math.abs(line.x * east + line.y * north - line.offset));
  const rms = Math.sqrt(residuals.reduce((sum, value) => sum + value * value, 0) / residuals.length);
  return {
    status: "solved",
    fix: {
      position: toGeographic(position, origin),
      observationCount: lines.length,
      rmsResidualNauticalMiles: rms,
      maxResidualNauticalMiles: Math.max(...residuals),
      residualsNauticalMiles: residuals,
    },
  };
}
