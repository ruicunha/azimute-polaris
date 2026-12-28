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

const EARTH_RADIUS_NM = 3440.065;
const toRadians = (degrees: number) => degrees * Math.PI / 180;
const toDegrees = (radians: number) => radians * 180 / Math.PI;
const normalizeBearing = (bearing: number) => ((bearing % 360) + 360) % 360;
const normalizeLongitude = (longitude: number) => ((longitude + 540) % 360) - 180;

/** Spherical direct geodesic solution. Distance and Earth radius are in nautical miles. */
export function destinationPoint(
  origin: GeographicPoint,
  bearingDegrees: number,
  distanceNauticalMiles: number,
): GeographicPoint {
  if (!Number.isFinite(origin.latitude) || origin.latitude < -90 || origin.latitude > 90) throw new Error("Latitude must be between −90° and 90°.");
  if (!Number.isFinite(origin.longitude) || origin.longitude < -180 || origin.longitude > 180) throw new Error("Longitude must be between −180° and 180°.");
  if (!Number.isFinite(bearingDegrees)) throw new Error("Bearing must be finite.");
  if (!Number.isFinite(distanceNauticalMiles) || distanceNauticalMiles < 0) throw new Error("Distance must be finite and non-negative.");

  const angularDistance = distanceNauticalMiles / EARTH_RADIUS_NM;
  const bearing = toRadians(normalizeBearing(bearingDegrees));
  const latitude1 = toRadians(origin.latitude);
  const longitude1 = toRadians(origin.longitude);

  const latitude2 = Math.asin(
    Math.sin(latitude1) * Math.cos(angularDistance) +
    Math.cos(latitude1) * Math.sin(angularDistance) * Math.cos(bearing),
  );
  const longitude2 = longitude1 + Math.atan2(
    Math.sin(bearing) * Math.sin(angularDistance) * Math.cos(latitude1),
    Math.cos(angularDistance) - Math.sin(latitude1) * Math.sin(latitude2),
  );

  return { latitude: toDegrees(latitude2), longitude: normalizeLongitude(toDegrees(longitude2)) };
}

/**
 * Builds a geographic intercept point and a geodesic LOP segment centred on it.
 * A positive Ho-Hc intercept is Toward (along Zn); a negative intercept is Away
 * (opposite Zn). The LOP is perpendicular to Zn.
 */
export function buildSightPlotGeometry(
  assumedPosition: GeographicPoint,
  azimuth: number,
  interceptNauticalMiles: number,
  direction: "toward" | "away" | "zero",
  lopHalfLengthNauticalMiles = 30,
): SightPlotGeometry {
  if (!Number.isFinite(azimuth)) throw new Error("Azimuth must be finite.");
  if (!Number.isFinite(interceptNauticalMiles) || interceptNauticalMiles < 0) throw new Error("Intercept must be finite and non-negative.");
  if (!Number.isFinite(lopHalfLengthNauticalMiles) || lopHalfLengthNauticalMiles <= 0) throw new Error("LOP half-length must be positive.");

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