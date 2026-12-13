#!/usr/bin/env node
// Read Andrew Teale's Local Elections Archive Project (LEAP) results pages for
// 4 May 2023, for every council in data/identity/wards-2027.json that elects
// in parts (thirds or halves) or has a ward with no 2023 result on hand.
//
// Why: seats up in 2027 for a council elected in parts are the seats filled at
// the 2023 ordinary poll. Democracy Club's results feed holds only contested
// ballots, so a ward returned unopposed is missing from it, and it does not
// say when a second seat at the same poll filled a casual vacancy. LEAP's
// council pages list every ward polled in 2023, give the seats filled where it
// is more than one ("Ardwick (2)"), and name the vacancy ("[Resignation of
// ...]"). This is a second, independent source for each ward.
//
// LEAP is published under CC BY-SA 3.0 (Andrew Teale). Its robots.txt
// disallows only its upload pages and sets no crawl delay; this script waits
// three seconds between requests anyway and never refetches a cached page.
//
// Output: .cache/wards-2027/leap2023/<id>.html   (raw pages, not committed)
//         data/identity/wards-2027-leap-2023.json (parsed ward lists, committed)
//
// Usage: node scripts/wards-2027-fetch-leap2023.mjs [--offline]
// (--offline parses the cache only and fetches nothing.)

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { slugify, looseSlug } from "./lib/wards-2027-lib.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, ".cache/wards-2027/leap2023");
const OUT = join(ROOT, "data/identity/wards-2027-leap-2023.json");
const BASE = "https://www.andrewteale.me.uk";
const INDEX = `${BASE}/leap/councils/2023/`;
const UA = "Mozilla/5.0 (compatible; ukelections-research)";
const offline = process.argv.includes("--offline");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&#0?39;|&rsquo;|&#8217;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

async function cached(name, url) {
  const file = join(DIR, name);
  if (existsSync(file)) return readFileSync(file, "utf8");
  if (offline) throw new Error(`not cached: ${url}`);
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  await sleep(3000);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  const t = await res.text();
  writeFileSync(file, t);
  return t;
}

// LEAP abbreviates some council names on its index ("W. Oxon.", "N. Kesteven").
const ABBREV = [[/^W\. /, "West "], [/^E\. /, "East "], [/^N\. /, "North "], [/^S\. /, "South "], [/^N\.E\. /, "North East "], [/^N\.W\. /, "North West "],
  [/ Oxon\.$/, " Oxfordshire"], [/ Lincs\.$/, " Lincolnshire"], [/ Leics\.$/, " Leicestershire"], [/ Herts\.$/, " Hertfordshire"], [/ Hants\.$/, " Hampshire"],
  [/ Staffs\.$/, " Staffordshire"], [/ Cambs\.$/, " Cambridgeshire"], [/ Warks\.$/, " Warwickshire"], [/ Beds\.$/, " Bedfordshire"], [/ Derbys\.?$/, " Derbyshire"],
  [/ Northants\.$/, " Northamptonshire"], [/ Lancs\.$/, " Lancashire"], [/ Notts\.$/, " Nottinghamshire"], [/ Glos\.$/, " Gloucestershire"], [/ Worcs\.$/, " Worcestershire"], [/ Bucks\.$/, " Buckinghamshire"]];
export function expandCouncil(name) {
  let n = name;
  for (const [re, to] of ABBREV) n = n.replace(re, to);
  return n === "Kingston upon Hull" ? "Kingston upon Hull" : n;
}

