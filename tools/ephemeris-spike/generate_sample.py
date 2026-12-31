#!/usr/bin/env python3
"""Generate a small UT1-keyed ephemeris sample for the Azimute Polaris spike.

This is a build-time research tool. It is not imported by the browser app.
The first spike intentionally covers solar-system bodies only; navigational-star
catalogue selection and licensing are a separate work item.
"""
from __future__ import annotations

import argparse
import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from skyfield.api import Loader

EPHEMERIS_FILENAME = "de440s.bsp"
EARTH_MEAN_RADIUS_KM = 6371.0
EARTH_EQUATORIAL_RADIUS_KM = 6378.137
SUN_MEAN_RADIUS_KM = 695700.0
MOON_MEAN_RADIUS_KM = 1737.4


def angular_radius_degrees(radius_km: float, distance_km: float) -> float:
    """Geocentric angular radius from physical radius and centre distance."""
    if radius_km <= 0 or distance_km <= radius_km:
        raise ValueError("Body radius and geocentric distance must be physically valid.")
    from math import atan, degrees
    return degrees(atan(radius_km / distance_km))


def horizontal_parallax_degrees(distance_km: float) -> float:
    """Equatorial horizontal parallax: sin(HP) = equatorial Earth radius / distance."""
    from math import asin, degrees
    if distance_km <= EARTH_EQUATORIAL_RADIUS_KM:
        raise ValueError("Geocentric distance must exceed Earth's equatorial radius.")
    return degrees(asin(EARTH_EQUATORIAL_RADIUS_KM / distance_km))


def compact_almanac_mean_radius_hp_degrees(distance_km: float) -> float:
    """Reproduce the 2026 Compact Almanac's SkyAlmanac mean-radius HP column."""
    if distance_km <= EARTH_MEAN_RADIUS_KM:
        raise ValueError("Geocentric distance must exceed Earth's mean radius.")
    return angular_radius_degrees(EARTH_MEAN_RADIUS_KM, distance_km)
