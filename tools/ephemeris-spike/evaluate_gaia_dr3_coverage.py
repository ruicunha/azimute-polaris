#!/usr/bin/env python3
"""Cross-match only the 57 Nautical Almanac navigational stars against Gaia DR3."""
from __future__ import annotations

import argparse
import csv
import io
import json
import math
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

TAP_SYNC = "https://gea.esac.esa.int/tap-server/tap/sync"
CONE_RADIUS_DEG = 0.10
SELECT = """
SELECT source_id, ra, dec, ref_epoch, pmra, pmdec, parallax,
       radial_velocity, phot_g_mean_mag, ruwe, astrometric_params_solved,
       astrometric_excess_noise, astrometric_excess_noise_sig,
       visibility_periods_used, duplicated_source
FROM gaiadr3.gaia_source
"""


def angular_separation_arcsec(ra1: float, dec1: float, ra2: float, dec2: float) -> float:
    a1, d1, a2, d2 = map(math.radians, (ra1, dec1, ra2, dec2))
    hav = math.sin((d2 - d1) / 2) ** 2 + math.cos(d1) * math.cos(d2) * math.sin((a2 - a1) / 2) ** 2
    return math.degrees(2 * math.asin(min(1.0, math.sqrt(max(0.0, hav))))) * 3600.0


def value(row: dict, key: str):
    raw = row.get(key)
    if raw in (None, "", "null", "NULL"):
        return None
    try:
        result = float(raw)
        return result if math.isfinite(result) else None
    except (TypeError, ValueError):
        return raw


def position_at_epoch(row: dict, epoch: float = 2000.0) -> tuple[float, float, bool] | None:
    ra, dec = value(row, "ra"), value(row, "dec")
    ref_epoch = value(row, "ref_epoch")
    pmra, pmdec = value(row, "pmra"), value(row, "pmdec")
    if None in (ra, dec, ref_epoch):
        return None
    if pmra is None or pmdec is None:
        # Keep the source as a candidate, but mark it as unpropagated and
        # unsuitable for production astrometry without an independent PM.
        return ra, dec, False
    cos_dec = math.cos(math.radians(dec))
    if abs(cos_dec) < 1e-8:
        return None
    delta_years = epoch - ref_epoch
    ra_epoch = (ra + (pmra / 3_600_000.0) * delta_years / cos_dec) % 360.0
    dec_epoch = dec + (pmdec / 3_600_000.0) * delta_years
    if not -90 <= dec_epoch <= 90:
        return None
    return ra_epoch, dec_epoch, True


