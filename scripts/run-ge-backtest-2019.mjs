#!/usr/bin/env node
/**
 * run-ge-backtest-2019.mjs: a second back-test election for the Westminster
 * seat model. Predict the 12 December 2019 result in each seat from the
 * 8 June 2017 result, moved by a pre-election 2019 Great Britain polling
 * average with the same model call the 2024 back-test makes
 * (predictConstituencyGE, useSTM true, geDampening 1, tactical overlay and
 * legacy incumbent-loss heuristic on by default).
 *
 * Why this works without notional results: 2017 and 2019 were fought on the
 * same 650 boundaries (the 2010 review), and data/history/dc-historic-results.json
 * holds both elections under identical seat slugs.
 *
 * What differs from the 2024 back-test, and why:
 *   - No Census demographics: data/features/pcon-demographics.json is keyed
 *     on 2024 boundaries, and Census 2021 post-dates polling day 2019.
 *   - polling_past is the 2017 UK-wide result computed from the history
 *     file's 650 seats (vote-weighted, the harness's party canonicalisation),
 *     mirroring the 2024 arm, which pairs a GB poll average with the UK-wide
 *     2019 result.
 *   - polling_now is the unweighted mean of the GB and UK Westminster polls in
 *     data/polling/wikipedia/westminster-2019-05-03-to-2019-12-12.json with
 *     fieldwork ending 23 September to 9 October 2019. That window copies the
 *     2024 average's timing: its fieldwork ends 1 May 2024, 64 days before
 *     polling day, and spans 17 days (15 April to 1 May). 64 days before
 *     12 December 2019 is 9 October 2019. Brexit Party and UKIP are summed as
 *     "Reform UK" (the history file's canonicalisation does the same); every
 *     other party outside Con, Lab, LD, Green, SNP and Plaid Cymru goes to
 *     "Other" = 1 minus the named parties.
 *
 * Output: data/backtests/ge-2019.json
 * Importable: run2019({ pollingFor }) for arms that change the polling input.
 */
import { writeFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as H from "./lib/ge-backtest-harness.mjs";
import { partiesStoodByNation, excludedPartiesFor } from "../src/lib/geStandingParties.js";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const GB_2019_WINDOW = { from: "2019-09-23", to: "2019-10-09", file: "data/polling/wikipedia/westminster-2019-05-03-to-2019-12-12.json" };
const NAMED = ["Conservative", "Labour", "Liberal Democrats", "Green Party", "SNP", "Plaid Cymru"];

/** Fold a poll row's shares to the model's party keys. */
export function foldPoll(shares) {
  const out = {};
  for (const p of NAMED) if (shares[p] != null) out[p] = shares[p];
  const ref = (shares["Reform UK"] || 0) + (shares["Brexit Party"] || 0) + (shares.UKIP || 0);
  if (shares["Reform UK"] != null || shares["Brexit Party"] != null || shares.UKIP != null) out["Reform UK"] = ref;
  return out;
}

/** Unweighted mean; each named party over the polls that report it; Other is the remainder. */
export function meanPolls(polls) {
  const sum = {};
  const n = {};
  for (const p of polls) {
    for (const [k, v] of Object.entries(foldPoll(p.shares))) {
      sum[k] = (sum[k] || 0) + v;
      n[k] = (n[k] || 0) + 1;
    }
  }
  const out = Object.fromEntries(Object.keys(sum).map((k) => [k, sum[k] / n[k]]));
  const named = Object.values(out).reduce((s, v) => s + v, 0);
  out.Other = Math.max(0, 1 - named);
  return out;
}

export function gb2019Average() {
  const d = H.readJson(GB_2019_WINDOW.file);
  const polls = d.polls.filter((p) => p.fieldwork_end >= GB_2019_WINDOW.from && p.fieldwork_end <= GB_2019_WINDOW.to);
  return { shares: meanPolls(polls), polls, source: d.source };
}

/** Nation of a 2010-boundary seat, from who stood there in 2017. */
export function nationOf2017(record) {
  const ps = (record.candidates || []).map((c) => c.party_name || "");
  if (ps.some((p) => /^Scottish National Party/i.test(p))) return "scotland";
  if (ps.some((p) => /^Plaid Cymru/i.test(p))) return "wales";
  if (ps.some((p) => /Democratic Unionist|^Sinn F|^SDLP|^Ulster Unionist|^Alliance - Alliance/i.test(p))) return "northern_ireland";
  return "england";
}

export function voteTotals(records) {
  const acc = {};
  let total = 0;
  for (const r of records) for (const c of r.candidates || []) {
    const p = H.canonParty(c.party_name || c.party);
    acc[p] = (acc[p] || 0) + (c.votes || 0);
    total += c.votes || 0;
  }
  return { shares: Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, v / total])), total };
}

export function seats2019(dcResults) {
  const base = H.parlIndex(dcResults, 2017);
  const target = H.parlIndex(dcResults, 2019);
  const out = [];
  for (const [slug, t] of Object.entries(target)) {
    const b = base[slug];
    if (!b) continue;
    const baseline = H.canonicalShares(b.candidates || []);
    const actual = H.canonicalShares(t.candidates || []);
    if (!Object.keys(baseline).length || !Object.keys(actual).length) continue;
    const nation = nationOf2017(b);
    out.push({ slug, name: slug, country: nation, region: nation, baseline, baseline_source: "actual_2017", actual, actual_winner: H.candidateWinner(t.candidates), demographics: null });
  }
  return out.sort((a, b) => a.slug.localeCompare(b.slug));
}

