#!/usr/bin/env python3
"""Compare generated Sun/Moon HP and SD with selected 2026 almanac values."""
from __future__ import annotations

import argparse
import json
from pathlib import Path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, required=True, help="Generated ephemeris JSON")
    parser.add_argument(
        "--reference", type=Path,
        default=Path(__file__).with_name("nautical-almanac-2026-sun-moon-corrections.json"),
    )
    args = parser.parse_args()

    generated = json.loads(args.input.read_text(encoding="utf-8"))
    reference = json.loads(args.reference.read_text(encoding="utf-8"))
    if generated.get("manifest", {}).get("timeScaleInput") != "UT1":
        raise SystemExit("Generated dataset must declare UT1 input.")
    by_key = {(row["timeUt1"], row["body"]): row for row in generated["records"]}
    tolerance = float(reference["printedResolutionArcmin"]) / 2.0 + 0.001
    hp_errors = []

    for expected in reference["lunarHorizontalParallax"]:
        key = (expected["timeUt1"], "Moon")
        actual = by_key.get(key)
        if actual is None:
            raise SystemExit(f"Missing generated Moon sample: {key}")
        error = float(actual["compactAlmanacMeanRadiusHpDeg"]) * 60.0 - float(expected["horizontalParallaxArcmin"])
        hp_errors.append(abs(error))
        print(f'{key[0][11:16]} Moon Compact-Almanac HP: {error:+.4f} arcmin')

    sd_errors = {}
    for body, expected_arcmin in reference["dailySemidiameterArcmin"].items():
        key = ("2026-01-01T00:00:00 UT1", body)
        actual = by_key.get(key)
        if actual is None or "semidiameterDeg" not in actual:
            raise SystemExit(f"Missing generated semidiameter for {body} at {key[0]}")
        error = float(actual["semidiameterDeg"]) * 60.0 - float(expected_arcmin)
        sd_errors[body] = abs(error)
        print(f"{body} SD at 00 UT: {error:+.4f} arcmin")

    print()
    print(f"Maximum |ΔMoon Compact-Almanac HP|: {max(hp_errors):.4f} arcmin")
    for body, error in sd_errors.items():
        print(f"|Δ{body} SD|: {error:.4f} arcmin")
    print(f"Half-unit rounding allowance: {tolerance:.3f} arcmin.")
    if max(hp_errors + list(sd_errors.values())) > tolerance:
        raise SystemExit("At least one HP/SD value exceeds the published rounding allowance.")
    print("PASS: all selected HP/SD values agree within the published table rounding allowance.")
    print("Consistency check only: this reference credits SkyAlmanac/Skyfield and uses a mean-Earth-radius HP convention.")
    print("The operational horizontalParallaxDeg field uses equatorial HP and is not compared with this mean-radius column.")


if __name__ == "__main__":
    main()
