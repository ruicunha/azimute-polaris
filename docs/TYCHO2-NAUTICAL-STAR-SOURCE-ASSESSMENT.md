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

## Commercial-use licensing — unresolved

The licence for the original Tycho-2 catalogue data is **not yet established for Azimute Polaris redistribution or commercial use**.

Important distinctions:

1. CDS/VizieR labels its hosted copy CC BY-NC 3.0 IGO. That copy must not be bundled into a product intended to remain commercially usable.
2. A Debian source package named `tycho2` has been cited as carrying a BSD-2-Clause notice and a permission statement. We have not yet established that this package contains the complete original 2,539,913-row Tycho-2 catalogue. It may contain a different Tycho-related data product. Therefore that Debian notice is **not accepted as evidence that the original Tycho-2 catalogue is commercially redistributable**.
3. ESO hosts the original Tycho-2 files and documents their technical format. ESO's general archive policy says ESO archive data are CC BY 4.0, but it is not yet established that this policy grants rights over this ESA/Hipparcos catalogue, whose original authorship and rights may be distinct. We must not infer the catalogue's licence solely from the hosting location.

For this evaluation, the ESO files will be downloaded temporarily by CI and processed in the runner. The workflow will retain only a small, purpose-limited 57-star audit report as an artifact; it will not commit or publish the bulk catalogue. Before incorporating any Tycho-2-derived records into the application or a distributable dataset, obtain explicit confirmation of the applicable licence from the rights holder or an authoritative rights statement. If commercial redistribution is not clearly permitted, Tycho-2 cannot be the bundled production source.

References:
- [ESO Tycho-2 original data directory](https://archive.eso.org/ASTROM/TYC-2/data/)
- [ESO Tycho-2 format description](https://archive.eso.org/ASTROM/TYC-2/format.html)
- [ESO general data access policy](https://www.hq.eso.org/cms/eso-data-access-policy.html)
- [CDS/VizieR catalogue record](https://cdsarc.cds.unistra.fr/viz-bin/cat/I/259)
- [Debian tycho2 source copyright file — scope of the BSD-2-Clause statement requires verification](https://sources.debian.org/src/tycho2/2-5/debian/copyright)

## Gaia DR3 assessment

Gaia DR3 is not suitable as the sole source for the 57 navigational stars. Its official validation documentation states that the source list is incomplete at the bright end; approximately 20% of stars with G<3 are missing. The 57 Nautical Almanac stars are all very bright, so this limitation is material.

The first Gaia positional cone-search experiment was rejected because it sometimes selected faint field stars or secondary components. A second evaluation used Gaia DR3's own Hipparcos-2 best-neighbour and neighbourhood cross-match tables. It returned only 3 best-neighbour matches among the 57 stars. This confirms that Gaia DR3 should be treated as supplementary/independent comparison, not the primary 57-star catalogue.

Sources: [Gaia DR3 completeness validation](https://gea.esac.esa.int/archive/documentation/GDR3/Catalogue_consolidation/chap_cu9val/sec_cu9val_introduction/ssec_cu9val_intro_completeness.html), [Gaia DR3 bright-star limitations](https://www.cosmos.esa.int/web/gaia/dr3-how-bright-are-the-stars).

## Coverage matrix — completed

The local audit against the original ESO files completed successfully in GitHub Actions:
- [Successful Tycho-2 audit run](https://github.com/ruicunha/azimute-polaris/actions/runs/52872442063)
- [Machine-readable 57-star artifact](https://github.com/ruicunha/azimute-polaris/actions/runs/52872442063)

All three original files were downloaded and their complete record counts validated:
- `catalog.dat`: 2,539,913 records.
- `suppl_1.dat`: 17,588 records.
- `suppl_2.dat`: 1,146 records.

The exact 57-star results:
- 17 stars have a Tycho-2 main-catalogue record.
- 40 stars have a Supplement-1 record with the Hipparcos-origin flag and proper-motion fields.
- 10 stars have at least one main-catalogue record with `pflag=X` (no mean J2000 position/proper motion).
- Eight stars have at least one main-catalogue record with full mean astrometry. Acamar is not a straightforward acceptance: component A has `pflag=X`, while the full-astrometry record is component B and is about 8.72 arcseconds from the reference seed.
- Five Supplement-1 stars have multiple Tycho component records: Avior, Dubhe, Acrux, Hadar and Arcturus.
- Six of the ten `pflag=X` stars have clear FK6 positional matches. The remaining cases require component/source review.

The 40 Supplement-1 records with Hipparcos-origin data show that Tycho-2 is not a standalone astrometric solution for every star; it incorporates Hipparcos astrometry for much of the list. The separate [Hipparcos New Reduction audit](HIPPARCOS-NEW-REDUCTION-57-STAR-AUDIT.md) is now the more promising lead for a consistent source across all 57 stars.

The workflow writes JSON and CSV reports as a GitHub Actions artifact. The bulk catalogue files remain temporary runner data and are not committed.

## Provisional architecture

- Tycho-2 is retained as a supplementary/verification source. Hipparcos New Reduction is now the leading astrometric candidate for a consistent 57-star solution, subject to solution review and rights confirmation.
- Supplementary comparison: FK6 where available (20 clear positional matches).
- Independent comparison: Gaia DR3 where a reliable counterpart exists.
- Any missing or problematic star: evaluate a specifically licensed source; do not silently substitute an unrelated nearby Gaia source.
- Production data must retain source identifier, source catalogue/version, reference epoch, proper motion, uncertainty, component/multiplicity flags and provenance per star.
