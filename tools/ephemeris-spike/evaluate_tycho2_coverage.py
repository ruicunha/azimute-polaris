#!/usr/bin/env python3
"""Evaluate Tycho-2 coverage of the exact 57 Nautical Almanac navigational stars."""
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
from collections import defaultdict
from pathlib import Path

TAP_SYNC = "https://tapvizier.cds.unistra.fr/TAPVizieR/tap/sync"


def query_tap(adql: str, timeout: int) -> list[dict]:
    payload = urllib.parse.urlencode({
        "REQUEST": "doQuery", "LANG": "ADQL", "FORMAT": "csv",
        "MAXREC": "10000", "QUERY": " ".join(adql.split()),
    }).encode()
    request = urllib.request.Request(
        TAP_SYNC, data=payload,
        headers={"Content-Type": "application/x-www-form-urlencoded", "User-Agent": "AzimutePolaris-Tycho2-Coverage/1.0"},
        method="POST",
    )
    last_error = None
    for attempt in range(4):
        try:
            with urllib.request.urlopen(request, timeout=timeout) as response:
                body = response.read().decode("utf-8-sig")
            if body.lstrip().startswith("<"):
                raise RuntimeError("VizieR TAP returned XML/error instead of CSV: " + body[:1500])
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
    raise RuntimeError(f"VizieR TAP query failed after retries: {last_error}")


def number(row: dict, key: str):
    value = row.get(key)
    if value in (None, "", "null", "NULL"):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return value


