import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { rewindFeatures } from "./geoRewind";

/**
 * The ONS BGC (generalised, 20m) wards and county electoral divisions as at May
 * 2026, thinned by scripts/fetch-council-boundaries-bgc.mjs. Every council map
 * is drawn at build time, so the detail costs one parse per build.
 */
export function councilBoundaries(file: "wd26-bgc.geojson" | "ced26-bgc.geojson"): any[] {
  const store = ((globalThis as any).__uke_council_bgc ??= {}) as Record<string, any[]>;
  if (!store[file]) {
    const raw = JSON.parse(readFileSync(resolve(process.cwd(), `data/geography/${file}`), "utf8"));
    store[file] = rewindFeatures(raw.features);
  }
  return store[file];
}
