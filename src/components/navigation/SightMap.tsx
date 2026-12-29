import { useEffect, useRef, useState } from "react";
import {
  Map as MapLibreMap,
  NavigationControl,
  ScaleControl,
  setWorkerUrl,
  type GeoJSONSource,
} from "maplibre-gl";
import type { FeatureCollection, Geometry } from "geojson";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  inverseGeodesic,
  sampleGeodesicLine,
  splitLineAtAntimeridian,
  unwrapLongitudeNear,
} from "../../services/navigation/geodesy";
import type { GeographicPoint, SightPlotGeometry } from "../../services/navigation/geodesy";
import type { CelestialBodyKind } from "../../services/astronomy/astronomical-data-provider";
import { translate } from "../../services/i18n";
import type { Language } from "../../services/i18n";

setWorkerUrl(workerUrl);

export interface SightMapEntry {
  id: string;
  azimuth: number;
  bodyName?: string;
  bodyKind?: CelestialBodyKind;
  showLop?: boolean;
  geometry: SightPlotGeometry;
}
interface SightMapProps {
  language: Language;
  assumedPosition: GeographicPoint;
  sights: SightMapEntry[];
  fixPosition: GeographicPoint | null;
  fixRegion?: GeographicPoint[] | null;
}

type OverlayProperties = { kind: "assumed-position" | "azimuth" | "determinative-point" | "line-of-position" | "fix" | "fix-region"; label: string; color?: string; visible?: boolean };
type OverlayState = { assumedPosition: GeographicPoint; sights: SightMapEntry[]; fixPosition: GeographicPoint | null; fixRegion?: GeographicPoint[] | null };

// Open Waters Seascape provides a complete MapLibre style with bathymetry,
// depth contours, soundings and drying areas. Its style also includes the
// underlying land/base map; we no longer use OSM's public raster tile server.
const mapStyle = "https://tiles.openwaters.io/seascape/style.json?unit=m";
const openStreetMapAttribution = '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>';

function lineGeometry(points: GeographicPoint[]): Geometry {
  return { type: "MultiLineString", coordinates: splitLineAtAntimeridian(points) };
}

function buildOverlay(state: OverlayState): FeatureCollection<Geometry, OverlayProperties> {
  const features: FeatureCollection<Geometry, OverlayProperties>["features"] = [];
  const point = (coordinates: [number, number], kind: OverlayProperties["kind"], label: string) => ({
    type: "Feature" as const,
    properties: { kind, label },
    geometry: { type: "Point" as const, coordinates },
  });

  if (state.sights.length === 0) {
    features.push(point([state.assumedPosition.longitude, state.assumedPosition.latitude], "assumed-position", "AP"));
  }
  const bodyColors: Record<CelestialBodyKind, string> = { sun: "#e7b45d", moon: "#91b8d7", planet: "#c59bdd", star: "#8fc7ad" };
  state.sights.forEach((sight, index) => {
    const { geometry, azimuth } = sight;
    const bodyName = sight.bodyName ?? "Sun";
    const color = bodyColors[sight.bodyKind ?? "sun"];
    features.push(point(
      [geometry.assumedPosition.longitude, geometry.assumedPosition.latitude],
      "assumed-position",
      "AP" + (index + 1),
    ));
    const azimuthPoints = sampleGeodesicLine(geometry.assumedPosition, azimuth, 0, 30);
    features.push({
      type: "Feature",
      properties: { kind: "azimuth", label: "Zn" + (index + 1) + " · " + bodyName, color },
      geometry: lineGeometry(azimuthPoints),
    });
    features.push(point(
      [geometry.determinativePoint.longitude, geometry.determinativePoint.latitude],
      "determinative-point",
      "DP" + (index + 1),
    ));
    const inverse = inverseGeodesic(geometry.lineOfPosition.start, geometry.lineOfPosition.end);
    const lopPoints = sampleGeodesicLine(
      geometry.lineOfPosition.start,
      inverse.initialBearing,
      0,
      inverse.distanceNauticalMiles,
    );
    features.push({
      type: "Feature",
      properties: { kind: "line-of-position", label: "LOP" + (index + 1) + " · " + bodyName, color, visible: sight.showLop !== false },
      geometry: lineGeometry(lopPoints),
    });
  });
  if (state.fixRegion && state.fixRegion.length >= 3) {
    const ring = state.fixRegion.map((vertex) => [vertex.longitude, vertex.latitude] as [number, number]);
    ring.push(ring[0]);
    features.push({
      type: "Feature",
      properties: { kind: "fix-region", label: "COCKED HAT" },
      geometry: { type: "Polygon", coordinates: [ring] },
    });
  }
  if (state.fixPosition) {
    features.push(point([state.fixPosition.longitude, state.fixPosition.latitude], "fix", "FIX"));
  }
  return { type: "FeatureCollection", features };
}

