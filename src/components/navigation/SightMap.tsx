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
  sampleGeodesicLine,
  splitLineAtAntimeridian,
  unwrapLongitudeNear,
} from "../../services/navigation/geodesy";
import type { GeographicPoint, SightPlotGeometry } from "../../services/navigation/geodesy";

setWorkerUrl(workerUrl);

interface SightMapProps {
  assumedPosition: GeographicPoint;
  azimuth: number | null;
  geometry: SightPlotGeometry | null;
}

type OverlayProperties = { kind: "assumed-position" | "azimuth" | "determinative-point" | "line-of-position"; label: string };
type OverlayState = { assumedPosition: GeographicPoint; azimuth: number | null; geometry: SightPlotGeometry | null };

const tileTemplate = import.meta.env.VITE_MAP_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const mapStyle = {
  version: 8 as const,
  sources: {
    "openstreetmap-raster": {
      type: "raster" as const,
      tiles: [tileTemplate],
      tileSize: 256,
      attribution: '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>',
      maxzoom: 19,
    },
  },
  layers: [{ id: "openstreetmap-raster", type: "raster" as const, source: "openstreetmap-raster" }],
};

function lineGeometry(points: GeographicPoint[]): Geometry {
  return { type: "MultiLineString", coordinates: splitLineAtAntimeridian(points) };
}

function buildOverlay(
  assumedPosition: GeographicPoint,
  azimuth: number | null,
  geometry: SightPlotGeometry | null,
): FeatureCollection<Geometry, OverlayProperties> {
  const features: FeatureCollection<Geometry, OverlayProperties>["features"] = [];
  const point = (coordinates: [number, number], kind: OverlayProperties["kind"], label: string) => ({
    type: "Feature" as const,
    properties: { kind, label },
    geometry: { type: "Point" as const, coordinates },
  });

  features.push(point([assumedPosition.longitude, assumedPosition.latitude], "assumed-position", "AP"));
  if (azimuth !== null) {
    const azimuthPoints = sampleGeodesicLine(assumedPosition, azimuth, 0, 30);
    features.push({
      type: "Feature",
      properties: { kind: "azimuth", label: "Zn" },
      geometry: lineGeometry(azimuthPoints),
    });
  }
  if (geometry) {
    features.push(point(
      [geometry.determinativePoint.longitude, geometry.determinativePoint.latitude],
      "determinative-point",
      "DP",
    ));
    const lopPoints = sampleGeodesicLine(
      geometry.determinativePoint,
      geometry.lineOfPosition.bearing,
      -geometry.lineOfPosition.lengthNauticalMiles / 2,
      geometry.lineOfPosition.lengthNauticalMiles / 2,
    );
    features.push({
      type: "Feature",
      properties: { kind: "line-of-position", label: "LOP" },
      geometry: lineGeometry(lopPoints),
    });
  }
  return { type: "FeatureCollection", features };
}

function fitSight(map: MapLibreMap, state: OverlayState) {
  if (!state.geometry) {
    map.easeTo({ center: [state.assumedPosition.longitude, state.assumedPosition.latitude], duration: 500 });
    return;
  }
  const points = [
    state.assumedPosition,
    state.geometry.determinativePoint,
    state.geometry.lineOfPosition.start,
    state.geometry.lineOfPosition.end,
  ];
  const longitudes = points.map((point) => unwrapLongitudeNear(point.longitude, state.assumedPosition.longitude));
  const latitudes = points.map((point) => point.latitude);
  map.fitBounds([
    [Math.min(...longitudes), Math.min(...latitudes)],
    [Math.max(...longitudes), Math.max(...latitudes)],
  ], { padding: 70, maxZoom: 10, duration: 500 });
}

export function SightMap({ assumedPosition, azimuth, geometry }: SightMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const latestStateRef = useRef<OverlayState>({ assumedPosition, azimuth, geometry });
  const [mapStatus, setMapStatus] = useState<"loading" | "ready" | "error">("loading");
  latestStateRef.current = { assumedPosition, azimuth, geometry };

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new MapLibreMap({
      container: containerRef.current,
      style: mapStyle,
      center: [latestStateRef.current.assumedPosition.longitude, latestStateRef.current.assumedPosition.latitude],
      zoom: 7,
      maxZoom: 19,
      attributionControl: { compact: false },
      cooperativeGestures: true,
    });
    mapRef.current = map;
    map.addControl(new NavigationControl({ visualizePitch: false }), "top-right");
    map.addControl(new ScaleControl({ unit: "nautical" }), "bottom-left");
    map.once("load", () => {
      const initialState = latestStateRef.current;
      map.addSource("celestial-sight", {
        type: "geojson",
        data: buildOverlay(initialState.assumedPosition, initialState.azimuth, initialState.geometry),
      });
      map.addLayer({
        id: "sight-azimuth",
        type: "line",
        source: "celestial-sight",
        filter: ["==", ["get", "kind"], "azimuth"],
        paint: { "line-color": "#d7ad67", "line-width": 2.5, "line-dasharray": [2, 1.5] },
      });
      map.addLayer({
        id: "sight-lop",
        type: "line",
        source: "celestial-sight",
        filter: ["==", ["get", "kind"], "line-of-position"],
        paint: { "line-color": "#76b7d0", "line-width": 3 },
      });
      map.addLayer({
        id: "sight-points",
        type: "circle",
        source: "celestial-sight",
        filter: ["==", ["geometry-type"], "Point"],
        paint: {
          "circle-radius": 6,
          "circle-color": ["match", ["get", "kind"], "assumed-position", "#f0f3f5", "determinative-point", "#76b7d0", "#f0f3f5"],
          "circle-stroke-color": "#071827",
          "circle-stroke-width": 2,
        },
      });
      map.addLayer({
        id: "sight-labels",
        type: "symbol",
        source: "celestial-sight",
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
      const source = map.getSource("celestial-sight") as GeoJSONSource | undefined;
      if (!source) return;
      const state = latestStateRef.current;
      source.setData(buildOverlay(state.assumedPosition, state.azimuth, state.geometry));
      fitSight(map, state);
    };
    if (map.isStyleLoaded()) updateOverlay();
    else map.once("load", updateOverlay);
    return () => { map.off("load", updateOverlay); };
  }, [assumedPosition, azimuth, geometry]);

  return (
    <div className="map-frame">
      <div ref={containerRef} className="sight-map" aria-label="Interactive map showing the assumed position, Sun azimuth, determinative point and line of position" />
      {mapStatus === "loading" && <div className="map-overlay-state">Loading map tiles…</div>}
      {mapStatus === "error" && <div className="map-overlay-state map-error">Some map resources could not be loaded. Check the network connection.</div>}
      <div className="map-disclaimer">REFERENCE BASEMAP · NOT A NAUTICAL CHART</div>
    </div>
  );
}
