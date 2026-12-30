#!/usr/bin/env python3
"""Compare selected 2026 Nautical Almanac values with exact-time Skyfield samples."""
from __future__ import annotations

import argparse
import json
from pathlib import Path


def circular_difference_arcmin(value: float, reference: float) -> float:
    return (value - reference + 10_800.0) % 21_600.0 - 10_800.0


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True, help="Generated ephemeris JSON covering 2026-01-01")
    parser.add_argument(
        "--reference",
        type=Path,
        default=Path(__file__).with_name("nautical-almanac-2026-sample.json"),
        help="Selected published 2026 Nautical Almanac reference values",
    )
    args = parser.parse_args()

    payload = json.loads(args.input.read_text(encoding="utf-8"))
    reference = json.loads(args.reference.read_text(encoding="utf-8"))
    if payload.get("manifest", {}).get("timeScaleInput") != "UT1":
        raise SystemExit("Generated dataset must declare UT1 input.")
    generated = {
        (row["timeUt1"], row["body"]): row
        for row in payload["records"]
    }

    tolerance = float(reference["printedResolutionArcmin"]) / 2.0 + 0.001
    print(f"Reference: {reference['title']}")
    print(f"Source: {reference['sourceUrl']}")
    gha_errors: list[float] = []
    dec_errors: list[float] = []
    missing: list[str] = []

    print("UT1 hour | Body    | ΔGHA (arcmin) | ΔDec (arcmin)")
    print("---------|---------|---------------|--------------")
    for expected in reference["records"]:
        key = (expected["timeUt1"], expected["body"])
        actual = generated.get(key)
        if actual is None:
            missing.append(f"{key[0]} {key[1]}")
            continue

        gha = float(actual["ghaDeg"]) * 60.0
        dec = float(actual["declinationDeg"]) * 60.0
        gha_error = circular_difference_arcmin(gha, float(expected["ghaArcmin"]))
        dec_error = dec - float(expected["declinationArcmin"])
        gha_errors.append(abs(gha_error))
        dec_errors.append(abs(dec_error))
        hour = expected["timeUt1"][11:16]
        print(f"{hour:8s} | {expected['body']:7s} | {gha_error:+13.4f} | {dec_error:+12.4f}")

    if missing:
        raise SystemExit("Missing exact generated samples: " + ", ".join(missing))

    print()
    print(f"Compared {len(gha_errors)} body/time pairs.")
    print(f"Maximum |ΔGHA|: {max(gha_errors):.4f} arcmin")
    print(f"Maximum |ΔDec|: {max(dec_errors):.4f} arcmin")
    print(f"Half-unit rounding bound: {tolerance:.3f} arcmin.")

    if max(gha_errors) > tolerance or max(dec_errors) > tolerance:
        raise SystemExit("At least one value differs by more than the published rounding allowance.")
    print(f"PASS: all selected values agree within the {reference['printedResolutionArcmin']}′ table rounding allowance.")
    print(f"Source note: {reference['sourceNotes']}")


if __name__ == "__main__":
    main()
