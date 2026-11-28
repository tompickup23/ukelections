#!/usr/bin/env node
/**
 * run-ge-backtest-nations.mjs: the separate-nations test fixed in
 * docs/ge-model-nations-spec-2026-11.md.
 *
 * Two back-tests, each run once with two arms:
 *   current : the existing arm (every seat moved by the GB poll average
 *             against the UK-wide past result), as run-ge-backtest.mjs
 *             (2024) and run-ge-backtest-2019.mjs (2019) run it.
 *   nations : Scotland and Wales moved by their own polls against their own
 *             base-election result; England by the GB average with Scotland
 *             and Wales taken out, against England's result; Northern
 *             Ireland as in the current arm. Passed as opts.nationPolling.
 * plus a reported-only decomposition arm (gb_consistent): every GB seat moved
 * by the GB poll average against the GB (not UK) base-election result, to
 * separate "past measured on the right area" from "separate nations".
 *
 * --inputs-only prints the polling inputs and scores nothing.
 *
 * Output: data/backtests/ge-nations-2026-11.json
 */
import { writeFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as H from "./lib/ge-backtest-harness.mjs";
import { gb2019Average, uk2017Result, seats2019, nationOf2017, voteTotals } from "./run-ge-backtest-2019.mjs";
import { buildNationPolling, nationPollingFor, toModelKeys } from "../src/lib/geNationSwing.js";
import { UK_WESTMINSTER_2024_MAY_AVERAGE } from "../src/lib/nationalPolling.js";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const r4 = (x) => Math.round(x * 10000) / 10000;
const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r4(v)]));

export const POLL_FILES = {
  2024: { scotland: "data/polling/nations/scotland-westminster-2023-11-01-to-2024-05-01.json", wales: "data/polling/nations/wales-westminster-2023-11-01-to-2024-05-01.json", cutoff: "2024-05-01" },
  2019: { scotland: "data/polling/nations/scotland-westminster-2018-01-01-to-2019-10-09.json", wales: "data/polling/nations/wales-westminster-2018-01-01-to-2019-10-09.json", cutoff: "2019-10-09" },
};

/** Base-election results by nation, and Scotland's and Wales's shares of GB valid votes. */
export function nationResults(dcResults, baseYear) {
  const i17 = H.parlIndex(dcResults, 2017);
  const base = H.parlIndex(dcResults, baseYear);
  const groups = { england: [], scotland: [], wales: [], northern_ireland: [] };
  for (const [slug, r] of Object.entries(base)) groups[nationOf2017(i17[slug] || r)].push(r);
  const t = Object.fromEntries(Object.entries(groups).map(([k, rs]) => [k, voteTotals(rs)]));
  const gbTotal = t.england.total + t.scotland.total + t.wales.total;
  const gbShares = {};
  for (const k of ["england", "scotland", "wales"]) for (const [p, v] of Object.entries(t[k].shares)) gbShares[p] = (gbShares[p] || 0) + (v * t[k].total) / gbTotal;
  return {
    past: { england: t.england.shares, scotland: t.scotland.shares, wales: t.wales.shares, gb: gbShares },
    weights: { scotland: t.scotland.total / gbTotal, wales: t.wales.total / gbTotal },
    seats: Object.fromEntries(Object.entries(groups).map(([k, rs]) => [k, rs.length])),
  };
}

export function inputsFor(year, dcResults) {
  const f = POLL_FILES[year];
  const baseYear = year === 2024 ? 2019 : 2017;
  const nr = nationResults(dcResults, baseYear);
  const gbNow = year === 2024 ? UK_WESTMINSTER_2024_MAY_AVERAGE.shares : gb2019Average().shares;
  const sFile = H.readJson(f.scotland);
  const wFile = H.readJson(f.wales);
  const np = buildNationPolling({ gbNow, scotlandPolls: sFile.polls, walesPolls: wFile.polls, cutoff: f.cutoff, past: nr.past, weights: nr.weights });
  return { year, baseYear, cutoff: f.cutoff, gbNow, nr, np, sources: { scotland: { file: f.scotland, ...sFile.source }, wales: { file: f.wales, ...wFile.source } } };
}