def query_gaia(stars: list[dict], timeout: int) -> list[dict]:
    cones = [
        f"1 = CONTAINS(POINT('ICRS', ra, dec), CIRCLE('ICRS', {float(s['raJ2000Deg']):.10f}, {float(s['decJ2000Deg']):.10f}, {CONE_RADIUS_DEG:.3f}))"
        for s in stars
    ]
    adql = " ".join(SELECT.split()) + " WHERE (" + " OR ".join(cones) + ")"
    payload = urllib.parse.urlencode({
        "REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "csv",
        "MAXREC": "100000", "QUERY": adql,
    }).encode()
    request = urllib.request.Request(
        TAP_SYNC, data=payload,
        headers={"Content-Type": "application/x-www-form-urlencoded", "User-Agent": "AzimutePolaris-GaiaDR3-Coverage/1.0"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        body = response.read().decode("utf-8-sig")
    if body.lstrip().startswith("<"):
        raise RuntimeError("Gaia TAP returned XML/error instead of CSV: " + body[:1500])
    rows = list(csv.DictReader(io.StringIO(body)))
    if not rows:
        raise RuntimeError("Gaia DR3 query returned no rows; check TAP response and ADQL.")
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, default=Path("tools/ephemeris-spike/navigational-stars-57-reference.json"))
    parser.add_argument("--output-dir", type=Path, default=Path("artifacts/gaia-dr3-coverage"))
    parser.add_argument("--timeout", type=int, default=180)
    args = parser.parse_args()

    reference = json.loads(args.reference.read_text(encoding="utf-8"))
    stars = reference["stars"]
    rows = query_gaia(stars, args.timeout)
    indexed = []
    for row in rows:
        pos = position_at_epoch(row)
        if pos is not None:
            indexed.append((row, *pos))

    by_star = defaultdict(list)
    for star in stars:
        target_ra, target_dec = float(star["raJ2000Deg"]), float(star["decJ2000Deg"])
        for row, ra2000, dec2000, propagated in indexed:
            distance = angular_separation_arcsec(target_ra, target_dec, ra2000, dec2000)
            if distance <= 60.0:
                by_star[star["nauticalAlmanacNumber"]].append((distance, row, ra2000, dec2000, propagated))

    results = []
    for star in stars:
        candidates = sorted(by_star[star["nauticalAlmanacNumber"]], key=lambda item: item[0])
        best = candidates[0] if candidates else None
        second = candidates[1] if len(candidates) > 1 else None
        if not best:
            status = "not-found-within-60-arcsec"
        else:
            row = best[1]
            astrometric_solution = value(row, "astrometric_params_solved")
            has_full_astrometry = astrometric_solution in (31, 95) and best[4]
            if second and second[0] - best[0] <= 1.0:
                status = "ambiguous-nearby-sources"
            elif not has_full_astrometry:
                status = "source-found-without-full-astrometry"
            elif best[0] < 1.0:
                status = "sub-arcsecond-match"
            elif best[0] < 5.0:
                status = "strong-positional-match"
            elif best[0] < 30.0:
                status = "review-positional-match"
            else:
                status = "weak-positional-match"

        def candidate(item):
            if item is None:
                return None
            distance, row, ra2000, dec2000, propagated = item
            return {
                "separationAtJ2000Arcsec": round(distance, 4),
                "positionPropagatedToJ2000": propagated,
                "sourceId": row.get("source_id"),
                "gaiaDR3": {
                    "raDegAtReferenceEpoch": value(row, "ra"),
                    "decDegAtReferenceEpoch": value(row, "dec"),
                    "referenceEpoch": value(row, "ref_epoch"),
                    "propagatedRaJ2000Deg": round(ra2000, 10),
                    "propagatedDecJ2000Deg": round(dec2000, 10),
                    "pmRaMasPerYear": value(row, "pmra"),
                    "pmDecMasPerYear": value(row, "pmdec"),
                    "parallaxMas": value(row, "parallax"),
                    "radialVelocityKmPerSec": value(row, "radial_velocity"),
                    "gMagnitude": value(row, "phot_g_mean_mag"),
                    "ruwe": value(row, "ruwe"),
                    "astrometricParamsSolved": value(row, "astrometric_params_solved"),
                    "astrometricExcessNoiseMas": value(row, "astrometric_excess_noise"),
                    "astrometricExcessNoiseSignificance": value(row, "astrometric_excess_noise_sig"),
                    "visibilityPeriodsUsed": value(row, "visibility_periods_used"),
                    "duplicatedSource": value(row, "duplicated_source"),
                },
            }

        results.append({
            "nauticalAlmanacNumber": star["nauticalAlmanacNumber"],
            "name": star["name"], "status": status,
            "candidateCountWithin60Arcsec": len(candidates),
            "best": candidate(best),
            "second": candidate(second),
            "additionalCandidates": [candidate(item) for item in candidates[2:5]],
        })

    summary = {
        "total": len(results),
        "withCandidateWithin60Arcsec": sum(bool(r["best"]) for r in results),
        "fullAstrometrySubArcsecond": sum(r["status"] == "sub-arcsecond-match" for r in results),
        "fullAstrometryStrongUnder5Arcsec": sum(r["status"] in ("sub-arcsecond-match", "strong-positional-match") for r in results),
        "review5To30Arcsec": sum(r["status"] == "review-positional-match" for r in results),
        "weak30To60Arcsec": sum(r["status"] == "weak-positional-match" for r in results),
        "withoutFullAstrometry": sum(r["status"] == "source-found-without-full-astrometry" for r in results),
        "ambiguous": sum(r["status"] == "ambiguous-nearby-sources" for r in results),
        "noCandidate": sum(r["status"] == "not-found-within-60-arcsec" for r in results),
    }
    report = {
        "schemaVersion": 1,
        "catalogue": "Gaia DR3 gaiadr3.gaia_source",
        "catalogueEpoch": 2016.0,
        "referenceEpoch": 2000.0,
        "queryRows": len(rows),
        "rowsWithUsablePositions": len(indexed),
        "coneRadiusDeg": CONE_RADIUS_DEG,
        "matchingRadiusArcsec": 60,
        "method": "Query Gaia DR3 within 0.1 degree cones around the 57 J2000 reference positions. Where proper motions exist, propagate Gaia ra/dec from ref_epoch to J2000 with pmra (mu_alpha*cos(dec)) and pmdec; retain unpropagated candidates separately when proper motion is absent. Accept astrometric_params_solved 31 (five-parameter) and 95 (six-parameter) as full astrometric solutions. This is a candidate cross-match, not astrometric validation. Bright-star multiplicity and Gaia bright-end limitations require per-star review.",
        "rights": "ESA Gaia DR3 official documentation describes the data as open and free to use provided credit is given to ESA/Gaia/DPAC. Verify applicable archive terms and attribution before bundling.",
        "source": "https://gea.esac.esa.int/archive/documentation/GDR3/Miscellaneous/sec_credit_and_citation_instructions/",
        "summary": summary,
        "results": results,
    }

    args.output_dir.mkdir(parents=True, exist_ok=True)
    (args.output_dir / "gaia-dr3-coverage.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    with (args.output_dir / "gaia-dr3-coverage.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["No.", "Navigational star", "Status", "Gaia DR3 source_id", "Separation J2000 (arcsec)", "G mag", "RUWE", "Astrometric solution", "PMRA (mas/yr)", "PMDec (mas/yr)", "Parallax (mas)", "Radial velocity (km/s)", "Visibility periods", "Candidates <60 arcsec"])
        for result in results:
            best = result["best"]
            gaia = best["gaiaDR3"] if best else {}
            writer.writerow([
                result["nauticalAlmanacNumber"], result["name"], result["status"],
                best.get("sourceId", "") if best else "",
                best.get("separationAtJ2000Arcsec", "") if best else "",
                gaia.get("gMagnitude", ""), gaia.get("ruwe", ""),
                gaia.get("astrometricParamsSolved", ""), gaia.get("pmRaMasPerYear", ""),
                gaia.get("pmDecMasPerYear", ""), gaia.get("parallaxMas", ""),
                gaia.get("radialVelocityKmPerSec", ""), gaia.get("visibilityPeriodsUsed", ""),
                result["candidateCountWithin60Arcsec"],
            ])

    print(f"Gaia DR3 cone query rows: {len(rows)}; candidate rows with coordinates: {len(indexed)}")
    print("Coverage summary:", json.dumps(summary, sort_keys=True))
    for result in results:
        best = result["best"]
        gaia = best["gaiaDR3"] if best else {}
        print(f'{result["nauticalAlmanacNumber"]:02d} {result["name"]:<18} {result["status"]:<45} '
              f'{str(best["sourceId"]) if best else "-":>19} '
              f'{best["separationAtJ2000Arcsec"] if best else "-"} arcsec '
              f'RUWE={gaia.get("ruwe", "-")}')
    print(f"Reports written to {args.output_dir}")


if __name__ == "__main__":
    main()
