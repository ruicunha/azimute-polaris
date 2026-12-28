import GeographicLib from "geographiclib-geodesic";

export interface GeographicPoint {
  latitude: number;
  longitude: number;
}
export interface LineOfPosition {
  start: GeographicPoint;
  end: GeographicPoint;
  bearing: number;
  lengthNauticalMiles: number;
}
export interface SightPlotGeometry {
  assumedPosition: GeographicPoint;
  azimuth: number;
  interceptNauticalMiles: number;
  direction: "toward" | "away" | "zero";
  determinativePoint: GeographicPoint;
  lineOfPosition: LineOfPosition;
}

const METRES_PER_NAUTICAL_MILE = 1852;
const WGS84 = GeographicLib.Geodesic.WGS84;
const normalizeBearing = (bearing: number) => ((bearing % 360) + 360) % 360;
const normalizeLongitude = (longitude: number) => ((longitude + 540) % 360) - 180;

function validatePoint(point: GeographicPoint) {
  if (!Number.isFinite(point.latitude) || point.latitude < -90 || point.latitude > 90) {
    throw new Error("Latitude must be between −90° and 90°.");
  }
  if (!Number.isFinite(point.longitude) || point.longitude < -180 || point.longitude > 180) {
    throw new Error("Longitude must be between −180° and 180°.");
  }
}

function directPoint(origin: GeographicPoint, bearingDegrees: number, signedDistanceNm: number): GeographicPoint {
  const result = WGS84.Direct(
    origin.latitude,
    origin.longitude,
    normalizeBearing(bearingDegrees),
    signedDistanceNm * METRES_PER_NAUTICAL_MILE,
  );
  if (typeof result.lat2 !== "number" || typeof result.lon2 !== "number" ||
      !Number.isFinite(result.lat2) || !Number.isFinite(result.lon2)) {
    throw new Error("WGS84 geodesic calculation did not return a valid destination.");
  }
  return { latitude: result.lat2, longitude: normalizeLongitude(result.lon2) };
}

export interface InverseGeodesicResult {
  distanceNauticalMiles: number;
  initialBearing: number;
}

/** WGS84 ellipsoidal inverse geodesic. */
export function inverseGeodesic(start: GeographicPoint, end: GeographicPoint): InverseGeodesicResult {
  validatePoint(start);
  validatePoint(end);
  const result = WGS84.Inverse(start.latitude, start.longitude, end.latitude, end.longitude);
  if (typeof result.s12 !== "number" || typeof result.azi1 !== "number" ||
      !Number.isFinite(result.s12) || !Number.isFinite(result.azi1)) {
    throw new Error("WGS84 inverse geodesic calculation did not return valid values.");
  }
  return {
    distanceNauticalMiles: result.s12 / METRES_PER_NAUTICAL_MILE,
    initialBearing: normalizeBearing(result.azi1),
  };
}

/** WGS84 ellipsoidal direct geodesic. Distances are expressed in nautical miles. */
export function destinationPoint(
  origin: GeographicPoint,
  bearingDegrees: number,
  distanceNauticalMiles: number,
): GeographicPoint {
  validatePoint(origin);
  if (!Number.isFinite(bearingDegrees)) throw new Error("Bearing must be finite.");
  if (!Number.isFinite(distanceNauticalMiles) || distanceNauticalMiles < 0) {
    throw new Error("Distance must be finite and non-negative.");
  }
  return directPoint(origin, bearingDegrees, distanceNauticalMiles);
}

/**
 * Samples a WGS84 geodesic at regular distance intervals. Signed offsets allow
 * sampling both sides of an origin on the same geodesic line.
 */
