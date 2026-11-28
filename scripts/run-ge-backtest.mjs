#!/usr/bin/env node
/**
 * run-ge-backtest.mjs — backtest the GE constituency model.
 *
 * Default mode: predict GE2024 from GE2019 baseline + GE2024 actual national
 * shares (UK Westminster). This tests the swing model in a clean,
 * outcome-known setting — the same benchmark all 2024-vintage UK MRP
 * forecasters publish post-mortems against.
 *
 * Reports per-party MAE, RMSE, winner accuracy, vs UNS counterfactual,
 * Brier score on top-party probability. Also runs the same backtest with
 * STM disabled (legacy UNS) so the lift is auditable.
 *
 * Output: data/backtests/ge-2024.json
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { predictConstituencyGE } from "../src/lib/electionModel.js";
import { partiesStoodByNation, excludedPartiesFor } from "../src/lib/geStandingParties.js";
import { applyAntiAttenuation, computeHistoricSigmas } from "../src/lib/antiAttenuation.js";
import { UK_WESTMINSTER_2019_GE_RESULT, UK_WESTMINSTER_2024_MAY_AVERAGE } from "../src/lib/nationalPolling.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(__dirname, "..");

export function readJson(p) { return JSON.parse(readFileSync(join(REPO, p), "utf8")); }

// Canonicalise party names: DC results carry varied spellings. "Scottish
// Green Party" joins "Green Party" (Nov 2026), as it already does in
// scripts/run-ge-predictions.mjs: the polling's "Green Party" covers both, and
// leaving it apart gave every Scottish seat a phantom half-national Green
// share beside the real one. docs/ge-model-round-two-spec-2026-11.md.
export function canonParty(p) {
  if (!p) return "Unknown";
  if (/^Labour Party$/i.test(p)) return "Labour";
  if (/^Labour and Co-operative Party$/i.test(p)) return "Labour";
  if (/^Conservative and Unionist Party$/i.test(p)) return "Conservative";
  if (/^The Conservative Party/i.test(p)) return "Conservative";
  if (/^Liberal Democrats?$/i.test(p)) return "Liberal Democrats";
  if (/^Reform UK$/i.test(p)) return "Reform UK";
  if (/^The Brexit Party$/i.test(p)) return "Reform UK"; // 2019 lineage
  if (/^UK Independence Party/i.test(p)) return "Reform UK";
  if (/^Green Party$/i.test(p)) return "Green Party";
  if (/^The Green Party/i.test(p)) return "Green Party";
  if (/^Scottish Green Party$/i.test(p)) return "Green Party";
  if (/^Plaid Cymru/i.test(p)) return "Plaid Cymru";
  if (/^Scottish National Party/i.test(p)) return "SNP";
  if (/independent/i.test(p)) return "Independent";
  return p;
}

// The notional 2019 file (data/history/ge-notional-2019.json) labels the
// SDLP "Labour" in its party field; its own party_dc field says "Social
// Democratic & Labour Party". Read it as the SDLP, under the name the 2024
// results use, or the back-test gives Labour a 2019 vote in Northern Ireland
// (Belfast South and Mid Down) and the standing rule thinks Labour stood
// there. Found 29 Nov 2026.
export function candidatePartyName(c) {
  if (c.party === "Labour" && /Social Democratic & Labour/i.test(c.party_dc || "")) return "SDLP (Social Democratic & Labour Party)";
  return c.party_name || c.party;
}

export function pcononicalShares(candidates) {
  const total = candidates.reduce((s, c) => s + (c.votes || 0), 0);
  if (total <= 0) return {};
  const shares = {};
  for (const c of candidates) {
    const p = canonParty(candidatePartyName(c));
    shares[p] = (shares[p] || 0) + (c.votes || 0) / total;
  }
  return shares;
}

// The actual winner is the candidate with the most votes, not the largest
// party bucket: pcononicalShares() folds every independent in a seat into one
// "Independent" entry, and two or three independents together can outpoll the
// candidate who actually won (Birmingham Hall Green and Moseley, Bradford West
// in 2024). Shares stay bucketed; only the winner is taken per candidate.
export function candidateWinner(candidates) {
  let best = null;
  for (const c of candidates || []) {
    if ((c.votes || 0) > (best?.votes || 0)) best = c;
  }
  return best ? canonParty(candidatePartyName(best)) : null;
}

/** The row's actual winner: the per-candidate winner where recorded, else the top share. */
export function actualWinnerOf(row) {
  return row.actual_winner || Object.entries(row.actual).sort((a, b) => b[1] - a[1])[0]?.[0];
}

