#!/usr/bin/env node
/**
 * build-ge-local-strength-signal.mjs: council election results aggregated to
 * 2024 Westminster constituencies, for the GE back-test.
 *
 * Research input only. No page reads the output and nothing here changes the
 * live forecast. Method and checks: docs/ge-model-local-strength-method-2026-11.md.
 *
 * Window: ordinary (not by-election) principal council contests dated after
 * the 12 December 2019 general election and on or before 1 May 2024, the last
 * fieldwork day of UK_WESTMINSTER_2024_MAY_AVERAGE, the polling average the
 * back-test feeds the model. The 2 May 2024 local elections fall outside it.
 *
 * Inputs:
 *   data/history/dc-historic-results.json          Democracy Club results (gitignored)
 *   data/identity/wards-2027-baselines.json        May 2023 full-slate shares for the 2027 councils
 *   .cache/ge-local-strength/ward_contests_v2.csv  Drive library ward matrix: ballot id to ONS code
 *   .cache/ge-local-strength/ward25_to_ced25_lookup.csv  ONS ward 2025 to county division 2025
 *   data/features/lsoa21-to-ward{,-wd23,-wd24,-wd25}.json   ONS LSOA 2021 to ward best-fit
 *   data/features/lsoa21-to-pcon24.json            ONS LSOA 2021 to constituency 2024
 *   data/identity/pcons-ge-next.json, data/identity/parliament-lookup-codes.json
 *   data/geography/lad24-to-region.json
 *
 * Output: data/features/ge-local-strength-signal-2024.json
 */

import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseCsv } from "./lib/wards-2027-lib.mjs";
import {
  SIGNAL_PARTIES, contestLaneShares, laneSharesFromPartyShares,
  latestContestByLsoa, aggregateSeats, councilTotals,
} from "./lib/ge-local-strength-lib.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CACHE = join(ROOT, ".cache/ge-local-strength");
export const WINDOW = { after: "2019-12-12", through: "2024-05-01" };
const OUT = "data/features/ge-local-strength-signal-2024.json";

// Districts abolished in April 2023 (Cumbria, North Yorkshire, Somerset) are
// absent from lad24-to-region.json but still carry the LSOA lookup's 2021 codes.
const ABOLISHED_LAD_REGION = {
  E07000026: "north_west", E07000027: "north_west", E07000028: "north_west",
  E07000029: "north_west", E07000030: "north_west", E07000031: "north_west",
  E07000163: "yorkshire", E07000164: "yorkshire", E07000165: "yorkshire",
  E07000166: "yorkshire", E07000167: "yorkshire", E07000168: "yorkshire",
  E07000187: "south_west", E07000188: "south_west", E07000189: "south_west", E07000246: "south_west",
};
const readJson = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));
const sha = (abs) => createHash("sha256").update(readFileSync(abs)).digest("hex");
const inWindow = (d) => d > WINDOW.after && d <= WINDOW.through;
const r4 = (x) => Math.round(x * 1e4) / 1e4;
const roundMap = (m) => Object.fromEntries(Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, r4(v)]));

