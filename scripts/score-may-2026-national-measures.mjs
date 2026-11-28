#!/usr/bin/env node
/**
 * score-may-2026-national-measures.mjs: score this site's published May 2026
 * local forecast on the measures other forecasters published for themselves.
 *
 *   1. National seat totals: every seat in a ward goes to the forecast ward
 *      leader, summed over the wards scored, against seats won. Error is the
 *      root mean square error in seats over Reform UK, Labour, Conservative,
 *      Liberal Democrats and Green Party.
 *   2. Council vote share: ward shares weighted by valid votes into a council
 *      share, then the mean absolute error in points over the same five
 *      parties, on three council sets (all councils; London and West
 *      Midlands; London and Birmingham). Largest party right is counted too.
 *
 * The forecast is the polling-day version, read with `git show` at commit
 * 5e85c84 and checked against its sha256, so the score cannot drift with the
 * working tree. Actuals: data/results/may-2026/local-and-mayor.merged.json.
 * Council regions: data/identity/ukplaces-places.json, by slug.
 *
 * Ported from the one-off scorer of 27 November 2026 (published arm only; the
 * research arms need the research cache, which is not in the repository).
 * Output: data/transparency/may-2026-national-measures.json. No build clock.
 *
 *   node scripts/score-may-2026-national-measures.mjs          # write
 *   node scripts/score-may-2026-national-measures.mjs --check  # fail if stale
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = "data/transparency/may-2026-national-measures.json";
export const PUBLISHED_COMMIT = "5e85c84";
export const PUBLISHED_SHA = "566868149ccbdf67015bcf8d70656f2f34a300b16bf3b964cd9835f8e00139e5";
const ACTUALS = "data/results/may-2026/local-and-mayor.merged.json";
const PLACES = "data/identity/ukplaces-places.json";
const MAIN = ["Reform UK", "Labour", "Conservative", "Liberal Democrats", "Green Party"];
const LANES = [...MAIN, "Others"];

const pool = (label) => (MAIN.includes(label) ? label : "Others");
function pooled(shares) {
  const out = Object.fromEntries(LANES.map((l) => [l, 0]));
  for (const [k, v] of Object.entries(shares || {})) out[pool(k)] += Number(v) || 0;
  const t = Object.values(out).reduce((a, b) => a + b, 0);
  if (!(t > 0)) return null;
  for (const l of LANES) out[l] /= t;
  return out;
}
const top = (s, lanes = LANES) => lanes.reduce((best, l) => (s[l] > (s[best] ?? -1) ? l : best), lanes[0]);

export function loadPublished() {
  const buf = execFileSync("git", ["show", `${PUBLISHED_COMMIT}:data/predictions/may-2026/local-and-mayor.json`], {
    cwd: REPO,
    maxBuffer: 512 * 1024 * 1024,
  });
  const sha = createHash("sha256").update(buf).digest("hex");
  if (sha !== PUBLISHED_SHA) throw new Error(`published forecast hash ${sha} does not match ${PUBLISHED_SHA}`);
  return JSON.parse(buf.toString("utf8")).predictions;
}

export function score() {
  const pub = loadPublished();
  const act = JSON.parse(readFileSync(join(REPO, ACTUALS), "utf8")).by_ballot;
  const places = JSON.parse(readFileSync(join(REPO, PLACES), "utf8"));
  const regionBySlug = {};
  for (const p of Object.values(places)) if (p?.slug && p.region) regionBySlug[p.slug] ??= p.region;

  const ids = Object.keys(act).filter((k) => k.startsWith("local.") && !act[k].is_by_election);
  const forecast = {};
  for (const i of ids) {
    const p = pub[i]?.prediction;
    if (!p) continue;
    const s = pooled(Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v?.pct ?? 0])));
    if (s) forecast[i] = s;
  }

  // 1. Seat totals.
  const fSeats = Object.fromEntries(LANES.map((l) => [l, 0]));
  const aSeats = Object.fromEntries(LANES.map((l) => [l, 0]));
  let seats = 0;
  let wardsSeats = 0;
  for (const i of ids) {
    const f = forecast[i];
    const winners = act[i].winners || [];
    if (!f || !winners.length || !pooled(act[i].vote_shares)) continue;
    wardsSeats += 1;
    seats += winners.length;
    fSeats[top(f)] += winners.length;
    for (const w of winners) aSeats[w?.party_canonical ? pool(w.party_canonical) : "Others"] += 1;
  }
  const seatError = Object.fromEntries(LANES.map((l) => [l, fSeats[l] - aSeats[l]]));
  const rmse = Math.sqrt(MAIN.reduce((a, l) => a + seatError[l] ** 2, 0) / MAIN.length);
  const seatsInFile = ids.reduce((a, i) => a + (act[i].winners || []).length, 0);

  // 2. Council vote share.
  const byCouncil = {};
  for (const i of ids) {
    const f = forecast[i];
    const a = pooled(act[i].vote_shares);
    const w = Number(act[i].total_valid_votes) || 0;
    if (!f || !a || !(w > 0)) continue;
    (byCouncil[act[i].council_slug] ||= []).push({ f, a, w });
  }
  const councils = Object.keys(byCouncil).sort();
  const london = councils.filter((c) => regionBySlug[c] === "London");
  const westMidlands = councils.filter((c) => regionBySlug[c] === "West Midlands");
  const unmapped = councils.filter((c) => !regionBySlug[c]);
  const councilScore = (set) => {
    const errs = [];
    let largest = 0;
    for (const c of set) {
      const rows = byCouncil[c];
      const tw = rows.reduce((s, r) => s + r.w, 0);
      const f = {};
      const a = {};
      for (const l of LANES) {
        f[l] = rows.reduce((s, r) => s + r.f[l] * r.w, 0) / tw;
        a[l] = rows.reduce((s, r) => s + r.a[l] * r.w, 0) / tw;
      }
      for (const l of MAIN) errs.push(Math.abs(f[l] - a[l]) * 100);
      if (top(f, MAIN) === top(a, MAIN)) largest += 1;
    }
    return {
      councils: set.length,
      mae_pts: Math.round((errs.reduce((s, e) => s + e, 0) / errs.length) * 100) / 100,
      largest_party_right: largest,
    };
  };

  return {
    about:
      "This site's published May 2026 local forecast (polling-day version) scored on the measures other forecasters published for themselves. These are indications: each rival's own definition may differ, so they are not a common-basis score.",
    generated_by: "scripts/score-may-2026-national-measures.mjs",
    forecast: {
      label: "Polling-day version, 7 May 2026",
      commit: PUBLISHED_COMMIT,
      sha256: PUBLISHED_SHA,
      file: "data/predictions/may-2026/local-and-mayor.json",
    },
    actuals: ACTUALS,
    parties: MAIN,
    seat_totals: {
      rule: "Every seat in a ward goes to the forecast ward leader; a ward is scored when it has a forecast, a vote share result and a list of winners.",
      measure: "Root mean square error in seats over the five parties.",
      wards: wardsSeats,
      seats_scored: seats,
      seats_in_results_file: seatsInFile,
      forecast_seats: fSeats,
      actual_seats: aSeats,
      error_by_party: seatError,
      rmse_five: Math.round(rmse * 10) / 10,
    },
    council_vote_share: {
      rule: "Ward shares weighted by valid votes into one share per council; mean absolute error in points over the five parties, over every council in the set.",
      region_source: PLACES,
      unmapped_councils: unmapped,
      all_councils: councilScore(councils),
      london_and_west_midlands: councilScore([...london, ...westMidlands].sort()),
      london_and_birmingham: councilScore([...london, ...councils.filter((c) => c === "birmingham")].sort()),
    },
  };
}

function main() {
  const out = `${JSON.stringify(score(), null, 2)}\n`;
  const path = join(REPO, OUT);
  if (process.argv.includes("--check")) {
    const now = readFileSync(path, "utf8");
    if (now !== out) {
      console.error(`${OUT} is stale: run node scripts/score-may-2026-national-measures.mjs`);
      process.exit(1);
    }
    console.log(`${OUT} is up to date`);
    return;
  }
  writeFileSync(path, out);
  console.log(`Wrote ${OUT}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