function nationalShares(year, results) {
  const acc = {};
  for (const r of results) {
    if (r.year !== year || r.tier !== "parl" || r.is_by_election) continue;
    for (const c of r.candidates || []) {
      const p = canonParty(c.party_name);
      acc[p] = (acc[p] || 0) + (c.votes || 0);
    }
  }
  const total = Object.values(acc).reduce((s, v) => s + v, 0);
  if (total <= 0) return {};
  for (const k of Object.keys(acc)) acc[k] = acc[k] / total;
  return acc;
}

export function buildIndex(results, year) {
  const out = {};
  for (const r of results) {
    if (r.year !== year || r.tier !== "parl" || r.is_by_election) continue;
    out[r.ward_slug] = r;
  }
  return out;
}

export function metrics(rows, parties) {
  const partyMae = {};
  const partyRmse = {};
  const partyN = {};
  let winnerCorrect = 0;
  let evaluated = 0;
  let brierSum = 0;
  for (const row of rows) {
    if (!row.predicted || !row.actual) continue;
    evaluated += 1;
    const allParties = new Set([...Object.keys(row.predicted), ...Object.keys(row.actual)]);
    for (const p of allParties) {
      const pred = row.predicted[p] || 0;
      const act = row.actual[p] || 0;
      const diff = pred - act;
      partyMae[p] = (partyMae[p] || 0) + Math.abs(diff);
      partyRmse[p] = (partyRmse[p] || 0) + diff * diff;
      partyN[p] = (partyN[p] || 0) + 1;
    }
    // Winner accuracy + Brier
    const predWinner = Object.entries(row.predicted).sort((a, b) => b[1] - a[1])[0]?.[0];
    const actWinner = actualWinnerOf(row);
    if (predWinner === actWinner) winnerCorrect += 1;
    // Brier: did we put high probability mass on the actual winner? Use
    // predicted share of the actual winner as our probability proxy.
    const probActualWinner = row.predicted[actWinner] || 0;
    brierSum += (1 - probActualWinner) * (1 - probActualWinner);
  }
  const mae = {};
  const rmse = {};
  for (const p of parties) {
    if (!partyN[p]) continue;
    mae[p] = partyMae[p] / partyN[p];
    rmse[p] = Math.sqrt(partyRmse[p] / partyN[p]);
  }
  const majorParties = ["Labour", "Conservative", "Liberal Democrats", "Reform UK", "Green Party"];
  const majorAvg = majorParties
    .filter((p) => mae[p] != null)
    .reduce((s, p) => s + mae[p], 0) / Math.max(1, majorParties.filter((p) => mae[p] != null).length);
  return {
    evaluated,
    winner_accuracy: evaluated > 0 ? winnerCorrect / evaluated : 0,
    major_party_mae_avg: majorAvg,
    per_party_mae: mae,
    per_party_rmse: rmse,
    brier_top_winner: evaluated > 0 ? brierSum / evaluated : 0,
  };
}

