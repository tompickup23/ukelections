#!/usr/bin/env node
/**
 * january_score.mjs: score U1 and the ward model (C2) on the same 1,940 wards
 * of 7 May 2026 outside London, and apply the decision rule of JANUARY_SPEC.md.
 *
 * Every arm goes through scoreWards of scripts/score-may-2026-like-for-like.mjs.
 * Reads only committed files, so it runs from a clone:
 *   results/january_u1_wards.csv, results/january_c2_wards.csv
 *   data/results/may-2026/local-and-mayor.merged.json
 *   data/forecasts/research/wards-2027-dryrun.json   (which 2027 wards C2 covers, and which have history)
 *
 * Usage: node january_score.mjs
 * Output: results/january_results.json
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DISTRICT_TO_PARENT_COUNTY_2025 } from "../../src/lib/county2025.js";
import { METROPOLITAN } from "../../scripts/fit-candidate-engine-2026-10-24.mjs";
import { ACTUALS_PATH, POOLED, pooledShares, readJson, scoreWards, topParty } from "../../scripts/score-may-2026-like-for-like.mjs";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const KEY = { "Reform UK": "ref", Labour: "lab", Conservative: "con", "Liberal Democrats": "ld", "Green Party": "grn", Others: "oth" };
const LANE = Object.fromEntries(Object.entries(KEY).map(([p, k]) => [k, p]));
const TYPES = ["metropolitan", "no_anchor", "anchored"];
const ARMS = {
  u1: "U1 (candidate lists, polls to 24 April)",
  lists: "C2 lists (parties that stood, polls to polling day)",
  rule: "C2 rule (standing rule, polls to polling day)",
  jan: "C2 January (standing rule, as on 31 January)",
  blank: "C2 January, every ward's own history blanked",
};
const RESAMPLES = 10000;
const SEED = 20261127;
const stop = (why) => { throw new Error(`STOP: ${why}`); };
const round = (x, d = 2) => (x == null ? null : Number(x.toFixed(d)));

function csv(name) {
  const [head, ...lines] = readFileSync(path.join(HERE, "results", name), "utf8").trim().split("\n");
  const cols = head.split(",");
  return new Map(lines.map((l) => { const v = l.split(","); return [v[0], Object.fromEntries(cols.map((c, i) => [c, v[i]]))]; }));
}

const u1File = csv("january_u1_wards.csv");
const c2File = csv("january_c2_wards.csv");
const actuals = readJson(ACTUALS_PATH).by_ballot;

const sharesOf = (row, arm) => Object.fromEntries(POOLED.map((p) => [p, Number(row[`${arm}_${KEY[p]}`] || 0)]));
const forecast = (id, arm) => {
  const shares = sharesOf(arm === "u1" ? u1File.get(id) : c2File.get(id), arm);
  return { ballot_paper_id: id, predicted_leader: topParty(shares), predicted_shares: shares };
};
const winner = (id) => topParty(pooledShares(actuals[id].vote_shares));

/** scoreWards, cut down to what the specification reports. */
function scored(ids, arm) {
  const r = scoreWards(ids.map((id) => forecast(id, arm)), actuals);
  if (r.missing_actuals.length || r.vote_leader.wards !== ids.length) stop(`${arm}: wards without a result`);
  const lanes = POOLED.map((p) => r.signed_bias[p]);
  const abs = lanes.reduce((s, b) => s + (b.mae_pp || 0) * b.n, 0);
  const pairs = lanes.reduce((s, b) => s + b.n, 0);
  return {
    wards: ids.length,
    called: r.vote_leader.correct,
    called_pct: round((100 * r.vote_leader.correct) / ids.length, 1),
    share_error_pp: round(abs / pairs, 3),
    share_error_all_six_lanes_pp: round(abs / (6 * ids.length), 3),
    named_first: Object.fromEntries(POOLED.map((p) => [p, r.by_party[p].predicted_wins])),
    named_first_and_won: Object.fromEntries(POOLED.map((p) => [p, r.by_party[p].called])),
    won: Object.fromEntries(POOLED.map((p) => [p, r.by_party[p].actual_wins])),
    signed_bias_pp: Object.fromEntries(POOLED.map((p) => [p, round(r.signed_bias[p].signed_bias_pp)])),
  };
}

