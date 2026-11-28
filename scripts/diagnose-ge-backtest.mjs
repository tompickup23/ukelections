#!/usr/bin/env node
/**
 * diagnose-ge-backtest.mjs: seat-by-seat diagnosis of the Westminster model's
 * 2024 back-test misses, for the STM arm fed the May 2024 polling average
 * (the "505 of 649" arm in data/backtests/ge-2024.json summary.stm_real_polling).
 *
 * No model change. Everything here is description:
 *   - misses by nation and English region, by predicted/actual pair, by
 *     forecast margin; signed share error by party within each group;
 *   - for the three largest miss groups, which kinds of information would
 *     have called them (oracle runs that feed the model what was only known
 *     after the election, labelled as such);
 *   - which optional steps the back-test switches on, and what each
 *     contributes, by running the arm with each switched off in turn;
 *   - the baseline choice (actual 2019 result where the slug matches, even
 *     when the boundary changed) against the notional 2019 result everywhere.
 *
 * Output: data/backtests/ge-2024-diagnosis.json
 */
import { writeFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as H from "./lib/ge-backtest-harness.mjs";
import { UK_WESTMINSTER_2019_GE_RESULT, UK_WESTMINSTER_2024_MAY_AVERAGE } from "../src/lib/nationalPolling.js";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PARTIES = ["Labour", "Conservative", "Liberal Democrats", "Reform UK", "Green Party", "SNP", "Plaid Cymru"];
const r4 = (x) => Math.round(x * 10000) / 10000;

function groupBy(rows, key) {
  const g = {};
  for (const r of rows) (g[key(r)] ||= []).push(r);
  return g;
}

function signedError(rows) {
  const out = {};
  for (const p of PARTIES) {
    const rel = rows.filter((r) => (r.actual[p] || 0) > 0 || (r.predicted[p] || 0) > 0);
    if (!rel.length) continue;
    out[p] = r4(rel.reduce((s, r) => s + (r.predicted[p] || 0) - (r.actual[p] || 0), 0) / rel.length);
  }
  return out;
}

function missTable(rows, keyFn) {
  const g = groupBy(rows, keyFn);
  return Object.fromEntries(Object.entries(g).sort().map(([k, rs]) => {
    const misses = rs.filter((r) => r.pred_winner !== r.act_winner).length;
    return [k, { seats: rs.length, correct: rs.length - misses, misses, miss_rate: r4(misses / rs.length), signed_share_error: signedError(rs) }];
  }));
}

function annotate(rows) {
  return rows.map((r) => {
    const t = H.topTwo(r.predicted);
    return { ...r, pred_winner: t.first, pred_margin: t.margin, act_winner: H.actualWinnerOf(r) };
  });
}

function sumShares(rows, field) {
  // Mean of seat shares, used only for oracle "regional actual" inputs: the
  // unweighted mean of seat shares, not a vote-weighted total, because the
  // back-test rows carry shares, not counts. Labelled as such in the output.
  const acc = {};
  for (const r of rows) for (const [p, v] of Object.entries(r[field])) acc[p] = (acc[p] || 0) + v / rows.length;
  return acc;
}

function main() {
  const I = H.loadInputs();
  const seats = H.seats2024(I);
  const base = annotate(H.runArm(seats, { pollingFor: () => H.GB_ARM_POLLING_2024 }));
  const parity = H.assertParity({ ...I, rows: base });
  const misses = base.filter((r) => r.pred_winner !== r.act_winner);

  // 1. Misses by nation and English region.
  const byNation = missTable(base, (r) => r.country);
  const byRegion = missTable(base.filter((r) => r.country === "england"), (r) => r.region || "unknown");

  // 2. By predicted and actual party pair.
  const pairs = Object.entries(groupBy(misses, (r) => `${r.pred_winner} called, ${r.act_winner} won`))
    .map(([k, rs]) => ({ pair: k, misses: rs.length, by_nation: Object.fromEntries(Object.entries(groupBy(rs, (r) => r.country)).map(([n, x]) => [n, x.length])), signed_share_error: signedError(rs) }))
    .sort((a, b) => b.misses - a.misses);

  // 3. By size of the forecast margin (predicted first minus predicted second).
  const bands = [[0, 0.05], [0.05, 0.1], [0.1, 0.15], [0.15, 0.2], [0.2, 0.3], [0.3, 1.01]];
  const byMargin = bands.map(([lo, hi]) => {
    const rs = base.filter((r) => r.pred_margin >= lo && r.pred_margin < hi);
    const m = rs.filter((r) => r.pred_winner !== r.act_winner).length;
    return { band_pp: `${lo * 100} to ${Math.min(hi, 1) * 100}`, seats: rs.length, misses: m, miss_rate: rs.length ? r4(m / rs.length) : null };
  });

  // 4. Step ablations (description, not tuning). The back-test passes
  //    useSTM, geDampening 1 and Census demographics; it passes no besPrior,
  //    no mp and no by-election shares, and leaves the tactical overlay on by
  //    default. With no opts.mp the legacy "incumbent loss" heuristic runs;
  //    passing mp: {} skips it without applying any incumbency adjustment.
  const stepCounts = {};
  for (const r of base) for (const s of r.steps) stepCounts[s] = (stepCounts[s] || 0) + 1;
  const ablations = {
    tactical_off: { applyTacticalVoting: false },
    demographics_off: { demographics: null },
    legacy_incumbent_loss_off: { mp: {} },
    all_three_off: { applyTacticalVoting: false, demographics: null, mp: {} },
  };
  const ablationScores = { default: H.score(base) };
  for (const [k, o] of Object.entries(ablations)) {
    ablationScores[k] = H.score(H.runArm(seats, { pollingFor: () => H.GB_ARM_POLLING_2024, optsFor: () => o }));
  }
  const uns = H.score(H.runArm(seats, { pollingFor: () => H.GB_ARM_POLLING_2024, useSTM: false }));

  // Entry rule: parties in the poll but absent from the seat's baseline are
  // added at half their national poll share.
  const entry = { reform_absent_in_baseline: 0, labour_absent_in_baseline: 0, green_absent_in_baseline: 0 };
  for (const s of seats) {
    if (s.baseline["Reform UK"] == null) entry.reform_absent_in_baseline += 1;
    if (s.baseline.Labour == null) entry.labour_absent_in_baseline += 1;
    if (s.baseline["Green Party"] == null) entry.green_absent_in_baseline += 1;
  }
  const reformEntry = (absent) => {
    const rs = annotate(H.runArm(seats.filter((s) => (s.baseline["Reform UK"] == null) === absent && s.country !== "northern_ireland"), { pollingFor: () => H.GB_ARM_POLLING_2024 }));
    return { seats: rs.length, misses: rs.filter((r) => r.pred_winner !== r.act_winner).length, mean_reform_predicted: r4(rs.reduce((s, r) => s + (r.predicted["Reform UK"] || 0), 0) / rs.length), mean_reform_actual: r4(rs.reduce((s, r) => s + (r.actual["Reform UK"] || 0), 0) / rs.length), signed_share_error: signedError(rs) };
  };

  // 5. Oracles for the largest miss groups: feed the model information only
  //    known after polling day and count how many of each group it would
  //    have called. Each oracle swaps the polling input per seat.
  const gbSeats = seats.filter((s) => s.country !== "northern_ireland");
  const groupMean = (key, field) => {
    const g = groupBy(gbSeats, key);
    return Object.fromEntries(Object.entries(g).map(([k, rs]) => [k, sumShares(rs, field)]));
  };
  const nationActual = groupMean((s) => s.country, "actual");
  const nationBase = groupMean((s) => s.country, "baseline");
  const regionActual = groupMean((s) => s.region, "actual");
  const regionBase = groupMean((s) => s.region, "baseline");
  const gbActual = sumShares(gbSeats, "actual");
  const gbBase = sumShares(gbSeats, "baseline");
  const oracles = {
    gb_actual_change: (s) => ({ aggregate: gbActual, ge2024_baseline: gbBase }),
    nation_actual_change: (s) => (s.country === "northern_ireland" ? H.GB_ARM_POLLING_2024 : { aggregate: nationActual[s.country], ge2024_baseline: nationBase[s.country] }),
    region_actual_change: (s) => (s.country === "northern_ireland" ? H.GB_ARM_POLLING_2024 : { aggregate: regionActual[s.region], ge2024_baseline: regionBase[s.region] }),
  };
  const oracleRows = {};
  for (const [k, f] of Object.entries(oracles)) oracleRows[k] = annotate(H.runArm(seats, { pollingFor: f }));

  const topGroups = pairs.slice(0, 3).map((g) => {
    const slugs = new Set(misses.filter((r) => `${r.pred_winner} called, ${r.act_winner} won` === g.pair).map((r) => r.slug));
    const rowsG = base.filter((r) => slugs.has(r.slug));
    const fixed = {};
    for (const [k, rs] of Object.entries(oracleRows)) fixed[k] = rs.filter((r) => slugs.has(r.slug) && r.pred_winner === r.act_winner).length;
    const [pw, aw] = [rowsG[0].pred_winner, rowsG[0].act_winner];
    const mean = (f) => r4(rowsG.reduce((s, r) => s + f(r), 0) / rowsG.length);
    return {
      pair: g.pair,
      misses: g.misses,
      by_nation: g.by_nation,
      called_party: { party: pw, baseline: mean((r) => r.baseline[pw] || 0), predicted: mean((r) => r.predicted[pw] || 0), actual: mean((r) => r.actual[pw] || 0) },
      winning_party: { party: aw, baseline: mean((r) => r.baseline[aw] || 0), predicted: mean((r) => r.predicted[aw] || 0), actual: mean((r) => r.actual[aw] || 0) },
      reform: { baseline: mean((r) => r.baseline["Reform UK"] || 0), predicted: mean((r) => r.predicted["Reform UK"] || 0), actual: mean((r) => r.actual["Reform UK"] || 0), seats_with_no_brexit_or_ukip_candidate_in_baseline: rowsG.filter((r) => r.baseline["Reform UK"] == null).length },
      winner_rank_in_baseline: Object.fromEntries(Object.entries(groupBy(rowsG, (r) => String(Object.entries(r.baseline).sort((a, b) => b[1] - a[1]).findIndex(([p]) => p === aw) + 1))).map(([k, x]) => [k, x.length])),
      fixed_by_oracle: fixed,
      seats: rowsG.map((r) => r.slug),
    };
  });

  // Proportional-loss check for the Conservatives: STM takes the same
  // proportion of every seat's Conservative share. Compare the actual
  // proportional loss by 2019 Conservative share band (GB seats).
  const conBands = [[0, 0.3], [0.3, 0.45], [0.45, 0.55], [0.55, 0.65], [0.65, 1.01]].map(([lo, hi]) => {
    const rs = base.filter((r) => r.country !== "northern_ireland" && (r.baseline.Conservative || 0) >= lo && (r.baseline.Conservative || 0) < hi);
    const b = rs.reduce((s, r) => s + (r.baseline.Conservative || 0), 0);
    const p = rs.reduce((s, r) => s + (r.predicted.Conservative || 0), 0);
    const a = rs.reduce((s, r) => s + (r.actual.Conservative || 0), 0);
    return { con_2019_band: `${lo * 100} to ${Math.min(hi, 1) * 100}`, seats: rs.length, mean_2019: r4(b / rs.length), mean_predicted: r4(p / rs.length), mean_actual: r4(a / rs.length), predicted_retention: r4(p / b), actual_retention: r4(a / b) };
  });
  // Liberal Democrat concentration: actual change by 2019 LD position.
  const ldByRank = Object.entries(groupBy(base.filter((r) => r.country !== "northern_ireland" && r.baseline["Liberal Democrats"] != null), (r) => {
    const rank = Object.entries(r.baseline).sort((a, b) => b[1] - a[1]).findIndex(([p]) => p === "Liberal Democrats") + 1;
    return rank >= 3 ? "3+" : String(rank);
  })).sort().map(([rank, rs]) => ({
    ld_2019_rank: rank, seats: rs.length,
    mean_2019: r4(rs.reduce((s, r) => s + r.baseline["Liberal Democrats"], 0) / rs.length),
    mean_predicted: r4(rs.reduce((s, r) => s + (r.predicted["Liberal Democrats"] || 0), 0) / rs.length),
    mean_actual: r4(rs.reduce((s, r) => s + (r.actual["Liberal Democrats"] || 0), 0) / rs.length),
    ld_won_actual: rs.filter((r) => r.act_winner === "Liberal Democrats").length,
    ld_called: rs.filter((r) => r.pred_winner === "Liberal Democrats").length,
  }));

  // 6. Baseline choice: actual 2019 result by slug vs notional everywhere.
  const notionalSeats = H.seats2024({ ...I, baselineMode: "notional" });
  const notionalScore = H.score(H.runArm(notionalSeats, { pollingFor: () => H.GB_ARM_POLLING_2024 }));
  const sourceCounts = Object.fromEntries(Object.entries(groupBy(seats, (s) => s.baseline_source)).map(([k, v]) => [k, v.length]));

  // 7. Inputs as the back-test uses them.
  const inputs = {
    polling_now: UK_WESTMINSTER_2024_MAY_AVERAGE,
    polling_past: UK_WESTMINSTER_2019_GE_RESULT,
    note: "polling_now is a Great Britain poll average; polling_past is the UK-wide 2019 result (Northern Ireland included). Same constants as runBacktest(useRealPolling: true).",
  };

  const out = {
    snapshot: { generated_at: new Date().toISOString(), script: "scripts/diagnose-ge-backtest.mjs", arm: "STM, May 2024 polling average, 2019 baseline (actual by slug, else notional)", parity_with_run_ge_backtest: parity },
    headline: H.score(base),
    inputs,
    misses_by_nation: byNation,
    misses_by_english_region: byRegion,
    misses_by_pair: pairs,
    misses_by_margin: byMargin,
    largest_groups: topGroups,
    conservative_retention_by_2019_share: conBands,
    lib_dem_by_2019_rank: ldByRank,
    entry_rule: { ...entry, reform_absent: reformEntry(true), reform_present: reformEntry(false) },
    steps: { seats_where_step_fired: stepCounts, ablations: Object.fromEntries(Object.entries(ablationScores).map(([k, s]) => [k, { correct: s.correct, seats: s.seats, major_party_mae: r4(s.major_party_mae), seats_predicted: s.seats_predicted }])), uns_same_polling: { correct: uns.correct, seats: uns.seats } },
    oracles: Object.fromEntries(Object.entries(oracleRows).map(([k, rs]) => { const s = H.score(rs); return [k, { correct: s.correct, seats: s.seats, major_party_mae: r4(s.major_party_mae), seats_predicted: s.seats_predicted }]; })),
    oracle_note: "Oracles feed post-election information (actual 2024 shares, as unweighted means of seat shares within the group) and are not forecasts. They show what kind of knowledge would have called the misses.",
    baseline_choice: { source_counts: sourceCounts, default: { correct: ablationScores.default.correct, seats: ablationScores.default.seats }, notional_everywhere: { correct: notionalScore.correct, seats: notionalScore.seats, major_party_mae: r4(notionalScore.major_party_mae) } },
    seats_actual: ablationScores.default.seats_actual,
    miss_rows: misses.map((r) => ({ slug: r.slug, country: r.country, region: r.region, called: r.pred_winner, won: r.act_winner, predicted_margin: r4(r.pred_margin) })),
  };
  const outPath = "data/backtests/ge-2024-diagnosis.json";
  writeFileSync(join(REPO, outPath), JSON.stringify(out, null, 2) + "\n");
  console.log(`Wrote ${outPath}: ${out.headline.correct} of ${out.headline.seats} called`);
}

main();