export function runBacktest({ pcons, dcResults, baseYear, targetYear, mode, polling, notional2019, useRealPolling, pconDemographics, standingRule = true }) {
  const baseIdx = buildIndex(dcResults, baseYear);
  const targetIdx = buildIndex(dcResults, targetYear);
  const baseNational = nationalShares(baseYear, dcResults);
  const targetNational = nationalShares(targetYear, dcResults);
  // Decide what to feed to the model as "national polling now" + "national past":
  //   - Default: pass the actual target-year national result as polling. This is
  //     the "perfect polling foresight" test — measures the structural model
  //     given correct polling input.
  //   - useRealPolling=true: pass the actual pre-target polling average as polling.
  //     This is the genuine forecast test — measures what a forecaster running
  //     the model in real time before the target election would have produced.
  const pollingNational = useRealPolling
    ? UK_WESTMINSTER_2024_MAY_AVERAGE.shares
    : (polling || targetNational);
  const pollingPast = useRealPolling
    ? UK_WESTMINSTER_2019_GE_RESULT.shares
    : baseNational;

  const rows = [];
  let usedNotional = 0;
  const inputs = [];
  for (const pcon of pcons) {
    const targetRecord = targetIdx[pcon.slug];
    if (!targetRecord) continue;

    // Build baseline shares: prefer the actual base-year DC record (slug match);
    // fall back to the notional-2019 record where the slug differs (boundary
    // change). This restores the 211 PCONs we previously dropped.
    let baselineShares = null;
    let baselineSource = "actual";
    const baseRecord = baseIdx[pcon.slug];
    if (baseRecord) {
      baselineShares = pcononicalShares(baseRecord.candidates || []);
    } else if (notional2019 && baseYear === 2019) {
      // Try notional 2019: keyed by GSS first, then slug
      const notional = (pcon.pcon24cd && notional2019.by_gss?.[pcon.pcon24cd])
        || notional2019.by_slug?.[pcon.slug];
      if (notional?.candidates?.length > 0) {
        baselineShares = pcononicalShares(notional.candidates || []);
        baselineSource = "notional";
        usedNotional += 1;
      }
    }
    if (!baselineShares) continue;

    const actualShares = pcononicalShares(targetRecord.candidates || []);
    if (Object.keys(baselineShares).length === 0 || Object.keys(actualShares).length === 0) continue;
    inputs.push({ pcon, targetRecord, baselineShares, baselineSource, actualShares });
  }

  // The standing rule (src/lib/geStandingParties.js), on by default since
  // 29 Nov 2026 because the live forecast uses it: a party that stood
  // somewhere at the base election but in none of a nation's seats gets no
  // share there. Read from the base-year results of the seats in this run.
  const stood = standingRule
    ? partiesStoodByNation(inputs.map((x) => ({ country: x.pcon.country, baseline: x.baselineShares })))
    : null;

  for (const { pcon, targetRecord, baselineShares, baselineSource, actualShares } of inputs) {
    // Constituency object expected by predictConstituencyGE
    const constituency = {
      name: pcon.name,
      ge2024: {
        results: Object.entries(baselineShares).map(([party, pct]) => ({ party, pct })),
      },
    };
    const pollingArg = {
      aggregate: pollingNational,
      ge2024_baseline: pollingPast,
    };
    const opts = {
      useSTM: mode === "stm",
      geDampening: 1.0,
      // Census 2021 demographics anchor pre-dates GE2024, so passing them
      // is not look-ahead bias. BES priors ARE post-GE2024 and remain
      // disabled in the backtest.
      demographics: pcon.pcon24cd && pconDemographics
        ? pconDemographics.by_pcon?.[pcon.pcon24cd] || null
        : null,
      ...(stood ? { excludeParties: excludedPartiesFor(stood, pcon.country) } : {}),
    };
    const result = predictConstituencyGE(constituency, pollingArg, {}, opts);
    if (!result?.prediction) continue;

    const predicted = {};
    for (const [p, v] of Object.entries(result.prediction)) predicted[p] = v.pct || 0;

    rows.push({
      slug: pcon.slug,
      name: pcon.name,
      country: pcon.country,
      region: pcon.region,
      baseline: baselineShares,
      baseline_source: baselineSource,
      predicted,
      actual: actualShares,
      actual_winner: candidateWinner(targetRecord.candidates),
      methodology_steps: result.methodology.length,
    });
  }
  console.log(`    used notional-2019 baseline for ${usedNotional} boundary-changed PCONs`);
  const allParties = new Set();
  for (const r of rows) {
    for (const p of Object.keys(r.actual)) allParties.add(p);
    for (const p of Object.keys(r.predicted)) allParties.add(p);
  }
  return { rows, parties: [...allParties], metrics: metrics(rows, [...allParties]) };
}

function applyUnwindingToRowsWithSigmas(rows, historicSigmas) {
  const adj = applyAntiAttenuation(
    rows.map((r) => ({ shares: r.predicted, slug: r.slug })),
    historicSigmas,
  );
  const out = rows.map((r, i) => ({ ...r, predicted: adj.adjusted[i].shares }));
  const allParties = new Set();
  for (const r of out) {
    for (const p of Object.keys(r.actual)) allParties.add(p);
    for (const p of Object.keys(r.predicted)) allParties.add(p);
  }
  return { rows: out, parties: [...allParties], metrics: metrics(out, [...allParties]), gammas: adj.gammas };
}

function applyUnwindingToRows(rows, calibrationShares) {
  // Calibration sigmas should come from an INDEPENDENT historic election —
  // never from the same dataset we're predicting (that's circular). The
  // caller passes a list of {shares} from a prior GE; we measure between-PCON
  // SD per party there and use it as the target spread for predictions.
  const historicSigmas = computeHistoricSigmas(
    calibrationShares.map((s) => ({ shares: s })),
    null,
  );
  const adj = applyAntiAttenuation(
    rows.map((r) => ({ shares: r.predicted, slug: r.slug })),
    historicSigmas,
  );
  const out = rows.map((r, i) => ({ ...r, predicted: adj.adjusted[i].shares }));
  const allParties = new Set();
  for (const r of out) {
    for (const p of Object.keys(r.actual)) allParties.add(p);
    for (const p of Object.keys(r.predicted)) allParties.add(p);
  }
  return { rows: out, parties: [...allParties], metrics: metrics(out, [...allParties]), gammas: adj.gammas };
}