function describeInputs(inp) {
  const pollList = (sel) => sel.polls.map((p) => ({ fieldwork: p.fieldwork_cell, fieldwork_end: p.fieldwork_end, pollster: p.pollster, client: p.client, sample: p.sample, shares: p.shares }));
  return {
    cutoff: inp.cutoff,
    base_year: inp.baseYear,
    weights_share_of_gb_valid_votes: round(inp.nr.weights),
    gb_now: round(inp.gbNow),
    england: { now: round(inp.np.england.aggregate), past: round(inp.np.england.ge2024_baseline) },
    scotland: { now: round(inp.np.scotland.aggregate), past: round(inp.np.scotland.ge2024_baseline), window_from: inp.np.selection.scotland.window_from, extended_to_min_polls: inp.np.selection.scotland.extended, polls: pollList(inp.np.selection.scotland) },
    wales: { now: round(inp.np.wales.aggregate), past: round(inp.np.wales.ge2024_baseline), window_from: inp.np.selection.wales.window_from, extended_to_min_polls: inp.np.selection.wales.extended, polls: pollList(inp.np.selection.wales) },
    gb_past_for_decomposition: round(toModelKeys(inp.nr.past.gb)),
    sources: inp.sources,
  };
}

function byNation(rows) {
  const g = {};
  for (const r of rows) (g[r.country] ||= []).push(r);
  const out = {};
  for (const [k, rs] of Object.entries(g).sort()) {
    const s = H.score(rs);
    out[k] = { seats: s.seats, correct: s.correct, major_party_mae: s.major_party_mae, snp_mae: s.mae.SNP ?? null, plaid_mae: s.mae["Plaid Cymru"] ?? null };
  }
  return out;
}

function summarise(rows) {
  const s = H.score(rows);
  return { seats: s.seats, correct: s.correct, major_party_mae: s.major_party_mae, seats_predicted: s.seats_predicted, by_nation: byNation(rows) };
}

/** Pass rules exactly as fixed in the specification. */
export function evaluate({ cur24, nat24, cur19, nat19 }) {
  const nations = ["england", "scotland", "wales", "northern_ireland"];
  const rules = [];
  rules.push({ rule: "1. More seats called than the current arm overall (2024)", current: cur24.correct, nations: nat24.correct, pass: nat24.correct > cur24.correct });
  for (const n of nations) rules.push({ rule: `2. No nation worse (2024): ${n}`, current: cur24.by_nation[n].correct, nations: nat24.by_nation[n].correct, pass: nat24.by_nation[n].correct >= cur24.by_nation[n].correct });
  rules.push({ rule: "3a. Major-party share MAE no higher (2024)", current: cur24.major_party_mae, nations: nat24.major_party_mae, pass: nat24.major_party_mae <= cur24.major_party_mae });
  rules.push({ rule: "3b. SNP share MAE in Scottish seats no higher (2024)", current: cur24.by_nation.scotland.snp_mae, nations: nat24.by_nation.scotland.snp_mae, pass: nat24.by_nation.scotland.snp_mae <= cur24.by_nation.scotland.snp_mae });
  rules.push({ rule: "3c. Plaid Cymru share MAE in Welsh seats no higher (2024)", current: cur24.by_nation.wales.plaid_mae, nations: nat24.by_nation.wales.plaid_mae, pass: nat24.by_nation.wales.plaid_mae <= cur24.by_nation.wales.plaid_mae });
  rules.push({ rule: "4a. 2019: seats called no fewer", current: cur19.correct, nations: nat19.correct, pass: nat19.correct >= cur19.correct });
  rules.push({ rule: "4b. 2019: major-party share MAE no higher", current: cur19.major_party_mae, nations: nat19.major_party_mae, pass: nat19.major_party_mae <= cur19.major_party_mae });
  return { rules, passed: rules.every((r) => r.pass) };
}