// ---------------------------------------------------------------- ward sets
const isBy = (id) => id.includes(".by.");
const typeOf = (id) => u1File.get(id).council_type;
const councilOf = (id) => id.split(".")[1];
const common = [...c2File.keys()].filter((id) => c2File.get(id).london === "0");
for (const id of common) if (!u1File.has(id) || isBy(id)) stop(`${id} is not a scheduled ward U1 forecast outside London`);
const redrawn = [...u1File.keys()].filter((id) => !isBy(id) && !c2File.has(id));
const sameDayBy = [...u1File.keys()].filter(isBy);
const byType = Object.fromEntries(TYPES.map((t) => [t, common.filter((id) => typeOf(id) === t)]));
const hasHistory = (id) => c2File.get(id).earlier_contest === "1";
const sizes = { common: common.length, ...Object.fromEntries(TYPES.map((t) => [t, byType[t].length])), redrawn: redrawn.length, same_day_byelections: sameDayBy.length, councils: new Set(common.map(councilOf)).size };
const specSizes = { common: 1940, metropolitan: 633, no_anchor: 890, anchored: 417, redrawn: 301, same_day_byelections: 20, councils: 102 };
if (JSON.stringify(sizes) !== JSON.stringify(specSizes)) stop(`ward sets are not the specification's: ${JSON.stringify(sizes)}`);

// ------------------------------------------------- reproduction of what is known
const all2576 = scored([...c2File.keys()], "lists");
const u1All = scored([...u1File.keys()], "u1");
if (all2576.wards !== 2576 || all2576.called !== 1764 || round(all2576.share_error_pp) !== 5.48) stop(`C2 lists should call 1,764 of 2,576 with 5.48 points: ${JSON.stringify(all2576)}`);
if (u1All.called !== 1272 || u1All.wards !== 2261) stop("U1 should call 1,272 of 2,261");

// ------------------------------------------------------------------- scores
const scores = {};
for (const arm of Object.keys(ARMS)) {
  scores[arm] = { label: ARMS[arm], ...scored(common, arm), by_council_type: Object.fromEntries(TYPES.map((t) => [t, scored(byType[t], arm)])) };
}
const right = Object.fromEntries(Object.keys(ARMS).map((arm) => [arm, new Map(common.map((id) => [id, forecast(id, arm).predicted_leader === winner(id) ? 1 : 0]))]));
for (const arm of Object.keys(ARMS)) if ([...right[arm].values()].reduce((a, b) => a + b, 0) !== scores[arm].called) stop(`${arm}: ward by ward count disagrees with the yardstick`);

const seedCols = Object.keys(c2File.values().next().value).filter((c) => c.startsWith("jan_seed_"));
const seeds = Object.fromEntries(seedCols.map((c) => [c.replace("jan_seed_", ""), common.filter((id) => LANE[c2File.get(id)[c]] === winner(id)).length]));

// ---------------------------------------------------------------- 2027 mix
const type2027 = (slug) => (METROPOLITAN.has(slug) ? "metropolitan" : DISTRICT_TO_PARENT_COUNTY_2025[slug] ? "anchored" : "no_anchor");
const cells = Object.fromEntries(TYPES.map((t) => [t, { history: 0, none: 0, uncovered: 0 }]));
for (const w of readJson("data/forecasts/research/wards-2027-dryrun.json").wards) {
  if (w.block === "verified") cells[type2027(w.council_slug)][!w.forecast ? "uncovered" : w.previous_contest ? "history" : "none"] += 1;
}
const specCells = { metropolitan: { history: 605, none: 59, uncovered: 22 }, no_anchor: { history: 436, none: 862, uncovered: 392 }, anchored: { history: 356, none: 940, uncovered: 24 } };
if (JSON.stringify(cells) !== JSON.stringify(specCells)) stop(`2027 cells are not the specification's: ${JSON.stringify(cells)}`);
const covered = TYPES.reduce((s, t) => s + cells[t].history + cells[t].none, 0);
const uncovered = TYPES.reduce((s, t) => s + cells[t].uncovered, 0);

