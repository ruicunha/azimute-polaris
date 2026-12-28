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

## Important

This project is under active development and is **not for navigational use**. All astronomical calculations and plotted results must be validated against trusted independent references before operational use.

See docs/PRODUCT-VISION.md for the product vision and accepted decisions.