def cone_condition(star: dict, ra_column: str, dec_column: str, epoch: float) -> str:
    ra = float(star["raJ2000Deg"])
    dec = float(star["decJ2000Deg"])
    if epoch != 2000.0:
        years = epoch - 2000.0
        cos_dec = max(1e-8, abs(math.cos(math.radians(dec))))
        ra = (ra + float(star["referencePmRaMasYr"]) * years / 3_600_000.0 / cos_dec) % 360.0
        dec = dec + float(star["referencePmDecMasYr"]) * years / 3_600_000.0
    return f"1 = CONTAINS(POINT('ICRS', {ra_column}, {dec_column}), CIRCLE('ICRS', {ra:.10f}, {dec:.10f}, 0.050))"


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, default=Path("tools/ephemeris-spike/navigational-stars-57-reference.json"))
    parser.add_argument("--output-dir", type=Path, default=Path("artifacts/tycho2-coverage"))
    parser.add_argument("--timeout", type=int, default=180)
    args = parser.parse_args()

    reference = json.loads(args.reference.read_text(encoding="utf-8"))
    stars = reference["stars"]
    if len(stars) != 57 or any("hipNumber" not in star for star in stars):
        raise RuntimeError("Expected exactly 57 Nautical Almanac stars with Hipparcos identifiers.")
    hip_set = {int(star["hipNumber"]) for star in stars}
    main_cones = " OR ".join(cone_condition(star, "RAmdeg", "DEmdeg", 2000.0) for star in stars)
    supplement_cones = " OR ".join(cone_condition(star, "RAdeg", "DEdeg", 1991.25) for star in stars)

    main_query = f"""
    SELECT HIP, TYC1, TYC2, TYC3, pflag, RAmdeg, DEmdeg, pmRA, pmDE,
           e_RAmdeg, e_DEmdeg, e_pmRA, e_pmDE, BTmag, VTmag, CCDM, posflg
    FROM "I/259/tyc2"
    WHERE ({main_cones})
    """
    supplement_query = f"""
    SELECT HIP, TYC1, TYC2, TYC3, flag, RAdeg, DEdeg, pmRA, pmDE,
           e_RAdeg, e_DEdeg, e_pmRA, e_pmDE, BTmag, VTmag, CCDM, mflag
    FROM "I/259/suppl_1"
    WHERE ({supplement_cones})
    """
    main_rows = [row for row in query_tap(main_query, args.timeout) if row.get("HIP") and int(row["HIP"]) in hip_set]
    supplement_rows = [row for row in query_tap(supplement_query, args.timeout) if row.get("HIP") and int(row["HIP"]) in hip_set]

    by_hip = defaultdict(list)
    for row in main_rows:
        by_hip[int(row["HIP"])].append(("main", row))
    for row in supplement_rows:
        by_hip[int(row["HIP"])].append(("supplement-1", row))

    results = []
    for star in stars:
        hip = int(star["hipNumber"])
        records = by_hip.get(hip, [])
        candidates = []
        for table, row in records:
            is_main = table == "main"
            ra = number(row, "RAmdeg" if is_main else "RAdeg")
            dec = number(row, "DEmdeg" if is_main else "DEdeg")
            pmra, pmdec = number(row, "pmRA"), number(row, "pmDE")
            position_flag = row.get("pflag") if is_main else row.get("flag")
            treatment_flag = row.get("posflg") if is_main else row.get("mflag")
            candidates.append({
                "table": table,
                "tychoId": f'{row.get("TYC1")}-{row.get("TYC2")}-{row.get("TYC3")}',
                "hipNumber": hip,
                "raJ2000Deg": ra if is_main else None,
                "decJ2000Deg": dec if is_main else None,
                "raEpoch1991_25Deg": ra if not is_main else None,
                "decEpoch1991_25Deg": dec if not is_main else None,
                "pmRaCosDecMasPerYear": pmra,
                "pmDecMasPerYear": pmdec,
                "positionErrorMas": {
                    "raCosDec": number(row, "e_RAmdeg" if is_main else "e_RAdeg"),
                    "dec": number(row, "e_DEmdeg" if is_main else "e_DEdeg"),
                },
                "properMotionErrorMasPerYear": {
                    "raCosDec": number(row, "e_pmRA"),
                    "dec": number(row, "e_pmDE"),
                },
                "meanPositionFlag": position_flag,
                "treatmentFlag": treatment_flag,
                "ccdmComponent": row.get("CCDM"),
                "btMagnitude": number(row, "BTmag"),
                "vtMagnitude": number(row, "VTmag"),
                "hasProperMotion": pmra is not None and pmdec is not None,
                "hasJ2000MeanPosition": is_main and ra is not None and dec is not None and position_flag != "X",
            })

        main_valid = [c for c in candidates if c["table"] == "main" and c["hasJ2000MeanPosition"] and c["hasProperMotion"]]
        main_no_pm = [c for c in candidates if c["table"] == "main" and not c["hasProperMotion"]]
        supplement_pm = [c for c in candidates if c["table"] == "supplement-1" and c["hasProperMotion"]]
        if len(candidates) == 0:
            status = "not-in-tycho2-main-or-supplement-1"
        elif len(candidates) > 1:
            status = "multiple-records-review"
        elif main_valid:
            status = "main-catalogue-full-astrometry"
        elif main_no_pm:
            status = "main-catalogue-without-proper-motion"
        elif supplement_pm:
            status = "supplement-1-astrometry-at-1991.25"
        else:
            status = "catalogue-record-needs-review"

        results.append({
            "nauticalAlmanacNumber": star["nauticalAlmanacNumber"],
            "name": star["name"],
            "hipNumber": hip,
            "status": status,
            "recordCount": len(candidates),
            "records": candidates,
        })

    summary = {
        "total": len(results),
        "withTycho2Record": sum(r["recordCount"] > 0 for r in results),
        "mainWithJ2000PositionAndProperMotion": sum(r["status"] == "main-catalogue-full-astrometry" for r in results),
        "mainWithoutProperMotion": sum(r["status"] == "main-catalogue-without-proper-motion" for r in results),
        "supplement1WithProperMotion": sum(r["status"] == "supplement-1-astrometry-at-1991.25" for r in results),
        "multipleRecordsReview": sum(r["status"] == "multiple-records-review" for r in results),
        "missing": sum(r["status"] == "not-in-tycho2-main-or-supplement-1" for r in results),
    }
    report = {
        "schemaVersion": 1,
        "catalogue": "Tycho-2 (Hog et al. 2000), CDS I/259",
        "mainTable": "I/259/tyc2",
        "supplementTable": "I/259/suppl_1",
        "method": "Spatially indexed VizieR TAP cone queries around the exact 57 J2000 star positions in Tycho-2 main catalogue and propagated J1991.25 positions in supplement-1; results are then filtered by the 57 HIP identifiers. Main-catalogue positions are ICRS J2000.0 with proper motions in mas/year. Supplement-1 positions are at J1991.25 and must be propagated with their listed proper motions. Preserve pflag/posflg/CCDM for multiple-system interpretation.",
        "rights": "Tycho-2 data redistribution with modification under BSD-2-Clause is supported by written permission from lead author Erik Høg (23 September 2015), reproduced in Debian's tycho2 source package copyright file. Use the original author-approved data and include the BSD-2-Clause notice and attribution. CDS's own VizieR access terms are separate; do not treat a CDS-hosted copy as automatically re-licensed.",
        "rightsSources": [
            "https://sources.debian.org/src/tycho2/2-5/debian/copyright",
            "https://www.astro.ku.dk/~erik/Tycho-2/",
        ],
        "catalogueSource": "https://www.astro.ku.dk/~erik/Tycho-2/",
        "referenceSource": reference["hipIdSource"],
        "mainRowsRetrieved": len(main_rows),
        "supplementRowsRetrieved": len(supplement_rows),
        "summary": summary,
        "results": results,
    }

    args.output_dir.mkdir(parents=True, exist_ok=True)
    (args.output_dir / "tycho2-coverage.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    with (args.output_dir / "tycho2-coverage.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["No.", "Navigational star", "HIP", "Status", "TYC", "Catalogue table", "pflag", "posflg/mflag", "RA J2000", "Dec J2000", "PMRA", "PMDec", "e_PMRA", "e_PMDec", "CCDM", "VTmag"])
        for result in results:
            for record in result["records"] or [{}]:
                writer.writerow([
                    result["nauticalAlmanacNumber"], result["name"], result["hipNumber"], result["status"],
                    record.get("tychoId", ""), record.get("table", ""), record.get("meanPositionFlag", ""),
                    record.get("treatmentFlag", ""), record.get("raJ2000Deg", record.get("raEpoch1991_25Deg", "")),
                    record.get("decJ2000Deg", record.get("decEpoch1991_25Deg", "")),
                    record.get("pmRaCosDecMasPerYear", ""), record.get("pmDecMasPerYear", ""),
                    record.get("properMotionErrorMasPerYear", {}).get("raCosDec", ""),
                    record.get("properMotionErrorMasPerYear", {}).get("dec", ""),
                    record.get("ccdmComponent", ""), record.get("vtMagnitude", ""),
                ])

    print(f"Tycho-2 main rows: {len(main_rows)}; supplement-1 rows: {len(supplement_rows)}")
    print("Coverage summary:", json.dumps(summary, sort_keys=True))
    for result in results:
        ids = ", ".join(r["tychoId"] for r in result["records"]) or "-"
        flags = ", ".join(f'{r["meanPositionFlag"] or "normal"}/{r["treatmentFlag"] or "normal"}' for r in result["records"])
        print(f'{result["nauticalAlmanacNumber"]:02d} {result["name"]:<18} HIP {result["hipNumber"]:>6} '
              f'{result["status"]:<43} {ids} {flags}')
    print(f"Reports written to {args.output_dir}")


if __name__ == "__main__":
    main()