export function sampleGeodesicLine(
  origin: GeographicPoint,
  bearingDegrees: number,
  startOffsetNauticalMiles: number,
  endOffsetNauticalMiles: number,
  maxStepNauticalMiles = 5,
): GeographicPoint[] {
  validatePoint(origin);
  if (!Number.isFinite(bearingDegrees)) throw new Error("Bearing must be finite.");
  if (![startOffsetNauticalMiles, endOffsetNauticalMiles, maxStepNauticalMiles].every(Number.isFinite) ||
      endOffsetNauticalMiles <= startOffsetNauticalMiles || maxStepNauticalMiles <= 0) {
    throw new Error("Geodesic line offsets and sampling step are invalid.");
  }
  const span = endOffsetNauticalMiles - startOffsetNauticalMiles;
  const segments = Math.max(1, Math.ceil(span / maxStepNauticalMiles));
  return Array.from({ length: segments + 1 }, (_, index) => {
    const offset = startOffsetNauticalMiles + span * index / segments;
    return directPoint(origin, bearingDegrees, offset);
  });
}

/**
 * Splits a sampled line into GeoJSON-compatible segments at ±180°. Each output
 * segment terminates at one side of the antimeridian and resumes at the other,
 * preventing MapLibre from drawing a spurious line across the whole map.
 */
export function splitLineAtAntimeridian(points: GeographicPoint[]): [number, number][][] {
  if (points.length < 2) return [];
  const lines: [number, number][][] = [];
  let current: [number, number][] = [[points[0].longitude, points[0].latitude]];

  for (let index = 1; index < points.length; index += 1) {
    const previous = points[index - 1];
    const next = points[index];
    const rawDelta = next.longitude - previous.longitude;
    if (Math.abs(rawDelta) <= 180) {
      current.push([next.longitude, next.latitude]);
      continue;
    }

    const unwrappedNext = next.longitude + (rawDelta > 180 ? -360 : 360);
    const boundary = unwrappedNext > previous.longitude ? 180 : -180;
    const fraction = (boundary - previous.longitude) / (unwrappedNext - previous.longitude);
    const crossingLatitude = previous.latitude + (next.latitude - previous.latitude) * fraction;
    current.push([boundary, crossingLatitude]);
    if (current.length >= 2) lines.push(current);

    const oppositeBoundary = boundary === 180 ? -180 : 180;
    current = [[oppositeBoundary, crossingLatitude], [next.longitude, next.latitude]];
  }

  if (current.length >= 2) lines.push(current);
  return lines;
}

/** Returns a longitude equivalent positioned nearest to a reference longitude. */
export function unwrapLongitudeNear(longitude: number, referenceLongitude: number): number {
  let result = longitude;
  while (result - referenceLongitude > 180) result -= 360;
  while (result - referenceLongitude < -180) result += 360;
  return result;
}

/**
 * Builds a geographic intercept point and a WGS84 geodesic LOP centred on it.
 * A positive Ho-Hc intercept is Toward (along Zn); a negative intercept is Away
 * (opposite Zn). The LOP is perpendicular to Zn at the determinative point.
 */
export function buildSightPlotGeometry(
  assumedPosition: GeographicPoint,
  azimuth: number,
  interceptNauticalMiles: number,
  direction: "toward" | "away" | "zero",
  lopHalfLengthNauticalMiles = 30,
): SightPlotGeometry {
  validatePoint(assumedPosition);
  if (!Number.isFinite(azimuth)) throw new Error("Azimuth must be finite.");
  if (!Number.isFinite(interceptNauticalMiles) || interceptNauticalMiles < 0) {
    throw new Error("Intercept must be finite and non-negative.");
  }
  if (!Number.isFinite(lopHalfLengthNauticalMiles) || lopHalfLengthNauticalMiles <= 0) {
    throw new Error("LOP half-length must be positive.");
  }

  const bearing = normalizeBearing(azimuth);
  const pointBearing = direction === "away" ? normalizeBearing(bearing + 180) : bearing;
  const determinativePoint = destinationPoint(assumedPosition, pointBearing, interceptNauticalMiles);
  const start = destinationPoint(determinativePoint, bearing - 90, lopHalfLengthNauticalMiles);
  const end = destinationPoint(determinativePoint, bearing + 90, lopHalfLengthNauticalMiles);

  return {
    assumedPosition: { ...assumedPosition },
    azimuth: bearing,
    interceptNauticalMiles,
    direction,
    determinativePoint,
    lineOfPosition: {
      start,
      end,
      bearing: normalizeBearing(bearing + 90),
      lengthNauticalMiles: lopHalfLengthNauticalMiles * 2,
    },
  };
}
