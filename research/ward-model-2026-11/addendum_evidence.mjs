#!/usr/bin/env node
/**
 * addendum_evidence.mjs: the 2027 comparison of JANUARY_RESULTS.md section 4, redone for the ward list and
 * coverage of the third trial (V2027_TRIAL3.md). Written 26 December 2026 for the second trial, moved to the third on 27 December, after every score it uses was known.
 * It fits nothing, scores no new forecast and changes no rule. Reads only committed files.
 *
 * Each 2027 ward takes the rate at which each model called the May 2026 wards most like it, by council type:
 *   held      history already in C2's data    January wards with history (jan against u1)
 *   filled    past result given to it         FILLED_RESULTS.md test A2 (aged against u1)
 *   none      no past result                  January wards, history blanked (blank against u1)
 *   redrawn   built from its old wards        REDRAWN_RESULTS.md test 1 (parts against u1), all types together
 *   blank     no forecast                     C2 none; U1 its rate on redrawn wards
 *
 * Usage: node addendum_evidence.mjs      Output: results/addendum_evidence.json
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DISTRICT_TO_PARENT_COUNTY_2025 } from "../../src/lib/county2025.js";
import { METROPOLITAN } from "../../scripts/fit-candidate-engine-2026-10-24.mjs";
import { ACTUALS_PATH, POOLED, pooledShares, readJson, topParty } from "../../scripts/score-may-2026-like-for-like.mjs";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const KEY = { "Reform UK": "ref", Labour: "lab", Conservative: "con", "Liberal Democrats": "ld", "Green Party": "grn", Others: "oth" };
const TYPES = ["metropolitan", "no_anchor", "anchored"];
const stop = (why) => { throw new Error(`STOP: ${why}`); };
const r1 = (x) => Math.round(10 * x) / 10;
const rows = (name) => {
  const [head, ...lines] = readFileSync(path.join(HERE, "results", name), "utf8").trim().split("\n");
  const cols = head.split(",");
  return lines.map((l) => { const v = l.split(","); return Object.fromEntries(cols.map((c, i) => [c, v[i]])); });
};
const actuals = readJson(ACTUALS_PATH).by_ballot;
const u1 = new Map(rows("january_u1_wards.csv").map((r) => [r.ballot_paper_id, r]));
const ok = (r, arm) => Number(topParty(Object.fromEntries(POOLED.map((p) => [p, Number(r[`${arm}_${KEY[p]}`] || 0)]))) === topParty(pooledShares(actuals[r.ballot_paper_id].vote_shares)));

// One record per test ward: council, type, group, C2 right, U1 right.
const tests = [];
const take = (list, group, arm) => { for (const r of list) { const u = u1.get(r.ballot_paper_id) ?? stop(`no U1 forecast for ${r.ballot_paper_id}`); tests.push({ c: r.ballot_paper_id.split(".")[1], t: u.council_type, g: group, a: ok(r, arm), u: ok(u, "u1") }); } };
const january = rows("january_c2_wards.csv").filter((r) => r.london === "0");
take(january.filter((r) => r.earlier_contest === "1"), "held", "jan");
take(january, "none", "blank");
take(rows("filled_forecasts.csv").filter((r) => r.test === "A" && r.aged_from !== ""), "filled", "aged");
take(rows("redrawn_backtest_forecasts.csv").filter((r) => r.test === "1"), "redrawn", "parts");
const tally = (g) => { const x = tests.filter((w) => w.g === g); return [x.length, x.reduce((s, w) => s + w.a, 0), x.reduce((s, w) => s + w.u, 0)]; };
const totals = Object.fromEntries(["held", "none", "filled", "redrawn"].map((g) => [g, tally(g)]));
if (totals.none.join() !== "1940,1139,1153" || totals.filled.slice(0, 2).join() !== "1147,773" || totals.redrawn.join() !== "459,317,249") stop(`stored counts not reproduced: ${JSON.stringify(totals)}`);

// The 2027 wards.
const type2027 = (s) => (METROPOLITAN.has(s) ? "metropolitan" : DISTRICT_TO_PARENT_COUNTY_2025[s] ? "anchored" : "no_anchor");
const empty = () => Object.fromEntries(TYPES.map((t) => [t, { held: 0, filled: 0, none: 0, redrawn: 0, blank: 0 }]));
const cells = empty();
for (const w of readJson("data/forecasts/research/wards-2027-trial-3.json").wards) {
  if (w.block !== "verified") continue;
  const g = !w.forecast ? "blank" : w.boundaries === "new" ? "redrawn" : w.history_filled ? "filled" : w.previous_contest ? "held" : "none";
  cells[type2027(w.council_slug)][g] += 1;
}
const sum = (c, g) => TYPES.reduce((s, t) => s + c[t][g], 0);
if (sum(cells, "blank") !== 8 || sum(cells, "redrawn") !== 430 || TYPES.reduce((s, t) => s + Object.values(cells[t]).reduce((a, b) => a + b, 0), 0) !== 4405) stop(`2027 cells: ${JSON.stringify(cells)}`);

/** Weighted rates from test wards counted as {group|type: [n, c2, u1]}. */
function mix(count, c) {
  const rate = (g, t, i) => { const x = g === "redrawn" ? TYPES.map((y) => count[`${g}|${y}`] ?? [0, 0, 0]).reduce((a, b) => a.map((v, j) => v + b[j])) : count[`${g}|${t}`]; return x[i] / x[0]; };
  let a = 0; let u = 0; let n = 0;
  for (const t of TYPES) for (const g of ["held", "filled", "none", "redrawn"]) if (c[t][g]) { n += c[t][g]; a += c[t][g] * rate(g, t, 1); u += c[t][g] * rate(g, t, 2); }
  const blank = sum(c, "blank"); const all = n + blank;
  return { covered: [100 * a / n, 100 * u / n], whole: [100 * a / all, 100 * (u + blank * rate("redrawn", null, 2)) / all], whole_u1_on_the_harder_set: 100 * (u + blank * 106 / 301) / all };
}
const councils = Object.fromEntries(TYPES.map((t) => [t, [...new Set(tests.filter((w) => w.t === t).map((w) => w.c))]]));
const by = {};
for (const w of tests) { const x = ((by[`${w.t}|${w.c}`] ??= {})[w.g] ??= [0, 0, 0]); x[0] += 1; x[1] += w.a; x[2] += w.u; }
const count = (pick) => { const o = {}; for (const t of TYPES) for (const c of pick(councils[t])) for (const [g, v] of Object.entries(by[`${t}|${c}`])) { const x = (o[`${g}|${t}`] ??= [0, 0, 0]); v.forEach((y, i) => { x[i] += y; }); } return o; };
const point = count((x) => x);

