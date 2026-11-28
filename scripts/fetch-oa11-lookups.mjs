#!/usr/bin/env node
/**
 * fetch-oa11-lookups.mjs: the three ONS 2011 Output Area lookups the 2019
 * council signal needs, saved as CSV under .cache/ge-round-two/ (gitignored;
 * the signal file records each one's sha256 and source).
 *
 *   OA11 to PCON11 (Westminster constituencies on the 2010 boundaries, used
 *     at the 2017 and 2019 general elections)
 *   OA11 to WD18 and OA11 to WD19 (wards as at December 2018 and 2019)
 *
 * Source: ONS Open Geography Portal feature services
 * (services1.arcgis.com/ESMARspQHYMw9BZ9), Open Government Licence. Paged
 * 2,000 rows at a time with a pause between requests.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(ROOT, ".cache/ge-round-two");
const BASE = "https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services";
export const OA11_LOOKUPS = {
  "oa11_pcon11.csv": { service: "OA11_PCON11_EER11_EW_LU_529f687ffa0e4f408c9968ae92435e8c", fields: ["OA11CD", "PCON11CD", "PCON11NM"] },
  "oa11_wd18.csv": { service: "OA11_WD18_LAD18_EW_LUv2_ca7c0bbd67284f469bf4b44d136ab2b9", fields: ["OA11CD", "WD18CD", "WD18NM", "LAD18CD"] },
  "oa11_wd19.csv": { service: "OA11_WD19_LAD19_EW_LU_c273f3ba15c6405f83f10e70a180ce98", fields: ["OA11CD", "WD19CD", "WD19NM", "LAD19CD"] },
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const csvCell = (v) => (/[",\n]/.test(String(v ?? "")) ? `"${String(v).replace(/"/g, '""')}"` : String(v ?? ""));

async function fetchAll({ service, fields }) {
  const rows = [];
  for (let offset = 0; ; offset += 2000) {
    const url = `${BASE}/${service}/FeatureServer/0/query?where=1%3D1&outFields=${fields.join(",")}&orderByFields=OA11CD&resultOffset=${offset}&resultRecordCount=2000&f=json`;
    const res = await fetch(url, { headers: { "user-agent": "research-script" } });
    if (!res.ok) throw new Error(`${service} ${offset}: HTTP ${res.status}`);
    const d = await res.json();
    if (d.error) throw new Error(`${service} ${offset}: ${JSON.stringify(d.error)}`);
    for (const f of d.features || []) rows.push(fields.map((k) => f.attributes[k]));
    if (!d.exceededTransferLimit && (d.features || []).length < 2000) break;
    await sleep(250);
  }
  return rows;
}

async function main() {
  mkdirSync(OUT, { recursive: true });
  for (const [file, spec] of Object.entries(OA11_LOOKUPS)) {
    const rows = await fetchAll(spec);
    writeFileSync(join(OUT, file), [spec.fields.join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n") + "\n");
    console.log(`${file}: ${rows.length} rows`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
