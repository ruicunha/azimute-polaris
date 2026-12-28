# Azimute Polaris — Product Vision & Exploration

> **Status:** Initial concept — discovery and exploration  
> **Category:** Celestial Navigation Tool  
> **Relationship to Azimute One:** Independent product for now  
> **Working tagline:** “Find your position by the stars.”

## 1. Product vision

Azimute Polaris is an independent digital tool designed to make practical celestial navigation easier by combining astronomical sight reduction with an interactive chart-plotting workspace.

The navigator records observations made with a sextant, calculates the required astronomical corrections and sight-reduction values, and automatically creates the corresponding visual constructions over a nautical chart.

It should be more than an astronomical calculator: a **celestial navigation plotter** that follows the navigator from the original sight to the plotted line of position and, eventually, an astronomical fix. Calculations and graphical constructions must be transparent, inspectable and editable.

The product should not be limited to Sun sights; its scope may grow to include the Moon, planets and stars.

## 2. Product identity

- **Name:** Azimute Polaris
- **Descriptor:** Celestial Navigation
- **Category:** Marine Navigation Software
- **Positioning:** Independent celestial-navigation software, with a broader design philosophy and technical heritage shared with Azimute One, but no current coupling.
- **Tagline:** “Find your position by the stars.”

## 3. Core experience and chart overlays

The chart is the main workspace. Navigators can toggle layers and inspect the observations and constructions behind each result.

Potential overlays:
- Dead Reckoning (DR) / estimated vessel position.
- Assumed position (AP) used for sight reduction.
- Astronomical-body azimuth lines.
- Intercept and determinative point.
- Lines of Position (LOPs) / altitude lines.
- Multiple LOPs and their intersections.
- Astronomical fix and uncertainty indication.
- Cocked hat when multiple LOPs do not meet at one point.

Each sight is an independent, editable domain object. Its calculated values and plotted geometry remain linked: changing an input recalculates and updates its overlays.

## 4. Typical observation workflow

1. **Navigation context:** set date and UTC time reference; enter/select the estimated position; record vessel movement and the time to which the DR applies.
2. **Select celestial body:** Sun, Moon, planet or star; identify the observed limb for the Sun or Moon where applicable.
3. **Record sextant sight:** exact observation time, sextant altitude (Hs), index error/correction, height of eye and applicable observation conditions. Preserve raw observations separately from derived values.
4. **Reduce the sight:** apply the appropriate altitude corrections; calculate observed altitude (Ho), computed altitude (Hc) and true azimuth (Zn) for the assumed position and observation time. Expose intermediate steps and corrections.
5. **Plot the sight:** draw the azimuth from the assumed position; calculate the intercept from Ho − Hc; determine Toward/Away; mark the determinative point at the intercept distance; draw the LOP perpendicular to the azimuth through that point.
6. **Combine observations:** display multiple LOPs; advance/transfer LOPs to a common time when required, accounting for vessel movement; calculate and display a fix from two or more observations; show geometry and uncertainty.

## 5. Astronomical and plotting concepts

Use established celestial-navigation terminology and distinguish measured, corrected and calculated quantities:

- **Hs:** sextant altitude, the raw measured altitude.
- **Ho:** observed altitude after applicable corrections.
- **Hc:** computed altitude for the assumed position and observation time.
- **Zn:** true azimuth of the celestial body.
- **Intercept:** altitude difference expressed as distance along the azimuth (commonly nautical miles).
- **Toward / Away:** direction from the assumed position in which the intercept is laid off.
- **Determinative point:** point through which the perpendicular LOP is drawn.
- **LOP:** line representing positions consistent with the corrected observation.
- **Fix:** position derived from the intersection or combination of multiple LOPs.
- **Cocked hat:** polygonal area formed when three or more LOPs do not intersect at one common point.

The graphical representation must be mathematically consistent. Chart projection must never be confused with the underlying geographic calculations.

## 6. Position solution and uncertainty

For multiple observations, the application should:
- Overlay and identify each LOP, showing intersections and the resulting fix.
- Display a cocked hat where appropriate.
- Support a position solution based on more than two observations.
- Investigate a least-squares or otherwise statistically justified solution.
- Present residuals, spread and an understandable indication of uncertainty.
- Show which observations contribute to a solution.

Successive observations, particularly Sun sights, may require advancing LOPs to a common reference time. The transfer method and assumptions must be visible to the navigator.

## 7. Potential features for future exploration

These are discovery ideas, not committed requirements.

- **Digital nautical almanac:** astronomical data for a selected date, time and location, including relevant quantities such as GHA and declination.
- **Star finder:** identify suitable stars and planets and help plan a set of sights.
- **Sun run:** sequence Sun observations, transfer LOPs to a common time and plot the resulting fix.
- **Chronometer management:** record chronometer error and its evolution; make the time correction used in each sight explicit.
- **Sight log:** history of observations, original sextant readings, corrections, calculated results and plotted constructions.
- **Session replay:** reproduce a session chronologically, showing how observations, LOPs and the fix evolved.
- **Training mode:** practise sight reduction and plotting, then compare with application results and inspect explanations of intermediate steps.

## 8. Proposed technical direction

Initial exploration only; these are not final architecture decisions.

- **Frontend:** React and TypeScript.
- **Chart rendering:** MapLibre GL, with suitable nautical-chart sources and a dedicated overlay layer system.
- **Astronomical engine:** TypeScript domain module, independent from UI and chart renderer.
- **Geodesy and geometry:** dedicated, tested geographic calculations. Do not rely on screen pixels or projected map coordinates for navigation calculations.
- **Persistence:** local-first storage; optional synchronisation can be considered later.
- **Operation:** offline-capable design is important for use at sea.

