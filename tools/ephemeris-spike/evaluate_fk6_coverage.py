#!/usr/bin/env python3
"""Cross-match the 57 Nautical Almanac navigational stars against GAVO FK6."""
from __future__ import annotations

import argparse
import csv
import io
import json
import math
import sys
import urllib.parse
import urllib.request
from pathlib import Path

TAP_SYNC = "https://dc.g-vo.org/__system__/tap/run/sync"
ADQL = """
SELECT localid, hipno, comname, raj2000, dej2000, epra, epde,
       pmra, pmde, pmraLTP, pmdeLTP, e_raj2000, e_dej2000,
       e_pmra, e_pmde, e_pmraLTP, e_pmdeLTP, pres, v_rad,
       K_ae, K_bin, K_Delta_mu, note, sect
FROM fk6.fk6join
"""


def number(row: dict, key: str) -> float | None:
    value = row.get(key)
    if value in (None, "", "null", "NULL"):
        return None
    try:
        result = float(value)
        return result if math.isfinite(result) else None
    except (TypeError, ValueError):
        return None


def normalize_name(value: str | None) -> str:
    return "".join(ch for ch in (value or "").casefold() if ch.isalnum())


def fk6_j2000_position(row: dict) -> tuple[float, float] | None:
    # raj2000/dej2000 are already the FK6 SI positions at epoch J2000.0.
    # epra/epde are the central epochs of the astrometric solution, not a
    # request to propagate these published J2000 coordinates a second time.
    ra = number(row, "raj2000")
    dec = number(row, "dej2000")
    if ra is None or dec is None or not 0 <= ra < 360 or not -90 <= dec <= 90:
        return None
    return ra, dec


def separation_arcsec(ra1: float, dec1: float, ra2: float, dec2: float) -> float:
    a1, d1, a2, d2 = map(math.radians, (ra1, dec1, ra2, dec2))
    hav = math.sin((d2 - d1) / 2) ** 2 + math.cos(d1) * math.cos(d2) * math.sin((a2 - a1) / 2) ** 2
    return math.degrees(2 * math.asin(min(1.0, math.sqrt(max(0.0, hav))))) * 3600.0