// ------------------------------------------------- councils resampled within type
function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Per council: wards, wards with history, and wards right under each arm on both.
const clusters = Object.fromEntries(TYPES.map((t) => {
  const m = new Map();
  for (const id of byType[t]) {
    const c = councilOf(id);
    if (!m.has(c)) m.set(c, { n: 0, nh: 0, u1: 0, lists: 0, rule: 0, jan: 0, blank: 0, u1h: 0, janh: 0 });
    const x = m.get(c);
    x.n += 1;
    for (const arm of Object.keys(ARMS)) x[arm] += right[arm].get(id);
    if (hasHistory(id)) { x.nh += 1; x.u1h += right.u1.get(id); x.janh += right.jan.get(id); }
  }
  return [t, [...m.values()]];
}));
const add = (list) => { const s = { n: 0, nh: 0, u1: 0, lists: 0, rule: 0, jan: 0, blank: 0, u1h: 0, janh: 0 }; for (const x of list) for (const k in s) s[k] += x[k]; return s; };
/** Every reported difference, from one total per council type. */
function stats(sum) {
  const out = {};
  for (const arm of ["lists", "rule", "jan", "blank"]) {
    out[arm] = 0;
    for (const t of TYPES) { const d = (byType[t].length * (sum[t][arm] - sum[t].u1)) / sum[t].n; out[`${arm}:${t}`] = d; out[arm] += d; }
  }
  let c2 = 0;
  let u1 = 0;
  for (const t of TYPES) {
    const s = sum[t];
    c2 += cells[t].history * (s.janh / s.nh) + cells[t].none * (s.blank / s.n);
    u1 += cells[t].history * (s.u1h / s.nh) + cells[t].none * (s.u1 / s.n);
  }
  out.mix_c2 = (100 * c2) / covered;
  out.mix_u1 = (100 * u1) / covered;
  out.mix = out.mix_c2 - out.mix_u1;
  return out;
}
const point = stats(Object.fromEntries(TYPES.map((t) => [t, add(clusters[t])])));
const rnd = mulberry32(SEED);
const draws = {};
for (let i = 0; i < RESAMPLES; i += 1) {
  const sum = Object.fromEntries(TYPES.map((t) => [t, add(clusters[t].map(() => clusters[t][Math.floor(rnd() * clusters[t].length)]))]));
  for (const [k, v] of Object.entries(stats(sum))) (draws[k] ??= []).push(v);
}
const interval = (k) => { const v = draws[k].slice().sort((a, b) => a - b); return [v[Math.floor(0.025 * RESAMPLES)], v[Math.ceil(0.975 * RESAMPLES) - 1]]; };
const diff = (k, d = 0) => ({ difference: round(point[k], d), interval_95: interval(k).map((x) => round(x, d)) });

const differences = Object.fromEntries(["lists", "rule", "jan", "blank"].map((arm) => [arm, {
  ...diff(arm), by_council_type: Object.fromEntries(TYPES.map((t) => [t, diff(`${arm}:${t}`)])),
}]));
let c2Only = 0;
let u1Only = 0;
for (const id of common) { const d = right.jan.get(id) - right.u1.get(id); if (d > 0) c2Only += 1; if (d < 0) u1Only += 1; }

const u1Redrawn = scored(redrawn, "u1");
const listU1 = (point.mix_u1 * covered + 100 * uncovered * (u1Redrawn.called / u1Redrawn.wards)) / (covered + uncovered);
const listC2 = (point.mix_c2 * covered) / (covered + uncovered);

