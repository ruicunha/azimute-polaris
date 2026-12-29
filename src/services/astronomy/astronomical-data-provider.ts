export interface CelestialNavigationRequest {
  date: string;
  /** Observation time expressed in UT1, not local time or UTC. */
  timeUt1: string;
  /** Decimal degrees, north-positive. */
  latitude: number;
  /** Decimal degrees, east-positive. */
  longitude: number;
}

export type CelestialBodyKind = "sun" | "moon" | "planet" | "star";

export interface AltitudeCorrections {
  refraction: number;
  semidiameter: number;
  parallax: number;
  /** USNO correction sum, calculated for the lower limb of the Sun/Moon. */
  sum: number;
}

export interface CelestialBodyData {
  /** Stable provider-independent identifier, e.g. "star:polaris". */
  id: string;
  object: string;
  kind: CelestialBodyKind;
  navigationStarNumber?: number;
  gha: number;
  declination: number;
  computedAltitude: number;
  azimuth: number;
  altitudeCorrections: AltitudeCorrections;
}

export interface AstronomicalDataProvider {
  getCelestialBodies(request: CelestialNavigationRequest): Promise<CelestialBodyData[]>;
}
