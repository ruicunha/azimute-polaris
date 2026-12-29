import { describe, expect, it } from "vitest";
import type { AlmanacBodyData } from "./nautical-almanac";
import { filterStarFinderCandidates, lopCrossingAngle, rankCandidateGroups } from "./star-finder";
import type { StarFinderCandidate } from "./star-finder";

const body = (object: string, azimuth: number, altitude = 35): StarFinderCandidate => ({
  object, kind: "star", gha: 10, declination: 20, computedAltitude: altitude, azimuth,
});

describe("star finder candidate filtering", () => {
  it("keeps only provider bodies with altitude and azimuth inside the selected range", () => {
    const candidates = filterStarFinderCandidates([
      body("Vega", 20, 35),
      body("Sirius", 80, 8),
      { object: "Mars", kind: "planet", gha: 12, declination: 5, computedAltitude: 40 },
      body("Deneb", 140, 70),
    ], { minimum: 10, maximum: 60 });
    expect(candidates.map((candidate) => candidate.object)).toEqual(["Vega"]);
  });

  it("normalizes azimuth and accepts altitude boundaries inclusively", () => {
    const candidates = filterStarFinderCandidates([
      body("A", -10, 10),
      body("B", 370, 60),
    ], { minimum: 10, maximum: 60 });
    expect(candidates.map((candidate) => candidate.azimuth)).toEqual([10, 350]);
  });

  it("rejects invalid altitude ranges", () => {
    expect(() => filterStarFinderCandidates([], { minimum: 80, maximum: 20 }))
      .toThrow("Enter a valid altitude range between −90° and 90°.");
  });
});

describe("star finder LOP geometry ranking", () => {
  it("computes acute crossing angles for LOP orientations", () => {
    expect(lopCrossingAngle(10, 100)).toBe(90);
    expect(lopCrossingAngle(10, 70)).toBe(60);
    expect(lopCrossingAngle(5, 185)).toBe(0);
  });

  it("ranks pairs by their crossing angle and prefers near-perpendicular LOPs", () => {
    const groups = rankCandidateGroups([
      body("A", 0), body("B", 88), body("C", 42),
    ], 2);
    expect(groups[0].candidates.map((candidate) => candidate.object)).toEqual(["A", "B"]);
    expect(groups[0].minimumSeparation).toBe(88);
  });

  it("ranks three-body groups by their weakest pairwise crossing angle", () => {
    const groups = rankCandidateGroups([
      body("A", 0), body("B", 60), body("C", 120), body("D", 10),
    ], 3);
    expect(groups[0].minimumSeparation).toBe(60);
    expect(groups[0].candidates.map((candidate) => candidate.object)).toEqual(["A", "B", "C"]);
  });

  it("returns no geometry groups when too few candidates are available", () => {
    expect(rankCandidateGroups([body("A", 0)], 2)).toEqual([]);
    expect(rankCandidateGroups([body("A", 0), body("B", 60)], 3)).toEqual([]);
  });
});