Potential logical components:
1. **Astronomical Engine** — ephemeris data and celestial calculations.
2. **Sight Reduction** — corrections and calculation of Ho, Hc and Zn.
3. **Plotting Engine** — azimuth, intercept, determinative point and LOP construction.
4. **Position Solver** — multiple LOPs, fix, residuals and uncertainty.
5. **Chart Renderer** — nautical chart and interactive overlays.
6. **Observation Management** — sight records, sessions and history.

Keep astronomical calculations, plotting/domain logic, geodesy, persistence and UI separate. The chart visualises geographic results; it must not become the source of truth for navigation calculations.

## 9. Development roadmap proposal

| Phase | Goal | Indicative scope |
|---|---|---|
| 1 | Astronomical foundation | Define calculation model, data sources, sight inputs, corrections and independently verifiable sight reduction. |
| 2 | Chart plotting | Chart workspace, DR/AP, azimuths, intercepts, determinative points and LOP overlays. |
| 3 | Fix computation | Multiple sights, time transfer, intersections, cocked hat and uncertainty. |
| 4 | Advanced celestial navigation | Almanac, star finder, planets, Moon, Sun run, chronometer and training features. |

Refine phases into user stories and acceptance criteria only after validating the domain model, calculation references and first user workflow.

## 10. Accuracy, validation and safety principles

Celestial-navigation calculations are safety-relevant. Numerical correctness and traceability take priority over convenience or visual polish.

- Preserve original observation inputs; never silently overwrite raw measurements with corrected values.
- Show calculation steps, corrections, units, time standards and assumptions.
- Use authoritative, documented astronomical algorithms and data sources.
- Build a reference test suite from recognised nautical-almanac examples and independently verified calculations.
- Test date boundaries, UTC handling, latitude/longitude signs, angle wrapping, celestial-body selection and unusual observation conditions.
- Validate geodesic plotting independently of map projection.
- Make uncertainty and limitations visible.
- Treat the application as an aid to navigation, not a substitute for navigator judgement or independent verification.

No algorithm or data source is accepted merely because its output looks plausible on the chart.

## 11. Open discovery questions

1. Which celestial bodies and sight types belong in the first usable release?
2. Which recognised sight-reduction method and reference examples define expected results?
3. Which astronomical ephemeris/almanac data source will be used, and under what licence?
4. Which chart formats and sources should be supported initially?
5. Should the first plotting experience use a geographic chart, a dedicated plotting sheet, or both?
6. How should uncertainty be represented and multiple LOPs combined?
7. Which time-transfer methods should be supported for running fixes?
8. What offline capability and local data storage are required for the first release?

## 12. Initial scope boundary

This document preserves the product idea; it does not authorise implementation of every listed feature or establish final technology choices.

The first product milestone should be a validated end-to-end **Sun sight workflow**: record an observation, reduce it using documented calculations, plot its azimuth/intercept/LOP and verify the result against trusted reference material.

Azimute Polaris remains independent of Azimute One for now. Reuse of ideas or technology may be evaluated later, but there must be no runtime or repository dependency on Azimute One at this stage.


## 13. Accepted implementation decisions

The following decisions were accepted after the initial product exploration:

### Astronomical data provider

- The initial online astronomical data provider will be the **U.S. Naval Observatory (USNO) Astronomical Applications API**, using the `/api/celnav` endpoint.
- Endpoint template: `https://aa.usno.navy.mil/api/celnav?date=YYYY-MM-DD&time=HH:MM:SS&coords=LAT,LON`.
- The API is publicly accessible without an API key or authentication. No official rate-limit or pricing schedule was found in the published API documentation; use must remain reasonable and availability must not be assumed.
- The response provides GHA, declination, computed altitude (Hc), computed azimuth (Zn), and altitude corrections for eligible celestial bodies.
- The provider must be isolated behind an `AstronomicalDataProvider` interface. The sight-reduction domain model must not depend on USNO-specific response structures.
- USNO's documented time scale is **UT1**, not UTC. The application must not silently treat UTC as UT1. A documented UTC-to-UT1 handling strategy is required before claiming precision for real observations.
- USNO's correction assumptions (including sea-level refraction and lower-limb assumptions for Sun/Moon corrections) must be visible and accounted for. The API output is a reference/input to our own reduction workflow, not an opaque replacement for it.
- A local ephemeris provider may be introduced later to support offline operation and independent cross-validation.

Official references:
- [USNO API documentation](https://aa.usno.navy.mil/data/api.html)
- [USNO Celestial Navigation service](https://aa.usno.navy.mil/data/celnav)

### Hosting and deployment

- The application will be a **static web application hosted on GitHub Pages**.
- The repository is public; the published application is therefore publicly accessible.
- The initial frontend direction is React + TypeScript + Vite, built as a static site.
- Deployment should use GitHub Actions and the official GitHub Pages artifact/deployment workflow.
- The application must not depend on a server-side runtime, private server secrets or a backend hosted by GitHub Pages.
- Browser-local persistence is the initial direction for user-created observations. Sensitive/private information must not be committed to the repository or treated as private merely because it is stored by a public static application.
- External API calls from the browser must be verified for CORS compatibility. If USNO browser access is not allowed, GitHub Pages cannot provide a server-side proxy; the provider strategy must then be revisited without introducing secrets into the client.

Official reference:
- [GitHub Pages publishing sources and custom workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
