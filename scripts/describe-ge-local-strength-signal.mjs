#!/usr/bin/env node
/**
 * describe-ge-local-strength-signal.mjs: how the council signal relates to the
 * 2019 to 2024 change, per party, before anything is fitted.
 *
 * Joins data/features/ge-local-strength-signal-2024.json to the current GE
 * back-test arm (STM, May 2024 polling average, notional 2019 baselines,
 * Census demographics; the arm that calls 505 of 649) and reports, across
 * seats, for each party:
 *   D = council share minus 2019 GE share (notional where boundaries changed)
 *   A = 2024 GE share minus 2019 GE share
 *   E = 2024 GE share minus the current arm's forecast share
 * as correlations, least-squares slopes and a binned table. Descriptive only:
 * no number here is used as a model coefficient.
 *
 * Output: data/backtests/ge-local-strength-signal-description-2024.json
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runBacktest, readJson } from "./run-ge-backtest.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = "data/backtests/ge-local-strength-signal-description-2024.json";
export const PARTIES = ["Liberal Democrats", "Green Party", "Labour", "Conservative", "Reform UK"];

export function currentArmRows() {
  const pcons = readJson("data/identity/pcons-ge-next.json").pcons;
  const dcRaw = readJson("data/history/dc-historic-results.json");
  const notional2019 = readJson("data/history/ge-notional-2019.json");
  const pconDemographics = readJson("data/features/pcon-demographics.json");
  return runBacktest({ pcons, dcResults: dcRaw.results, baseYear: 2019, targetYear: 2024, mode: "stm", notional2019, useRealPolling: true, pconDemographics });
}

function stats(xs, ys) {
  const n = xs.length;
  if (n < 3) return { n };
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, syy = 0, sxy = 0;
  for (let i = 0; i < n; i++) { sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); }
  return { n, mean_x: mx, mean_y: my, r: sxy / Math.sqrt(sxx * syy), slope: sxy / sxx };
}
const r3 = (x) => (x == null || Number.isNaN(x) ? null : Math.round(x * 1000) / 1000);
const fmt = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === "number" ? r3(v) : v]));

function main() {
  const signal = readJson("data/features/ge-local-strength-signal-2024.json");
  const bySlug = {};
  for (const s of Object.values(signal.seats)) bySlug[s.slug] = s;
  const { rows, metrics } = currentArmRows();
  console.log(`current arm: ${rows.length} rows, winner accuracy ${(metrics.winner_accuracy * 100).toFixed(1)}%`);

  const joined = rows.filter((r) => bySlug[r.slug]).map((r) => ({ ...r, sig: bySlug[r.slug] }));
  const out = { snapshot: { generated_at: new Date().toISOString(), generator: "scripts/describe-ge-local-strength-signal.mjs", signal: "data/features/ge-local-strength-signal-2024.json", arm: "STM, May 2024 polling average, notional 2019 baselines, Census demographics (run-ge-backtest.mjs stm_real_polling)", note: "Shares are 0 to 1. D = council share minus 2019 GE share; A = 2024 GE share minus 2019 GE share; E = 2024 GE share minus the current arm's forecast. Seats in England and Wales with the given coverage." }, seats_joined: joined.length, parties: {} };

  for (const p of PARTIES) {
    const res = {};
    for (const [label, minCov, minStood] of [["coverage_ge_0.5", 0.5, 0], ["coverage_ge_0.5_stood_ge_0.9", 0.5, 0.9], ["coverage_ge_0.9_stood_ge_0.9", 0.9, 0.9]]) {
      const set = joined.filter((r) => r.sig.coverage >= minCov && (r.sig.stood[p] || 0) >= minStood);
      const D = set.map((r) => (r.sig.shares[p] || 0) - (r.baseline[p] || 0));
      const A = set.map((r) => (r.actual[p] || 0) - (r.baseline[p] || 0));
      const E = set.map((r) => (r.actual[p] || 0) - (r.predicted[p] || 0));
      const L = set.map((r) => r.sig.shares[p] || 0);
      const G24 = set.map((r) => r.actual[p] || 0);
      const F = set.map((r) => r.predicted[p] || 0);
      res[label] = {
        seats: set.length,
        mean_council_share: r3(L.reduce((a, b) => a + b, 0) / (L.length || 1)),
        mean_ge2019_share: r3(set.reduce((a, r) => a + (r.baseline[p] || 0), 0) / (set.length || 1)),
        mean_ge2024_share: r3(G24.reduce((a, b) => a + b, 0) / (G24.length || 1)),
        mean_forecast_share: r3(F.reduce((a, b) => a + b, 0) / (F.length || 1)),
        D_vs_A: fmt(stats(D, A)),
        D_vs_E: fmt(stats(D, E)),
        council_share_vs_ge2024_share: fmt(stats(L, G24)),
        forecast_share_vs_ge2024_share: fmt(stats(F, G24)),
      };
    }
    // Binned: quintiles of D among coverage >= 0.5.
    const set = joined.filter((r) => r.sig.coverage >= 0.5).map((r) => ({ D: (r.sig.shares[p] || 0) - (r.baseline[p] || 0), A: (r.actual[p] || 0) - (r.baseline[p] || 0), E: (r.actual[p] || 0) - (r.predicted[p] || 0) })).sort((a, b) => a.D - b.D);
    const bins = [];
    for (let q = 0; q < 5; q++) {
      const part = set.slice(Math.floor((q * set.length) / 5), Math.floor(((q + 1) * set.length) / 5));
      const m = (k) => part.reduce((a, x) => a + x[k], 0) / part.length;
      bins.push({ quintile: q + 1, seats: part.length, D_min: r3(part[0].D), D_max: r3(part.at(-1).D), mean_D: r3(m("D")), mean_A: r3(m("A")), mean_E: r3(m("E")) });
    }
    res.quintiles_of_D_coverage_ge_0_5 = bins;
    out.parties[p] = res;
    const c = res["coverage_ge_0.5"];
    console.log(`${p}: n=${c.seats} council ${c.mean_council_share} ge19 ${c.mean_ge2019_share} ge24 ${c.mean_ge2024_share} | D~A r=${c.D_vs_A.r} slope=${c.D_vs_A.slope} | D~E r=${c.D_vs_E.r} slope=${c.D_vs_E.slope} | council~ge24 r=${c.council_share_vs_ge2024_share.r} forecast~ge24 r=${c.forecast_share_vs_ge2024_share.r}`);
    console.log("   quintiles", bins.map((b) => `${b.mean_D}:${b.mean_A}/${b.mean_E}`).join("  "));
  }

  // Coverage of the seats each party won in 2024.
  const won = {};
  for (const r of joined) {
    const w = r.actual_winner;
    const o = (won[w] ||= { seats: 0, coverage_ge_0_5: 0, coverage_zero: 0 });
    o.seats += 1;
    if (r.sig.coverage >= 0.5) o.coverage_ge_0_5 += 1;
    if (r.sig.coverage === 0) o.coverage_zero += 1;
  }
  out.coverage_of_2024_winners = won;
  console.log("coverage of 2024 winners", won);
  writeFileSync(join(ROOT, OUT), JSON.stringify(out, null, 1) + "\n");
  console.log(`Wrote ${OUT}`);
}

if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) main();
