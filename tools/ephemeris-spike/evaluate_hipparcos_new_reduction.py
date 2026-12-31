#!/usr/bin/env python3
"""Audit the 57 Nautical Almanac stars against NASA/HEASARC Hipparcos New Reduction."""
from __future__ import annotations

import argparse
import csv
import io
import json
import math
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
from astropy.io.votable import parse_single_table

TAP_SYNC = "https://heasarc.gsfc.nasa.gov/xamin/vo/tap/sync"
TARGET_EPOCHS = (2026.0, 2035.0, 2050.0)


def query_hipnewcat(hip_numbers: list[int], timeout: int) -> list[dict]:
    ids = ",".join(str(int(value)) for value in sorted(set(hip_numbers)))
    adql = f"SELECT * FROM hipnewcat WHERE HIP_Number IN ({ids})"
    payload = urllib.parse.urlencode({
        "REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "votable",
        "MAXREC": "1000", "QUERY": adql,
    }).encode()
    request = urllib.request.Request(
        TAP_SYNC, data=payload,
        headers={"Content-Type": "application/x-www-form-urlencoded", "User-Agent": "AzimutePolaris-HipparcosNewReduction-Audit/1.0"},
        method="POST",
    )
    last_error = None
    for attempt in range(5):
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                body = response.read()
            table = parse_single_table(io.BytesIO(body)).to_table(use_names_over_ids=True)
            rows = []
            for item in table:
                row = {}
                for column in table.colnames:
                    cell = item[column]
                    row[column.upper()] = None if np.ma.is_masked(cell) else str(cell)
                rows.append(row)
            return rows
        except urllib.error.HTTPError as error:
            last_error = error
            if error.code not in (429, 500, 502, 503, 504) or attempt == 4:
                raise
            time.sleep(2 ** attempt)
        except (urllib.error.URLError, TimeoutError) as error:
            last_error = error
            if attempt == 4:
                raise
            time.sleep(2 ** attempt)
    raise RuntimeError(f"HEASARC TAP failed after retries: {last_error}")


def value(row: dict, key: str):
    raw = row.get(key.upper())
    if raw in (None, "", "null", "NULL"):
        return None
    try:
        result = float(raw)
        return result if math.isfinite(result) else None
    except (TypeError, ValueError):
        return raw


def separation_arcsec(ra1: float, dec1: float, ra2: float, dec2: float) -> float:
    a1, d1, a2, d2 = map(math.radians, (ra1, dec1, ra2, dec2))
    hav = math.sin((d2-d1)/2)**2 + math.cos(d1)*math.cos(d2)*math.sin((a2-a1)/2)**2
    return math.degrees(2*math.asin(min(1.0, math.sqrt(max(0.0, hav))))) * 3600.0


def propagate(ra: float, dec: float, pmra_cosdec: float, pmdec: float,
              from_epoch: float, to_epoch: float) -> tuple[float, float]:
    dt = to_epoch - from_epoch
    cos_dec = math.cos(math.radians(dec))
    if abs(cos_dec) < 1e-10:
        raise ValueError("RA proper-motion propagation is singular at the pole")
    out_ra = (ra + pmra_cosdec * dt / (3_600_000.0 * cos_dec)) % 360.0
    out_dec = dec + pmdec * dt / 3_600_000.0
    if not -90 <= out_dec <= 90:
        raise ValueError("Propagated declination outside physical range")
    return out_ra, out_dec


