#!/usr/bin/env node
// Read the Electoral Changes Orders that redrew nine councils for a
// whole-council poll in 2023, after which they return to electing by thirds.
// Each order says how the councillors elected for a ward in 2023 retire: one
// in 2024, one in 2026 and one in 2027. So one seat per ward is up in 2027,
// not the three that the 2023 poll filled.
//
// scripts/wards-2027-fetch-orders.mjs reads only orders made from 2023 to 2026
// that come into force at a later poll, so it did not reach these. The nine
// were found with legislation.gov.uk's title search ("<council> Electoral
// Changes") on 13 December 2026, for the nine councils in wards-2027.json
// whose 2023 poll filled every seat in each ward although the council elects
// by thirds (Bolton, Oldham, Southampton, Stockport, Tameside, Trafford, West
// Lancashire, Wigan, Wolverhampton).
//
// legislation.gov.uk's robots.txt sets Crawl-delay: 5; the script keeps it and
// never refetches a cached order.
//
// Output: .cache/wards-2027/orders/<uksi_YYYY_N>.xml (raw, not committed)
//         data/identity/wards-2027-retirement-orders-2023.json (committed)
//
// Usage: node scripts/wards-2027-fetch-retirement-orders.mjs [--offline]

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { readOrder } from "./lib/wards-2027-orders.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, ".cache/wards-2027/orders");
const OUT = join(ROOT, "data/identity/wards-2027-retirement-orders-2023.json");
const UA = "Mozilla/5.0 (compatible; ukelections-research)";
const offline = process.argv.includes("--offline");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const ORDERS = [
  { council_slug: "bolton", id: "uksi/2022/964", title: "The Bolton (Electoral Changes) Order 2022" },
  { council_slug: "oldham", id: "uksi/2022/778", title: "The Oldham (Electoral Changes) Order 2022" },
  { council_slug: "southampton", id: "uksi/2023/204", title: "The Southampton (Electoral Changes) Order 2023" },
  { council_slug: "stockport", id: "uksi/2022/1135", title: "The Stockport (Electoral Changes) Order 2022" },
  { council_slug: "tameside", id: "uksi/2022/661", title: "The Tameside (Electoral Changes) Order 2022" },
  { council_slug: "trafford", id: "uksi/2022/1375", title: "The Trafford (Electoral Changes) Order 2022" },
  { council_slug: "west-lancashire", id: "uksi/2022/1179", title: "The West Lancashire (Electoral Changes) Order 2022" },
  { council_slug: "wigan", id: "uksi/2022/1372", title: "The Wigan (Electoral Changes) Order 2022" },
  { council_slug: "wolverhampton", id: "uksi/2022/967", title: "The Wolverhampton (Electoral Changes) Order 2022" },
];

async function main() {
  mkdirSync(DIR, { recursive: true });
  const out = { generated_at: new Date().toISOString().slice(0, 10), generator: "scripts/wards-2027-fetch-retirement-orders.mjs", source: "legislation.gov.uk, each order as made (data.xml)", orders: [] };
  for (const o of ORDERS) {
    const file = join(DIR, `${o.id.replace(/\//g, "_")}.xml`);
    if (!existsSync(file)) {
      if (offline) throw new Error(`not cached: ${o.id}`);
      const res = await fetch(`https://www.legislation.gov.uk/${o.id}/made/data.xml`, { headers: { "User-Agent": UA } });
      await sleep(5000);
      if (!res.ok) throw new Error(`${res.status} ${o.id}`);
      writeFileSync(file, await res.text());
    }
    const xml = readFileSync(file, "utf8");
    const title = (xml.match(/<dc:title>([^<]*)<\/dc:title>/) || [])[1] || null;
    const read = readOrder(xml);
    const rt = read.retirement_2027;
    out.orders.push({
      council_slug: o.council_slug, title: o.title, title_in_order: title, url: `https://www.legislation.gov.uk/${o.id}/made`,
      order_sha256: createHash("sha256").update(xml).digest("hex"),
      retirement_2027: rt ? { elected_in: rt.elected_in ?? null, basis: rt.basis, councillors_per_ward: rt.councillors_per_ward ?? null, quote: rt.quote ? rt.quote.replace(/\s*\u2014\s*/g, ": ").replace(/\s*\u2013\s*/g, " to ") : null, schedule_title: rt.schedule_title ?? null, wards: rt.wards ?? null } : null,
    });
    console.log(o.council_slug.padEnd(16), rt ? `${rt.basis} elected_in=${rt.elected_in} per_ward=${rt.councillors_per_ward}` : "NO retirement article read");
  }
  writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
