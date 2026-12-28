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
}

export interface CelestialBodyData {
  object: string;
  gha: number;
  declination: number;
  computedAltitude: number;
  azimuth: number;
  altitudeCorrections: AltitudeCorrections;
}

export interface AstronomicalDataProvider {
  getSunData(request: CelestialNavigationRequest): Promise<CelestialBodyData>;
}