def audit_row(row: dict, star: dict) -> dict:
    # HEASARC's VOTable gives RA/Dec in degrees at J1991.25.
    # Hipparcos convention uses mu_alpha*cos(dec) for the RA proper motion.
    ra, dec = value(row, "RA"), value(row, "DEC")
    pmra, pmdec = value(row, "PM_RA"), value(row, "PM_DEC")
    pmra_err, pmdec_err = value(row, "PM_RA_ERROR"), value(row, "PM_DEC_ERROR")
    ra_err, dec_err = value(row, "RA_ERROR"), value(row, "DEC_ERROR")
    solution = value(row, "NEW_SOLUTION_TYPE")
    solution = int(solution) if solution is not None else None
    solution_detail = {
        "raw": solution,
        "solutionFamily": solution % 10 if solution is not None else None,
        "peculiarityCode": solution // 10 if solution is not None else None,
    }
    if solution is not None:
        solution_detail["familyDescription"] = {
            0: "no-solution", 1: "stochastic", 3: "variability-induced mover",
            5: "five-parameter", 7: "seven-parameter", 9: "nine-parameter",
        }.get(solution % 10, "unknown")
        peculiarity = solution // 10
        solution_detail["peculiarityFlags"] = [
            label for bit, label in (
                (1, "double-star"), (2, "variable-in-system"),
                (4, "photocentre"), (8, "secondary-component"),
            ) if peculiarity & bit
        ]
    complete_pm = pmra is not None and pmdec is not None
    separation = None
    if ra is not None and dec is not None:
        ref_ra, ref_dec = propagate(
            float(star["raJ2000Deg"]), float(star["decJ2000Deg"]),
            float(star["referencePmRaMasYr"]), float(star["referencePmDecMasYr"]),
            2000.0, 1991.25,
        )
        separation = separation_arcsec(ra, dec, ref_ra, ref_dec)

    positions, uncertainties = {}, {}
    if ra is not None and dec is not None and complete_pm:
        for epoch in TARGET_EPOCHS:
            out_ra, out_dec = propagate(ra, dec, pmra, pmdec, 1991.25, epoch)
            positions[str(int(epoch))] = {"raDeg": round(out_ra, 10), "decDeg": round(out_dec, 10)}
            dt = epoch - 1991.25
            if None not in (ra_err, dec_err, pmra_err, pmdec_err):
                sigma_ra = math.hypot(ra_err, dt * pmra_err)
                sigma_dec = math.hypot(dec_err, dt * pmdec_err)
                uncertainties[str(int(epoch))] = {
                    "raCosDecArcsec": round(sigma_ra / 1000, 4),
                    "decArcsec": round(sigma_dec / 1000, 4),
                    "radialApproximationArcsec": round(math.hypot(sigma_ra, sigma_dec) / 1000, 4),
                }

    result = {
        "hipNumber": int(value(row, "HIP_NUMBER")),
        "name": star["name"],
        "nauticalAlmanacNumber": star["nauticalAlmanacNumber"],
        "source": "NASA/HEASARC HIPNEWCAT (Hipparcos New Reduction, van Leeuwen 2007)",
        "catalogueEpoch": 1991.25,
        "raJ1991_25Deg": ra,
        "decJ1991_25Deg": dec,
        "pmRaCosDecMasYr": pmra,
        "pmDecMasYr": pmdec,
        "raErrorMas": ra_err,
        "decErrorMas": dec_err,
        "pmRaErrorMasYr": pmra_err,
        "pmDecErrorMasYr": pmdec_err,
        "parallaxMas": value(row, "PARALLAX"),
        "parallaxErrorMas": value(row, "PARALLAX_ERROR"),
        "newSolution": solution_detail,
        "oldSolutionType": value(row, "OLD_SOLUTION_TYPE"),
        "numberComponents": value(row, "NUMBER_COMPONENTS"),
        "qualityFit": value(row, "QUALITY_FIT"),
        "rejectPercent": value(row, "REJECT_PERCENT"),
        "cosmicDispersion": value(row, "COSMIC_DISPERSION"),
        "supplementCatalogueFlag": value(row, "SUPPL_CAT_FLAG"),
        "referenceSeparationArcsecAtJ1991_25": round(separation, 4) if separation is not None else None,
        "positionsByEpoch": positions,
        "estimatedOneSigmaByEpochArcsec": uncertainties,
    }
    if ra is None or dec is None or not complete_pm:
        result["assessment"] = "no-complete-astrometric-solution"
    elif solution is None:
        result["assessment"] = "solution-type-missing-review"
    elif solution % 10 == 0:
        result["assessment"] = "no-new-reduction-solution-review"
    elif solution % 10 != 5:
        result["assessment"] = "non-five-parameter-solution-review"
    elif solution // 10 != 0:
        result["assessment"] = "multiple-or-peculiar-solution-review"
    elif value(row, "QUALITY_FIT") is not None and value(row, "QUALITY_FIT") > 3:
        result["assessment"] = "five-parameter-solution-quality-review"
    else:
        result["assessment"] = "single-star-five-parameter-candidate"
    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, default=Path("tools/ephemeris-spike/navigational-stars-57-reference.json"))
    parser.add_argument("--output-dir", type=Path, default=Path("artifacts/hipparcos-new-reduction"))
    parser.add_argument("--timeout", type=int, default=120)
    args = parser.parse_args()

    reference = json.loads(args.reference.read_text(encoding="utf-8"))
    stars = reference["stars"]
    if len(stars) != 57 or any("hipNumber" not in star for star in stars):
        raise RuntimeError("Expected exactly 57 Nautical Almanac stars with HIP identifiers.")
    rows = query_hipnewcat([int(star["hipNumber"]) for star in stars], args.timeout)
    by_hip = {}
    for row in rows:
        hip = int(float(row["HIP_NUMBER"]))
        if hip in by_hip:
            raise RuntimeError(f"Duplicate HIPNEWCAT row for HIP {hip}")
        by_hip[hip] = row

    results = []
    for star in stars:
        hip = int(star["hipNumber"])
        raw = by_hip.get(hip)
        results.append(audit_row(raw, star) if raw else {
            "hipNumber": hip, "name": star["name"],
            "nauticalAlmanacNumber": star["nauticalAlmanacNumber"],
            "assessment": "not-found-in-hipnewcat",
        })

    summary = {
        "total": len(results),
        "withHipparcosNewReductionRecord": sum("source" in r for r in results),
        "singleStarFiveParameterCandidates": sum(r.get("assessment") == "single-star-five-parameter-candidate" for r in results),
        "multipleOrNonFiveParameterReview": sum(r.get("assessment") in ("multiple-or-peculiar-solution-review", "non-five-parameter-solution-review", "no-new-reduction-solution-review") for r in results),
        "qualityReview": sum(r.get("assessment") == "five-parameter-solution-quality-review" for r in results),
        "withoutCompleteSolution": sum(r.get("assessment") in ("no-complete-astrometric-solution", "not-found-in-hipnewcat") for r in results),
    }
    report = {
        "schemaVersion": 1,
        "catalogue": "Hipparcos, the New Reduction (van Leeuwen 2007), as exposed by NASA/HEASARC HIPNEWCAT",
        "table": "hipnewcat",
        "queryEndpoint": TAP_SYNC,
        "queryRows": len(rows),
        "method": "Exact HIP identifier lookup for the 57 navigational stars. HEASARC's VOTable reports RA/Dec in degrees at J1991.25, proper motions and errors in mas/yr, and solution type encoding (10*d+s). Hipparcos convention uses mu_alpha*cos(dec) for the RA component. This is a catalogue cross-identification and quality assessment, not an independent navigation-accuracy validation.",
        "rights": "NASA Open Data metadata for the HEASARC HIPNEWCAT dataset points to the US Government Works licence; HEASARC says its materials are freely available. The underlying astrometry originates in the ESA Hipparcos mission and was reduced by van Leeuwen. Confirm with HEASARC/ESA that the public-domain statement covers redistribution of the underlying catalogue records before bundling in a commercial product.",
        "rightsSources": [
            "https://data.nasa.gov/dataset/hipparcos-new-astrometric-catalog",
            "https://heasarc.gsfc.nasa.gov/docs/heasarc/data_policy.html",
        ],
        "catalogueDocumentation": "https://heasarc.gsfc.nasa.gov/W3Browse/star-catalog/hipnewcat.html",
        "targetEpochs": list(TARGET_EPOCHS),
        "summary": summary,
        "results": results,
    }

    args.output_dir.mkdir(parents=True, exist_ok=True)
    (args.output_dir / "hipparcos-new-reduction-57.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    with (args.output_dir / "hipparcos-new-reduction-57.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["NA no.", "Star", "HIP", "Assessment", "Solution type", "RA J1991.25", "Dec J1991.25",
                         "PMRA*cosDec mas/yr", "PMDec mas/yr", "RA error mas", "Dec error mas",
                         "PMRA error mas/yr", "PMDec error mas/yr", "Quality fit", "Reject %", "Components",
                         "Seed separation arcsec", "2026 RA", "2026 Dec", "2026 sigma radial arcsec",
                         "2035 RA", "2035 Dec", "2035 sigma radial arcsec",
                         "2050 RA", "2050 Dec", "2050 sigma radial arcsec"])
        for r in results:
            pos, sig = r.get("positionsByEpoch", {}), r.get("estimatedOneSigmaByEpochArcsec", {})
            writer.writerow([
                r["nauticalAlmanacNumber"], r["name"], r["hipNumber"], r["assessment"],
                r.get("newSolution", {}).get("raw"), r.get("raJ1991_25Deg"), r.get("decJ1991_25Deg"),
                r.get("pmRaCosDecMasYr"), r.get("pmDecMasYr"), r.get("raErrorMas"), r.get("decErrorMas"),
                r.get("pmRaErrorMasYr"), r.get("pmDecErrorMasYr"), r.get("qualityFit"), r.get("rejectPercent"),
                r.get("numberComponents"), r.get("referenceSeparationArcsecAtJ1991_25"),
                pos.get("2026", {}).get("raDeg"), pos.get("2026", {}).get("decDeg"), sig.get("2026", {}).get("radialApproximationArcsec"),
                pos.get("2035", {}).get("raDeg"), pos.get("2035", {}).get("decDeg"), sig.get("2035", {}).get("radialApproximationArcsec"),
                pos.get("2050", {}).get("raDeg"), pos.get("2050", {}).get("decDeg"), sig.get("2050", {}).get("radialApproximationArcsec"),
            ])

    print(f"HIPNEWCAT rows returned: {len(rows)}")
    print("Coverage summary:", json.dumps(summary, sort_keys=True))
    for r in results:
        print(f'{r["nauticalAlmanacNumber"]:02d} {r["name"]:<18} HIP {r["hipNumber"]:>6} '
              f'{r["assessment"]:<42} solution={r.get("newSolution", {}).get("raw", "-")} '
              f'quality={r.get("qualityFit", "-")} seed-separation={r.get("referenceSeparationArcsecAtJ1991_25", "-")}')
    print(f"Reports written to {args.output_dir}")


if __name__ == "__main__":
    main()
