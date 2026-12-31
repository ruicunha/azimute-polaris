# Offline ephemeris feasibility spike

This directory contains a **build-time** generator experiment. It is not a runtime dependency of Azimute Polaris.

## Generate a sample

Requires Python 3.10+.

```bash
python -m venv .venv
. .venv/bin/activate
pip install -r tools/ephemeris-spike/requirements.txt
python tools/ephemeris-spike/generate_sample.py --start 2026-01-01 --days 1 --step-minutes 60 --output /tmp/ephemeris-sample.json
```

On Windows PowerShell, activate with `.venv\Scripts\Activate.ps1`.

Skyfield downloads JPL `de440s.bsp` on first run into `.cache/skyfield`. The browser application will never download this kernel. The output is a small JSON sample for inspection and validation; it is not committed as production data.

To compare selected samples against USNO (requires an Internet connection and makes one API request per instant):

```bash
python tools/ephemeris-spike/compare_usno.py \
  --input /tmp/ephemeris-sample.json \
  --latitude 38.7223 --longitude -9.1393 \
  --instant "2026-01-01T12:30:00 UT1" \
  --instant "2026-01-01T18:30:00 UT1"
```

The comparison interpolates between generated samples (including non-grid instants) and reports signed GHA/declination differences in arcminutes for bodies returned by both sources. USNO may omit bodies below its published visibility thresholds. The script does not impose an acceptance tolerance.

## Compare with the 2026 Nautical Almanac sample

The repository includes a small, attributed set of 24 hourly reference pairs (GHA/Dec for six bodies at 00, 06, 12 and 18 UT on 1 January 2026), transcribed from the [2026 compact edition daily pages](https://thenauticalalmanac.com/TNACompact/2026_Nautical_Almanac_compact_version.pdf), printed pages 2–3.

Run:

```bash
python tools/ephemeris-spike/compare_nautical_almanac.py \
  --input /tmp/ephemeris-2026-01.json
```

The check compares exact hourly samples, without interpolation, and expects agreement within ±0.05 arcminute because the printed values are rounded to 0.1 arcminute. All 24 pairs currently pass (maximum absolute differences: 0.0493′ GHA and 0.0487′ declination).

Important: the compact edition credits SkyAlmanac/Skyfield as the source of its ephemerides. This is a published-table consistency check, **not an independent validation of Skyfield**. Its own disclaimer says not to rely on the publication for navigation. The official USNO publication description states that the official Nautical Almanac tabulates GHA/Dec hourly to 0.1′: https://aa.usno.navy.mil/publications/na.

## Independent comparison with NOVAS / DE405

A second 2026 reference extract is included in `nautical-almanac-2026-novas-sample.json`. It comes from Erik De Man's [2026 first-quarter Nautical Almanac](https://www.siranah.de/manuals/NAlm2026_1.pdf), page 1 (1 January). Its introduction states that the values were generated using USNO NOVAS C3.1 and JPL DE405, providing a different calculation path from Skyfield/DE440s.

Run:

```bash
python tools/ephemeris-spike/compare_nautical_almanac.py \
  --input /tmp/ephemeris-2026-01.json \
  --reference tools/ephemeris-spike/nautical-almanac-2026-novas-sample.json
```

The sample contains 88 body/time pairs across 1 January and 15 July 2026: full 24-hour Moon series on both dates, plus 00/06/12/18 UT anchors for the other five bodies on both dates (176 GHA/Dec values). All values agree within the 0.1′ printed rounding allowance: maximum absolute differences are 0.0493′ GHA and 0.0501′ declination. This is a useful independent software/model cross-check (NOVAS C3.1 + DE405 versus Skyfield + DE440s), but the reference itself is explicitly for training/exercising only and carries no accuracy warranty. It is not suitable as a navigation authority. Both implementations also rely on JPL ephemeris data, though different releases.

## Current sample contents

- Sun, Moon, Mercury, Venus, Mars, Jupiter and Saturn.
- Geocentric apparent GHA and declination.
- Geocentric distance in AU and kilometres.
- Equatorial horizontal parallax for all bodies, derived using the WGS-84 equatorial Earth radius.
- Geocentric semidiameter for the Sun and Moon, derived from their documented mean physical radii.
- UT1 input timestamp and the Delta-T value used to derive TT.
- A manifest recording source, generator, coverage, sampling interval and limitations.

The first sample intentionally excludes navigational stars. Their HIP identifiers, astrometric epoch/proper-motion treatment and catalogue redistribution terms need to be established from a traceable catalogue source before bundling them.

## Important time-scale limitation

The generator calls Skyfield's `Timescale.ut1()`, so the input is explicitly UT1 and Skyfield derives TT using its built-in Delta-T model. For future dates, Delta-T is a prediction/model, not a measured UT1-UTC correction. The per-record value is retained for validation. This is not equivalent to obtaining future observed UT1 from IERS; future observed Earth rotation cannot be known in advance.

The runtime design must retain this distinction and must not silently interpret the navigator's UT1 input as UTC.

## Not yet implemented

- A full 2026–2050 production dataset.
- Navigational-star catalogue and star ephemerides.
- Interpolation policy and tested error bounds.
- Observer-dependent Hc/Zn and complete altitude-correction parity for the new HP/SD fields.
- Independent Nautical Almanac validation of horizontal parallax and semidiameter (the current NOVAS/DE405 extract contains GHA/Dec only).
- USNO parity report and comparison against published Nautical Almanac examples.
- Final dataset licensing review and bundle-size assessment.

Do not use this sample for navigation.
