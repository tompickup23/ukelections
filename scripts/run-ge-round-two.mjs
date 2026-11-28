#!/usr/bin/env node
/**
 * run-ge-round-two.mjs: the second round on the Westminster seat model, as
 * fixed in docs/ge-model-round-two-spec-2026-11.md. Each phase is run once,
 * in order, and writes its own file under data/backtests/:
 *
 *   baseline   measurement faults fixed; baselines on 2024 and 2019
 *              -> ge-round-two-baseline-2026-11.json
 *   nations    Scottish and Welsh own-poll swing in Scotland and Wales only
 *              -> ge-round-two-nations-2026-11.json
 *   targeting  council signal on the logit scale, fitted on one election
 *              and scored on the other, arms T1 (LD and Green) and T2 (all)
 *              -> ge-round-two-targeting-2026-11.json
 *   combined   every step that passed, on both elections
 *              -> ge-round-two-combined-2026-11.json
 *   live-standing  today's forecast with and without the standing rule
 *              -> ge-round-two-live-standing-dry-run-2026-11.json
 *
 * Research only: nothing here is read by a page, and the live forecast is
 * not changed (scripts/run-ge-predictions.mjs is not touched).
 */
import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as H from "./lib/ge-backtest-harness.mjs";
import { gb2019Average, uk2017Result, seats2019 } from "./run-ge-backtest-2019.mjs";
import { inputsFor as nationInputsFor } from "./run-ge-backtest-nations.mjs";
import { nationPollingFor } from "../src/lib/geNationSwing.js";
import { partiesStoodByNation, excludedPartiesFor } from "../src/lib/geStandingParties.js";
import {
  targetingInputs, targetingCentres, TARGETING_PARTIES_CONCENTRATED, TARGETING_PARTIES_ALL, TARGETING_BETA_GRID,
} from "../src/lib/geTargeting.js";
import { loadLiveInputs, runLive, replicaParity, liveBaseline } from "./lib/ge-live-replica.mjs";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SPEC = "docs/ge-model-round-two-spec-2026-11.md";
const OUT = (phase) => `data/backtests/ge-round-two-${phase}-2026-11.json`;
const r4 = (x) => (x == null ? null : Math.round(x * 10000) / 10000);
const NATIONS = ["england", "scotland", "wales", "northern_ireland"];
const MAJOR = ["Labour", "Conservative", "Liberal Democrats", "Reform UK", "Green Party"];
const SEVEN = ["Conservative", "Labour", "Liberal Democrats", "Reform UK", "Green Party", "Plaid Cymru", "SNP"];

// ---------------------------------------------------------------------------
// Scoring

/** Seats called, by nation and party, and share error, for one arm's rows. */
export function scoreRows(rows) {
  const s = H.score(rows);
  const byNation = {};
  for (const n of NATIONS) {
    const rs = rows.filter((r) => r.country === n);
    if (!rs.length) continue;
    const t = H.score(rs);
    byNation[n] = { seats: t.seats, correct: t.correct, major_party_mae_pp: r4(t.major_party_mae * 100) };
  }
  const correctByParty = {};
  for (const r of rows) {
    const pw = H.topTwo(r.predicted).first;
    const aw = H.actualWinnerOf(r);
    if (pw === aw) correctByParty[aw] = (correctByParty[aw] || 0) + 1;
  }
  return {
    seats: s.seats,
    correct: s.correct,
    major_party_mae_pp: r4(s.major_party_mae * 100),
    party_mae_pp: Object.fromEntries([...MAJOR, "SNP", "Plaid Cymru"].filter((p) => s.mae[p] != null).map((p) => [p, r4(s.mae[p] * 100)])),
    by_nation: byNation,
    seats_called: s.seats_predicted,
    seats_won: s.seats_actual,
    correct_by_party: correctByParty,
  };
}

/**
 * The leaderboard basis of research/ge-public-estimates-2026-11/SPEC.md
 * (PR 229): Great Britain less Chorley; shares folded to the seven named
 * parties and Other; a predicted tie for first counts as not called; a call
 * of Other is right when the winner is outside the seven.
 */