/**
 * UK-wide 2017 result in the same keys as UK_WESTMINSTER_2019_GE_RESULT, the
 * past the 2024 arm uses: the seven GB parties named, everything else
 * (Northern Ireland parties, the Speaker, independents) as "Other". A party
 * named in the past but absent from the poll would read as a 100% national
 * loss and STM would strip its whole local share, so the keys must match the
 * poll's.
 */
export function uk2017Result(dcResults) {
  const all = voteTotals(Object.values(H.parlIndex(dcResults, 2017))).shares;
  const out = {};
  for (const p of [...NAMED, "Reform UK"]) out[p] = all[p] || 0;
  out.Other = Math.max(0, 1 - Object.values(out).reduce((s, v) => s + v, 0));
  return out;
}

/**
 * The standing rule (src/lib/geStandingParties.js), on as in the live
 * forecast since 28 Nov 2026: a party that stood in 2017 somewhere but in
 * none of a nation's seats gets no share there. Pass standingRule: false for
 * the arm without it.
 */
export function run2019({ dcResults, pollingFor, optsFor = () => ({}), standingRule = true } = {}) {
  const seats = seats2019(dcResults);
  const stood = standingRule ? partiesStoodByNation(seats) : null;
  const withRule = stood ? (s) => ({ excludeParties: excludedPartiesFor(stood, s.country), ...optsFor(s) }) : optsFor;
  return { seats, rows: H.runArm(seats, { pollingFor, optsFor: withRule }) };
}

function byNation(rows) {
  const g = {};
  for (const r of rows) (g[r.country] ||= []).push(r);
  return Object.fromEntries(Object.entries(g).sort().map(([k, rs]) => { const s = H.score(rs); return [k, { seats: s.seats, correct: s.correct, major_party_mae: s.major_party_mae }]; }));
}

function main() {
  const dcResults = H.readJson("data/history/dc-historic-results.json").results;
  const avg = gb2019Average();
  const past = uk2017Result(dcResults);
  const polling = { aggregate: avg.shares, ge2024_baseline: past };
  const { rows } = run2019({ dcResults, pollingFor: () => polling });
  const seats = seats2019(dcResults);
  const stood = partiesStoodByNation(seats);
  const uns = H.runArm(seats, { pollingFor: () => polling, useSTM: false, optsFor: (x) => ({ excludeParties: excludedPartiesFor(stood, x.country) }) });
  const s = H.score(rows);
  const r4 = (x) => Math.round(x * 10000) / 10000;
  const out = {
    snapshot: {
      generated_at: new Date().toISOString(),
      script: "scripts/run-ge-backtest-2019.mjs",
      base_year: 2017,
      target_year: 2019,
      arm: "STM, pre-election GB poll average, 2017 baseline on unchanged boundaries, no demographics, standing rule on (src/lib/geStandingParties.js)",
    },
    polling_now: { shares: Object.fromEntries(Object.entries(avg.shares).map(([k, v]) => [k, r4(v)])), window: GB_2019_WINDOW, source: avg.source, polls: avg.polls.map((p) => ({ fieldwork_end: p.fieldwork_end, pollster: p.pollster, client: p.client, area: p.area, sample: p.sample, shares: p.shares })) },
    polling_past: { shares: Object.fromEntries(Object.entries(past).filter(([, v]) => v >= 0.001).map(([k, v]) => [k, r4(v)])), source: "UK-wide 2017 result summed from data/history/dc-historic-results.json (650 seats)" },
    summary: {
      stm: { correct: s.correct, seats: s.seats, accuracy: r4(s.accuracy), major_party_mae: r4(s.major_party_mae), seats_predicted: s.seats_predicted, seats_actual: s.seats_actual, mae: Object.fromEntries(Object.entries(s.mae).filter(([k]) => ["Labour", "Conservative", "Liberal Democrats", "Reform UK", "Green Party", "SNP", "Plaid Cymru"].includes(k)).map(([k, v]) => [k, r4(v)])) },
      uns: { correct: H.score(uns).correct, seats: uns.length },
      by_nation: byNation(rows),
    },
    rows: rows.map((r) => ({ slug: r.slug, country: r.country, predicted: Object.fromEntries(Object.entries(r.predicted).map(([k, v]) => [k, r4(v)])), actual: Object.fromEntries(Object.entries(r.actual).map(([k, v]) => [k, r4(v)])), actual_winner: r.actual_winner })),
  };
  writeFileSync(join(REPO, "data/backtests/ge-2019.json"), JSON.stringify(out, null, 2) + "\n");
  console.log(`2019 back-test: ${s.correct} of ${s.seats} called (UNS ${out.summary.uns.correct}); by nation ${JSON.stringify(out.summary.by_nation)}`);
  console.log(`seats predicted ${JSON.stringify(s.seats_predicted)}`);
  console.log(`seats actual    ${JSON.stringify(s.seats_actual)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
