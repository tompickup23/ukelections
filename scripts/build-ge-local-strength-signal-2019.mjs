#!/usr/bin/env node
/**
 * build-ge-local-strength-signal-2019.mjs: council election results between
 * the 2017 and 2019 general elections, carried to the 650 constituencies of
 * the 2010 boundaries, for the 2019 back-test.
 *
 * The 2019 counterpart of scripts/build-ge-local-strength-signal.mjs (which
 * builds the 2024 signal), with the same lane shares, the same "latest
 * contest per small area" rule and the same coverage definition, but on 2011
 * Output Areas, because the 2019 seats and the 2018 and 2019 wards are
 * described by ONS 2011-based lookups.
 *
 * Research input only. No page reads the output and nothing here changes the
 * live forecast. Specification: docs/ge-model-round-two-spec-2026-11.md,
 * section 3.
 *
 * Window: ordinary (not by-election) principal council contests dated after
 * the 8 June 2017 general election and on or before 9 October 2019, the last
 * fieldwork day of the 2019 back-test's polling average
 * (scripts/run-ge-backtest-2019.mjs, GB_2019_WINDOW). In practice that is the
 * May 2018 and May 2019 local elections in England; Wales and Scotland held
 * none in the window.
 *
 * Inputs:
 *   data/history/dc-historic-results.json          Democracy Club results (gitignored)
 *   .cache/ge-local-strength/ward_contests_v2.csv  Drive library ward matrix: ballot id to ONS ward code and district
 *   data/geography/lad24-to-region.json            district names, for councils the matrix does not place
 *   .cache/ge-round-two/oa11_wd18.csv, oa11_wd19.csv, oa11_pcon11.csv
 *                                                  ONS lookups, fetched by scripts/fetch-oa11-lookups.mjs
 *
 * Output: data/features/ge-local-strength-signal-2019.json
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseCsv } from "./lib/wards-2027-lib.mjs";
import { SIGNAL_PARTIES, contestLaneShares, latestContestByLsoa, aggregateSeats } from "./lib/ge-local-strength-lib.mjs";
import { OA11_LOOKUPS } from "./fetch-oa11-lookups.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const WINDOW_2019 = { after: "2017-06-08", through: "2019-10-09" };
const OUT = "data/features/ge-local-strength-signal-2019.json";
const readJson = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const sha = (abs) => createHash("sha256").update(readFileSync(abs)).digest("hex");
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const roundMap = (m) => Object.fromEntries(Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, r4(v)]));

/** Seat slug from an ONS 2010-boundary constituency name, as Democracy Club writes it. */
export function slugFromPconName(name) {
  return String(name || "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// The ONS service returns one name mis-encoded ("Ynys M\u00b6n" for Ynys M\u00f4n);
// the code is unambiguous, so it is mapped by code.
const SLUG_BY_CODE = { W07000041: "ynys-mon" };

function main() {
  const history = readJson("data/history/dc-historic-results.json");
  const inWindow = (d) => d > WINDOW_2019.after && d <= WINDOW_2019.through;
  const dcRows = history.results.filter((r) => r.tier === "local" && !r.is_by_election && inWindow(r.election_date));
  const matrixPath = join(ROOT, ".cache/ge-local-strength/ward_contests_v2.csv");
  const gssByBallot = {};
  for (const m of parseCsv(readFileSync(matrixPath, "utf8"))) if (m.gss) gssByBallot[m.ballot_paper_id] = m.gss;

  // Ward to Output Areas, per lookup year. A contest is joined, in order:
  //   1. by the matrix's ONS code, where that code is a ward of the contest's
  //      own year (WD18 for 2018, WD19 for 2019);
  //   2. by ward name inside the council, on the contest's own year: the
  //      matrix stamps current codes on older ballots, and wards redrawn
  //      since (all of London in 2022) carry a code the 2018 lookup lacks.
  //      The council's district code comes from its own contests joined in
  //      step 1, else the matrix's lad_cd, else data/geography/lad24-to-region.json
  //      by name. A name must be unique inside the district;
  //   3. by the matrix's code in the other year's lookup.
  const cache = (f) => join(ROOT, ".cache/ge-round-two", f);
  const L = {};
  for (const [f, y, cd, nm, lad] of [["oa11_wd18.csv", 2018, "WD18CD", "WD18NM", "LAD18CD"], ["oa11_wd19.csv", 2019, "WD19CD", "WD19NM", "LAD19CD"]]) {
    const o = (L[y] = { oas: new Map(), lad: {}, byName: new Map(), dupNames: new Set() });
    for (const r of parseCsv(readFileSync(cache(f), "utf8"))) {
      if (!o.oas.has(r[cd])) o.oas.set(r[cd], new Set());
      o.oas.get(r[cd]).add(r.OA11CD);
      o.lad[r[cd]] = r[lad];
      const key = `${r[lad]}|${slugFromPconName(r[nm])}`;
      if (o.byName.has(key) && o.byName.get(key) !== r[cd]) o.dupNames.add(key);
      o.byName.set(key, r[cd]);
    }
  }
  const yearOf = (r) => (r.election_date < "2019-01-01" ? 2018 : 2019);
  const matrixRow = {};
  for (const m of parseCsv(readFileSync(matrixPath, "utf8"))) matrixRow[m.ballot_paper_id] = m;
  const ladByName = {};
  for (const [code, v] of Object.entries(readJson("data/geography/lad24-to-region.json"))) ladByName[slugFromPconName(v.lad_name)] = code;
  const councilLads = {};
  for (const r of dcRows) {
    const g = gssByBallot[r.ballot_paper_id];
    const o = L[yearOf(r)];
    if (g && o.oas.has(g)) (councilLads[r.council_slug] ||= new Set()).add(o.lad[g]);
  }
  const joinedVia = { code_same_year: 0, name_in_council: 0, code_other_year: 0 };
  function wardFor(r) {
    const y = yearOf(r);
    const o = L[y];
    const g = gssByBallot[r.ballot_paper_id];
    if (g && o.oas.has(g)) { joinedVia.code_same_year += 1; return o.oas.get(g); }
    const lads = new Set([...(councilLads[r.council_slug] || []), matrixRow[r.ballot_paper_id]?.lad_cd, ladByName[r.council_slug]].filter(Boolean));
    for (const lad of lads) {
      const key = `${lad}|${r.ward_slug}`;
      if (o.byName.has(key) && !o.dupNames.has(key)) { joinedVia.name_in_council += 1; return o.oas.get(o.byName.get(key)); }
    }
    const other = L[y === 2018 ? 2019 : 2018];
    if (g && other.oas.has(g)) { joinedVia.code_other_year += 1; return other.oas.get(g); }
    return null;
  }

  const contests = [];
  const dropped = { no_votes: [], not_joined: [] };
  for (const r of dcRows) {
    const s = contestLaneShares(r.candidates);
    if (!s) { dropped.no_votes.push(r.ballot_paper_id); continue; }
    const oas = wardFor(r);
    if (!oas?.size) { dropped.not_joined.push(r.ballot_paper_id); continue; }
    contests.push({ id: r.ballot_paper_id, date: r.election_date, council: r.council_slug, lsoas: [...oas], shares: s.shares, stood: s.stood, total_votes: s.total_votes });
  }

  const seatOas = new Map();
  const seatName = {};
  for (const r of parseCsv(readFileSync(cache("oa11_pcon11.csv"), "utf8"))) {
    if (!seatOas.has(r.PCON11CD)) seatOas.set(r.PCON11CD, []);
    seatOas.get(r.PCON11CD).push(r.OA11CD);
    seatName[r.PCON11CD] = r.PCON11NM;
  }
  const byOa = latestContestByLsoa(contests);
  const agg = aggregateSeats(seatOas, byOa);

  const slugs2019 = new Set(history.results.filter((r) => r.year === 2019 && r.tier === "parl" && !r.is_by_election).map((r) => r.ward_slug));
  const seats = {};
  const unmatched = [];
  for (const [code, a] of Object.entries(agg)) {
    const slug = SLUG_BY_CODE[code] || slugFromPconName(seatName[code]);
    if (!slugs2019.has(slug)) { unmatched.push(`${code} ${seatName[code]} -> ${slug}`); continue; }
    seats[slug] = {
      pcon11cd: code, name: seatName[code], country: code.startsWith("W") ? "wales" : "england",
      oas: a.lsoas, covered_oas: a.covered_lsoas, coverage: r4(a.coverage),
      latest_year_oas: a.by_year, contests: a.contests,
      shares: roundMap(a.shares), stood: roundMap(a.stood),
    };
  }
  const coverageByCountry = {};
  for (const s of Object.values(seats)) {
    const o = (coverageByCountry[s.country] ||= { seats: 0, oas: 0, covered_oas: 0, seats_coverage_ge_half: 0, seats_coverage_zero: 0, latest_year_oas: {} });
    o.seats += 1; o.oas += s.oas; o.covered_oas += s.covered_oas;
    if (s.coverage >= 0.5) o.seats_coverage_ge_half += 1;
    if (s.coverage === 0) o.seats_coverage_zero += 1;
    for (const [y, n] of Object.entries(s.latest_year_oas)) o.latest_year_oas[y] = (o.latest_year_oas[y] || 0) + n;
  }
  for (const o of Object.values(coverageByCountry)) o.coverage = r4(o.covered_oas / o.oas);
  const byDate = {};
  for (const c of contests) { const o = (byDate[c.date] ||= { contests: 0, councils: new Set() }); o.contests += 1; o.councils.add(c.council); }

  const out = {
    snapshot: {
      generated_at: new Date().toISOString(),
      generator: "scripts/build-ge-local-strength-signal-2019.mjs",
      status: "research input for the GE 2019 back-test; no page reads this file",
      specification: "docs/ge-model-round-two-spec-2026-11.md",
      window: WINDOW_2019,
      lanes: [...SIGNAL_PARTIES, "Other"],
      definitions: {
        shares: "Mean over the seat's covered 2011 Output Areas of each area's full-slate lane share in its most recent ordinary council contest in the window. Full slate: every candidate's votes summed by lane over all votes cast for candidates.",
        stood: "Mean over covered Output Areas of whether the lane had a candidate in that area's latest contest.",
        coverage: "Covered Output Areas over all of the seat's Output Areas in the ONS OA11 to PCON11 lookup. An area is covered when the ward holding it (ONS OA11 to WD19 lookup, else OA11 to WD18) has an ordinary contest in the window.",
      },
      inputs: {
        "data/history/dc-historic-results.json": { sha256: sha(join(ROOT, "data/history/dc-historic-results.json")), snapshot: history.snapshot?.snapshot_id ?? null },
        "ward_contests_v2.csv": { sha256: sha(matrixPath), source: "Drive library DOGE/Elections & Demographics/07 Models (Reform propensity)/ward_contests_v2.csv, columns gss and lad_cd" },
        "data/geography/lad24-to-region.json": { sha256: sha(join(ROOT, "data/geography/lad24-to-region.json")) },
        ...Object.fromEntries(Object.entries(OA11_LOOKUPS).map(([f, s]) => [f, { sha256: sha(cache(f)), source: `ONS Open Geography Portal, services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/${s.service}/FeatureServer/0 (Open Government Licence), fetched by scripts/fetch-oa11-lookups.mjs` }])),
      },
    },
    contests: {
      from_dc: dcRows.length,
      used: contests.length,
      joined_via: joinedVia,
      dropped: Object.fromEntries(Object.entries(dropped).map(([k, v]) => [k, { count: v.length, ids: v }])),
      by_date: Object.fromEntries(Object.entries(byDate).sort().map(([d, o]) => [d, { contests: o.contests, councils: o.councils.size }])),
    },
    seats_unmatched_to_2019_results: unmatched,
    coverage_by_country: coverageByCountry,
    seats,
  };
  writeFileSync(join(ROOT, OUT), JSON.stringify(out, null, 1) + "\n");
  console.log(`Wrote ${OUT}: ${Object.keys(seats).length} seats, ${contests.length} contests used of ${dcRows.length}; unmatched ${unmatched.length}`, JSON.stringify(joinedVia));
  console.log("dropped", Object.fromEntries(Object.entries(dropped).map(([k, v]) => [k, v.length])));
  console.log(JSON.stringify(coverageByCountry));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