// Reproduce January's 63.8 against 61.0 before using the same sum on new cells.
const old = { metropolitan: { held: 605, none: 59, filled: 0, redrawn: 0, blank: 22 }, no_anchor: { held: 436, none: 862, filled: 0, redrawn: 0, blank: 392 }, anchored: { held: 356, none: 940, filled: 0, redrawn: 0, blank: 24 } };
if (mix(point, old).covered.map(r1).join() !== "63.8,61") stop(`January's mix not reproduced: ${mix(point, old).covered}`);

let seed = 20261127;
const rnd = () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const draws = { covered: [], whole: [] };
for (let i = 0; i < 10000; i += 1) { const m = mix(count((x) => x.map(() => x[Math.floor(rnd() * x.length)])), cells); for (const k in draws) draws[k].push(m[k][0] - m[k][1]); }
const show = (k, m) => { const s = draws[k].sort((a, b) => a - b); return { c2: r1(m[k][0]), u1: r1(m[k][1]), difference: r1(m[k][0] - m[k][1]), interval_95: [r1(s[249]), r1(s[9750])] }; };
const m = mix(point, cells);
const out = {
  status: "Arithmetic on May 2026 rates, made after the scores were known. Not a forecast of either model's score, and not part of any rule.",
  test_wards_c2_right_u1_right: totals,
  by_type: point, cells_2027: cells, wards_2027: 4405, covered: 4405 - 8,
  covered_wards_pct: show("covered", m), whole_list_pct: show("whole", m),
  whole_list_u1_if_blank_wards_match_the_301_harder_ones_pct: r1(m.whole_u1_on_the_harder_set),
};
writeFileSync(path.join(HERE, "results/addendum_evidence.json"), `${JSON.stringify(out, null, 1)}\n`);
console.log(JSON.stringify(out));
