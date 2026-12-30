#!/usr/bin/env python3
"""Evaluate Gaia DR3 cross-matches for the 57 Nautical Almanac navigational stars."""
from __future__ import annotations

import argparse
import csv
import io
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

TAP_SYNC = "https://gea.esac.esa.int/tap-server/tap/sync"
GAIA_COLUMNS = """
g.ra, g.dec, g.ref_epoch, g.pmra, g.pmdec, g.parallax,
g.radial_velocity, g.phot_g_mean_mag, g.ruwe, g.astrometric_params_solved,
g.astrometric_excess_noise, g.astrometric_excess_noise_sig,
g.visibility_periods_used, g.duplicated_source
"""


def query_tap(adql: str, timeout: int) -> list[dict]:
    payload = urllib.parse.urlencode({
        "REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "csv",
        "MAXREC": "100000", "QUERY": " ".join(adql.split()),
    }).encode()
    request = urllib.request.Request(
        TAP_SYNC, data=payload,
        headers={"Content-Type": "application/x-www-form-urlencoded", "User-Agent": "AzimutePolaris-GaiaDR3-HIP-Crossmatch/1.0"},
        method="POST",
    )
    last_error = None
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                body = response.read().decode("utf-8-sig")
            if body.lstrip().startswith("<"):
                raise RuntimeError("Gaia TAP returned XML/error instead of CSV: " + body[:1500])
            return list(csv.DictReader(io.StringIO(body)))
        except urllib.error.HTTPError as error:
            last_error = error
            if error.code not in (429, 500, 502, 503, 504) or attempt == 3:
                raise
            time.sleep(2 ** attempt)
        except (urllib.error.URLError, TimeoutError) as error:
            last_error = error
            if attempt == 3:
                raise
            time.sleep(2 ** attempt)
    raise RuntimeError(f"Gaia TAP query failed after retries: {last_error}")


def query_hipparcos_crossmatches(hip_numbers: list[int], timeout: int) -> tuple[list[dict], list[dict]]:
    ids = ",".join(str(int(value)) for value in sorted(set(hip_numbers)))
    best_query = f"""
    SELECT h.original_ext_source_id, h.source_id, h.angular_distance,
           h.number_of_neighbours, h.xm_flag, {GAIA_COLUMNS}
    FROM gaiadr3.hipparcos2_best_neighbour AS h
    JOIN gaiadr3.gaia_source AS g ON g.source_id = h.source_id
    WHERE h.original_ext_source_id IN ({ids})
    """
    neighbourhood_query = f"""
    SELECT n.original_ext_source_id, n.source_id, n.angular_distance,
           n.score, n.xm_flag, {GAIA_COLUMNS}
    FROM gaiadr3.hipparcos2_neighbourhood AS n
    JOIN gaiadr3.gaia_source AS g ON g.source_id = n.source_id
    WHERE n.original_ext_source_id IN ({ids})
    """
    return query_tap(best_query, timeout), query_tap(neighbourhood_query, timeout)


def number(row: dict, key: str):
    value = row.get(key)
    if value in (None, "", "null", "NULL"):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return value


