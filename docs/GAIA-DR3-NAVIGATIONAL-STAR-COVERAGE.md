# Gaia DR3 coverage of the 57 Nautical Almanac navigational stars

**Scope:** exactly the 57 numbered Anglo-American navigational stars in the Nautical Almanac. Polaris is not included in this set.

## Why Gaia DR3

The official Gaia DR3 documentation states that Gaia data are open and free to use provided credit is given to ESA/Gaia/DPAC. This is materially different from the Hipparcos catalogue's separately stated CC BY-NC 3.0 IGO licence. The Gaia data are therefore the strongest current candidate for a commercially compatible astrometric source, subject to the applicable ESA archive terms and attribution requirements.

- [Gaia DR3 official credit and citation instructions](https://gea.esac.esa.int/archive/documentation/GDR3/Miscellaneous/sec_credit_and_citation_instructions/)
- [Gaia DR3 Hipparcos-2 best-neighbour table documentation](https://gea.esac.esa.int/archive/documentation/GDR3/Gaia_archive/chap_datamodel/sec_dm_cross-matches/ssec_dm_hipparcos2_best_neighbour.html)
- [Gaia DR3 cross-match algorithm](https://gea.esac.esa.int/archive/documentation/GDR3/Catalogue_consolidation/chap_crossmatch/sec_crossmatch_algorithm/)

## Identity mapping

The reference fixture records a Hipparcos identifier for each of the 57 stars. The identifiers come from the Anglo-American 57-star list in Stellarium's navigational-star plugin and are mapped to the fixture's star names by J2000 right-ascension order. The mapping is cross-checked against the 20 known FK6/HIP identifications.

The HIP numbers are used as cross-identifiers only. Do not redistribute Hipparcos astrometric measurements or use the Hipparcos catalogue as the production data source.

## Matching method

The first Gaia experiment used blind positional cone searches around the J2000 seed coordinates. This was not reliable for the bright navigational stars: Gaia's bright-end limitations, epoch differences, high proper motions and close companions caused unrelated faint field sources to appear as nearest candidates. Those cone-search counts must not be interpreted as catalogue coverage.

The current evaluation instead uses Gaia DR3's own `gaiadr3.hipparcos2_best_neighbour` and `gaiadr3.hipparcos2_neighbourhood` cross-match tables, joining the returned Gaia `source_id` to `gaiadr3.gaia_source`. This leverages the Gaia team's cross-match algorithm and Hipparcos epoch/uncertainty handling, rather than a nearest-neighbour cone heuristic.

For every navigational star, the report records:
- HIP identifier and whether Gaia has a best-neighbour match;
- Gaia source identifier, cross-match angular distance and neighbourhood count;
- Gaia reference epoch, astrometric solution type (2-, 5- or 6-parameter), proper motions, parallax and radial velocity;
- G magnitude, RUWE, astrometric excess noise, visibility periods and duplicate-source flag;
- all good Gaia neighbourhood candidates, to expose close or multiple-source cases.

The workflow writes JSON and CSV reports as the `gaia-dr3-navigational-star-coverage` artifact. The coverage result is a source-identity assessment, not an independent astrometric accuracy validation. Bright stars, multiple systems, high RUWE, 2-parameter solutions and ambiguous neighbourhoods require individual review before selecting a production record.

## Interpretation and limitations

- Gaia DR3 has known limitations for very bright stars. A missing Gaia match does not mean the star is absent from the sky or from other catalogues.
- A 2-parameter Gaia solution does not provide proper motion and parallax; it cannot alone support propagation to 2026–2050.
- Five- and six-parameter solutions are candidates, not automatic acceptance. RUWE, excess noise, visibility periods, multiplicity and published notes must be reviewed.
- For close binaries, the navigational-star identity may refer to a system's photocentre or a specific component. Do not silently substitute a faint nearby Gaia source for the named navigation star.
- Gaia DR3's official documentation describes its data as open and free with attribution. Retain the ESA/Gaia/DPAC acknowledgement and verify archive terms before redistributing a bundled extract.

## Preliminary result

The initial cone-search run returned candidates within 60 arcseconds for 53 stars, but only 9 had full 5-/6-parameter solutions within 5 arcseconds, while 27 nearest candidates lacked full astrometry. Inspection showed that some nearest candidates were faint field sources or secondary components. This result was therefore rejected as a coverage measure and motivated the use of Gaia's Hipparcos-2 cross-match tables.

The final coverage counts and per-star decisions will be added after the cross-match workflow completes successfully.