function main() {
  console.log("Loading inputs ...");
  const pcons = readJson("data/identity/pcons-ge-next.json").pcons;
  const dcRaw = readJson("data/history/dc-historic-results.json");
  let notional2019 = null;
  try { notional2019 = readJson("data/history/ge-notional-2019.json"); } catch {}
  let pconDemographics = null;
  try { pconDemographics = readJson("data/features/pcon-demographics.json"); } catch {}
  console.log(`  ${pcons.length} PCONs, ${dcRaw.results.length} historic DC records${notional2019 ? `, ${Object.keys(notional2019.by_gss || {}).length} notional-2019 PCONs` : ''}${pconDemographics ? `, ${Object.keys(pconDemographics.by_pcon || {}).length} PCONs with Census 2021 demographics` : ''}`);

  // Run three modes back-to-back so the audit log shows STM lift + unwinding lift
  console.log("\n=== GE2024 backtest: GE2019 baseline → GE2024 actuals ===");
  const baseYear = 2019;
  const targetYear = 2024;

  // Run all four configurations: UNS-perfect, STM-perfect, UNS-realpolling, STM-realpolling.
  // "perfect" = uses actual GE2024 national result as polling input (measures
  // structural model). "realpolling" = uses actual May 2024 polling average
  // (measures what a forecaster running the model live in May 2024 would have
  // produced — the genuine forecast test).
  const uns = runBacktest({ pcons, dcResults: dcRaw.results, baseYear, targetYear, mode: "uns", notional2019, pconDemographics });
  console.log(`UNS (perfect polling):        ${uns.rows.length} PCONs evaluated`);
  console.log(`  winner accuracy: ${(uns.metrics.winner_accuracy * 100).toFixed(1)}%`);
  console.log(`  major-party MAE avg: ${(uns.metrics.major_party_mae_avg * 100).toFixed(2)}pp`);
  console.log(`  Brier (top): ${uns.metrics.brier_top_winner.toFixed(4)}`);

  const stm = runBacktest({ pcons, dcResults: dcRaw.results, baseYear, targetYear, mode: "stm", notional2019, pconDemographics });
  console.log(`STM (perfect polling):        ${stm.rows.length} PCONs evaluated`);
  console.log(`  winner accuracy: ${(stm.metrics.winner_accuracy * 100).toFixed(1)}%`);
  console.log(`  major-party MAE avg: ${(stm.metrics.major_party_mae_avg * 100).toFixed(2)}pp`);
  console.log(`  Brier (top): ${stm.metrics.brier_top_winner.toFixed(4)}`);

  const unsReal = runBacktest({ pcons, dcResults: dcRaw.results, baseYear, targetYear, mode: "uns", notional2019, useRealPolling: true, pconDemographics });
  console.log(`UNS (May 2024 polling):       ${unsReal.rows.length} PCONs evaluated`);
  console.log(`  winner accuracy: ${(unsReal.metrics.winner_accuracy * 100).toFixed(1)}%`);
  console.log(`  major-party MAE avg: ${(unsReal.metrics.major_party_mae_avg * 100).toFixed(2)}pp`);
  console.log(`  Brier (top): ${unsReal.metrics.brier_top_winner.toFixed(4)}`);

  const stmReal = runBacktest({ pcons, dcResults: dcRaw.results, baseYear, targetYear, mode: "stm", notional2019, useRealPolling: true, pconDemographics });
  console.log(`STM (May 2024 polling):       ${stmReal.rows.length} PCONs evaluated`);
  console.log(`  winner accuracy: ${(stmReal.metrics.winner_accuracy * 100).toFixed(1)}%`);
  console.log(`  major-party MAE avg: ${(stmReal.metrics.major_party_mae_avg * 100).toFixed(2)}pp`);
  console.log(`  Brier (top): ${stmReal.metrics.brier_top_winner.toFixed(4)}`);

  // Out-of-sample calibration cohort: blend GE2010 + GE2015 + GE2017
  // between-PCON share distributions. Using elections that PRE-DATE the
  // Reform UK era gives an independent measure of how-much-spread-is-typical
  // in UK general elections, without leaking the GE2024 target answer.
  //
  // The 2017 election in particular saw both Lab and Con near 40%
  // nationally with sharp constituency-level variation — a useful test of
  // whether our predictions allow enough between-PCON variance.
  const calibrationYears = [2010, 2015, 2017];
  const indexed = Object.fromEntries(calibrationYears.map((y) => [y, buildIndex(dcRaw.results, y)]));
  const calibrationRows = [];
  for (const y of calibrationYears) {
    for (const r of Object.values(indexed[y])) {
      const shares = pcononicalShares(r.candidates || []);
      if (Object.keys(shares).length > 0) calibrationRows.push({ shares });
    }
  }
  const calibratedSigmas = computeHistoricSigmas(calibrationRows);
  console.log(`Anti-attenuation calibration: ${calibrationRows.length} historical PCON results from ${calibrationYears.join(", ")}`);
  const unwound = applyUnwindingToRowsWithSigmas(stm.rows, calibratedSigmas);
  console.log(`STM+unwind: ${unwound.rows.length} PCONs evaluated`);
  console.log(`  winner accuracy: ${(unwound.metrics.winner_accuracy * 100).toFixed(1)}%`);
  console.log(`  major-party MAE avg: ${(unwound.metrics.major_party_mae_avg * 100).toFixed(2)}pp`);
  console.log(`  Brier (top): ${unwound.metrics.brier_top_winner.toFixed(4)}`);

  const out = {
    snapshot: {
      snapshot_id: `ge-backtest-${targetYear}-${new Date().toISOString().slice(0, 10)}`,
      generated_at: new Date().toISOString(),
      base_year: baseYear,
      target_year: targetYear,
      modes: ["uns", "stm", "stm_unwound"],
      standing_rule: "on: a party that stood at the 2019 election somewhere in the UK but in none of a nation's seats gets no share in that nation (src/lib/geStandingParties.js), as in the live forecast since 29 Nov 2026",
      // The headline figure pages quote is summary.stm_real_polling (STM fed
      // the May 2024 polling average). The rows below are a different arm.
      rows_arm: "stm_unwound",
      rows_arm_description: "Per-seat rows are the STM arm fed the actual 2024 national shares (perfect polling), then the anti-attenuation step. They are not the stm_real_polling arm the headline seats-called figure describes; that arm is rebuilt with runBacktest({ mode: 'stm', useRealPolling: true }).",
      target_metrics: {
        winner_accuracy_target: 0.92,
        major_party_mae_target_pp: 4.0,
        brier_target: 0.10,
        beat_uns_by_target_pp: 1.5,
      },
    },
    summary: {
      uns: uns.metrics,
      stm: stm.metrics,
      uns_real_polling: unsReal.metrics,
      stm_real_polling: stmReal.metrics,
      stm_unwound: { ...unwound.metrics, gammas: unwound.gammas },
      stm_lift_over_uns_pp: (uns.metrics.major_party_mae_avg - stm.metrics.major_party_mae_avg) * 100,
      unwinding_lift_over_stm_pp: (stm.metrics.major_party_mae_avg - unwound.metrics.major_party_mae_avg) * 100,
      total_lift_pp: (uns.metrics.major_party_mae_avg - unwound.metrics.major_party_mae_avg) * 100,
      stm_real_lift_over_uns_real_pp: (unsReal.metrics.major_party_mae_avg - stmReal.metrics.major_party_mae_avg) * 100,
      perfect_polling_advantage_pp: (stmReal.metrics.major_party_mae_avg - stm.metrics.major_party_mae_avg) * 100,
    },
    rows: unwound.rows.map((r) => ({
      slug: r.slug, name: r.name, country: r.country, region: r.region,
      predicted: Object.fromEntries(Object.entries(r.predicted).map(([p, v]) => [p, Number(v.toFixed(4))])),
      actual: Object.fromEntries(Object.entries(r.actual).map(([p, v]) => [p, Number(v.toFixed(4))])),
      actual_winner: r.actual_winner,
    })),
  };
  const outPath = `data/backtests/ge-${targetYear}.json`;
  mkdirSync(dirname(join(REPO, outPath)), { recursive: true });
  writeFileSync(join(REPO, outPath), JSON.stringify(out, null, 2));
  console.log(`\nWrote ${outPath} (${unwound.rows.length} rows)`);
  console.log(`STM lift over UNS:     ${out.summary.stm_lift_over_uns_pp.toFixed(2)}pp`);
  console.log(`Unwinding lift over STM:${out.summary.unwinding_lift_over_stm_pp.toFixed(2)}pp`);
  console.log(`Total lift:            ${out.summary.total_lift_pp.toFixed(2)}pp`);
}

// Importable by scripts/calibrate-ge-win-probability.mjs, which needs the
// per-seat STM rows this file only summarises; run main only when invoked.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