export function leaderboardBasis(rows) {
  const bucket = (p) => (SEVEN.includes(p) ? p : "Other");
  let seats = 0;
  let correct = 0;
  let ties = 0;
  for (const r of rows) {
    if (r.country === "northern_ireland" || r.slug === "chorley") continue;
    seats += 1;
    const b = {};
    for (const [p, v] of Object.entries(r.predicted)) b[bucket(p)] = (b[bucket(p)] || 0) + v;
    const max = Math.max(...Object.values(b));
    const top = Object.keys(b).filter((k) => b[k] === max);
    if (top.length > 1) { ties += 1; continue; }
    if (top[0] === bucket(H.actualWinnerOf(r))) correct += 1;
  }
  return { seats, correct, predicted_ties_counted_wrong: ties };
}

function changedSeats(a, b) {
  const bs = Object.fromEntries(b.map((r) => [r.slug, r]));
  return a.map((r) => ({ slug: r.slug, country: r.country, before: H.topTwo(r.predicted).first, after: H.topTwo(bs[r.slug].predicted).first, won: H.actualWinnerOf(r) }))
    .filter((x) => x.before !== x.after);
}

// ---------------------------------------------------------------------------
// The two elections, with the measurement fixes

export function setup() {
  const I = H.loadInputs();
  const seats24 = H.seats2024(I);
  const seats19 = seats2019(I.dcResults);
  const stood24 = partiesStoodByNation(seats24);
  const stood19 = partiesStoodByNation(seats19);
  const pol24 = H.GB_ARM_POLLING_2024;
  const avg19 = gb2019Average();
  const pol19 = { aggregate: avg19.shares, ge2024_baseline: uk2017Result(I.dcResults) };
  return {
    I,
    e: {
      2024: { seats: seats24, stood: stood24, polling: pol24, base: (s) => ({ excludeParties: excludedPartiesFor(stood24, s.country) }) },
      2019: { seats: seats19, stood: stood19, polling: pol19, base: (s) => ({ excludeParties: excludedPartiesFor(stood19, s.country) }) },
    },
  };
}

const run = (E, optsFor = () => ({})) => H.runArm(E.seats, { pollingFor: () => E.polling, optsFor: (s) => ({ ...E.base(s), ...optsFor(s) }) });

// Nations v2: own polls and own past in Scotland and Wales; England and
// Northern Ireland exactly as the baseline.
export function nationsOpts(np) {
  return (s) => {
    if (s.country !== "scotland" && s.country !== "wales") return {};
    const p = nationPollingFor(np, s.country);
    return p ? { nationPolling: p } : {};
  };
}

// Targeting: per-election inputs and centres from the signal and the base results.
export function targetingSetup(E, signal, parties) {
  const inputs = {};
  for (const s of E.seats) inputs[s.slug] = targetingInputs(signal.seats?.[s.slug] || signal.bySlug?.[s.slug], s.baseline, parties);
  return { inputs, centres: targetingCentres(Object.values(inputs)) };
}
export function targetingOpts(ts, beta) {
  return (s) => (Object.keys(ts.inputs[s.slug] || {}).length ? { targeting: { inputs: ts.inputs[s.slug], centres: ts.centres, beta } } : {});
}

/** Fit beta on one election: the grid value with the lowest major-party MAE; ties to the smaller |beta|, then the smaller beta. */
export function fitBeta(E, ts) {
  const path = [];
  let best = null;
  for (const beta of TARGETING_BETA_GRID) {
    const sc = H.score(run(E, targetingOpts(ts, beta)));
    path.push({ beta, major_party_mae_pp: r4(sc.major_party_mae * 100), correct: sc.correct });
    const cand = { beta, mae: sc.major_party_mae };
    if (!best || cand.mae < best.mae - 1e-12 || (Math.abs(cand.mae - best.mae) <= 1e-12 && (Math.abs(beta) < Math.abs(best.beta) || (Math.abs(beta) === Math.abs(best.beta) && beta < best.beta)))) best = cand;
  }
  return { beta: best.beta, path };
}

function signal2024() {
  const d = H.readJson("data/features/ge-local-strength-signal-2024.json");
  const bySlug = {};
  for (const s of Object.values(d.seats)) bySlug[s.slug] = s;
  return { bySlug, snapshot: d.snapshot };
}
function signal2019() {
  const d = H.readJson("data/features/ge-local-strength-signal-2019.json");
  return { seats: d.seats, snapshot: d.snapshot };
}

