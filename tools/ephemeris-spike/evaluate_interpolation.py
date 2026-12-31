#!/usr/bin/env python3
"""Measure linear interpolation error against a denser Skyfield reference grid."""
from __future__ import annotations

import argparse
import json
import math
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from statistics import quantiles


def epoch(label: str) -> float:
    if not label.endswith(" UT1"):
        raise ValueError(f"Expected explicit UT1 label: {label}")
    return datetime.fromisoformat(label[:-4]).replace(tzinfo=timezone.utc).timestamp()


def angle_delta(first: float, second: float) -> float:
    return ((first - second + 180.0) % 360.0) - 180.0


def load_records(paths: list[Path]) -> dict[str, dict[str, dict[int, dict]]]:
    datasets = {}
    for path in paths:
        payload = json.loads(path.read_text(encoding="utf-8"))
        records = defaultdict(dict)
        for row in payload["records"]:
            key = epoch(row["timeUt1"])
            if key in records[row["body"]]:
                raise ValueError(f"Duplicate {row['body']} sample in {path}: {row['timeUt1']}")
            records[row["body"]][key] = row
        datasets[path.stem] = records
    return datasets


def interpolate(rows: dict[int, dict], target: int) -> dict | None:
    times = sorted(rows)
    if target in rows:
        return rows[target]
    upper_index = next((index for index, value in enumerate(times) if value > target), None)
    if upper_index is None or upper_index == 0:
        return None
    start, end = times[upper_index - 1], times[upper_index]
    fraction = (target - start) / (end - start)
    first, second = rows[start], rows[end]
    return {
        "ghaDeg": (float(first["ghaDeg"]) + angle_delta(
            float(second["ghaDeg"]), float(first["ghaDeg"])
        ) * fraction) % 360.0,
        "declinationDeg": float(first["declinationDeg"]) + (
            float(second["declinationDeg"]) - float(first["declinationDeg"])
        ) * fraction,
        "distanceAu": float(first["distanceAu"]) + (
            float(second["distanceAu"]) - float(first["distanceAu"])
        ) * fraction,
        "horizontalParallaxDeg": float(first["horizontalParallaxDeg"]) + (
            float(second["horizontalParallaxDeg"]) - float(first["horizontalParallaxDeg"])
        ) * fraction,
        **({
            "semidiameterDeg": float(first["semidiameterDeg"]) + (
                float(second["semidiameterDeg"]) - float(first["semidiameterDeg"])
            ) * fraction
        } if "semidiameterDeg" in first and "semidiameterDeg" in second else {}),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, action="append", required=True,
                        help="Dense 5-minute reference JSON; repeat for each seasonal window")
    parser.add_argument("--candidate", type=Path, action="append", required=True,
                        help="Candidate cadence JSON; repeat for every cadence and seasonal window")
    parser.add_argument("--target-arcmin", type=float, default=0.05,
                        help="Engineering target for both GHA and Dec (default: 0.05 arcmin)")
    parser.add_argument("--output", type=Path, default=Path("/tmp/ephemeris-interpolation-report.json"))
    args = parser.parse_args()

    references = load_records(args.reference)
    candidates = load_records(args.candidate)
    results = defaultdict(lambda: defaultdict(lambda: {
        "gha": [], "dec": [], "distance": [], "horizontalParallax": [], "semidiameter": []
    }))
    comparisons = defaultdict(lambda: defaultdict(int))

    for ref_name, ref_bodies in references.items():
        for candidate_name, candidate_bodies in candidates.items():
            # A reference grid is compared only with candidate grids from the same
            # date window; otherwise long-range runs create a needless Cartesian product.
            if candidate_name.rsplit("-", 1)[0] != ref_name.rsplit("-", 1)[0]:
                continue
            for body, ref_rows in ref_bodies.items():
                candidate_rows = candidate_bodies.get(body)
                if not candidate_rows:
                    continue
                for target, truth in sorted(ref_rows.items()):
                    # Only score genuinely interpolated instants, not candidate grid points.
                    if target in candidate_rows:
                        continue
                    estimate = interpolate(candidate_rows, target)
                    if estimate is None:
                        continue
                    key = candidate_name.rsplit("-", 1)[-1]
                    results[key][body]["gha"].append(abs(angle_delta(
                        float(estimate["ghaDeg"]), float(truth["ghaDeg"])
                    )) * 60.0)
                    results[key][body]["dec"].append(abs(
                        float(estimate["declinationDeg"]) - float(truth["declinationDeg"])
                    ) * 60.0)
                    if float(truth["distanceAu"]) > 0:
                        results[key][body]["distance"].append(abs(
                            float(estimate["distanceAu"]) - float(truth["distanceAu"])
                        ) / float(truth["distanceAu"]) * 1_000_000.0)
                    if "horizontalParallaxDeg" in truth and "horizontalParallaxDeg" in estimate:
                        results[key][body]["horizontalParallax"].append(abs(
                            float(estimate["horizontalParallaxDeg"]) - float(truth["horizontalParallaxDeg"])
                        ) * 60.0)
                    if "semidiameterDeg" in truth and "semidiameterDeg" in estimate:
                        results[key][body]["semidiameter"].append(abs(
                            float(estimate["semidiameterDeg"]) - float(truth["semidiameterDeg"])
                        ) * 60.0)
                    comparisons[key][body] += 1

    print(f"Reference windows: {len(args.reference)}; target error: {args.target_arcmin:.3f} arcmin")
    print("Errors are absolute interpolation differences against direct Skyfield/DE440s samples.")
    print("Cadence | Body    | P95 GHA (') | Max GHA (') | P95 Dec (') | Max Dec (') | P95 distance (ppm) | Max HP err (') | Max SD err (') | Points")
    print("-" * 112)
    summary = {}
    for cadence in sorted(results, key=lambda value: int(value.removesuffix("m"))):
        summary[cadence] = {}
        for body in sorted(results[cadence]):
            item = results[cadence][body]
            if not item["gha"]:
                continue
            gha_p95 = sorted(item["gha"])[math.ceil(0.95 * len(item["gha"])) - 1]
            dec_p95 = sorted(item["dec"])[math.ceil(0.95 * len(item["dec"])) - 1]
            dist_p95 = sorted(item["distance"])[math.ceil(0.95 * len(item["distance"])) - 1]
            gha_max, dec_max = max(item["gha"]), max(item["dec"])
            passed = gha_max <= args.target_arcmin and dec_max <= args.target_arcmin
            hp_max = max(item["horizontalParallax"]) if item["horizontalParallax"] else None
            sd_max = max(item["semidiameter"]) if item["semidiameter"] else None
            summary[cadence][body] = {
                "p95GhaArcmin": gha_p95, "maxGhaArcmin": gha_max,
                "p95DecArcmin": dec_p95, "maxDecArcmin": dec_max,
                "p95DistancePpm": dist_p95,
                "maxHorizontalParallaxErrorArcmin": hp_max,
                "maxSemidiameterErrorArcmin": sd_max,
                "points": comparisons[cadence][body],
                "passesTarget": passed,
            }
            print(f"{cadence:7s} | {body:7s} | {gha_p95:11.4f} | {gha_max:11.4f} | "
                  f"{dec_p95:11.4f} | {dec_max:11.4f} | {dist_p95:18.3f} | "
                  f"{hp_max if hp_max is not None else '-':>8} | "
                  f"{sd_max if sd_max is not None else '-':>8} | "
                  f"{comparisons[cadence][body]:6d} {'PASS' if passed else 'OVER TARGET'}")
    output = args.output
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps({
        "method": "linear interpolation, shortest-arc GHA; dense 5-minute Skyfield/DE440s reference",
        "targetArcmin": args.target_arcmin,
        "results": summary,
    }, indent=2) + "\n", encoding="utf-8")
    print(f"\nWrote {output}")
    if not summary:
        raise SystemExit("No interpolation comparisons were produced.")


if __name__ == "__main__":
    main()
