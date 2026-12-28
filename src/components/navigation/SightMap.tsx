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
import { destinationPoint } from "../services/navigation/geodesy";
import type { GeographicPoint, SightPlotGeometry } from "../services/navigation/geodesy";

setWorkerUrl(workerUrl);

interface SightMapProps {
  assumedPosition: GeographicPoint;
  azimuth: number | null;
  geometry: SightPlotGeometry | null;
}

type OverlayProperties = { kind: "assumed-position" | "azimuth" | "determinative-point" | "line-of-position"; label: string };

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
    const azimuthEnd = destinationPoint(assumedPosition, azimuth, 30);
    features.push({
      type: "Feature",
      properties: { kind: "azimuth", label: "Zn" },
      geometry: {
        type: "LineString",
        coordinates: [
          [assumedPosition.longitude, assumedPosition.latitude],
          [azimuthEnd.longitude, azimuthEnd.latitude],
        ],
      },
    });
  }
  if (geometry) {
    features.push(point(
      [geometry.determinativePoint.longitude, geometry.determinativePoint.latitude],
      "determinative-point",
      "DP",
    ));
    features.push({
      type: "Feature",
      properties: { kind: "line-of-position", label: "LOP" },
      geometry: {
        type: "LineString",
        coordinates: [
          [geometry.lineOfPosition.start.longitude, geometry.lineOfPosition.start.latitude],
          [geometry.lineOfPosition.end.longitude, geometry.lineOfPosition.end.latitude],
        ],
      },
    });
  }
  return { type: "FeatureCollection", features };
}

export function SightMap({ assumedPosition, azimuth, geometry }: SightMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const [mapStatus, setMapStatus] = useState<"loading" | "ready" | "error">("loading");

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = new MapLibreMap({
      container: containerRef.current,
      style: "https://demotiles.maplibre.org/style.json",
      center: [assumedPosition.longitude, assumedPosition.latitude],
      zoom: 7,
      attributionControl: true,
      cooperativeGestures: true,
    });
    mapRef.current = map;
    map.addControl(new NavigationControl({ visualizePitch: false }), "top-right");
    map.addControl(new ScaleControl({ unit: "nautical" }), "bottom-left");
    map.once("load", () => {
      map.addSource("celestial-sight", {
        type: "geojson",
        data: buildOverlay(assumedPosition, azimuth, geometry),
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
          "circle-radius": ["match", ["get", "kind"], "assumed-position", 6, 6],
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
      setMapStatus("ready");
    });
    map.on("error", (event) => {
      if (event.error) setMapStatus("error");
    });
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // The map instance is deliberately created once. Overlay data is updated in the next effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const source = map.getSource("celestial-sight") as GeoJSONSource | undefined;
    if (!source) return;
    source.setData(buildOverlay(assumedPosition, azimuth, geometry));
    if (geometry) {
      map.fitBounds([
        [
          Math.min(assumedPosition.longitude, geometry.lineOfPosition.start.longitude, geometry.lineOfPosition.end.longitude),
          Math.min(assumedPosition.latitude, geometry.lineOfPosition.start.latitude, geometry.lineOfPosition.end.latitude),
        ],
        [
          Math.max(assumedPosition.longitude, geometry.lineOfPosition.start.longitude, geometry.lineOfPosition.end.longitude),
          Math.max(assumedPosition.latitude, geometry.lineOfPosition.start.latitude, geometry.lineOfPosition.end.latitude),
        ],
      ], { padding: 70, maxZoom: 10, duration: 500 });
    } else {
      map.easeTo({ center: [assumedPosition.longitude, assumedPosition.latitude], duration: 500 });
    }
  }, [assumedPosition, azimuth, geometry]);

  return (
    <div className="map-frame">
      <div ref={containerRef} className="sight-map" aria-label="Interactive map showing the assumed position, Sun azimuth, determinative point and line of position" />
      {mapStatus === "loading" && <div className="map-overlay-state">Loading map tiles…</div>}
      {mapStatus === "error" && <div className="map-overlay-state map-error">Map style or tiles could not be loaded. Check the network connection.</div>}
      <div className="map-disclaimer">REFERENCE BASEMAP · NOT A NAUTICAL CHART</div>
    </div>
  );
}