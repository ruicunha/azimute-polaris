import { readFile, writeFile, readdir } from "node:fs/promises";
import { join } from "node:path";

const assetsDirectory = "dist/assets";
const files = await readdir(assetsDirectory);
const workerFile = files.find((file) => /^maplibre-gl-worker-.*\\.js$/.test(file));

if (!workerFile) {
  throw new Error("MapLibre worker bundle was not emitted to dist/assets.");
}

const workerPath = join(assetsDirectory, workerFile);
let source = await readFile(workerPath, "utf8");

const patches = [
  {
    broken: "_getAvailableImages(t){return this.availableImages[t]||(e=[])}",
    fixed: "_getAvailableImages(t){let e=this.availableImages[t];return e||(e=[]),e}",
  },
  {
    broken: "_getLayerIndex(t){return this.layerIndexes[t]||(e=this.layerIndexes[t]=new mb)}",
    fixed: "_getLayerIndex(t){let e=this.layerIndexes[t];return e||(e=this.layerIndexes[t]=new mb),e}",
  },
];

for (const { broken, fixed } of patches) {
  const occurrences = source.split(broken).length - 1;
  if (occurrences !== 1) {
    throw new Error(
      `Unexpected MapLibre worker bundle: expected one occurrence of a known broken helper, found ${occurrences}. Inspect the worker before changing this compatibility patch.`,
    );
  }
  source = source.replace(broken, fixed);
}

await writeFile(workerPath, source);
console.log(`Patched MapLibre worker runtime helpers in ${workerFile}.`);
