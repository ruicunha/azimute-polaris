# Azimute Polaris

Celestial navigation software focused on astronomical sight reduction and interactive plotting.

**Status:** Early development.

## Development

Requirements: Node.js 22+ and npm.

```bash
npm install
npm run dev
```

Create a production build:

```bash
npm run build
npm run preview
```

## Hosting

The application is a static React + TypeScript + Vite site hosted on GitHub Pages.

The GitHub Actions workflow in .github/workflows/deploy.yml builds and deploys changes pushed to main. The Vite base path is configured for the repository name: /azimute-polaris/.

Expected site URL: https://ruicunha.github.io/azimute-polaris/

Enable Settings → Pages → Build and deployment → GitHub Actions in the repository settings.

## Astronomical data

The first provider is the public US Naval Observatory Celestial Navigation API:

https://aa.usno.navy.mil/api/celnav

The API expects date, time in **UT1**, and latitude/longitude in decimal degrees (north and east positive). It returns celestial almanac values and altitude corrections. The current prototype retrieves the Sun's GHA, declination, Hc, Zn and correction components.

Browser-to-USNO requests must be verified for CORS in the deployed environment. GitHub Pages does not provide a server-side proxy. Do not silently substitute UTC for UT1.

## Interactive map

The sight workspace uses MapLibre GL JS to plot multiple assumed positions (AP), azimuths (Zn), determinative points (DP) and lines of position (LOP) over a reference basemap. A multi-LOP least-squares fix is calculated when at least two suitable lines are available. Earlier observations are advanced to the latest observation time using entered course and speed over ground (COG/SOG); no fix is reported for different observation times until the required DR data is provided. See [docs/POSITION-FIX.md](docs/POSITION-FIX.md) for the calculation and limitations.

The map uses the published [Open Waters Seascape MapLibre style](https://tiles.openwaters.io/seascape/style.json?unit=m). It combines bathymetric depth shading, depth contours (isobaths), spot soundings and drying areas with a land/base map. MapLibre loads the style, sprites, glyphs and raster/vector tiles directly from Open Waters. The attribution control displays the Open Waters credit from the style/TileJSON and an additional visible credit for OpenStreetMap contributors.

Seascape is community/open-data reference cartography, **not an official nautical chart and not for navigational use**. Its depths are approximate: source datasets have different ages, resolutions and vertical datums; depths are not consistently reduced to chart datum or corrected for tides/water level; gridded bathymetry can omit rocks, wrecks and other hazards. Global coverage is approximately 450 m resolution at low zoom, with higher-resolution regional data where available. Always consult official, up-to-date nautical charts and publications for navigation. See [Open Waters Seascape documentation](https://openwaters.io/charts/seascape/) for source provenance, coverage and licensing.

The hosted tile service is best-effort and has no SLA. The Seascape tile compilation is documented as ODbL-licensed; underlying sources can impose additional attribution or usage conditions. The application does not prefetch tiles and relies on normal browser caching.

## Important

This project is under active development and is **not for navigational use**. All astronomical calculations and plotted results must be validated against trusted independent references before operational use.

See docs/PRODUCT-VISION.md for the product vision and accepted decisions.