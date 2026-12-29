import type { AltitudeCorrections, CelestialBodyKind } from "../astronomy/astronomical-data-provider";

export type SunLimb = "lower" | "upper" | "centre";
export type InterceptDirection = "toward" | "away" | "zero";

export interface SightReductionInput {
  bodyKind: CelestialBodyKind;
  sextantAltitude: number;
  indexCorrection: number;
  heightOfEyeMetres: number;
  /** Only applicable to Sun and Moon; USNO corrections are based on the lower limb. */
  limb?: SunLimb;
  computedAltitude: number;
  azimuth: number;
  altitudeCorrections: AltitudeCorrections;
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
 * Reduces a celestial sight using provider-supplied correction components.
 * USNO's Sun/Moon semidiameter is based on the lower limb. Planets are corrected
 * for the centre of light (including Venus phase correction); stars have zero
 * semidiameter and parallax. Dip and index correction remain observer inputs.
 */
export function reduceCelestialSight(input: SightReductionInput): SightReductionResult {
  finite(input.sextantAltitude, "Sextant altitude");
  finite(input.indexCorrection, "Index correction");
  finite(input.heightOfEyeMetres, "Height of eye");
  finite(input.computedAltitude, "Computed altitude");
  finite(input.azimuth, "Azimuth");
  for (const [name, value] of Object.entries(input.altitudeCorrections)) {
    if (name !== "isCorrected") finite(value as number, name);
  }

  if (input.sextantAltitude < 0 || input.sextantAltitude > 90) throw new Error("Sextant altitude must be between 0° and 90°.");
  if (input.heightOfEyeMetres < 0) throw new Error("Height of eye cannot be negative.");
  if (input.computedAltitude < -90 || input.computedAltitude > 90) throw new Error("Computed altitude must be between −90° and 90°.");
  if (input.altitudeCorrections.isCorrected === false) throw new Error("Altitude corrections are not available for this celestial body.");

  const dipCorrection = -(1.76 * Math.sqrt(input.heightOfEyeMetres)) / 60;
  const apparentAltitude = input.sextantAltitude + input.indexCorrection + dipCorrection;
  const refractionCorrection = input.altitudeCorrections.refraction;
  const hasLimb = input.bodyKind === "sun" || input.bodyKind === "moon";
  const semidiameterCorrection = !hasLimb ? 0 :
    (input.limb ?? "lower") === "lower" ? input.altitudeCorrections.semidiameter :
    (input.limb ?? "lower") === "upper" ? -input.altitudeCorrections.semidiameter : 0;
  const parallaxCorrection = input.altitudeCorrections.parallax;
  const totalAltitudeCorrection = refractionCorrection + semidiameterCorrection + parallaxCorrection;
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

/** Backwards-compatible Sun wrapper, retained for existing domain consumers and regression tests. */
export function reduceSunSight(input: Omit<SightReductionInput, "bodyKind"> & { limb: SunLimb }): SightReductionResult {
  return reduceCelestialSight({ ...input, bodyKind: "sun" });
}