// ------------------------------------------------------------- decision rule
const J = scores.jan;
const U = scores.u1;
const rules = {
  "1 wards called, interval above zero": J.called > U.called && interval("jan")[0] > 0,
  "2 share error no higher, both denominators": J.share_error_pp <= U.share_error_pp && J.share_error_all_six_lanes_pp <= U.share_error_all_six_lanes_pp,
  "3 no council type where U1 is clearly ahead": TYPES.every((t) => interval(`jan:${t}`)[1] >= 0),
  "4 C2 rule also calls more than U1": scores.rule.called > U.called,
  "5 C2 ahead on the 2027 mix": point.mix > 0,
};
const named = Object.values(rules).every(Boolean) ? "C2 is named" : J.called <= U.called ? "U1 stays named" : "Not settled: U1 stays named";

const out = {
  spec: "JANUARY_SPEC.md",
  generated_by: "research/ward-model-2026-11/january_score.mjs",
  yardstick: "scripts/score-may-2026-like-for-like.mjs, functions imported",
  ward_sets: sizes,
  reproduced: { c2_lists_all_2576: { called: all2576.called, share_error_pp: all2576.share_error_pp }, u1_all_2261: { called: u1All.called } },
  scores,
  c2_minus_u1_wards_called: { resampling: `councils with replacement within council type, ${RESAMPLES} times, seed ${SEED}`, ...differences },
  january_against_u1: { both_right: J.called - c2Only, only_c2_right: c2Only, only_u1_right: u1Only, both_wrong: common.length - J.called - u1Only },
  january_other_seeds_called: { ...seeds, lowest: Math.min(...Object.values(seeds)), highest: Math.max(...Object.values(seeds)) },
  u1_outside_the_common_set: { redrawn_wards: { called: u1Redrawn.called, wards: u1Redrawn.wards }, same_day_byelections: { called: scored(sameDayBy, "u1").called, wards: sameDayBy.length } },
  mix_2027: {
    cells,
    success_rate_pct: Object.fromEntries(TYPES.map((t) => { const s = add(clusters[t]); return [t, {
      with_history: { wards: s.nh, c2_january: round((100 * s.janh) / s.nh, 1), u1: round((100 * s.u1h) / s.nh, 1) },
      history_blanked: { wards: s.n, c2_january: round((100 * s.blank) / s.n, 1), u1: round((100 * s.u1) / s.n, 1) } }]; })),
    weighted_pct: { wards_2027: covered, c2_january: round(point.mix_c2, 1), u1: round(point.mix_u1, 1), ...diff("mix", 1) },
    whole_list_pct: { wards_2027: covered + uncovered, c2_january: round(listC2, 1), u1: round(listU1, 1), note: `C2 scores nothing on the ${uncovered} wards it cannot forecast; U1 is given its rate on the 301 redrawn wards of May 2026` },
  },
  decision_rule: { ...rules, result: named },
};
writeFileSync(path.join(HERE, "results/january_results.json"), JSON.stringify(out, null, 1) + "\n");

for (const [arm, s] of Object.entries(scores)) {
  console.log(`${s.label}\n  ${s.called} of ${s.wards} (${s.called_pct}%), share error ${s.share_error_pp} (six lanes ${s.share_error_all_six_lanes_pp}); ${TYPES.map((t) => `${t} ${s.by_council_type[t].called} of ${s.by_council_type[t].wards}`).join(", ")}`);
  console.log(`  named first ${POOLED.map((p) => `${KEY[p]} ${s.named_first[p]}/${s.won[p]}`).join("  ")}${arm === "u1" ? "" : `  against U1 ${differences[arm].difference} (${differences[arm].interval_95.join(" to ")})`}`);
}
console.log(JSON.stringify({ by_type: differences.jan.by_council_type, seeds: out.january_other_seeds_called, pairs: out.january_against_u1, mix: out.mix_2027, rule: out.decision_rule }, null, 1));
