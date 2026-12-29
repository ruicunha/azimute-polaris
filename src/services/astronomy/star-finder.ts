import type { AlmanacBodyData } from "./nautical-almanac";

export interface StarFinderCandidate extends AlmanacBodyData {
  computedAltitude: number;
  azimuth: number;
}

export interface AltitudeRange {
  minimum: number;
  maximum: number;
}

export interface CandidateGroup {
  candidates: StarFinderCandidate[];
  minimumSeparation: number;
  averageSeparation: number;
  score: number;
}

/** Acute angle between two LOP orientations; azimuths are modulo 180° for line geometry. */
export function lopCrossingAngle(firstAzimuth: number, secondAzimuth: number): number {
  const difference = Math.abs(((firstAzimuth - secondAzimuth) % 180 + 180) % 180);
  return Math.min(difference, 180 - difference);
}

export function filterStarFinderCandidates(
  bodies: AlmanacBodyData[],
  range: AltitudeRange,
): StarFinderCandidate[] {
  if (!Number.isFinite(range.minimum) || !Number.isFinite(range.maximum)
    || range.minimum < -90 || range.maximum > 90 || range.minimum > range.maximum) {
    throw new Error("Enter a valid altitude range between −90° and 90°.");
  }
  return bodies
    .filter((body): body is StarFinderCandidate =>
      Number.isFinite(body.computedAltitude)
      && Number.isFinite(body.azimuth)
      && body.computedAltitude! >= range.minimum
      && body.computedAltitude! <= range.maximum)
    .map((body) => ({ ...body, computedAltitude: body.computedAltitude!, azimuth: ((body.azimuth! % 360) + 360) % 360 }))
    .sort((a, b) => b.computedAltitude - a.computedAltitude || a.object.localeCompare(b.object));
}

/** Finds the best two-body pair or three-body group by maximizing its weakest LOP crossing angle. */
export function rankCandidateGroups(candidates: StarFinderCandidate[], size: 2 | 3): CandidateGroup[] {
  const groups: CandidateGroup[] = [];
  const add = (items: StarFinderCandidate[]) => {
    const angles: number[] = [];
    for (let i = 0; i < items.length; i += 1) {
      for (let j = i + 1; j < items.length; j += 1) {
        angles.push(lopCrossingAngle(items[i].azimuth, items[j].azimuth));
      }
    }
    const minimumSeparation = Math.min(...angles);
    const averageSeparation = angles.reduce((sum, angle) => sum + angle, 0) / angles.length;
    groups.push({ candidates: items, minimumSeparation, averageSeparation, score: minimumSeparation * 1000 + averageSeparation });
  };
  if (size === 2) {
    for (let i = 0; i < candidates.length; i += 1) {
      for (let j = i + 1; j < candidates.length; j += 1) add([candidates[i], candidates[j]]);
    }
  } else {
    for (let i = 0; i < candidates.length; i += 1) {
      for (let j = i + 1; j < candidates.length; j += 1) {
        for (let k = j + 1; k < candidates.length; k += 1) add([candidates[i], candidates[j], candidates[k]]);
      }
    }
  }
  return groups.sort((a, b) => b.score - a.score);
}