def fetch_fk6(timeout: int) -> list[dict]:
    payload = urllib.parse.urlencode({
        "REQUEST": "doQuery",
        "LANG": "ADQL",
        "FORMAT": "csv",
        "MAXREC": "10000",
        "QUERY": " ".join(ADQL.split()),
    }).encode()
    request = urllib.request.Request(
        TAP_SYNC,
        data=payload,
        headers={"Content-Type": "application/x-www-form-urlencoded", "User-Agent": "AzimutePolaris-FK6-Coverage/1.0"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        body = response.read().decode("utf-8-sig")
    if body.lstrip().startswith("<"):
        raise RuntimeError("GAVO TAP returned XML rather than CSV: " + body[:1000])
    rows = list(csv.DictReader(io.StringIO(body)))
    if len(rows) < 4000:
        raise RuntimeError(f"Expected approximately 4150 FK6 rows; received {len(rows)}. Response may be truncated.")
    return rows


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, default=Path("tools/ephemeris-spike/navigational-stars-57-reference.json"))
    parser.add_argument("--output-dir", type=Path, default=Path("artifacts/fk6-coverage"))
    parser.add_argument("--timeout", type=int, default=120)
    args = parser.parse_args()

    reference = json.loads(args.reference.read_text(encoding="utf-8"))
    fk6_rows = fetch_fk6(args.timeout)
    indexed = []
    for row in fk6_rows:
        position = fk6_j2000_position(row)
        if position is None:
            continue
        indexed.append((row, *position))

    results = []
    for star in reference["stars"]:
        ra, dec = float(star["raJ2000Deg"]), float(star["decJ2000Deg"])
        candidates = []
        seed_name = normalize_name(star["referenceName"])
        for row, fk_ra, fk_dec in indexed:
            distance = separation_arcsec(ra, dec, fk_ra, fk_dec)
            name_match = bool(seed_name and seed_name == normalize_name(row.get("comname")))
            candidates.append((distance, name_match, row, fk_ra, fk_dec))
        candidates.sort(key=lambda item: (item[0], not item[1]))
        best = candidates[0] if candidates else None
        second = candidates[1] if len(candidates) > 1 else None
        max_sep = float(reference["matching"]["maximumSeparationArcsec"])
        matched = best is not None and best[0] <= max_sep
        if not matched:
            status = "not-found-within-60-arcsec"
        elif second and second[0] <= max_sep and second[0] - best[0] <= 1.0:
            status = "ambiguous-nearby-candidates"
        elif not str(best[2].get("localid", "")).isdigit():
            # A coordinate coincidence is not enough when the catalogue's
            # primary identifier is non-standard; retain it for manual review.
            status = "identifier-anomaly-review"
        elif best[0] < 1.0:
            status = "sub-arcsecond-match"
        elif best[0] < 5.0:
            status = "strong-positional-match"
        elif best[0] < 30.0:
            status = "review-positional-match"
        else:
            status = "weak-positional-match"

        def candidate_dict(item):
            if item is None:
                return None
            distance, name_match, row, fk_ra, fk_dec = item
            return {
                "separationArcsec": round(distance, 4),
                "commonNameMatch": name_match,
                "fk6": {
                    "localId": row.get("localid"), "hipNumber": row.get("hipno"),
                    "commonName": row.get("comname"), "part": row.get("sect"),
                    "raJ2000Deg": number(row, "raj2000"),
                    "decJ2000Deg": number(row, "dej2000"),
                    "raEpoch": number(row, "epra"), "decEpoch": number(row, "epde"),
                    "pmRaSiDegPerYear": number(row, "pmra"), "pmDecSiDegPerYear": number(row, "pmde"),
                    "pmRaLtpDegPerYear": number(row, "pmraLTP"), "pmDecLtpDegPerYear": number(row, "pmdeLTP"),
                    "pmRaLtpErrorDegPerYear": number(row, "e_pmraLTP"),
                    "pmDecLtpErrorDegPerYear": number(row, "e_pmdeLTP"),
                    "raErrorDeg": number(row, "e_raj2000"), "decErrorDeg": number(row, "e_dej2000"),
                    "parallaxDeg": number(row, "pres"), "radialVelocityKmPerSec": number(row, "v_rad"),
                    "astrometricQualityFlag": row.get("K_ae"), "binarityFlag": row.get("K_bin"),
                    "properMotionMultiplicityFlag": row.get("K_Delta_mu"), "note": row.get("note"),
                },
            }

        results.append({
            "nauticalAlmanacNumber": star["nauticalAlmanacNumber"],
            "name": star["name"], "status": status, "matched": matched,
            "best": candidate_dict(best), "second": candidate_dict(second),
        })

    args.output_dir.mkdir(parents=True, exist_ok=True)
    report = {
        "schemaVersion": 1,
        "referenceEpoch": 2000.0,
        "fk6RowsRetrieved": len(fk6_rows),
        "fk6RowsWithValidJ2000Position": len(indexed),
        "matchingMethod": "Great-circle positional cross-match at J2000.0 using FK6 raj2000/dej2000 directly; those fields are already coordinates at epoch J2000.0. epra/epde are central epochs of the astrometric solution and must not be used to propagate the published J2000 coordinates again. The PyEphem seed coordinates are used only for identification, not as production astrometry.",
        "maximumAcceptedSeparationArcsec": reference["matching"]["maximumSeparationArcsec"],
        "source": reference["fk6Source"],
        "results": results,
        "summary": {
            "total": len(results),
            "matched": sum(r["matched"] for r in results),
            "unmatched": sum(not r["matched"] for r in results),
            "ambiguous": sum(r["status"] == "ambiguous-nearby-candidates" for r in results),
            "nameMatched": sum(bool(r["best"] and r["best"]["commonNameMatch"]) for r in results),
            "subArcsecond": sum(r["status"] == "sub-arcsecond-match" for r in results),
            "confirmedPositionalMatches": sum(r["matched"] and r["status"] != "identifier-anomaly-review" for r in results),
            "identifierAnomalies": sum(r["status"] == "identifier-anomaly-review" for r in results),
            "strongUnder5Arcsec": sum(r["status"] in ("sub-arcsecond-match", "strong-positional-match") for r in results),
            "review5To30Arcsec": sum(r["status"] == "review-positional-match" for r in results),
            "weak30To60Arcsec": sum(r["status"] == "weak-positional-match" for r in results),
        },
    }
    (args.output_dir / "fk6-coverage.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    with (args.output_dir / "fk6-coverage.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(["No.", "Navigational star", "Status", "FK6 ID", "HIP", "FK6 name", "Separation arcsec", "Name match", "Part", "K_ae", "K_bin", "K_Delta_mu", "LTP PMRA", "LTP PMDec", "Notes"])
        for result in results:
            best = result["best"]
            fk6 = best["fk6"] if best else {}
            writer.writerow([
                result["nauticalAlmanacNumber"], result["name"], result["status"],
                fk6.get("localId", ""), fk6.get("hipNumber", ""), fk6.get("commonName", ""),
                best.get("separationArcsec", "") if best else "",
                best.get("commonNameMatch", False) if best else False,
                fk6.get("part", ""), fk6.get("astrometricQualityFlag", ""),
                fk6.get("binarityFlag", ""), fk6.get("properMotionMultiplicityFlag", ""),
                fk6.get("pmRaLtpDegPerYear", ""), fk6.get("pmDecLtpDegPerYear", ""),
                fk6.get("note", ""),
            ])
    print(f"FK6 rows retrieved: {len(fk6_rows)} ({len(indexed)} with valid J2000 positions)")
    print("Coverage summary:", json.dumps(report["summary"], sort_keys=True))
    for result in results:
        best = result["best"]
        fk6 = best["fk6"] if best else {}
        print(f'{result["nauticalAlmanacNumber"]:02d} {result["name"]:<18} {result["status"]:<32} '
              f'{fk6.get("localId", "-"):>5} HIP {fk6.get("hipNumber", "-"):>7} '
              f'{fk6.get("commonName", "-"):<18} '
              f'{best.get("separationArcsec", "-") if best else "-"} arcsec')
    print(f"Reports written to {args.output_dir}")
    if report["summary"]["matched"] != 57 or report["summary"]["ambiguous"]:
        print("Review required: coverage is incomplete or at least one match is ambiguous.", file=sys.stderr)


if __name__ == "__main__":
    main()
