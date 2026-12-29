import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "/azimute-polaris/",
  optimizeDeps: {
    // MapLibre GL JS v6 worker must be bundled by Vite's worker pipeline.
    // Pre-bundling MapLibre can break GeoJSON worker processing in production.
    exclude: ["maplibre-gl"],
  },
});