def gaia_candidate(row: dict, distance_key: str, score_key: str | None = None) -> dict:
    return {
        "sourceId": row.get("source_id"),
        "crossmatchAngularDistanceArcsec": number(row, distance_key),
        "crossmatchScore": number(row, score_key) if score_key else None,
        "gaiaDR3": {
            "raDegAtReferenceEpoch": number(row, "ra"),
            "decDegAtReferenceEpoch": number(row, "dec"),
            "referenceEpoch": number(row, "ref_epoch"),
            "pmRaMasPerYear": number(row, "pmra"),
            "pmDecMasPerYear": number(row, "pmdec"),
            "parallaxMas": number(row, "parallax"),
            "radialVelocityKmPerSec": number(row, "radial_velocity"),
            "gMagnitude": number(row, "phot_g_mean_mag"),
            "ruwe": number(row, "ruwe"),
            "astrometricParamsSolved": number(row, "astrometric_params_solved"),
            "astrometricExcessNoiseMas": number(row, "astrometric_excess_noise"),
            "astrometricExcessNoiseSignificance": number(row, "astrometric_excess_noise_sig"),
            "visibilityPeriodsUsed": number(row, "visibility_periods_used"),
            "duplicatedSource": number(row, "duplicated_source"),
        },
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, default=Path("tools/ephemeris-spike/navigational-stars-57-reference.json"))
    parser.add_argument("--output-dir", type=Path, default=Path("artifacts/gaia-dr3-coverage"))
    parser.add_argument("--timeout", type=int, default=180)
    args = parser.parse_args()

    reference = json.loads(args.reference.read_text(encoding="utf-8"))
    stars = reference["stars"]
    if len(stars) != 57 or any("hipNumber" not in star for star in stars):
        raise RuntimeError("Expected exactly 57 Nautical Almanac stars with Hipparcos identifiers.")
    best_rows, neighbourhood_rows = query_hipparcos_crossmatches(
        [star["hipNumber"] for star in stars], args.timeout
    )

    best_by_hip = {int(row["original_ext_source_id"]): row for row in best_rows}
    neighbourhood_by_hip = defaultdict(list)
    for row in neighbourhood_rows:
        neighbourhood_by_hip[int(row["original_ext_source_id"])].append(row)

    results = []
    for star in stars:
        hip = int(star["hipNumber"])
        best = best_by_hip.get(hip)
        neighbours = sorted(
            neighbourhood_by_hip.get(hip, []),
            key=lambda row: (number(row, "score") or 0, -(number(row, "angular_distance") or 0)),
            reverse=True,
        )
        if best is None:
            status = "no-gaia-hipparcos-crossmatch"
        else:
            solution = number(best, "astrometric_params_solved")
            full_astrometry = solution in (31, 95)
            ruwe = number(best, "ruwe")
            if len(neighbours) > 1:
                status = "multiple-gaia-neighbours-review"
            elif not full_astrometry:
                status = "matched-two-parameter-only"
            elif ruwe is not None and ruwe > 1.4:
                status = "matched-astrometric-quality-review"
            else:
                status = "matched-full-astrometry"

        results.append({
            "nauticalAlmanacNumber": star["nauticalAlmanacNumber"],
            "name": star["name"],
            "hipNumber": hip,
            "status": status,
            "best": gaia_candidate(best, "angular_distance") if best else None,
            "bestNeighbourCount": int(number(best, "number_of_neighbours") or 0) if best else 0,
            "bestNeighbourFlag": number(best, "xm_flag") if best else None,
            "neighbourhoodCandidates": [
                gaia_candidate(row, "angular_distance", "score") for row in neighbours
            ],
        })

    summary = {
        "total": len(results),
        "withGaiaHipparcosBestNeighbour": sum(bool(r["best"]) for r in results),
        "fullAstrometry": sum(r["status"] in ("matched-full-astrometry", "matched-astrometric-quality-review", "multiple-gaia-neighbours-review") and r["best"] is not None and r["best"]["gaiaDR3"]["astrometricParamsSolved"] in (31, 95) for r in results),
        "twoParameterOnly": sum(r["status"] == "matched-two-parameter-only" for r in results),
        "multipleNeighbourReview": sum(r["status"] == "multiple-gaia-neighbours-review" for r in results),
        "qualityReview": sum(r["status"] == "matched-astrometric-quality-review" for r in results),
        "noCrossmatch": sum(r["status"] == "no-gaia-hipparcos-crossmatch" for r in results),
    }
    report = {
        "schemaVersion": 2,
        "catalogue": "Gaia DR3",
        "crossmatch": "gaiadr3.hipparcos2_best_neighbour + gaiadr3.hipparcos2_neighbourhood",
        "referenceCatalogue": "Hipparcos identifiers for the exact 57 Nautical Almanac navigational stars",
        "method": "Use Gaia DR3's official Hipparcos-2 cross-match tables rather than a blind positional cone search. This is a source-identification assessment. It does not establish that Gaia astrometry is accurate enough for navigation; per-star solution, multiplicity, RUWE and bright-star treatment still require review.",
        "rights": "ESA Gaia DR3 official documentation describes Gaia data as open and free to use provided credit is given to ESA/Gaia/DPAC. Do not redistribute Hipparcos catalogue measurements; only retain Gaia DR3 astrometric fields and the minimum source identifiers required for traceability. Verify applicable archive terms before bundling.",
        "source": "https://gea.esac.esa.int/archive/documentation/GDR3/Miscellaneous/sec_credit_and_citation_instructions/",
        "hipparcosCrossmatchSource": "https://gea.esac.esa.int/archive/documentation/GDR3/Gaia_archive/chap_datamodel/sec_dm_cross-matches/ssec_dm_hipparcos2_best_neighbour.html",
        "stellariumHipListSource": reference["hipIdSource"],
        "bestRowsRetrieved": len(best_rows),
        "neighbourhoodRowsRetrieved": len(neighbourhood_rows),
        "summary": summary,
        "results": results,
    }

    args.output_dir.mkdir(parents=True, exist_ok=True)
    (args.output_dir / "gaia-dr3-coverage.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    with (args.output_dir / "gaia-dr3-coverage.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["No.", "Navigational star", "HIP", "Status", "Gaia DR3 source_id", "Crossmatch distance (arcsec)", "G mag", "RUWE", "Astrometric solution", "PMRA (mas/yr)", "PMDec (mas/yr)", "Parallax (mas)", "Radial velocity (km/s)", "Best neighbour count", "Neighbourhood candidates"])
        for result in results:
            best = result["best"]
            gaia = best["gaiaDR3"] if best else {}
            writer.writerow([
                result["nauticalAlmanacNumber"], result["name"], result["hipNumber"], result["status"],
                best.get("sourceId", "") if best else "",
                best.get("crossmatchAngularDistanceArcsec", "") if best else "",
                gaia.get("gMagnitude", ""), gaia.get("ruwe", ""), gaia.get("astrometricParamsSolved", ""),
                gaia.get("pmRaMasPerYear", ""), gaia.get("pmDecMasPerYear", ""), gaia.get("parallaxMas", ""),
                gaia.get("radialVelocityKmPerSec", ""), result["bestNeighbourCount"],
                len(result["neighbourhoodCandidates"]),
            ])

    print(f"Gaia DR3 Hipparcos best-neighbour rows: {len(best_rows)}")
    print(f"Gaia DR3 Hipparcos neighbourhood rows: {len(neighbourhood_rows)}")
    print("Coverage summary:", json.dumps(summary, sort_keys=True))
    for result in results:
        best = result["best"]
        gaia = best["gaiaDR3"] if best else {}
        print(f'{result["nauticalAlmanacNumber"]:02d} {result["name"]:<18} HIP {result["hipNumber"]:>6} '
              f'{result["status"]:<42} {best["sourceId"] if best else "-":>19} '
              f'd={best["crossmatchAngularDistanceArcsec"] if best else "-"}" '
              f'G={gaia.get("gMagnitude", "-")} RUWE={gaia.get("ruwe", "-")} '
              f'astrometric_params_solved={gaia.get("astrometricParamsSolved", "-")}')

    print(f"Reports written to {args.output_dir}")


if __name__ == "__main__":
    main()
