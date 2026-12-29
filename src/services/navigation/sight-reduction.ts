import type { AltitudeCorrections, CelestialBodyKind } from "../astronomy/astronomical-data-provider";

export type SunLimb = "lower" | "upper" | "centre";
export type InterceptDirection = "toward" | "away" | "zero";

export interface SightReductionInput {
  sextantAltitude: number;
  indexCorrection: number;
  heightOfEyeMetres: number;
  limb: SunLimb;
  computedAltitude: number;
  azimuth: number;
  altitudeCorrections: AltitudeCorrections;
}

export interface CelestialSightReductionInput extends SightReductionInput {
  celestialBodyKind: CelestialBodyKind;
}

export interface SightReductionResult {
  apparentAltitude: number;
  dipCorrection: number;
  refractionCorrection: number;
  semidiameterCorrection: number;
  parallaxCorrection: number;
  totalAltitudeCorrection: number;
  observedAltitude: number;
  interceptDegrees: number;
  interceptMinutes: number;
  interceptNauticalMiles: number;
  direction: InterceptDirection;
  azimuth: number;
}

const finite = (value: number, name: string) => {
  if (!Number.isFinite(value)) throw new Error(name + " must be a finite number.");
};

export function calculateIntercept(observedAltitude: number, computedAltitude: number) {
  finite(observedAltitude, "Observed altitude");
  finite(computedAltitude, "Computed altitude");
  const interceptDegrees = observedAltitude - computedAltitude;
  const interceptMinutes = interceptDegrees * 60;
  return {
    interceptDegrees,
    interceptMinutes,
    interceptNauticalMiles: Math.abs(interceptMinutes),
    direction: (Math.abs(interceptMinutes) < 1e-9 ? "zero" : interceptMinutes > 0 ? "toward" : "away") as InterceptDirection,
  };
}

/**
 * Reduces a celestial sight using the corrections returned by USNO.
 * The USNO correction sum is based on the lower limb for Sun/Moon. For
 * planets/stars the center of light is observed and the provider's sum is used.
 */
export function reduceCelestialSight(input: CelestialSightReductionInput): SightReductionResult {
  finite(input.sextantAltitude, "Sextant altitude");
  finite(input.indexCorrection, "Index correction");
  finite(input.heightOfEyeMetres, "Height of eye");
  finite(input.computedAltitude, "Computed altitude");
  finite(input.azimuth, "Azimuth");
  for (const [name, value] of Object.entries(input.altitudeCorrections)) finite(value, name);

  if (input.sextantAltitude < 0 || input.sextantAltitude > 90) throw new Error("Sextant altitude must be between 0° and 90°.");
  if (input.heightOfEyeMetres < 0) throw new Error("Height of eye cannot be negative.");
  if (input.computedAltitude < -90 || input.computedAltitude > 90) throw new Error("Computed altitude must be between −90° and 90°.");

  const dipCorrection = -(1.76 * Math.sqrt(input.heightOfEyeMetres)) / 60;
  const apparentAltitude = input.sextantAltitude + input.indexCorrection + dipCorrection;
  const refractionCorrection = input.altitudeCorrections.refraction;
  const isExtendedBody = input.celestialBodyKind === "sun" || input.celestialBodyKind === "moon";
  const semidiameterCorrection = !isExtendedBody ? 0 :
    input.limb === "lower" ? input.altitudeCorrections.semidiameter :
    input.limb === "upper" ? -input.altitudeCorrections.semidiameter : 0;
  const parallaxCorrection = input.altitudeCorrections.parallax;
  const totalAltitudeCorrection = isExtendedBody
    ? refractionCorrection + semidiameterCorrection + parallaxCorrection
    : input.altitudeCorrections.sum;
  const observedAltitude = apparentAltitude + totalAltitudeCorrection;

  if (observedAltitude < -90 || observedAltitude > 90) throw new Error("Reduced observed altitude is outside the valid range.");

  const intercept = calculateIntercept(observedAltitude, input.computedAltitude);
  return {
    apparentAltitude,
    dipCorrection,
    refractionCorrection,
    semidiameterCorrection,
    parallaxCorrection,
    totalAltitudeCorrection,
    observedAltitude,
    ...intercept,
    azimuth: ((input.azimuth % 360) + 360) % 360,
  };
}

/** Backwards-compatible Sun entry point retained for existing callers/tests. */
export function reduceSunSight(input: SightReductionInput): SightReductionResult {
  return reduceCelestialSight({ ...input, celestialBodyKind: "sun" });
}
