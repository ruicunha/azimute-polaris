# Interactive sight map

## Current implementation

The plotting board now uses MapLibre GL JS. The React component owns the map lifecycle and maintains a GeoJSON source for the current sight.

The overlay contains:
- **AP** — assumed position entered for the celestial observation.
- **Zn** — a 30 NM directional reference from the assumed position along the computed true azimuth.
- **DP** — determinative point offset from AP by the sight intercept, Toward or Away.
- **LOP** — a 60 NM segment centred on DP and perpendicular to Zn.

All overlay coordinates are longitude/latitude in GeoJSON order. The map automatically frames AP and the LOP when a reduced sight is available. The map includes zoom, rotation and nautical-mile scale controls.

## Basemap and tiles

The default basemap is the OpenStreetMap raster tile service:
\`https://tile.openstreetmap.org/{z}/{x}/{y}.png\`

The map displays visible attribution to OpenStreetMap contributors. Tile requests are made by the browser using its normal HTTP cache behaviour; the application does not prefetch tiles or add cache-bypass headers.

The tile URL can be replaced at build time with \`VITE_MAP_TILE_URL\`, allowing a different OSM-derived or commercial tile provider to be configured without changing the map component.

The public OSM tile service is best-effort and has no SLA. It is not a guaranteed production tile backend. See the official policy: https://operations.osmfoundation.org/policies/tiles/.

## Navigation safety

This is a general-purpose reference basemap, **not an official nautical chart**. It does not contain validated soundings, depth contours, aids to navigation, chart corrections, or navigational warnings. The plotted sight geometry is an educational/development overlay only and must not be used as the sole basis for navigation.

## Next mapping increments

1. Replace the spherical direct-geodesic calculation with an ellipsoidal WGS84 solution and add antimeridian-safe line splitting.
2. Add multiple sights and a visible intersection/estimated position solution.
3. Introduce a chart-source abstraction for raster/vector nautical chart overlays, including licence and data provenance.
4. Add chart scale, datum and source metadata and make non-chart basemap status unmistakable.
