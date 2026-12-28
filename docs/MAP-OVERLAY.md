# Interactive sight map

## Geodetic model

All direct geodesic calculations use the WGS84 reference ellipsoid through the GeographicLib JavaScript implementation. Distances are converted from nautical miles to metres (1 NM = 1,852 m) at the geodesic-library boundary.

- AP to DP is calculated using the WGS84 direct problem and the intercept direction.
- The LOP endpoints are positioned on opposite bearings perpendicular to Zn at the DP.
- Map line geometry is sampled along WGS84 geodesics rather than drawing a single straight segment in longitude/latitude coordinates.

## Antimeridian handling

Sampled line coordinates are split at ±180° into separate GeoJSON MultiLineString components. The final coordinate of one component and first coordinate of the next share the crossing latitude but use opposite longitude signs (+180° and −180°). This prevents MapLibre from rendering a false segment across the entire map.

Map framing unwraps point longitudes relative to the assumed position so a sight near the date line is fitted over the short geographic span rather than the long way around the world.

## Current implementation

The plotting board uses MapLibre GL JS. The React component owns the map lifecycle and maintains a GeoJSON source for the current sight.

The overlay contains:
- **AP** — assumed position entered for the celestial observation.
- **Zn** — a 30 NM directional reference from the assumed position along the computed true azimuth.
- **DP** — determinative point offset from AP by the sight intercept, Toward or Away.
- **LOP** — a 60 NM geodesic segment centred on DP and perpendicular to Zn.

The map includes zoom, rotation and nautical-mile scale controls.

## Basemap and tiles

The default basemap is the OpenStreetMap raster tile service:
`https://tile.openstreetmap.org/{z}/{x}/{y}.png`

The map displays visible attribution to OpenStreetMap contributors. Tile requests use normal browser HTTP caching; the application does not prefetch tiles or add cache-bypass headers.

The tile URL can be replaced at build time with `VITE_MAP_TILE_URL`, allowing a different OSM-derived or commercial tile provider to be configured without changing the map component.

The public OSM tile service is best-effort and has no SLA. It is not a guaranteed production tile backend. See the official policy: https://operations.osmfoundation.org/policies/tiles/.

## Navigation safety

This is a general-purpose reference basemap, **not an official nautical chart**. It does not contain validated soundings, depth contours, aids to navigation, chart corrections, or navigational warnings. The plotted sight geometry is an educational/development overlay only and must not be used as the sole basis for navigation.

## Next mapping increments

1. Add multiple sights and a visible intersection/estimated position solution.
2. Introduce a chart-source abstraction for raster/vector nautical chart overlays, including licence and data provenance.
3. Add chart scale, datum and source metadata and make non-chart basemap status unmistakable.
