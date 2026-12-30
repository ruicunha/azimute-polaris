# Candidate star source: Tycho-2

**Scope:** exactly the 57 numbered navigational stars in the Anglo-American Nautical Almanac. Polaris is not part of this 57-star set.

## Recommendation

Tycho-2 is currently the strongest candidate for the production astrometric source for these 57 stars. Unlike Gaia DR3, Tycho-2 was designed as a bright-star astrometric reference catalogue and includes the relevant magnitude range. It provides ICRS J2000 positions, proper motions, uncertainty estimates, Tycho identifiers, Hipparcos cross-identifiers and multiplicity flags.

The FK6 remains a supplementary source for the 20 clear overlaps already identified. Gaia DR3 remains useful as an independent comparison where a trustworthy Gaia counterpart exists, but it should not be the sole source for the 57-star list.

## Astrometric content and suitability

Tycho-2 contains 2,539,913 stars over the whole sky. Its published characteristics include:
- J2000.0 ICRS mean positions.
- Proper motions in RA*cos(Dec) and Dec.
- Median position standard errors of 7 mas for stars brighter than VT=9 and 60 mas for the full catalogue.
- Median proper-motion standard error of 2.5 mas/year.
- 90% completeness to approximately V=11.5 and 99% completeness to approximately V=11.0.

These catalogue errors are comfortably below the 0.1 arcminute (6 arcsecond) display resolution relevant to the nautical-almanac star coordinates. They are catalogue-level statistical characteristics, not a guarantee for every individual star.

Tycho-2's ReadMe explicitly documents several important exceptions:
- `pflag = X`: the record has no mean J2000 position and no proper motion; only the observed Tycho position around epoch 1991.5 is available.
- `pflag = P`: mean position/proper motion refer to a photocentre of two Tycho entries.
- `posflg = D`: double-star treatment.
- `posflg = P`: photocentre treatment.
- Some Hipparcos stars have no proper motion, virtually all in multiple systems.

Therefore every one of the 57 records must be inspected for flags, proper-motion availability, CCDM component and uncertainty. A record with no proper motion cannot simply be propagated to 2026–2050 without a supplementary solution.

Primary catalogue documentation: [Tycho-2 author's page](https://www.astro.ku.dk/~erik/Tycho-2/), [Tycho-2 ReadMe and field definitions](https://sources.debian.org/src/tycho2/2-5/ReadMe), and [construction/verification paper](https://articles.adsabs.harvard.edu/pdf/2000A%26A...357..367H).

## Commercial-use licensing

There are two different licensing statements that must not be conflated:

1. CDS/VizieR currently labels its hosted copy of Tycho-2 as **CC BY-NC 3.0 IGO**. We should not take the CDS-hosted copy and bundle it into a potentially commercial product under that label.
2. The Debian source package `tycho2` includes the catalogue data under **BSD-2-Clause**. Its copyright file records written permission from lead author Erik Høg (23 September 2015) for redistribution and modification under the BSD 2-Clause terms. The source package is distributed in Debian's `main` archive.

For Azimute Polaris, use the author-approved BSD-2-Clause distribution and retain the exact notice and attribution. Do not treat the CDS-hosted copy as automatically re-licensed. If commercial deployment becomes imminent, preserve the permission evidence and obtain a fresh written confirmation from the rights holder(s) or legal review, especially because the CDS-hosted record carries a different licence label.

Evidence:
- [Debian tycho2 source copyright file — BSD-2-Clause and Erik Høg's written approval](https://sources.debian.org/src/tycho2/2-5/debian/copyright)
- [Debian tycho2 source package in main](https://packages.debian.org/source/sid/tycho2)
- [Tycho-2 author's official page](https://www.astro.ku.dk/~erik/Tycho-2/)
- [CDS/VizieR catalogue record and its separate CC BY-NC label](https://cdsarc.cds.unistra.fr/viz-bin/cat/I/259)

## Gaia DR3 assessment

Gaia DR3 is not suitable as the sole source for the 57 navigational stars. Its official validation documentation states that the source list is incomplete at the bright end; approximately 20% of stars with G<3 are missing. The 57 Nautical Almanac stars are all very bright, so this limitation is material.

The first Gaia positional cone-search experiment was rejected because it sometimes selected faint field stars or secondary components. A second evaluation used Gaia DR3's own Hipparcos-2 best-neighbour and neighbourhood cross-match tables. It returned only 3 best-neighbour matches among the 57 stars. This confirms that Gaia DR3 should be treated as supplementary/independent comparison, not the primary 57-star catalogue.

Sources: [Gaia DR3 completeness validation](https://gea.esac.esa.int/archive/documentation/GDR3/Catalogue_consolidation/chap_cu9val/sec_cu9val_introduction/ssec_cu9val_intro_completeness.html), [Gaia DR3 bright-star limitations](https://www.cosmos.esa.int/web/gaia/dr3-how-bright-are-the-stars).

## Coverage matrix status

A reproducible coverage evaluator is implemented at `tools/ephemeris-spike/evaluate_tycho2_coverage.py`. It queries the Tycho-2 main catalogue and Supplement-1 around the 57 exact navigational-star positions, then filters results by the HIP identifiers. It records:
- Tycho identifiers and catalogue part;
- J2000 positions or J1991.25 positions for Supplement-1;
- proper motions and their standard errors;
- position errors;
- `pflag`, `posflg`, CCDM component and magnitudes.

The automated VizieR query has not yet completed successfully, so **no exact Tycho-2 coverage count is claimed in this document yet**. Once the matrix is available, each of the 57 stars must be classified as:
- main catalogue with J2000 position and proper motion;
- main catalogue without proper motion;
- Supplement-1 with proper motion at J1991.25;
- multiple/photocentre solution requiring review;
- absent or unresolved.

## Provisional architecture

- Primary star catalogue: Tycho-2 under the author-approved BSD-2-Clause terms, if the final 57-row audit confirms acceptable coverage and solutions.
- Supplementary comparison: FK6 where available (20 clear positional matches).
- Independent comparison: Gaia DR3 where a reliable counterpart exists.
- Any missing or problematic star: evaluate a specifically licensed source; do not silently substitute an unrelated nearby Gaia source.
- Production data must retain source identifier, source catalogue/version, reference epoch, proper motion, uncertainty, component/multiplicity flags and provenance per star.