// One council page: <h4 id="wardN"><a href="/leap/ward/N/">Name (2) [note]</a></h4>
// followed by a table of candidates (th.cand name, td.party, td.votes votes, td.votes %).
export function parseCouncilPage(html) {
  const wards = [];
  const re = /<h4 id="ward(\d+)"><a href="\/leap\/ward\/\d+\/">([^<]*)<\/a><\/h4>([\s\S]*?)(?=<h4 id="ward|<\/body>|$)/g;
  let m;
  while ((m = re.exec(html))) {
    const head = decode(m[2]);
    const notes = [...head.matchAll(/\[([^\]]*)\]/g)].map((x) => x[1].trim());
    const seatsM = head.replace(/\[[^\]]*\]/g, "").match(/\((\d+)\)\s*$/);
    const name = head.replace(/\[[^\]]*\]/g, "").replace(/\(\d+\)\s*$/, "").trim();
    const table = (m[3].match(/<table>[\s\S]*?<\/table>/) || [""])[0];
    // A contested row has <td class="votes">N</td>; an unopposed one has
    // <td class="unop">unop.</td> and an empty votes cell.
    const rows = [...table.matchAll(/<tr>\s*<th class="cand">([^<]*)<\/th>\s*<td class="party">([^<]*)<\/td>\s*<td class="(votes|unop)">([^<]*)<\/td>/g)]
      .map((r) => ({ name: decode(r[1]), party: decode(r[2]), unop: r[3] === "unop", votes: decode(r[4]) }));
    const numeric = rows.filter((r) => !r.unop && /^\d[\d,]*$/.test(r.votes)).length;
    wards.push({
      leap_ward_id: Number(m[1]),
      name,
      seats: seatsM ? Number(seatsM[1]) : 1,
      seats_stated: Boolean(seatsM),
      notes,
      candidates: rows.length,
      unopposed: rows.length > 0 && numeric === 0 && rows.every((r) => r.unop),
    });
  }
  return wards;
}

async function main() {
  mkdirSync(DIR, { recursive: true });
  const wards27 = JSON.parse(readFileSync(join(ROOT, "data/identity/wards-2027.json"), "utf8"));
  const bySlug = new Map();
  for (const w of wards27.wards) (bySlug.get(w.council_slug) || bySlug.set(w.council_slug, []).get(w.council_slug)).push(w);
  const targets = wards27.councils.filter((c) => {
    const ws = bySlug.get(c.slug) || [];
    if (!ws.length) return false;
    if (!/all out/i.test(c.cycle || "") && c.cycle) return true;
    return ws.some((w) => w.seats_up == null && w.boundaries !== "new");
  });

  const index = await cached("index.html", INDEX);
  const links = new Map();
  for (const x of index.matchAll(/<a href="([^"]+)">([^<]+)<\/a>/g)) {
    const n = decode(x[2]);
    if (!links.has(n)) links.set(n, x[1]);
  }
  const byLooseName = new Map([...links].map(([n, href]) => [looseSlug(slugify(expandCouncil(n))), { leap_name: n, href }]));

  const out = { generated_at: null, generator: "scripts/wards-2027-fetch-leap2023.mjs", source: {
    label: "Andrew Teale, Local Elections Archive Project, results for 4 May 2023, one page per council",
    index_url: INDEX, licence: "CC BY-SA 3.0, https://creativecommons.org/licenses/by-sa/3.0/",
  }, councils: [], not_on_leap: [] };
  for (const c of targets) {
    const hit = byLooseName.get(looseSlug(c.slug)) || byLooseName.get(looseSlug(slugify(c.name)));
    if (!hit || !hit.href.startsWith("/leap/results/2023/")) {
      out.not_on_leap.push({ slug: c.slug, reason: hit ? `LEAP's 2023 index links this council to ${hit.href} rather than a LEAP results page` : "no entry in LEAP's 2023 index" });
      continue;
    }
    const id = hit.href.match(/\/(\d+)\/$/)[1];
    const url = `${BASE}${hit.href}`;
    const html = await cached(`${id}.html`, url);
    out.councils.push({ slug: c.slug, leap_name: hit.leap_name, url, page_sha256: createHash("sha256").update(html).digest("hex"), wards: parseCouncilPage(html) });
    process.stdout.write(".");
  }
  out.generated_at = new Date().toISOString().slice(0, 10);
  writeFileSync(OUT, JSON.stringify(out, null, 1) + "\n");
  console.log(`\n${out.councils.length} councils read, ${out.not_on_leap.length} not on LEAP: ${out.not_on_leap.map((x) => x.slug).join(", ")}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
