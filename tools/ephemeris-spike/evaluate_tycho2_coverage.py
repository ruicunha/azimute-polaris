#!/usr/bin/env python3
"""Download the official ESO Tycho-2 files and audit only the 57 Nautical Almanac stars.

The full catalogue is processed locally in the GitHub Actions runner. Only the
57 matching records and their provenance are written to the workflow artifact.
No bulk catalogue data are committed to the repository.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import time
import urllib.error
import urllib.request
from pathlib import Path

BASE_URL = "https://archive.eso.org/ASTROM/TYC-2/data"
FILES = {
    "catalog.dat": {"records": 2_539_913, "record_length": 206},
    "suppl_1.dat": {"records": 17_588, "record_length": 122},
    "suppl_2.dat": {"records": 1_146, "record_length": 122},
}
TARGET_EPOCHS = (2026.0, 2035.0, 2050.0)


def download_file(name: str, destination: Path, timeout: int) -> dict:
    url = f"{BASE_URL}/{name}"
    temporary = destination.with_suffix(destination.suffix + ".part")
    last_error = None
    for attempt in range(5):
        try:
            request = urllib.request.Request(
                url,
                headers={"User-Agent": "AzimutePolaris-Tycho2-Audit/1.0", "Accept": "application/octet-stream"},
            )
            digest = hashlib.sha256()
            size = 0
            with urllib.request.urlopen(request, timeout=timeout) as response, temporary.open("wb") as output:
                status = getattr(response, "status", 200)
                if status != 200:
                    raise RuntimeError(f"{name}: unexpected HTTP status {status}")
                while True:
                    chunk = response.read(1024 * 1024)
                    if not chunk:
                        break
                    output.write(chunk)
                    digest.update(chunk)
                    size += len(chunk)
            temporary.replace(destination)
            return {"url": url, "bytes": size, "sha256": digest.hexdigest()}
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError) as error:
            last_error = error
            temporary.unlink(missing_ok=True)
            if attempt == 4:
                break
            time.sleep(2 ** attempt)
    raise RuntimeError(f"Could not download {url} after 5 attempts: {last_error}")


def number(raw: str):
    value = raw.strip()
    if not value:
        return None
    try:
        result = float(value)
        return result if math.isfinite(result) else None
    except ValueError:
        return value


def integer(raw: str):
    value = raw.strip()
    if not value:
        return None
    try:
        return int(value)
    except ValueError:
        return None


def angular_separation_arcsec(ra1: float, dec1: float, ra2: float, dec2: float) -> float:
    a1, d1, a2, d2 = map(math.radians, (ra1, dec1, ra2, dec2))
    hav = math.sin((d2 - d1) / 2) ** 2 + math.cos(d1) * math.cos(d2) * math.sin((a2 - a1) / 2) ** 2
    return math.degrees(2 * math.asin(min(1.0, math.sqrt(max(0.0, hav))))) * 3600.0


def propagate(ra_deg: float, dec_deg: float, pm_ra_cosdec: float, pm_dec: float,
              from_epoch: float, to_epoch: float) -> tuple[float, float]:
    dt = to_epoch - from_epoch
    cos_dec = math.cos(math.radians(dec_deg))
    if abs(cos_dec) < 1e-10:
        raise ValueError("RA proper-motion propagation is singular at the pole")
    ra = (ra_deg + pm_ra_cosdec * dt / (3_600_000.0 * cos_dec)) % 360.0
    dec = dec_deg + pm_dec * dt / 3_600_000.0
    if not -90.0 <= dec <= 90.0:
        raise ValueError("Propagated declination outside physical range")
    return ra, dec


def parse_main(line: str) -> dict:
    if len(line) < 206:
        raise ValueError(f"Tycho-2 main record too short ({len(line)} < 206)")
    return {
        "catalogue": "Tycho-2 main",
        "tyc": f"{line[0:4].strip()}-{line[5:10].strip()}-{line[11:12].strip()}",
        "pflag": line[13:14].strip() or " ",
        "raJ2000": number(line[15:27]),
        "decJ2000": number(line[28:40]),
        "pmRaCosDec": number(line[41:48]),
        "pmDec": number(line[49:56]),
        "positionErrorRaMas": number(line[57:60]),
        "positionErrorDecMas": number(line[61:64]),
        "properMotionErrorRaMasYr": number(line[65:69]),
        "properMotionErrorDecMasYr": number(line[70:74]),
        "meanEpochRa": number(line[75:82]),
        "meanEpochDec": number(line[83:90]),
        "numberOfPositions": integer(line[91:93]),
        "goodnessMeanRa": number(line[94:97]),
        "goodnessMeanDec": number(line[98:101]),
        "goodnessPmRa": number(line[102:105]),
        "goodnessPmDec": number(line[106:109]),
        "btMagnitude": number(line[110:116]),
        "vtMagnitude": number(line[123:129]),
        "proximityIndicator": integer(line[136:139]),
        "tycho1Flag": line[140:141].strip(),
        "hip": integer(line[142:148]),
        "ccdm": line[148:151].strip(),
        "observedRa": number(line[152:164]),
        "observedDec": number(line[165:177]),
        "observedEpochRa": (1990.0 + number(line[178:182])) if number(line[178:182]) is not None else None,
        "observedEpochDec": (1990.0 + number(line[183:187])) if number(line[183:187]) is not None else None,
        "observedPositionErrorRaMas": number(line[188:193]),
        "observedPositionErrorDecMas": number(line[194:199]),
        "positionTreatmentFlag": line[200:201].strip(),
        "raDecCorrelation": number(line[202:206]),
    }


def parse_supplement(line: str, catalogue: str) -> dict:
    if len(line) < 122:
        raise ValueError(f"{catalogue} record too short ({len(line)} < 122)")
    return {
        "catalogue": catalogue,
        "tyc": f"{line[0:4].strip()}-{line[5:10].strip()}-{line[11:12].strip()}",
        "supplementFlag": line[13:14].strip(),
        "raAt1991_25": number(line[15:27]),
        "decAt1991_25": number(line[28:40]),
        "pmRaCosDec": number(line[41:48]),
        "pmDec": number(line[49:56]),
        "positionErrorRaMas": number(line[57:62]),
        "positionErrorDecMas": number(line[63:68]),
        "properMotionErrorRaMasYr": number(line[69:74]),
        "properMotionErrorDecMasYr": number(line[75:80]),
        "magnitudeFlag": line[81:82].strip(),
        "btMagnitude": number(line[83:89]),
        "vtOrHpMagnitude": number(line[96:102]),
        "proximityIndicator": integer(line[109:112]),
        "tycho1Flag": line[113:114].strip(),
        "hip": integer(line[115:121]),
        "ccdm": line[121:122].strip(),
    }


def scan_catalogue(path: Path, catalogue: str, wanted: set[int], record_count: int) -> tuple[dict[int, list[dict]], int]:
    found: dict[int, list[dict]] = {hip: [] for hip in wanted}
    count = 0
    parser = parse_main if catalogue == "Tycho-2 main" else lambda line: parse_supplement(line, catalogue)
    with path.open("r", encoding="ascii", errors="strict", newline="") as handle:
        for raw in handle:
            line = raw.rstrip("\r\n")
            if not line:
                continue
            count += 1
            if len(line) < FILES[path.name]["record_length"]:
                raise ValueError(f"{path.name} record {count} has {len(line)} chars")
            # HIP is a fixed-width field. Avoid parsing 2.5 million unrelated rows.
            hip_slice = line[142:148] if catalogue == "Tycho-2 main" else line[115:121]
            hip = integer(hip_slice)
            if hip in wanted:
                found[hip].append(parser(line))
    if count != record_count:
        raise ValueError(f"{path.name}: expected {record_count:,} records, found {count:,}")
    return found, count


def candidate_audit(record: dict, star: dict) -> dict:
    result = dict(record)
    reference_ra = float(star["raJ2000Deg"])
    reference_dec = float(star["decJ2000Deg"])
    reference_pmra = float(star["referencePmRaMasYr"])
    reference_pmdec = float(star["referencePmDecMasYr"])

    if record["catalogue"] == "Tycho-2 main":
        ra, dec, epoch = record["raJ2000"], record["decJ2000"], 2000.0
    else:
        ra, dec, epoch = record["raAt1991_25"], record["decAt1991_25"], 1991.25

    ref_ra, ref_dec = propagate(reference_ra, reference_dec, reference_pmra, reference_pmdec, 2000.0, epoch)
    result["referenceSeparationArcsecAtCatalogueEpoch"] = (
        round(angular_separation_arcsec(ra, dec, ref_ra, ref_dec), 4)
        if ra is not None and dec is not None else None
    )

    pmra, pmdec = record["pmRaCosDec"], record["pmDec"]
    has_pm = pmra is not None and pmdec is not None
    result["hasBothProperMotionComponents"] = has_pm
    result["positionsByEpoch"] = {}
    result["estimatedOneSigmaByEpochArcsec"] = {}

    if ra is not None and dec is not None and has_pm:
        for target_epoch in TARGET_EPOCHS:
            target_ra, target_dec = propagate(ra, dec, pmra, pmdec, epoch, target_epoch)
            result["positionsByEpoch"][str(int(target_epoch))] = {
                "raDeg": round(target_ra, 10),
                "decDeg": round(target_dec, 10),
            }
            dt = target_epoch - epoch
            err_ra = record["positionErrorRaMas"]
            err_dec = record["positionErrorDecMas"]
            err_pmra = record["properMotionErrorRaMasYr"]
            err_pmdec = record["properMotionErrorDecMasYr"]
            if None not in (err_ra, err_dec, err_pmra, err_pmdec):
                sigma_ra = math.sqrt(err_ra ** 2 + (dt * err_pmra) ** 2)
                sigma_dec = math.sqrt(err_dec ** 2 + (dt * err_pmdec) ** 2)
                result["estimatedOneSigmaByEpochArcsec"][str(int(target_epoch))] = {
                    "raCosDec": round(sigma_ra / 1000.0, 4),
                    "dec": round(sigma_dec / 1000.0, 4),
                    "radialApproximation": round(math.hypot(sigma_ra, sigma_dec) / 1000.0, 4),
                }
    elif ra is not None and dec is not None:
        result["positionAtCatalogueEpoch"] = {"epoch": epoch, "raDeg": ra, "decDeg": dec}

    if record["catalogue"] == "Tycho-2 main":
        if record["pflag"] == "X" or ra is None or dec is None or not has_pm:
            result["assessment"] = "main-entry-without-complete-mean-astrometry"
        elif record["pflag"] == "P" or record["positionTreatmentFlag"] in ("D", "P"):
            result["assessment"] = "main-entry-multiple-or-photocentre-review"
        else:
            result["assessment"] = "main-entry-full-astrometry-candidate"
    elif record["catalogue"] == "Tycho-2 supplement-1":
        if record["supplementFlag"] == "H" and has_pm:
            result["assessment"] = "supplement-1-hipparcos-position-and-proper-motion-review"
        else:
            result["assessment"] = "supplement-1-without-proper-motion"
    else:
        result["assessment"] = "supplement-2-excluded-from-production-review-only"

    return result


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reference", type=Path, default=Path("tools/ephemeris-spike/navigational-stars-57-reference.json"))
    parser.add_argument("--download-dir", type=Path, default=Path("/tmp/tycho2-source"))
    parser.add_argument("--output-dir", type=Path, default=Path("artifacts/tycho2-coverage"))
    parser.add_argument("--timeout", type=int, default=180)
    args = parser.parse_args()

    reference = json.loads(args.reference.read_text(encoding="utf-8"))
    stars = reference["stars"]
    if len(stars) != 57 or any("hipNumber" not in star for star in stars):
        raise RuntimeError("Expected exactly 57 Nautical Almanac stars with Hipparcos identifiers.")
    hips = [int(star["hipNumber"]) for star in stars]
    if len(set(hips)) != 57:
        raise RuntimeError("The 57-star reference fixture contains duplicate HIP identifiers.")

    args.download_dir.mkdir(parents=True, exist_ok=True)
    download_manifest = {}
    catalogue_files = {}
    for name in FILES:
        path = args.download_dir / name
        download_manifest[name] = download_file(name, path, args.timeout)
        catalogue_files[name] = path

    wanted = set(hips)
    main_rows, main_count = scan_catalogue(catalogue_files["catalog.dat"], "Tycho-2 main", wanted, FILES["catalog.dat"]["records"])
    supplement1_rows, supplement1_count = scan_catalogue(catalogue_files["suppl_1.dat"], "Tycho-2 supplement-1", wanted, FILES["suppl_1.dat"]["records"])
    supplement2_rows, supplement2_count = scan_catalogue(catalogue_files["suppl_2.dat"], "Tycho-2 supplement-2", wanted, FILES["suppl_2.dat"]["records"])

    results = []
    for star in stars:
        hip = int(star["hipNumber"])
        records = (
            [candidate_audit(row, star) for row in main_rows[hip]]
            + [candidate_audit(row, star) for row in supplement1_rows[hip]]
            + [candidate_audit(row, star) for row in supplement2_rows[hip]]
        )
        main_candidates = [r for r in records if r["catalogue"] == "Tycho-2 main"]
        supplement_candidates = [r for r in records if r["catalogue"] == "Tycho-2 supplement-1"]
        production_candidates = [r for r in main_candidates if r["assessment"] == "main-entry-full-astrometry-candidate"]
        if len(production_candidates) == 1:
            overall = "main-catalogue-candidate"
        elif len(production_candidates) > 1:
            overall = "multiple-main-entries-review"
        elif not main_candidates and any(r["assessment"] == "supplement-1-hipparcos-position-and-proper-motion-review" for r in supplement_candidates):
            overall = "supplement-1-candidate-review"
        elif main_candidates or supplement_candidates:
            overall = "record-found-but-astrometric-review-required"
        else:
            overall = "no-usable-tycho2-record"

        results.append({
            "nauticalAlmanacNumber": star["nauticalAlmanacNumber"],
            "name": star["name"],
            "hipNumber": hip,
            "overallAssessment": overall,
            "mainRecordCount": len(main_candidates),
            "supplement1RecordCount": len(supplement_candidates),
            "supplement2RecordCount": len([r for r in records if r["catalogue"] == "Tycho-2 supplement-2"]),
            "records": records,
        })

    summary = {
        "totalNavigationalStars": len(results),
        "withMainCatalogueRecord": sum(r["mainRecordCount"] > 0 for r in results),
        "withExactlyOneMainFullAstrometryCandidate": sum(r["overallAssessment"] == "main-catalogue-candidate" for r in results),
        "withSupplement1CandidateReview": sum(r["overallAssessment"] == "supplement-1-candidate-review" for r in results),
        "requiringAstrometricReview": sum(r["overallAssessment"] == "record-found-but-astrometric-review-required" for r in results),
        "multipleMainEntriesReview": sum(r["overallAssessment"] == "multiple-main-entries-review" for r in results),
        "withoutMainOrSupplement1Record": sum(r["overallAssessment"] == "no-usable-tycho2-record" for r in results),
    }
    report = {
        "schemaVersion": 1,
        "catalogue": "Tycho-2",
        "officialSource": "ESO Tycho-2 archive",
        "sourceUrls": {name: f"{BASE_URL}/{name}" for name in FILES},
        "sourceFiles": download_manifest,
        "expectedRecordCounts": {name: meta["records"] for name, meta in FILES.items()},
        "actualRecordCounts": {
            "catalog.dat": main_count,
            "suppl_1.dat": supplement1_count,
            "suppl_2.dat": supplement2_count,
        },
        "method": "Download official ESO Tycho-2 files; validate complete record counts; scan the HIP fixed-width field in all three files; audit all matches. Main-catalogue mean positions are J2000.0. Supplement positions are J1991.25 and are propagated only when both proper-motion components exist. Supplement-2 is review-only and is never accepted as a production source.",
        "propagation": "Linear catalogue proper-motion propagation in ICRS using pmRA*=mu_alpha*cos(delta) and pmDec. Reported 1-sigma position estimates use independent quadrature of catalogue position and proper-motion standard errors; covariance and unmodelled binary photocentre motion are not included.",
        "targetEpochs": list(TARGET_EPOCHS),
        "summary": summary,
        "results": results,
    }

    args.output_dir.mkdir(parents=True, exist_ok=True)
    (args.output_dir / "tycho2-57-audit.json").write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    with (args.output_dir / "tycho2-57-audit.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow([
            "NA number", "Navigational star", "HIP", "Overall assessment",
            "Catalogue", "TYC", "pflag/supplement flag", "posflg/mflag", "CCDM",
            "RA J2000 / 1991.25", "Dec J2000 / 1991.25", "pmRA*cosDec mas/yr", "pmDec mas/yr",
            "position error RA mas", "position error Dec mas", "PM error RA mas/yr", "PM error Dec mas/yr",
            "reference separation arcsec", "2026 RA", "2026 Dec", "2026 1sigma radial arcsec",
            "2035 RA", "2035 Dec", "2035 1sigma radial arcsec", "2050 RA", "2050 Dec", "2050 1sigma radial arcsec",
            "assessment",
        ])
        for result in results:
            if not result["records"]:
                writer.writerow([result["nauticalAlmanacNumber"], result["name"], result["hipNumber"], result["overallAssessment"]])
            for record in result["records"]:
                positions = record.get("positionsByEpoch", {})
                uncertainties = record.get("estimatedOneSigmaByEpochArcsec", {})
                ra_dec = record.get("raJ2000"), record.get("decJ2000")
                if record["catalogue"] != "Tycho-2 main":
                    ra_dec = record.get("raAt1991_25"), record.get("decAt1991_25")
                writer.writerow([
                    result["nauticalAlmanacNumber"], result["name"], result["hipNumber"], result["overallAssessment"],
                    record["catalogue"], record.get("tyc"), record.get("pflag", record.get("supplementFlag")),
                    record.get("positionTreatmentFlag", record.get("magnitudeFlag")), record.get("ccdm"),
                    *ra_dec, record.get("pmRaCosDec"), record.get("pmDec"),
                    record.get("positionErrorRaMas"), record.get("positionErrorDecMas"),
                    record.get("properMotionErrorRaMasYr"), record.get("properMotionErrorDecMasYr"),
                    record.get("referenceSeparationArcsecAtCatalogueEpoch"),
                    positions.get("2026", {}).get("raDeg"), positions.get("2026", {}).get("decDeg"),
                    uncertainties.get("2026", {}).get("radialApproximation"),
                    positions.get("2035", {}).get("raDeg"), positions.get("2035", {}).get("decDeg"),
                    uncertainties.get("2035", {}).get("radialApproximation"),
                    positions.get("2050", {}).get("raDeg"), positions.get("2050", {}).get("decDeg"),
                    uncertainties.get("2050", {}).get("radialApproximation"),
                    record["assessment"],
                ])

    print("Tycho-2 source downloads:")
    for name, metadata in download_manifest.items():
        print(f'  {name}: {metadata["bytes"]:,} bytes SHA256={metadata["sha256"]}')
    print("Validated record counts:", json.dumps(report["actualRecordCounts"], sort_keys=True))
    print("Coverage summary:", json.dumps(summary, sort_keys=True))
    for result in results:
        distances = [
            r["referenceSeparationArcsecAtCatalogueEpoch"]
            for r in result["records"]
            if r["referenceSeparationArcsecAtCatalogueEpoch"] is not None
        ]
        min_distance = min(distances) if distances else None
        print(f'{result["nauticalAlmanacNumber"]:02d} {result["name"]:<18} HIP {result["hipNumber"]:>6} '
              f'{result["overallAssessment"]:<42} candidates={len(result["records"]):2d} '
              f'nearest-seed={min_distance if min_distance is not None else "-"} arcsec')
    print(f"Reports written to {args.output_dir}")


if __name__ == "__main__":
    main()