const readOut = (phase) => {
  const p = join(REPO, OUT(phase));
  if (!existsSync(p)) throw new Error(`${OUT(phase)} missing: run the ${phase} phase first`);
  return JSON.parse(readFileSync(p, "utf8"));
};
const write = (phase, body) => {
  writeFileSync(join(REPO, OUT(phase)), JSON.stringify({ snapshot: { generated_at: new Date().toISOString(), script: "scripts/run-ge-round-two.mjs", phase, specification: SPEC, note: "Research back-test only. No page reads this file and the live forecast does not use it." }, ...body }, null, 2) + "\n");
  console.log(`Wrote ${OUT(phase)}`);
};

// ---------------------------------------------------------------------------
// Phases

function phaseBaseline() {
  const { I, e } = setup();
  const live24 = H.runArm(e[2024].seats, { pollingFor: () => e[2024].polling });
  const parity = H.assertParity({ ...I, rows: live24 });
  const live19 = H.runArm(e[2019].seats, { pollingFor: () => e[2019].polling });
  const b24 = run(e[2024]);
  const b19 = run(e[2019]);
  const out = {
    parity_with_run_ge_backtest: parity,
    parties_stood_by_nation: { 2024: e[2024].stood, 2019: e[2019].stood },
    excluded_by_nation: Object.fromEntries([2024, 2019].map((y) => [y, Object.fromEntries(NATIONS.map((n) => [n, excludedPartiesFor(e[y].stood, n)]))])),
    results: {
      2024: { canonicalisation_only: scoreRows(live24), baseline: scoreRows(b24), leaderboard_basis: { canonicalisation_only: leaderboardBasis(live24), baseline: leaderboardBasis(b24) }, seats_changed_by_standing_rule: changedSeats(live24, b24) },
      2019: { canonicalisation_only: scoreRows(live19), baseline: scoreRows(b19), seats_changed_by_standing_rule: changedSeats(live19, b19) },
    },
  };
  write("baseline", out);
  for (const y of [2024, 2019]) console.log(`${y}: canonicalisation only ${out.results[y].canonicalisation_only.correct}, baseline ${out.results[y].baseline.correct}`, JSON.stringify(out.results[y].baseline.by_nation));
}