function main() {
  const inputsOnly = process.argv.includes("--inputs-only");
  const I = H.loadInputs();
  const in24 = inputsFor(2024, I.dcResults);
  const in19 = inputsFor(2019, I.dcResults);
  const inputs = { 2024: describeInputs(in24), 2019: describeInputs(in19) };
  if (inputsOnly) {
    console.log(JSON.stringify(inputs, (k, v) => (k === "polls" ? `${v.length} polls` : v), 2));
    return;
  }

  // 2024
  const seats24 = H.seats2024(I);
  const cur24rows = H.runArm(seats24, { pollingFor: () => H.GB_ARM_POLLING_2024 });
  const parity = H.assertParity({ ...I, rows: cur24rows });
  const nat24rows = H.runArm(seats24, { pollingFor: () => H.GB_ARM_POLLING_2024, optsFor: (s) => { const np = nationPollingFor(in24.np, s.country); return np ? { nationPolling: np } : {}; } });
  const gbPast24 = toModelKeys(in24.nr.past.gb);
  const gbc24rows = H.runArm(seats24, { pollingFor: () => H.GB_ARM_POLLING_2024, optsFor: (s) => (s.country === "northern_ireland" ? {} : { nationPolling: { aggregate: in24.gbNow, ge2024_baseline: gbPast24 } }) });

  // 2019
  const seats19 = seats2019(I.dcResults);
  const pol19 = { aggregate: in19.gbNow, ge2024_baseline: uk2017Result(I.dcResults) };
  const cur19rows = H.runArm(seats19, { pollingFor: () => pol19 });
  const nat19rows = H.runArm(seats19, { pollingFor: () => pol19, optsFor: (s) => { const np = nationPollingFor(in19.np, s.country); return np ? { nationPolling: np } : {}; } });
  const gbPast19 = toModelKeys(in19.nr.past.gb);
  const gbc19rows = H.runArm(seats19, { pollingFor: () => pol19, optsFor: (s) => (s.country === "northern_ireland" ? {} : { nationPolling: { aggregate: in19.gbNow, ge2024_baseline: gbPast19 } }) });

  const cur24 = summarise(cur24rows);
  const nat24 = summarise(nat24rows);
  const cur19 = summarise(cur19rows);
  const nat19 = summarise(nat19rows);
  const verdict = evaluate({ cur24, nat24, cur19, nat19 });

  const changed = (a, b) => {
    const bs = Object.fromEntries(b.map((r) => [r.slug, r]));
    return a.map((r) => ({ slug: r.slug, country: r.country, current: H.topTwo(r.predicted).first, nations: H.topTwo(bs[r.slug].predicted).first, won: H.actualWinnerOf(r) }))
      .filter((x) => x.current !== x.nations);
  };

  const out = {
    snapshot: {
      generated_at: new Date().toISOString(),
      script: "scripts/run-ge-backtest-nations.mjs",
      specification: "docs/ge-model-nations-spec-2026-11.md",
      parity_with_run_ge_backtest: parity,
      note: "Research back-test only. The live forecast does not use this.",
    },
    inputs,
    verdict,
    results: {
      2024: { current: cur24, nations: nat24, gb_consistent_reported_only: summarise(gbc24rows), seats_changed: changed(cur24rows, nat24rows) },
      2019: { current: cur19, nations: nat19, gb_consistent_reported_only: summarise(gbc19rows), seats_changed: changed(cur19rows, nat19rows) },
    },
  };
  const outPath = "data/backtests/ge-nations-2026-11.json";
  writeFileSync(join(REPO, outPath), JSON.stringify(out, null, 2) + "\n");
  console.log(`2024: current ${cur24.correct}/${cur24.seats}, nations ${nat24.correct}/${nat24.seats}, gb_consistent ${out.results[2024].gb_consistent_reported_only.correct}`);
  console.log(`2019: current ${cur19.correct}/${cur19.seats}, nations ${nat19.correct}/${nat19.seats}, gb_consistent ${out.results[2019].gb_consistent_reported_only.correct}`);
  for (const r of verdict.rules) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.rule}: current ${typeof r.current === "number" && r.current < 1 ? r.current.toFixed(4) : r.current}, nations ${typeof r.nations === "number" && r.nations < 1 ? r.nations.toFixed(4) : r.nations}`);
  console.log(verdict.passed ? "VERDICT: PASS" : "VERDICT: FAIL");
  console.log(`Wrote ${outPath}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