BODIES = (
    ("Sun", "sun", "sun"),
    ("Moon", "moon", "moon"),
    ("Mercury", "planet", "mercury"),
    ("Venus", "planet", "venus"),
    ("Mars", "planet", "mars barycenter"),
    ("Jupiter", "planet", "jupiter barycenter"),
    ("Saturn", "planet", "saturn barycenter"),
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", default="2026-01-01", help="First UT1 date (YYYY-MM-DD).")
    parser.add_argument("--days", type=int, default=1, help="Number of days to generate.")
    parser.add_argument("--step-minutes", type=int, default=60, help="Sampling interval in minutes.")
    parser.add_argument("--bodies", nargs="+", choices=[item[0] for item in BODIES],
                        help="Optional body subset; defaults to all seven solar-system bodies.")
    parser.add_argument("--output", type=Path, default=Path("ephemeris-sample.json"))
    parser.add_argument("--cache-dir", type=Path, default=Path(".cache/skyfield"))
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    start = date.fromisoformat(args.start)
    if args.days < 1 or args.days > 31:
        raise SystemExit("--days must be between 1 and 31 for the feasibility sample.")
    if args.step_minutes < 1 or 1440 % args.step_minutes != 0:
        raise SystemExit("--step-minutes must be a positive divisor of 1440.")

    args.cache_dir.mkdir(parents=True, exist_ok=True)
    loader = Loader(str(args.cache_dir))
    # Built-in Delta-T data avoids a runtime download of IERS/USNO time files.
    # The model's predicted Delta-T is recorded per sample and must be assessed
    # for the future date range before this data is considered operational.
    timescale = loader.timescale(builtin=True)
    ephemeris = loader(EPHEMERIS_FILENAME)
    earth = ephemeris["earth"]

    selected_bodies = BODIES if args.bodies is None else tuple(
        item for item in BODIES if item[0] in set(args.bodies)
    )
    if not selected_bodies:
        raise SystemExit("At least one body must be selected.")
    records: list[dict[str, Any]] = []
    samples_per_day = 1440 // args.step_minutes
    total_samples = args.days * samples_per_day
    for sample_index in range(total_samples + 1):
        total_minutes = sample_index * args.step_minutes
        sample_day = start + timedelta(days=total_minutes // 1440)
        minute_of_day = total_minutes % 1440
        hour, minute = divmod(minute_of_day, 60)
        second = 0

        # Construct the instant from UT1, not UTC. Skyfield derives TT from
        # its Delta-T model; this is deliberately exposed in the output.
        instant = timescale.ut1(
            sample_day.year, sample_day.month, sample_day.day,
            hour, minute, second,
        )
        gha_aries = float(instant.gast) * 15.0
        time_label = (
            f"{sample_day.isoformat()}T{hour:02d}:{minute:02d}:{second:02d} UT1"
        )

        for display_name, kind, target_name in selected_bodies:
            apparent = earth.at(instant).observe(ephemeris[target_name]).apparent()
            right_ascension, declination, distance = apparent.radec(epoch="date")
            gha = (gha_aries - float(right_ascension.hours) * 15.0) % 360.0
            distance_km = float(distance.km)
            record = {
                "timeUt1": time_label,
                "body": display_name,
                "kind": kind,
                "ghaDeg": round(gha, 9),
                "declinationDeg": round(float(declination.degrees), 9),
                "distanceAu": round(float(distance.au), 12),
                "distanceKm": round(distance_km, 3),
                "horizontalParallaxDeg": round(horizontal_parallax_degrees(distance_km), 9),
                "compactAlmanacMeanRadiusHpDeg": round(compact_almanac_mean_radius_hp_degrees(distance_km), 9),
                "deltaTSeconds": round(float(instant.delta_t), 6),
            }
            if display_name == "Sun":
                record["semidiameterDeg"] = round(
                    angular_radius_degrees(SUN_MEAN_RADIUS_KM, distance_km), 9
                )
            elif display_name == "Moon":
                record["semidiameterDeg"] = round(
                    angular_radius_degrees(MOON_MEAN_RADIUS_KM, distance_km), 9
                )
            records.append(record)

    payload = {
        "schemaVersion": 1,
        "manifest": {
            "generatedAtUtc": datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
            "source": "JPL DE440s via Skyfield",
            "skyfieldVersion": "1.53",
            "ephemerisFile": EPHEMERIS_FILENAME,
            "timeScaleInput": "UT1",
            "terrestrialTimeConversion": "Skyfield built-in Delta-T model; deltaTSeconds recorded per sample",
            "coordinateConvention": "GHA clockwise/westward from Greenwich in degrees [0,360); declination north-positive in degrees",
            "reference": "Geocentric apparent equatorial position transformed to GHA using Greenwich apparent sidereal time",
            "derivedQuantities": {
                "horizontalParallax": "asin(WGS-84 equatorial Earth radius / geocentric distance), equatorial horizontal parallax",
                "compactAlmanacMeanRadiusHp": "atan(volumetric mean Earth radius / geocentric distance), solely to reproduce the 2026 Compact Almanac SkyAlmanac column",
                "semidiameter": "atan(mean physical body radius / apparent geocentric distance), supplied for Sun and Moon",
                "earthMeanRadiusKm": EARTH_MEAN_RADIUS_KM,
                "earthEquatorialRadiusKm": EARTH_EQUATORIAL_RADIUS_KM,
                "sunMeanRadiusKm": SUN_MEAN_RADIUS_KM,
                "moonMeanRadiusKm": MOON_MEAN_RADIUS_KM,
            },
            "coverageStartUt1": records[0]["timeUt1"],
            "coverageEndUt1": records[-1]["timeUt1"],
            "stepMinutes": args.step_minutes,
            "bodies": [name for name, _, _ in selected_bodies],
            "limitations": [
                "Feasibility sample only; not an operational navigation dataset.",
                "Navigational stars are not included in this first sample.",
                "Hc, Zn and observer-dependent altitude corrections are not generated here.",
                "Future Delta-T is modelled, not an observed UT1-UTC correction.",
                "Planetary targets use DE440s planetary-system barycentres where required by the kernel.",
            ],
        },
        "records": records,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Wrote {len(records)} records to {args.output} ({args.output.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
