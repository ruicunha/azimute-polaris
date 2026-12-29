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

The map uses the published Open Waters Seascape MapLibre style:

`https://tiles.openwaters.io/seascape/style.json?unit=m`

The complete style combines bathymetric depth shading, isobaths, spot soundings and drying areas with its land/base map. MapLibre loads its style, sprites, glyphs, raster tiles and vector tiles directly from Open Waters. The map attribution control displays the Open Waters attribution supplied by the style/TileJSON and a separate credit for OpenStreetMap contributors.

The Seascape tile compilation is documented as ODbL-licensed because its land/water boundary uses OpenStreetMap data. Individual source datasets can carry additional attribution or usage conditions; consult [the Seascape source and licence information](https://openwaters.io/charts/seascape/). The hosted tile service is best-effort and has no SLA. Tile requests use normal browser HTTP caching; the application does not prefetch tiles or add cache-bypass headers.

## Navigation safety

Seascape is community/open-data reference cartography, **not an official nautical chart and not for navigational use**. Its depths are approximate: source datasets have different ages, resolutions and vertical datums; depths are not consistently reduced to chart datum or corrected for tides/water level; gridded bathymetry can omit rocks, wrecks and other hazards. Global coverage is approximately 450 m resolution at low zoom, with higher-resolution regional data where available. The map does not replace official charts, notices to mariners or other navigational publications. The plotted sight geometry is an educational/development overlay only and must not be used as the sole basis for navigation.

## Mapping architecture

The basemap style is isolated from celestial plotting geometry and observation state. Changing or failing to load the external style does not change sight reduction, geodesic calculations or stored observations.
