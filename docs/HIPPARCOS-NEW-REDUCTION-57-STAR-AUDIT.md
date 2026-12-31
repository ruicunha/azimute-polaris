# Hipparcos New Reduction audit — 57 Nautical Almanac navigational stars

**Scope:** exactly the 57 numbered Anglo-American navigational stars in the Nautical Almanac. Polaris is not part of this 57-star set.

## Result

The NASA/HEASARC HIPNEWCAT query returned a record for **all 57/57 HIP identifiers**. The final reproducible run is [GitHub Actions #52873854133](https://github.com/ruicunha/azimute-polaris/actions/runs/52873854133), which uploaded the complete JSON/CSV matrix as an artifact.

| HIPNEWCAT assessment | Stars |
|---|---:|
| Single-star five-parameter solution with quality-fit statistic ≤ 3 | **14** |
| Five-parameter solution with quality-fit statistic > 3 | **19** |
| Stochastic, VIM, 7/9-parameter, multiple/photocentre/secondary or no-standard-solution review | **24** |
| No HIPNEWCAT record | **0** |

The 14 current single-star five-parameter candidates are: Schedar, Diphda, Mirfak, Suhail, Miaplacidus, Alphard, Gienah, Menkent, Zubenelgenubi, Kochab, Eltanin, Kaus Australis, Enif and Markab.

The 19 five-parameter records with quality-fit > 3 are: Hamal, Menkar, Rigel, Elnath, Alnilam, Canopus, Adhara, Pollux, Regulus, Denebola, Gacrux, Alioth, Alkaid, Atria, Nunki, Altair, Deneb, Alnair and Formalhaut. The HEASARC documentation says the fit statistic for good solutions should be approximately normally distributed around zero with unit standard deviation and that values above about +3 indicate a poor fit. These records should not be rejected automatically, but require further investigation.

The 24 special cases require interpretation of the new-solution type, multiple-system flags and, where applicable, the separate 7- and 9-parameter solution tables. The special set includes stochastic solutions, double/multiple systems, photocentre/secondary solutions and Sirius, whose new-solution type is 0. The complete per-star codes and metrics are in the machine-readable artifact.

## Astrometric content and epoch propagation

HIPNEWCAT supplies ICRS RA/Dec at J1991.25, proper motions in mas/year, position and proper-motion standard errors, parallax, solution type, component count, quality-fit and rejected-data percentage. Hipparcos' RA proper motion is the great-circle component `mu_alpha*cos(delta)`.

The evaluator propagated the 57 records to 2026, 2035 and 2050 and estimated 1-sigma position errors by quadrature of position and proper-motion errors. The largest simplified radial estimate at 2050 is approximately **0.30 arcseconds** (Rigil Kentaurus); for the 14 current clean candidates the largest is approximately **0.0153 arcseconds** (Kaus Australis). These are formal estimates only: they omit astrometric covariance, perspective acceleration, binary photocentre/orbital effects and solution-specific higher-order terms. They must not be interpreted as a complete uncertainty budget.

The 57 positions cross-match extremely closely with the J2000 seed coordinates (maximum separation approximately 0.009 arcseconds). This confirms the HIP identifier mapping, but it is not independent validation because the seed list is Hipparcos-based.

## Relationship with Tycho-2 and FK6

The local ESO Tycho-2 audit found:
- 17 stars with a Tycho-2 main-catalogue record.
- 40 stars with a Tycho-2 Supplement-1 record; these records carry the Hipparcos-origin flag and provide positions/proper motions.
- 10 stars have at least one main-catalogue record with `pflag=X`, meaning no mean J2000 position/proper motion. Six of these have clear FK6 positional matches; the others require the Hipparcos solution/component review.
- Eight stars have at least one main-catalogue record with full mean astrometry, but Acamar's usable Tycho entry is component B, while component A has `pflag=X`; it must not be treated as an uncomplicated single-star match.
- Five Supplement-1 stars have multiple Tycho component records: Avior, Dubhe, Acrux, Hadar and Arcturus.

FK6 remains supplementary, with 20 clear matches and one Rigil Kentaurus identifier anomaly. Its coverage is not complete.

## Source and rights

HIPNEWCAT is the Hipparcos New Reduction by van Leeuwen (2007), served by NASA/HEASARC. The HEASARC catalogue documentation describes the astrometric fields and solution-type encoding. NASA Open Data metadata for this HEASARC dataset points to the US Government Works licence, and HEASARC states that its materials are freely available. However, the astrometry originates in the ESA Hipparcos mission and was reduced by van Leeuwen. **Before bundling records into a commercial product, obtain explicit confirmation from HEASARC/ESA that the public-domain statement covers redistribution of the underlying catalogue data.**

References:
- [NASA Open Data — Hipparcos New Astrometric Catalog](https://data.nasa.gov/dataset/hipparcos-new-astrometric-catalog)
- [HEASARC — Use of HEASARC Data](https://heasarc.gsfc.nasa.gov/docs/heasarc/data_policy.html)
- [HEASARC HIPNEWCAT schema, solution types and astrometric fields](https://heasarc.gsfc.nasa.gov/W3Browse/star-catalog/hipnewcat.html)
- [van Leeuwen 2007, A&A 474, 653](https://ui.adsabs.harvard.edu/abs/2007A%26A...474..653V/abstract)

## Decision

**Hipparcos New Reduction is now the leading astrometric candidate for the complete 57-star set**, ahead of Tycho-2 alone or Gaia DR3. It has a HIP record for all 57 stars and provides proper motions and solution metadata.

It is not yet ready for unconditional adoption. Before closing the source evaluation:
1. Inspect the separate 7- and 9-parameter tables for stars whose solution type requires them.
2. Review all 19 high quality-fit cases and 24 special cases, including component/photocentre interpretation for navigational use.
3. Compare selected propagated positions against the 2026 Nautical Almanac sample, taking account of epoch and apparent-place conventions.
4. Obtain authoritative commercial redistribution confirmation.
5. Produce a final 57-row acceptance matrix identifying the chosen solution and fallback source for each star.