function phaseNations() {
  const { I, e } = setup();
  const base = readOut("baseline").results;
  const res = {};
  const inputs = {};
  for (const y of [2024, 2019]) {
    const inp = nationInputsFor(y, I.dcResults);
    inputs[y] = { scotland: { now: inp.np.scotland.aggregate, past: inp.np.scotland.ge2024_baseline, polls: inp.np.selection.scotland.polls.length }, wales: { now: inp.np.wales.aggregate, past: inp.np.wales.ge2024_baseline, polls: inp.np.selection.wales.polls.length } };
    const b = run(e[y]);
    const rows = run(e[y], nationsOpts(inp.np));
    res[y] = { arm: scoreRows(rows), seats_changed: changedSeats(b, rows) };
    if (y === 2024) res[y].leaderboard_basis = leaderboardBasis(rows);
    if (scoreRows(b).correct !== base[y].baseline.correct) throw new Error(`baseline drift ${y}`);
  }
  const rules = [];
  for (const y of [2024, 2019]) {
    rules.push({ rule: `${y}: seats called overall no fewer than the baseline`, baseline: base[y].baseline.correct, arm: res[y].arm.correct, pass: res[y].arm.correct >= base[y].baseline.correct });
    for (const n of NATIONS) rules.push({ rule: `${y}: ${n} no fewer than the baseline`, baseline: base[y].baseline.by_nation[n].correct, arm: res[y].arm.by_nation[n].correct, pass: res[y].arm.by_nation[n].correct >= base[y].baseline.by_nation[n].correct });
  }
  const bt = base[2024].baseline.correct + base[2019].baseline.correct;
  const at = res[2024].arm.correct + res[2019].arm.correct;
  rules.push({ rule: "2024 and 2019 together: more seats called than the baseline", baseline: bt, arm: at, pass: at > bt });
  const verdict = { rules, passed: rules.every((r) => r.pass) };
  write("nations", { inputs, results: res, verdict });
  for (const r of rules) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.rule}: ${r.baseline} -> ${r.arm}`);
  console.log(verdict.passed ? "VERDICT: PASS" : "VERDICT: FAIL");
}

function phaseTargeting() {
  const { e } = setup();
  const base = readOut("baseline").results;
  const signals = { 2024: signal2024(), 2019: signal2019() };
  const arms = { T1: TARGETING_PARTIES_CONCENTRATED, T2: TARGETING_PARTIES_ALL };
  const out = { arms: {}, verdicts: {} };
  for (const [name, parties] of Object.entries(arms)) {
    const ts = { 2024: targetingSetup(e[2024], signals[2024], parties), 2019: targetingSetup(e[2019], signals[2019], parties) };
    const fit19 = fitBeta(e[2019], ts[2019]);
    const fit24 = fitBeta(e[2024], ts[2024]);
    const main = run(e[2024], targetingOpts(ts[2024], fit19.beta));
    const check = run(e[2019], targetingOpts(ts[2019], fit24.beta));
    const m = scoreRows(main);
    const c = scoreRows(check);
    const b24 = base[2024].baseline;
    const dLD = (m.correct_by_party["Liberal Democrats"] || 0) - (b24.correct_by_party["Liberal Democrats"] || 0);
    const lossCon = Math.max(0, (b24.correct_by_party.Conservative || 0) - (m.correct_by_party.Conservative || 0));
    const lossLab = Math.max(0, (b24.correct_by_party.Labour || 0) - (m.correct_by_party.Labour || 0));
    const [lo, hi] = [Math.min(Math.abs(fit19.beta), Math.abs(fit24.beta)), Math.max(Math.abs(fit19.beta), Math.abs(fit24.beta))];
    const stable = fit19.beta !== 0 && fit24.beta !== 0 && Math.sign(fit19.beta) === Math.sign(fit24.beta) && hi / lo <= 2;
    const rules = [
      { rule: "Coefficient stable: same sign, neither zero, larger at most twice the smaller", fitted_on_2019: fit19.beta, fitted_on_2024: fit24.beta, pass: stable },
      { rule: "Main test (fitted 2019, scored 2024): more seats called than the 2024 baseline", baseline: b24.correct, arm: m.correct, pass: m.correct > b24.correct },
      { rule: "Main test: Liberal Democrat seats called right up by more than Conservative and Labour seats called right go down", ld_gain: dLD, con_loss: lossCon, lab_loss: lossLab, pass: dLD > lossCon + lossLab },
      { rule: "Main test: major-party share error no higher than the 2024 baseline", baseline: b24.major_party_mae_pp, arm: m.major_party_mae_pp, pass: m.major_party_mae_pp <= b24.major_party_mae_pp },
    ];
    out.arms[name] = {
      parties,
      centres: { 2024: Object.fromEntries(Object.entries(ts[2024].centres).map(([k, v]) => [k, r4(v)])), 2019: Object.fromEntries(Object.entries(ts[2019].centres).map(([k, v]) => [k, r4(v)])) },
      seats_with_inputs: { 2024: Object.values(ts[2024].inputs).filter((x) => Object.keys(x).length).length, 2019: Object.values(ts[2019].inputs).filter((x) => Object.keys(x).length).length },
      fit: { on_2019: fit19, on_2024: fit24 },
      main_test_2024: { beta: fit19.beta, ...m, leaderboard_basis: leaderboardBasis(main), seats_changed: changedSeats(run(e[2024]), main) },
      check_2019: { beta: fit24.beta, ...c, seats_changed: changedSeats(run(e[2019]), check) },
    };
    out.verdicts[name] = { rules, passed: rules.every((r) => r.pass) };
    console.log(`${name}: beta fitted on 2019 ${fit19.beta}, on 2024 ${fit24.beta}; 2024 ${b24.correct} -> ${m.correct}; 2019 check ${base[2019].baseline.correct} -> ${c.correct}`);
    for (const r of rules) console.log(`  ${r.pass ? "PASS" : "FAIL"}  ${r.rule}`);
  }
  const passing = Object.keys(arms).filter((k) => out.verdicts[k].passed);
  out.chosen_for_combined = passing.length === 0 ? null : passing.length === 1 ? passing[0]
    : (out.arms.T2.main_test_2024.correct > out.arms.T1.main_test_2024.correct ? "T2" : "T1");
  write("targeting", out);
  console.log(`chosen for combined: ${out.chosen_for_combined}`);
}

function phaseCombined() {
  const { I, e } = setup();
  const base = readOut("baseline").results;
  const nat = readOut("nations");
  const tg = readOut("targeting");
  const useNations = nat.verdict.passed === true;
  const tArm = tg.chosen_for_combined;
  const steps = [...(useNations ? ["nations_v2"] : []), ...(tArm ? [`targeting_${tArm}`] : [])];
  const res = {};
  if (steps.length) {
    const signals = { 2024: signal2024(), 2019: signal2019() };
    for (const y of [2024, 2019]) {
      const np = useNations ? nationInputsFor(y, I.dcResults).np : null;
      let topts = () => ({});
      let beta = null;
      if (tArm) {
        const ts = targetingSetup(e[y], signals[y], tg.arms[tArm].parties);
        beta = y === 2024 ? tg.arms[tArm].fit.on_2019.beta : tg.arms[tArm].fit.on_2024.beta;
        topts = targetingOpts(ts, beta);
      }
      const nopts = np ? nationsOpts(np) : () => ({});
      const rows = run(e[y], (s) => ({ ...nopts(s), ...topts(s) }));
      res[y] = { targeting_beta: beta, beta_fitted_on: beta == null ? null : (y === 2024 ? 2019 : 2024), arm: scoreRows(rows), baseline: base[y].baseline, seats_changed: changedSeats(run(e[y]), rows) };
      if (y === 2024) res[y].leaderboard_basis = { arm: leaderboardBasis(rows), baseline: base[2024].leaderboard_basis.baseline };
    }
  }
  const beats = steps.length > 0 && res[2024].arm.correct > base[2024].baseline.correct && res[2019].arm.correct > base[2019].baseline.correct;
  write("combined", { steps, note_if_empty: steps.length ? null : "No step passed its rules, so the combined arm is the baseline itself and nothing is run.", results: res, beats_baseline_on_both: beats });
  console.log(`steps ${JSON.stringify(steps)}; beats baseline on both: ${beats}`);
  if (steps.length) for (const y of [2024, 2019]) console.log(`${y}: baseline ${base[y].baseline.correct} -> combined ${res[y].arm.correct}`, JSON.stringify(res[y].arm.by_nation));
}

function phaseLiveStanding() {
  const L = loadLiveInputs();
  const before = runLive(L);
  const parity = replicaParity(before);
  // Who stood, read from the same canonicalised 2024 baselines the live loop uses.
  const stood = partiesStoodByNation(L.pcons.map((p) => ({ country: p.country, baseline: liveBaseline(p) })));
  const after = runLive(L, { extraOptsFor: (pcon) => ({ excludeParties: excludedPartiesFor(stood, pcon.country) }) });
  const changed = Object.keys(before.predictions).filter((k) => before.predictions[k].winner !== after.predictions[k]?.winner)
    .map((k) => ({ slug: k, country: before.predictions[k].country, before: before.predictions[k].winner, after: after.predictions[k]?.winner }));
  const maxShift = {};
  for (const [k, b] of Object.entries(before.predictions)) {
    const a = after.predictions[k];
    for (const p of new Set([...Object.keys(b.prediction), ...Object.keys(a.prediction)])) {
      const d = Math.abs((a.prediction[p] || 0) - (b.prediction[p] || 0));
      const key = `${b.country}`;
      if (!maxShift[key] || d > maxShift[key].shift) maxShift[key] = { slug: k, party: p, shift: r4(d) };
    }
  }
  write("live-standing-dry-run", {
    what: "Today's live forecast, replicated, with and without the standing rule (src/lib/geStandingParties.js). Seat totals are main-run totals before the Restore Britain overlay, which changes Great Yarmouth only.",
    polling: L.pollingMeta,
    replica_parity: { compared: parity.compared, seats_differing: parity.differ, committed_generated_at: parity.committed_generated_at },
    parties_stood_by_nation_2024: stood,
    excluded_by_nation: Object.fromEntries(NATIONS.map((n) => [n, excludedPartiesFor(stood, n)])),
    seat_totals: { without_rule: before.by_winner, with_rule: after.by_winner },
    seat_totals_by_nation: { without_rule: before.by_country_winner, with_rule: after.by_country_winner },
    seats_whose_winner_changes: changed,
    largest_share_change_by_nation: maxShift,
  });
  console.log(`winner changes: ${changed.length}`, JSON.stringify(changed));
}

const PHASES = { baseline: phaseBaseline, nations: phaseNations, targeting: phaseTargeting, combined: phaseCombined, "live-standing": phaseLiveStanding };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const phase = process.argv[2];
  if (!PHASES[phase]) { console.error(`usage: run-ge-round-two.mjs <${Object.keys(PHASES).join("|")}>`); process.exit(2); }
  PHASES[phase]();
}
