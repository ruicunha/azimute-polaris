export type CelestialBodyKind = "sun" | "moon" | "planet" | "star";

export interface CelestialNavigationRequest {
  date: string;
  /** Observation time expressed in UT1, not local time or UTC. */
  timeUt1: string;
  /** Decimal degrees, north-positive. */
  latitude: number;
  /** Decimal degrees, east-positive. */
  longitude: number;
}

export interface AltitudeCorrections {
  refraction: number;
  semidiameter: number;
  parallax: number;
  sum: number;
  /** USNO flag indicating whether the correction values are available for use. */
  isCorrected?: boolean;
}

export interface CelestialBodyData {
  /** Display name returned by the astronomical provider. */
  object: string;
  kind: CelestialBodyKind;
  /** USNO navigational-star catalogue number, when supplied. */
  navigationStarNumber?: number;
  gha: number;
  declination: number;
  computedAltitude: number;
  azimuth: number;
  altitudeCorrections: AltitudeCorrections;
}

export interface AstronomicalDataProvider {
  /** Returns all navigational celestial bodies available for this time and position. */
  getCelestialBodies(request: CelestialNavigationRequest): Promise<CelestialBodyData[]>;
}