function fitSight(map: MapLibreMap, state: OverlayState) {
  if (state.sights.length === 0 && !state.fixPosition) {
    map.easeTo({ center: [state.assumedPosition.longitude, state.assumedPosition.latitude], zoom: 7, duration: 500 });
    return;
  }
  const points: GeographicPoint[] = [...(state.sights.length ? [] : [state.assumedPosition]), ...state.sights.flatMap((sight) => [
    sight.geometry.assumedPosition,
    sight.geometry.determinativePoint,
    sight.geometry.lineOfPosition.start,
    sight.geometry.lineOfPosition.end,
  ])];
  if (state.fixPosition) points.push(state.fixPosition);
  if (state.fixRegion) points.push(...state.fixRegion);
  const longitudes = points.map((point) => unwrapLongitudeNear(point.longitude, state.assumedPosition.longitude));
  const latitudes = points.map((point) => point.latitude);
  map.fitBounds([
    [Math.min(...longitudes), Math.min(...latitudes)],
    [Math.max(...longitudes), Math.max(...latitudes)],
  ], { padding: 70, maxZoom: 10, duration: 500 });
}

export function SightMap({ language, assumedPosition, sights, fixPosition, fixRegion = null }: SightMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const latestStateRef = useRef<OverlayState>({ assumedPosition, sights, fixPosition, fixRegion });
  const [mapStatus, setMapStatus] = useState<"loading" | "ready" | "error">("loading");
  latestStateRef.current = { assumedPosition, sights, fixPosition, fixRegion };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new MapLibreMap({
      container: containerRef.current,
      style: mapStyle,
      center: [latestStateRef.current.assumedPosition.longitude, latestStateRef.current.assumedPosition.latitude],
      zoom: 7,
      maxZoom: 19,
      attributionControl: { compact: false, customAttribution: openStreetMapAttribution },
      cooperativeGestures: true,
    });
    mapRef.current = map;
    map.addControl(new NavigationControl({ visualizePitch: false }), "top-right");
    map.addControl(new ScaleControl({ unit: "nautical" }), "bottom-left");
    map.once("load", () => {
      const initialState = latestStateRef.current;
      map.addSource("celestial-sights", { type: "geojson", data: buildOverlay(initialState) });
      map.addLayer({
        id: "fix-region",
        type: "fill",
        source: "celestial-sights",
        filter: ["==", ["get", "kind"], "fix-region"],
        paint: { "fill-color": "#8ed1ae", "fill-opacity": 0.16, "fill-outline-color": "#8ed1ae" },
      });
      map.addLayer({
        id: "sight-azimuth",
        type: "line",
        source: "celestial-sights",
        filter: ["==", ["get", "kind"], "azimuth"],
        paint: { "line-color": ["coalesce", ["get", "color"], "#d7ad67"], "line-width": 2, "line-dasharray": [2, 1.5], "line-opacity": 0.75 },
      });
      map.addLayer({
        id: "sight-lop",
        type: "line",
        source: "celestial-sights",
        filter: ["all", ["==", ["get", "kind"], "line-of-position"], ["==", ["get", "visible"], true]],
        paint: { "line-color": ["coalesce", ["get", "color"], "#76b7d0"], "line-width": 3 },
      });
      map.addLayer({
        id: "sight-points",
        type: "circle",
        source: "celestial-sights",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": ["match", ["get", "kind"], "fix", 8, 6],
          "circle-color": ["match", ["get", "kind"], "assumed-position", "#f0f3f5", "determinative-point", "#76b7d0", "fix", "#8ed1ae", "#f0f3f5"],
          "circle-stroke-color": "#071827",
          "circle-stroke-width": 2,
        },
      });
      map.addLayer({
        id: "sight-labels",
        type: "symbol",
        source: "celestial-sights",
        filter: ["==", ["geometry-type"], "Point"],
        layout: { "text-field": ["get", "label"], "text-size": 11, "text-offset": [0, 1.4], "text-anchor": "top" },
        paint: { "text-color": "#e9f1f3", "text-halo-color": "#071827", "text-halo-width": 1.5 },
      });
      fitSight(map, initialState);
      setMapStatus("ready");
    });
    map.on("error", (event) => {
      if (event.error) setMapStatus("error");
    });
    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const updateOverlay = () => {
      const source = map.getSource("celestial-sights") as GeoJSONSource | undefined;
      if (!source) return;
      const state = latestStateRef.current;
      source.setData(buildOverlay(state));
      fitSight(map, state);
    };
    if (map.isStyleLoaded()) updateOverlay();
    else map.once("load", updateOverlay);
    return () => { map.off("load", updateOverlay); };
  }, [assumedPosition, sights, fixPosition, fixRegion]);

  return (
    <div className="map-frame">
      <div ref={containerRef} className="sight-map" aria-label={translate("Interactive map showing multiple celestial lines of position and the estimated fix", language)} />
      {mapStatus === "loading" && <div className="map-overlay-state">{translate("Loading map tiles…", language)}</div>}
      {mapStatus === "error" && <div className="map-overlay-state map-error">{translate("Some map resources could not be loaded. Check the network connection.", language)}</div>}
      <div className="map-disclaimer">{translate("BATHYMETRY REFERENCE · NOT FOR NAVIGATION", language)}</div>
    </div>
  );
}