function main() {
  // 1. Contest universe.
  const history = readJson("data/history/dc-historic-results.json");
  const dcRows = history.results.filter((r) => r.tier === "local" && !r.is_by_election && inWindow(r.election_date));
  const baselines = readJson("data/identity/wards-2027-baselines.json");
  const matrixPath = join(CACHE, "ward_contests_v2.csv");
  const matrix = parseCsv(readFileSync(matrixPath, "utf8"));
  const gssByBallot = {};
  for (const m of matrix) if (m.gss) gssByBallot[m.ballot_paper_id] = m.gss;

  const raw = [];
  const seen = new Set();
  for (const r of dcRows) {
    const s = contestLaneShares(r.candidates);
    seen.add(r.ballot_paper_id);
    raw.push({ id: r.ballot_paper_id, date: r.election_date, council: r.council_slug, source: "dc", gss: gssByBallot[r.ballot_paper_id] || null, s });
  }
  let supplement = 0;
  for (const w of baselines.wards) {
    const b = w.baseline;
    if (!b?.ballot_paper_id || !inWindow(b.date) || seen.has(b.ballot_paper_id)) continue;
    seen.add(b.ballot_paper_id);
    supplement += 1;
    raw.push({ id: b.ballot_paper_id, date: b.date, council: w.council_slug, source: "wards-2027-baselines", gss: w.gss_code || null, s: laneSharesFromPartyShares(b.shares, b.total_votes) });
  }

  // 2. ONS code to LSOAs.
  const lsoasByCode = new Map();
  const addCode = (code, lsoa) => { if (!lsoasByCode.has(code)) lsoasByCode.set(code, new Set()); lsoasByCode.get(code).add(lsoa); };
  const wardFiles = ["lsoa21-to-ward", "lsoa21-to-ward-wd23", "lsoa21-to-ward-wd24", "lsoa21-to-ward-wd25"];
  const wd25ByLsoa = {};
  for (const f of wardFiles) {
    for (const [lsoa, v] of Object.entries(readJson(`data/features/${f}.json`).lookup)) {
      addCode(v.wd22cd || v.wdcd, lsoa);
      if (f.endsWith("wd25")) wd25ByLsoa[lsoa] = v.wdcd;
    }
  }
  const cedPath = join(CACHE, "ward25_to_ced25_lookup.csv");
  const cedByWd25 = {};
  for (const r of parseCsv(readFileSync(cedPath, "utf8"))) cedByWd25[r.WD25CD] = r.CED25CD;
  const lsoasByCed = new Map();
  for (const [lsoa, wd] of Object.entries(wd25ByLsoa)) {
    const ced = cedByWd25[wd];
    if (!ced) continue;
    if (!lsoasByCed.has(ced)) lsoasByCed.set(ced, new Set());
    lsoasByCed.get(ced).add(lsoa);
  }

  const contests = [];
  const dropped = { no_votes: [], no_code: [], code_without_lsoas: [], scotland: [] };
  const joinedVia = { ward_lookup: 0, ced25_lookup: 0 };
  for (const c of raw) {
    if (!c.s) { dropped.no_votes.push(c.id); continue; }
    if (!c.gss) { dropped.no_code.push(c.id); continue; }
    if (c.gss.startsWith("S")) { dropped.scotland.push(c.id); continue; }
    let lsoas = lsoasByCode.get(c.gss);
    if (lsoas) joinedVia.ward_lookup += 1;
    else if ((lsoas = lsoasByCed.get(c.gss))) joinedVia.ced25_lookup += 1;
    if (!lsoas || !lsoas.size) { dropped.code_without_lsoas.push(`${c.id} ${c.gss}`); continue; }
    contests.push({ id: c.id, date: c.date, council: c.council, source: c.source, gss: c.gss, lsoas: [...lsoas], shares: c.s.shares, stood: c.s.stood, total_votes: c.s.total_votes });
  }

  // 3. Seats and their LSOAs.
  const pcons = readJson("data/identity/pcons-ge-next.json").pcons;
  const codes = readJson("data/identity/parliament-lookup-codes.json").entries;
  const lsoaToPcon = readJson("data/features/lsoa21-to-pcon24.json").lookup;
  const ladRegion = readJson("data/geography/lad24-to-region.json");
  const seatLsoas = new Map();
  const seatLadCount = {};
  for (const [lsoa, v] of Object.entries(lsoaToPcon)) {
    if (!seatLsoas.has(v.pcon24cd)) seatLsoas.set(v.pcon24cd, []);
    seatLsoas.get(v.pcon24cd).push(lsoa);
    const ladCounts = (seatLadCount[v.pcon24cd] ||= {});
    ladCounts[v.lad21cd] = (ladCounts[v.lad21cd] || 0) + 1;
  }
  const byLsoa = latestContestByLsoa(contests);
  const seats = aggregateSeats(seatLsoas, byLsoa);

  // Coverage by local authority (2021 codes, as in the LSOA lookup), England and Wales.
  const ladName = {};
  for (const v of Object.values(readJson("data/features/lsoa21-to-ward.json").lookup)) ladName[v.lad22cd] = v.lad22nm;
  const coverageByLad = {};
  for (const [lsoa, v] of Object.entries(lsoaToPcon)) {
    const o = (coverageByLad[v.lad21cd] ||= { name: ladName[v.lad21cd] || null, lsoas: 0, covered_lsoas: 0 });
    o.lsoas += 1;
    if (byLsoa.has(lsoa)) o.covered_lsoas += 1;
  }

  const regionKey = (name) => name?.toLowerCase().replace("yorkshire and the humber", "yorkshire").replace(/ /g, "_") || null;
  const seatRows = {};
  for (const p of pcons) {
    if (p.country !== "england" && p.country !== "wales") continue;
    const code = p.pcon24cd || codes[p.slug]?.code;
    const agg = seats[code];
    if (!agg) continue;
    // Region: the record's own, else the region of the LAD holding most of the seat's LSOAs.
    let region = p.region;
    if (!region) {
      const top = Object.entries(seatLadCount[code] || {}).sort((a, b) => b[1] - a[1])[0]?.[0];
      region = regionKey(ladRegion[top]?.region_name) || ABOLISHED_LAD_REGION[top] || null;
    }
    seatRows[code] = {
      slug: p.slug, name: p.name, country: p.country, region,
      lsoas: agg.lsoas, covered_lsoas: agg.covered_lsoas, coverage: r4(agg.coverage),
      latest_year_lsoas: agg.by_year, contests: agg.contests,
      shares: roundMap(agg.shares), stood: roundMap(agg.stood),
    };
  }

  // 4. Coverage by region (LSOA counts).
  const coverageByRegion = {};
  for (const s of Object.values(seatRows)) {
    const o = (coverageByRegion[s.region] ||= { seats: 0, lsoas: 0, covered_lsoas: 0, seats_coverage_ge_half: 0, seats_coverage_zero: 0, latest_year_lsoas: {} });
    o.seats += 1; o.lsoas += s.lsoas; o.covered_lsoas += s.covered_lsoas;
    if (s.coverage >= 0.5) o.seats_coverage_ge_half += 1;
    if (s.coverage === 0) o.seats_coverage_zero += 1;
    for (const [y, n] of Object.entries(s.latest_year_lsoas)) o.latest_year_lsoas[y] = (o.latest_year_lsoas[y] || 0) + n;
  }
  for (const o of Object.values(coverageByRegion)) o.coverage = r4(o.covered_lsoas / o.lsoas);

  // 5. Council-wide checks for the validation section: every council whose
  //    contests in one poll cover at least 95% of its LSOAs.
  const councilChecks = [];
  const byCouncilDate = {};
  for (const c of contests) (byCouncilDate[`${c.council}|${c.date}`] ||= []).push(c);
  for (const [k, cs] of Object.entries(byCouncilDate)) {
    if (cs.length < 10) continue;
    const t = councilTotals(cs);
    const [council, date] = k.split("|");
    councilChecks.push({ council, date, contests: cs.length, total_votes: t.total_votes, lsoas: t.lsoas, by_votes: roundMap(t.by_votes), by_lsoa: roundMap(t.by_lsoa) });
  }
  councilChecks.sort((a, b) => (a.council + a.date).localeCompare(b.council + b.date));

  const byDate = {};
  for (const c of contests) {
    const o = (byDate[c.date] ||= { contests: 0, councils: new Set(), dc: 0, supplement: 0 });
    o.contests += 1; o.councils.add(c.council); o[c.source === "dc" ? "dc" : "supplement"] += 1;
  }

  const out = {
    snapshot: {
      generated_at: new Date().toISOString(),
      generator: "scripts/build-ge-local-strength-signal.mjs",
      status: "research input for the GE 2024 back-test; no page reads this file",
      method: "docs/ge-model-local-strength-method-2026-11.md",
      window: WINDOW,
      lanes: [...SIGNAL_PARTIES, "Other"],
      definitions: {
        shares: "Mean over the seat's covered LSOAs of each LSOA's full-slate lane share in its most recent ordinary council contest in the window. Full slate: every candidate's votes summed by lane over all votes cast for candidates. Contests polled on the same day over one LSOA (county division and district ward) are averaged.",
        stood: "Mean over covered LSOAs of whether the lane had a candidate in that LSOA's latest contest (averaged the same way).",
        coverage: "Covered LSOAs over all of the seat's LSOAs in the ONS LSOA 2021 to PCON 2024 lookup. An LSOA is covered when the ward or division holding it under the ONS best-fit lookup has an ordinary contest in the window in the inputs.",
      },
      inputs: {
        "data/history/dc-historic-results.json": { sha256: sha(join(ROOT, "data/history/dc-historic-results.json")), snapshot: history.snapshot?.snapshot_id ?? null },
        "data/identity/wards-2027-baselines.json": { sha256: sha(join(ROOT, "data/identity/wards-2027-baselines.json")) },
        "ward_contests_v2.csv": { sha256: sha(matrixPath), source: "Drive library DOGE/Elections & Demographics/07 Models (Reform propensity)/ward_contests_v2.csv, column gss" },
        "ward25_to_ced25_lookup.csv": { sha256: sha(cedPath), source: "Drive library DOGE/Elections & Demographics/03 Geography and lookups/ward25_to_ced25_lookup.csv (ONS)" },
      },
    },
    contests: {
      raw: raw.length,
      from_dc: dcRows.length,
      from_wards_2027_baselines: supplement,
      used: contests.length,
      joined_via: joinedVia,
      dropped: Object.fromEntries(Object.entries(dropped).map(([k, v]) => [k, { count: v.length, ids: v }])),
      by_date: Object.fromEntries(Object.entries(byDate).sort().map(([d, o]) => [d, { contests: o.contests, councils: o.councils.size, from_dc: o.dc, from_supplement: o.supplement, council_slugs: [...o.councils].sort() }])),
    },
    coverage_by_region: coverageByRegion,
    coverage_by_lad: coverageByLad,
    council_checks: councilChecks,
    seats: seatRows,
  };
  writeFileSync(join(ROOT, OUT), JSON.stringify(out, null, 1) + "\n");
  console.log(`Wrote ${OUT}: ${Object.keys(seatRows).length} seats, ${contests.length} contests used of ${raw.length}`);
  console.log("joined", joinedVia, "dropped", Object.fromEntries(Object.entries(dropped).map(([k, v]) => [k, v.length])));
  for (const [r, o] of Object.entries(coverageByRegion)) console.log(r, o.seats, o.coverage, "ge half", o.seats_coverage_ge_half, "zero", o.seats_coverage_zero, JSON.stringify(o.latest_year_lsoas));
}

main();
