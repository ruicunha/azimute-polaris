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
  crossingAnglesDegrees: number[];
  conditionNumber: number;
  uncertainty: {
    method: "residual-based-1sigma";
    degreesOfFreedom: number;
    residualStandardDeviationNauticalMiles: number;
    semiMajorAxisNauticalMiles: number;
    semiMinorAxisNauticalMiles: number;
    majorAxisBearingDegrees: number;
  } | null;
  cockedHat: GeographicPoint[] | null;
  quality: "good" | "weak";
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


function lineIntersection(first: LocalLine, second: LocalLine): LocalPoint | null {
  const dx1 = first.end.east - first.start.east;
  const dy1 = first.end.north - first.start.north;
  const dx2 = second.end.east - second.start.east;
  const dy2 = second.end.north - second.start.north;
  const denominator = dx1 * dy2 - dy1 * dx2;
  if (Math.abs(denominator) < 1e-10) return null;
  const dx = second.start.east - first.start.east;
  const dy = second.start.north - first.start.north;
  const firstFraction = (dx * dy2 - dy * dx2) / denominator;
  const secondFraction = (dx * dy1 - dy * dx1) / denominator;
  if (firstFraction < -0.02 || firstFraction > 1.02 || secondFraction < -0.02 || secondFraction > 1.02) return null;
  return { east: first.start.east + firstFraction * dx1, north: first.start.north + firstFraction * dy1 };
}

function convexHull(points: LocalPoint[]): LocalPoint[] {
  const unique = points.filter((point, index) => points.findIndex((other) =>
    Math.abs(other.east - point.east) < 1e-7 && Math.abs(other.north - point.north) < 1e-7) === index);
  if (unique.length < 3) return [];
  const sorted = [...unique].sort((p, q) => p.east - q.east || p.north - q.north);
  const cross = (o: LocalPoint, a: LocalPoint, b: LocalPoint) =>
    (a.east - o.east) * (b.north - o.north) - (a.north - o.north) * (b.east - o.east);
  const lower: LocalPoint[] = [];
  for (const point of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], point) <= 0) lower.pop();
    lower.push(point);
  }
  const upper: LocalPoint[] = [];
  for (const point of [...sorted].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], point) <= 0) upper.pop();
    upper.push(point);
  }
  lower.pop(); upper.pop();
  return [...lower, ...upper];
}

function calculateCockedHat(localLines: LocalLine[], origin: GeographicPoint): GeographicPoint[] | null {
  const vertices: LocalPoint[] = [];
  for (let first = 0; first < localLines.length; first += 1) {
    for (let second = first + 1; second < localLines.length; second += 1) {
      const intersection = lineIntersection(localLines[first], localLines[second]);
      if (intersection) vertices.push(intersection);
    }
  }
  const hull = convexHull(vertices);
  return hull.length >= 3 ? hull.map((point) => toGeographic(point, origin)) : null;
}

function calculateUncertainty(
  a: number, b: number, c: number, determinant: number,
  residuals: number[], observationCount: number,
) {
  const degreesOfFreedom = observationCount - 2;
  if (degreesOfFreedom <= 0) return null;
  const residualStandardDeviation = Math.sqrt(
    residuals.reduce((sum, value) => sum + value * value, 0) / degreesOfFreedom,
  );
  if (!Number.isFinite(residualStandardDeviation)) return null;
  const variance = residualStandardDeviation * residualStandardDeviation;
  const covXX = variance * c / determinant;
  const covXY = -variance * b / determinant;
  const covYY = variance * a / determinant;
  const trace = covXX + covYY;
  const discriminant = Math.sqrt(Math.max(0, (covXX - covYY) ** 2 + 4 * covXY * covXY));
  const majorEigenvalue = Math.max(0, (trace + discriminant) / 2);
  const minorEigenvalue = Math.max(0, (trace - discriminant) / 2);
  const majorBearing = normalizeBearing(Math.atan2(
    Math.abs(covXY) > 1e-14 ? majorEigenvalue - covYY : (covXX >= covYY ? 0 : 1),
    Math.abs(covXY) > 1e-14 ? covXY : (covXX >= covYY ? 1 : 0),
  ) * 180 / Math.PI);
  return {
    method: "residual-based-1sigma" as const,
    degreesOfFreedom,
    residualStandardDeviationNauticalMiles: residualStandardDeviation,
    semiMajorAxisNauticalMiles: Math.sqrt(majorEigenvalue),
    semiMinorAxisNauticalMiles: Math.sqrt(minorEigenvalue),
    majorAxisBearingDegrees: majorBearing,
  };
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
  const eigenDiscriminant = Math.sqrt((a - c) ** 2 + 4 * b * b);
  const largestEigenvalue = (a + c + eigenDiscriminant) / 2;
  const smallestEigenvalue = (a + c - eigenDiscriminant) / 2;
  const conditionNumber = smallestEigenvalue > 0 ? largestEigenvalue / smallestEigenvalue : Number.POSITIVE_INFINITY;
  const crossingAnglesDegrees: number[] = [];
  for (let first = 0; first < normals.length; first += 1) {
    for (let second = first + 1; second < normals.length; second += 1) {
      const dot = Math.min(1, Math.abs(normals[first].x * normals[second].x + normals[first].y * normals[second].y));
      crossingAnglesDegrees.push(Math.acos(dot) * 180 / Math.PI);
    }
  }
  const uncertainty = calculateUncertainty(a, b, c, determinant, residuals, lines.length);
  const cockedHat = calculateCockedHat(localLines, origin);
  return {
    status: "solved",
    fix: {
      position: toGeographic(position, origin),
      observationCount: lines.length,
      rmsResidualNauticalMiles: rms,
      maxResidualNauticalMiles: Math.max(...residuals),
      residualsNauticalMiles: residuals,
      crossingAnglesDegrees,
      conditionNumber,
      uncertainty,
      cockedHat,
      quality: conditionNumber > 100 || Math.min(...crossingAnglesDegrees) < 10 ? "weak" : "good",
    },
  };
}
