#!/usr/bin/env node
/**
 * run-ge-backtest-local-strength.mjs: the GE 2024 back-test with the council
 * local strength step (arms L1 and L2) beside the current arm (C).
 *
 * Specification: docs/ge-model-local-strength-spec-2026-11.md (committed
 * before the run). Research only; nothing here changes the live forecast or
 * the default back-test.
 *
 *   node scripts/run-ge-backtest-local-strength.mjs --check   reproduce C and report how often the step fires; scores no arm
 *   node scripts/run-ge-backtest-local-strength.mjs           the scored run (once)
 *
 * Output (scored run): data/backtests/ge-2024-local-strength.json
 */

import { writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { predictConstituencyGE } from "../src/lib/electionModel.js";
import { UK_WESTMINSTER_2019_GE_RESULT, UK_WESTMINSTER_2024_MAY_AVERAGE } from "../src/lib/nationalPolling.js";
import {
  LOCAL_STRENGTH_WEIGHT, LOCAL_STRENGTH_PARTIES_ALL, LOCAL_STRENGTH_PARTIES_CONCENTRATED,
  localStrengthInputs, localStrengthCentres,
} from "../src/lib/geLocalStrength.js";
import { readJson, pcononicalShares, buildIndex, metrics, actualWinnerOf, candidateWinner } from "./run-ge-backtest.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = "data/backtests/ge-2024-local-strength.json";
export const CURRENT_ARM = { seats_called: 505, seats: 649, major_party_mae_avg: 0.05060426831906513 };
export const ENGLISH_REGIONS = ["north_east", "north_west", "yorkshire", "east_midlands", "west_midlands", "east_of_england", "london", "south_east", "south_west"];
export const ARMS = {
  C: null,
  L1: { parties: LOCAL_STRENGTH_PARTIES_ALL, weight: LOCAL_STRENGTH_WEIGHT },
  L2: { parties: LOCAL_STRENGTH_PARTIES_CONCENTRATED, weight: LOCAL_STRENGTH_WEIGHT },
};

/** Seats with their base and actual shares, as runBacktest builds them for 2019 to 2024. */
export function backtestSeats({ pcons, dcResults, notional2019 }) {
  const baseIdx = buildIndex(dcResults, 2019);
  const targetIdx = buildIndex(dcResults, 2024);
  const seats = [];
  for (const pcon of pcons) {
    const targetRecord = targetIdx[pcon.slug];
    if (!targetRecord) continue;
    let baselineShares = null;
    const baseRecord = baseIdx[pcon.slug];
    if (baseRecord) baselineShares = pcononicalShares(baseRecord.candidates || []);
    else {
      const notional = (pcon.pcon24cd && notional2019.by_gss?.[pcon.pcon24cd]) || notional2019.by_slug?.[pcon.slug];
      if (notional?.candidates?.length > 0) baselineShares = pcononicalShares(notional.candidates || []);
    }
    if (!baselineShares) continue;
    const actualShares = pcononicalShares(targetRecord.candidates || []);
    if (!Object.keys(baselineShares).length || !Object.keys(actualShares).length) continue;
    seats.push({ pcon, baselineShares, actualShares, actualWinner: candidateWinner(targetRecord.candidates) });
  }
  return seats;
}

/** Run one arm. arm null is C. Returns { rows, metrics, centres, fired }. */
export function runArm(seats, arm, { pconDemographics, signalBySlug }) {
  let centres = null;
  const inputsBySlug = {};
  if (arm) {
    for (const s of seats) inputsBySlug[s.pcon.slug] = localStrengthInputs(signalBySlug[s.pcon.slug], s.baselineShares, arm.parties);
    centres = localStrengthCentres(Object.values(inputsBySlug));
  }
  const rows = [];
  let fired = 0;
  for (const s of seats) {
    const { pcon } = s;
    const constituency = { name: pcon.name, ge2024: { results: Object.entries(s.baselineShares).map(([party, pct]) => ({ party, pct })) } };
    const opts = {
      useSTM: true,
      geDampening: 1.0,
      demographics: pcon.pcon24cd && pconDemographics ? pconDemographics.by_pcon?.[pcon.pcon24cd] || null : null,
    };
    const inputs = inputsBySlug[pcon.slug];
    if (arm && inputs && Object.keys(inputs).length) opts.localStrength = { inputs, centres, weight: arm.weight };
    const result = predictConstituencyGE(constituency, { aggregate: UK_WESTMINSTER_2024_MAY_AVERAGE.shares, ge2024_baseline: UK_WESTMINSTER_2019_GE_RESULT.shares }, {}, opts);
    if (!result?.prediction) continue;
    if (result.methodology.some((m) => m.step === 2.35)) fired += 1;
    const predicted = {};
    for (const [p, v] of Object.entries(result.prediction)) predicted[p] = v.pct || 0;
    const sig = signalBySlug[pcon.slug];
    rows.push({ slug: pcon.slug, name: pcon.name, country: pcon.country, region: sig?.region || pcon.region, baseline: s.baselineShares, predicted, actual: s.actualShares, actual_winner: s.actualWinner });
  }
  const parties = new Set();
  for (const r of rows) { for (const p of Object.keys(r.actual)) parties.add(p); for (const p of Object.keys(r.predicted)) parties.add(p); }
  return { rows, metrics: metrics(rows, [...parties]), centres, fired };
}

const predWinner = (r) => Object.entries(r.predicted).sort((a, b) => b[1] - a[1])[0]?.[0];

/** Seat totals, correct calls by party and by region. */
export function scoreRows(rows) {
  const called = {}, won = {}, correctByParty = {}, correctByRegion = {};
  let correct = 0;
  for (const r of rows) {
    const p = predWinner(r), a = actualWinnerOf(r);
    called[p] = (called[p] || 0) + 1;
    won[a] = (won[a] || 0) + 1;
    if (p === a) {
      correct += 1;
      correctByParty[a] = (correctByParty[a] || 0) + 1;
      correctByRegion[r.region] = (correctByRegion[r.region] || 0) + 1;
    }
  }
  return { seats: rows.length, correct, called, won, correct_by_party: correctByParty, correct_by_region: correctByRegion };
}

/** The four pass rules of the specification, arm against C. */
export function passRules(arm, base) {
  const d = (k) => (arm.score.correct_by_party[k] || 0) - (base.score.correct_by_party[k] || 0);
  const ld = d("Liberal Democrats");
  const bigTwo = d("Conservative") + d("Labour");
  const regions = Object.fromEntries(ENGLISH_REGIONS.map((r) => [r, (arm.score.correct_by_region[r] || 0) - (base.score.correct_by_region[r] || 0)]));
  const rules = {
    "1_more_seats_called": { pass: arm.score.correct > base.score.correct, arm: arm.score.correct, current: base.score.correct },
    "2_ld_up_not_paid_by_big_two": { pass: ld > 0 && Math.max(0, -bigTwo) <= ld, ld_change: ld, con_plus_lab_change: bigTwo },
    "3_share_error_no_higher": { pass: arm.metrics.major_party_mae_avg <= base.metrics.major_party_mae_avg, arm: arm.metrics.major_party_mae_avg, current: base.metrics.major_party_mae_avg },
    "4_no_english_region_worse_by_more_than_two": { pass: Object.values(regions).every((x) => x >= -2), changes: regions },
  };
  return { rules, passes: Object.values(rules).every((r) => r.pass) };
}

function seatChanges(armRows, baseRows) {
  const base = Object.fromEntries(baseRows.map((r) => [r.slug, r]));
  const gained = [], lost = [];
  for (const r of armRows) {
    const b = base[r.slug];
    const a = actualWinnerOf(r);
    const okArm = predWinner(r) === a, okBase = predWinner(b) === a;
    const entry = { name: r.name, region: r.region, winner: a, current_call: predWinner(b), arm_call: predWinner(r) };
    if (okArm && !okBase) gained.push(entry);
    if (!okArm && okBase) lost.push(entry);
  }
  return { gained, lost };
}

const r4 = (x) => Math.round(x * 1e4) / 1e4;

function main() {
  const check = process.argv.includes("--check");
  const pcons = readJson("data/identity/pcons-ge-next.json").pcons;
  const dcResults = readJson("data/history/dc-historic-results.json").results;
  const notional2019 = readJson("data/history/ge-notional-2019.json");
  const pconDemographics = readJson("data/features/pcon-demographics.json");
  const signal = readJson("data/features/ge-local-strength-signal-2024.json");
  const signalBySlug = {};
  for (const s of Object.values(signal.seats)) signalBySlug[s.slug] = s;
  const seats = backtestSeats({ pcons, dcResults, notional2019 });
  const ctx = { pconDemographics, signalBySlug };

  const C = runArm(seats, null, ctx);
  C.score = scoreRows(C.rows);
  const reproduces = C.score.seats === CURRENT_ARM.seats && C.score.correct === CURRENT_ARM.seats_called && Math.abs(C.metrics.major_party_mae_avg - CURRENT_ARM.major_party_mae_avg) < 1e-12;
  console.log(`C: ${C.score.correct} of ${C.score.seats}, share error ${C.metrics.major_party_mae_avg}; reproduces stm_real_polling: ${reproduces}`);
  if (!reproduces) { console.error("C does not reproduce the current arm; stopping before any scored run."); process.exit(1); }

  if (check) {
    for (const name of ["L1", "L2"]) {
      const inputs = seats.map((s) => localStrengthInputs(signalBySlug[s.pcon.slug], s.baselineShares, ARMS[name].parties));
      const centres = localStrengthCentres(inputs);
      const withStep = inputs.filter((i) => Object.keys(i).length).length;
      console.log(`${name}: step applies in ${withStep} of ${seats.length} seats; centres ${JSON.stringify(Object.fromEntries(Object.entries(centres).map(([p, v]) => [p, r4(v)])))}`);
    }
    return;
  }

  const out = {
    snapshot: {
      generated_at: new Date().toISOString(),
      generator: "scripts/run-ge-backtest-local-strength.mjs",
      specification: "docs/ge-model-local-strength-spec-2026-11.md",
      signal: "data/features/ge-local-strength-signal-2024.json",
      status: "research back-test, run once; the live forecast does not use this step",
      note: "Seats are counted by the 2024 per-candidate winner (actualWinnerOf). Shares are 0 to 1.",
    },
    result_2024: C.score.won,
    arms: {},
  };
  out.arms.C = { description: "current arm (run-ge-backtest.mjs stm_real_polling)", score: C.score, metrics: C.metrics };
  for (const name of ["L1", "L2"]) {
    const A = runArm(seats, ARMS[name], ctx);
    A.score = scoreRows(A.rows);
    const verdict = passRules(A, C);
    const changes = seatChanges(A.rows, C.rows);
    out.arms[name] = {
      parties: ARMS[name].parties, weight: ARMS[name].weight, step_fired_in_seats: A.fired,
      centres: Object.fromEntries(Object.entries(A.centres).map(([p, v]) => [p, r4(v)])),
      score: A.score, metrics: A.metrics, pass_rules: verdict.rules, passes: verdict.passes,
      seats_gained: changes.gained, seats_lost: changes.lost,
      rows: A.rows.map((r) => ({ slug: r.slug, name: r.name, region: r.region, predicted: Object.fromEntries(Object.entries(r.predicted).map(([p, v]) => [p, r4(v)])), actual_winner: r.actual_winner })),
    };
    console.log(`${name}: ${A.score.correct} of ${A.score.seats} (C ${C.score.correct}), share error ${r4(A.metrics.major_party_mae_avg)}, passes ${verdict.passes}`);
    for (const [k, v] of Object.entries(verdict.rules)) console.log(`   ${k}: ${v.pass}`, JSON.stringify(v));
    console.log("   called", JSON.stringify(A.score.called));
    console.log(`   gained ${changes.gained.length}, lost ${changes.lost.length}`);
  }
  console.log("C called", JSON.stringify(C.score.called), "result", JSON.stringify(C.score.won));
  writeFileSync(join(ROOT, OUT), JSON.stringify(out, null, 1) + "\n");
  console.log(`Wrote ${OUT}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
