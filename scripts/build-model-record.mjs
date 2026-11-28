#!/usr/bin/env node
/**
 * build-model-record.mjs: write data/transparency/model-record.json, the one
 * file behind /forecast-record/.
 *
 * Three kinds of figure go into it, and the file keeps them apart:
 *   live       a forecast published before the count and scored afterwards
 *   backtest   a model scored after the fact on contests it could not see
 *   rival      another forecaster's own published figure, on its own wards
 *
 * Where a figure exists on main, it is read from the repo's own results file
 * here, so it cannot drift. Figures that exist only on unmerged research
 * branches are hand entered in RESEARCH below, each naming its pull request,
 * branch, commit, file and JSON path. When that commit is present locally the
 * script reads the figure back and fails on any disagreement; when it is not
 * (a shallow CI clone) it says so and carries on. Every number written into a
 * study's result text must also appear in that study's results file.
 *
 * The council by-election live record is not written here: the page reads it
 * from the scoreboard ledger at build time, so it moves as results land.
 *
 * No build clock: every date in the output is hand entered beside its source.
 *
 *   node scripts/build-model-record.mjs          # write
 *   node scripts/build-model-record.mjs --check  # fail if the file is stale
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const OUT = "data/transparency/model-record.json";
const RW = "research/ward-model-2026-11";
const GH = "https://github.com/tompickup23/ukelections";

const readJson = (p) => JSON.parse(readFileSync(join(REPO, p), "utf8"));
const readText = (p) => readFileSync(join(REPO, p), "utf8");
const get = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
const pct = (n, d) => Math.round((1000 * n) / d) / 10;

function fail(msg) {
  throw new Error(`build-model-record: ${msg}`);
}
export function expectEqual(label, actual, expected) {
  if (actual !== expected) fail(`${label}: source says ${JSON.stringify(actual)}, record holds ${JSON.stringify(expected)}`);
}

/** Read a file at a commit, or null when the commit is not in this clone. */
function gitShow(commit, path) {
  try {
    return execFileSync("git", ["show", `${commit}:${path}`], { cwd: REPO, stdio: ["ignore", "pipe", "ignore"], maxBuffer: 64 * 1024 * 1024 }).toString("utf8");
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ sources */

// Every figure on the page points at one of these keys. Dates are hand entered.
const SOURCES = {
  like_for_like: {
    publisher: "UK Elections",
    title: "May 2026 local elections, like-for-like scorecard",
    location: "data/transparency/may-2026-like-for-like.json",
    detail: "blocks prereg.vote_leader and live.vote_leader",
    date: "24 October 2026",
  },
  skill: {
    publisher: "UK Elections",
    title: "May 2026 forecast against the same party rule",
    location: "data/transparency/may-2026-skill.json",
    detail: "all_wards",
    date: "27 November 2026",
  },
  ward_model_research: {
    publisher: "UK Elections",
    title: "All-party ward share model for English local elections: research test, November 2026",
    location: "data/transparency/ward-model-research-2026-11.json",
    detail: "may_2026.all_2897 and byelections_after_7_may_2026.results.all_scorable",
    date: "27 November 2026",
    pr: 185,
  },
  control: {
    publisher: "UK Elections",
    title: "Council control on the May 2026 forecasts: results",
    location: `${RW}/CONTROL_RESULTS.md`,
    detail: "results/control_summary.json, results.common_set_primary",
    date: "27 November 2026",
    pr: 196,
  },
  rebuild: {
    publisher: "UK Elections",
    title: "Checked rebuild of the research inputs, and the six-election baseline on corrected polls: results",
    location: `${RW}/REBUILD_RESULTS.md`,
    detail: "results/rebuild_bridge_level_summary_corrected.json, sets.*.arms.c2",
    date: "28 November 2026",
    pr: 211,
  },
  bridge_level: {
    publisher: "UK Elections",
    title: "By-election level and standing rates in May forecasts: results",
    location: `${RW}/BRIDGE_LEVEL_RESULTS.md`,
    detail: "Answer, items 1 to 3",
    date: "27 November 2026",
    pr: 197,
  },
  seats: {
    publisher: "UK Elections",
    title: "National seat totals from ward forecasts: results",
    location: `${RW}/SEATS_RESULTS.md`,
    detail: "results/seats_summary.json, arms.c2.scores.M0.2026",
    date: "27 November 2026",
    pr: 203,
  },
  national_measures: {
    publisher: "UK Elections",
    title: "May 2026 published forecast on other forecasters' measures",
    location: "data/transparency/may-2026-national-measures.json",
    detail: "seat_totals and council_vote_share; written by scripts/score-may-2026-national-measures.mjs",
    date: "28 November 2026",
  },
  ge_backtest: {
    publisher: "UK Elections",
    title: "General election 2024 back-test from the 2019 result",
    location: "data/backtests/ge-2024.json",
    detail: "summary.stm_real_polling and summary.uns_real_polling",
    date: "9 August 2026",
  },
  ge_calibration: {
    publisher: "UK Elections",
    title: "General election win probability calibration",
    location: "data/calibration/ge-win-probability.json",
    detail: "n and leader_won",
    date: "9 November 2026",
  },
  scoreboard: {
    publisher: "UK Elections",
    title: "Council by-election forecaster ledger",
    location: "data/scoreboard/byelection-forecasts.json",
    detail: "scored at build time by scripts/lib/byelection-scoreboard.mjs",
    date: "read when the page is built",
    url: "/by-elections/scoreboard/",
  },
  pollcheck_postmortem: {
    publisher: "PollCheck",
    title: "Post-mortem: 2026 English local elections",
    location: "data/transparency/may-2026-like-for-like.json",
    detail: "figures as recorded in the scorecard's reference field and the research plan of 27 November 2026; not re-read",
    date: "2026",
    url: "https://www.pollcheck.co.uk/locals-2026-post-mortem",
    accessed: "27 November 2026",
  },
  yougov_2026: {
    publisher: "YouGov",
    title: "How YouGov accurately called the 2026 local elections",
    location: "yougov.com",
    detail: "vote share error comparison paragraph",
    date: "29 May 2026",
    url: "https://yougov.com/en-gb/articles/54868-how-yougov-accurately-called-the-2026-local-elections",
    accessed: "28 November 2026",
  },
  week_in_polls_2026: {
    publisher: "The Week in Polls",
    title: "How did the local election predictions do? A first look",
    location: "theweekinpolls.substack.com",
    detail: "edition 212, ranking by root mean square error of seat predictions; organisations only shown here",
    date: "10 May 2026",
    url: "https://theweekinpolls.substack.com/p/how-did-the-local-election-predictions",
    accessed: "28 November 2026",
  },
};

/* ---------------------------------------------------- research branch block */

// Figures that exist only on unmerged research branches. Each is read back
// from its commit when the commit is in this clone.
const RESEARCH = {
  averaged_may26: { value: 1809, pr: 222, branch: "claude/research-fit-averaging-ab8ef6", commit: "1e40bbe", file: `${RW}/results/averaging_summary.json`, path: "scores.corrected.scheduled_2026.arms.a2.leader_correct" },
  averaged_by: { value: 807, pr: 222, branch: "claude/research-fit-averaging-ab8ef6", commit: "1e40bbe", file: `${RW}/results/averaging_summary.json`, path: "scores.corrected.byelections_all.arms.a2.leader_correct" },
  averaged_six: { value: 9139, pr: 222, branch: "claude/research-fit-averaging-ab8ef6", commit: "1e40bbe", file: `${RW}/results/averaging_summary.json`, path: "scores.corrected.scheduled_pooled_six.arms.a2.leader_correct" },
  byarm_by: { value: 838, pr: 224, branch: "claude/research-byelection-arm-66d26e", commit: "38af1b9", file: `${RW}/results/byarm_summary.json`, path: "scores.byelections_all.arms.B1.leader_correct" },
  byarm_by_err: { value: 6.56, pr: 224, branch: "claude/research-byelection-arm-66d26e", commit: "38af1b9", file: `${RW}/results/byarm_summary.json`, path: "scores.byelections_all.arms.B1.share_mae_pp_all_lanes" },
  byarm_c2_by: { value: 786, pr: 224, branch: "claude/research-byelection-arm-66d26e", commit: "38af1b9", file: `${RW}/results/byarm_summary.json`, path: "scores.byelections_all.arms.C2.leader_correct" },
  swingblend_six: { value: 9169, pr: 216, branch: "claude/research-swing-blend-0e4f46", commit: "fc20542", file: `${RW}/results/swingblend_summary.json`, path: "rules.m50.pooled_six.m50" },
};

function verifyResearch() {
  const notes = [];
  for (const [key, r] of Object.entries(RESEARCH)) {
    const text = gitShow(r.commit, r.file);
    if (text == null) {
      notes.push(`${key}: commit ${r.commit} not in this clone, not re-read`);
      continue;
    }
    expectEqual(`${key} (${r.commit}:${r.file} ${r.path})`, get(JSON.parse(text), r.path), r.value);
  }
  return notes;
}

/* ------------------------------------------------------------------ studies */

// Studies with their pass rules committed before the scored run, 26 to 28
// November 2026. Every number in `result` must appear in the results file.
const STUDIES = [
  { id: "two-layer", date: "2026-11-27", pr: 186, file: "TWO_LAYER_RESULTS.md", tried: "A separate layer for by-elections, apart from scheduled contests", rule: "The by-election layer had to beat one pooled model on by-elections, scored on 652 contests", verdict: "fail", result: "The pooled model beat both two-layer versions on every by-election measure." },
  { id: "engine-notional", date: "2026-11-27", pr: 188, file: "ENGINE_NOTIONAL_RESULTS.md", tried: "A notional previous result for the site engine on wards with new codes", rule: "The blend with the ward model had to improve on the 220 bridged wards", verdict: "fail", result: "The engine improved (121 of 220 wards, from 110) but the blend fell from 143 to 132." },
  { id: "baseline-age", date: "2026-11-27", pr: 189, file: "BASELINE_AGE_RESULTS.md", tried: "Discounting an old previous result in the site engine", rule: "Three tests: engine leaders, engine share error and the blend", verdict: "fail", result: "The engine called fewer leaders with the rule, so it failed one of its three tests." },
  { id: "recency", date: "2026-11-27", pr: 190, file: "RECENCY_RESULTS.md", tried: "Weighting recent contests more heavily in training", rule: "Four rules; the first, on by-elections, needed at least as many leaders", verdict: "fail", result: "It called 427 of 652 by-elections against 428 unweighted, so it failed by one contest." },
  { id: "backtest-b", date: "2026-11-27", pr: 193, file: "BACKTEST_B_RESULTS.md", tried: "The ward model on May 2019 to 2023, against the swing from last time", rule: "The model had to beat the swing benchmark in every year", verdict: "fail", result: "The clean model beat the swing benchmark only in 2023, by 2 wards." },
  { id: "standing-rates", date: "2026-11-27", pr: 197, file: "BRIDGE_LEVEL_RESULTS.md", tried: "Each party's standing rate as a model input (arm C2)", rule: "More leaders pooled over six Mays, lower share error, at least as many in four years, no year worse by more than 1%", verdict: "pass", result: "Supported: 9,146 leaders against 8,952, but 179 of the 194 extra wards come from May 2025 and May 2026." },
  { id: "byelection-level", date: "2026-11-27", pr: 197, file: "BRIDGE_LEVEL_RESULTS.md", tried: "Correcting May forecasts by the year's by-election error (arm C1)", rule: "The same four rules as C2", verdict: "fail", result: "Not supported: it loses in 2019 (1), 2022 (6) and 2023 (12)." },
  { id: "safe-call", date: "2026-11-27", pr: 195, file: "SAFECALL_RESULTS.md", tried: "A 'safe call' label for wards the model is confident about", rule: "Right at least 87% of the time, on at least 15% of wards", verdict: "fail", result: "Right 285 of 312 times, but 312 wards are 10.8% of 2,897, short of the 15% the rule needs." },
  { id: "strength", date: "2026-11-27", pr: 202, file: "STRENGTH_RESULTS.md", tried: "Local party strength as model inputs", rule: "The four rules used for C2", verdict: "fail", result: "9,137 leaders pooled against 9,146, and May 2022 worse by 26 wards." },
  { id: "seats", date: "2026-11-27", pr: 203, file: "SEATS_RESULTS.md", tried: "Five ways to turn ward forecasts into national seat totals", rule: "A method had to beat the simpler counts in most of six elections", verdict: "fail", result: "Under C2, no method is supported; every seat to the ward leader has the lowest mean, 98.9." },
  { id: "estate", date: "2026-11-27", pr: 205, file: "ESTATE_RESULTS.md", tried: "Local series from sister sites as explanations of the model's misses", rule: "A series had to line up with the misses in both stages and within region", verdict: "fail", result: "Five of 72 pairs lined up in both stages; one survived taking out region, and it is not a moving series." },
  { id: "oot-census-region", date: "2026-11-28", pr: 214, file: "OOT_CENSUS_REGION_RESULTS.md", tried: "A ward Census correction and a regional level, tested out of time", rule: "More leaders with lower share error on a later election than the one fitted", verdict: "fail", result: "Share error rose on both sets for both; neither is supported." },
  { id: "swing-blend", date: "2026-11-28", pr: 216, branch: "claude/research-swing-blend-0e4f46", commit: "fc20542", file: "SWINGBLEND_RESULTS.md", tried: "Half the ward model, half the swing from last time (M50)", rule: "Six rules against C2, including by-elections and the five Mays without 2026", verdict: "pass", result: "Supported narrowly: 9,169 of 12,175 against 9,135, and 788 of 1,190 by-elections against 786; May 2026 went the wrong way." },
  { id: "party-level", date: "2026-11-28", pr: 218, branch: "claude/research-party-level-95a29d", commit: "a19be73", file: "LEVEL_RESULTS.md", tried: "A per-party level correction (L1 and L2)", rule: "Eight rules against C2", verdict: "fail", result: "Every gain was at May 2026; over the five Mays without it, 7,366 and 7,361 against 7,371." },
  { id: "reform-spread", date: "2026-11-28", pr: 220, branch: "claude/research-reform-spread-1f459d", commit: "7e12700", file: "SPREAD_RESULTS.md", tried: "Ward signals for where Reform UK is strong (S1 and S2)", rule: "Seven rules; the seventh, the point of the study, on Reform UK's first places", verdict: "fail", result: "S1 passed rules 1 to 6 (812 of 1,190 by-elections against 786) and failed rule 7." },
  { id: "history", date: "2026-11-28", pr: 221, branch: "claude/research-history-2027-a8cb6c", commit: "2332743", file: "HISTORY_RESULTS.md", tried: "Extending the dataset with 2023 contests for the 2027 councils", rule: "Six rules against C2", verdict: "fail", result: "9,104 leaders against 9,135, with share error 6.15 against 6.08." },
  { id: "averaging", date: "2026-11-28", pr: 222, branch: "claude/research-fit-averaging-ab8ef6", commit: "1e40bbe", file: "AVERAGING_RESULTS.md", tried: "Averaging several fits of C2 (A1 and A2)", rule: "Far steadier, and no less accurate by five rules", verdict: "fail", result: "Much steadier (81 changed leaders against 243), but all of A2's gain was May 2026: 1,809 against 1,764." },
  { id: "entry", date: "2026-11-28", pr: 223, branch: "claude/research-entry-2027-6c211a", commit: "e1efe58", file: "ENTRY_RESULTS.md", tried: "2023 contests as previous results, and a Reform UK entry input (H and E)", rule: "Six general rules, and two for wards a party contests for the first time", verdict: "fail", result: "H made by-elections better (831 of 1,190 against 807) but lost 31 wards in May 2025." },
  { id: "byelection-arm", date: "2026-11-28", pr: 224, branch: "claude/research-byelection-arm-66d26e", commit: "38af1b9", file: "BYARM_RESULTS.md", tried: "A combined arm for by-elections (B1)", rule: "Three rules against the averaged model, including each half year", verdict: "fail", result: "838 of 1,190 against 807, share error 6.56 against 7.19, but 55 of 87 against 59 in 2026 H2, past the limit of 2." },
];

function studyText(s) {
  if (!s.commit) return readText(`${RW}/${s.file}`);
  return gitShow(s.commit, `${RW}/${s.file}`);
}

/** The numbers in `result` that are missing from `text`. */
export function missingNumbers(result, text) {
  const plain = text.replace(/\*/g, "");
  const numbers = result.match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g) || [];
  return numbers.filter((n) => !plain.includes(n));
}

/** Every number in the result text must appear in the results file. */
function verifyStudies() {
  const notes = [];
  for (const s of STUDIES) {
    const text = studyText(s);
    if (text == null) {
      notes.push(`study ${s.id}: commit ${s.commit} not in this clone, numbers not re-read`);
      continue;
    }
    for (const n of missingNumbers(s.result, text)) {
      fail(`study ${s.id}: "${n}" is not in ${s.file}${s.commit ? ` at ${s.commit}` : ""}`);
    }
  }
  return notes;
}

/* ---------------------------------------------------------------- the build */

export function build() {
  const lfl = readJson("data/transparency/may-2026-like-for-like.json");
  const skill = readJson("data/transparency/may-2026-skill.json");
  const wmr = readJson("data/transparency/ward-model-research-2026-11.json");
  const control = readJson(`${RW}/results/control_summary.json`);
  const rebuild = readJson(`${RW}/results/rebuild_bridge_level_summary_corrected.json`);
  const seatsSummary = readJson(`${RW}/results/seats_summary.json`);
  const seatsCoverage = seatsSummary.coverage?.["2026"]?.scored_seats;
  const nat = readJson("data/transparency/may-2026-national-measures.json");
  const ge = readJson("data/backtests/ge-2024.json");
  const geCal = readJson("data/calibration/ge-win-probability.json");

  // May 2026 wards, site set.
  const live = lfl.live.vote_leader;
  const locked = lfl.prereg.vote_leader;
  expectEqual("skill polling-day calls", skill.all_wards.polling_day_forecast_called, live.correct);
  expectEqual("skill locked calls", skill.all_wards.locked_forecast_called, locked.correct);
  const wm = wmr.may_2026.all_2897;
  expectEqual("research file published arm", wm.published.leader_correct, live.correct);

  // Research ward model, six Mays.
  const c2 = (set) => rebuild.sets[set].arms.c2;
  const years = ["2019", "2021", "2022", "2023", "2025", "2026"].map((y) => {
    const a = c2(`scheduled_${y}`);
    return { year: Number(y), wards: a.wards, called: a.leader_correct, pct: pct(a.leader_correct, a.wards), share_error_pp: a.share_mae_pp_all_lanes };
  });
  const pooled = c2("scheduled_pooled_six");
  const c2By = c2("byelections_all");
  expectEqual("C2 by-elections against PR 224 record", c2By.leader_correct, RESEARCH.byarm_c2_by.value);
  const may26 = c2("scheduled_2026");

  // Council control.
  const ctrl = control.results.common_set_primary;
  const pubCtrl = ctrl["published rule A"];
  const blendCtrl = ctrl["blend rule A"];
  const ownCoverage = control.results.own_coverage?.["published rule A"] ?? null;

  // Westminster.
  const stm = ge.summary.stm_real_polling;
  const uns = ge.summary.uns_real_polling;
  const geCalled = Math.round(stm.winner_accuracy * stm.evaluated);
  const unsCalled = Math.round(uns.winner_accuracy * uns.evaluated);
  expectEqual("GE calibration leader_won", geCal.leader_won, geCalled);
  expectEqual("GE calibration n", geCal.n, stm.evaluated);

  const seatC2 = seatsSummary.arms.c2.scores.M0["2026"].rmse_five;

  const research = verifyResearch();
  const studyNotes = verifyStudies();

  const byWmr = wmr.byelections_after_7_may_2026.results.all_scorable;

  const tests = [
    {
      id: "council-wards",
      label: "Council wards",
      question: "Did the forecast name the party that topped the poll in each ward?",
      live: { label: "Polling-day forecast, 7 May 2026", called: live.correct, of: live.wards, unit: "wards", source: "like_for_like", note: `The version locked 11 days earlier named ${locked.correct.toLocaleString("en-GB")} of ${locked.wards.toLocaleString("en-GB")}.` },
      backtest: { label: "Research ward model (C2), back-test of May 2026", called: may26.leader_correct, of: may26.wards, unit: "wards", source: "rebuild", note: "On the 2,576 wards in the research dataset, scored after the count." },
    },
    {
      id: "council-control",
      label: "Council control",
      question: "Did the forecast call who controls each council after the election?",
      live: ownCoverage
        ? { label: "Polling-day forecast, 7 May 2026", called: ownCoverage.control_right, of: ownCoverage.councils_scored, unit: "councils", source: "control", note: `On the ${pubCtrl.councils_scored} councils the back-test can also score, ${pubCtrl.control_right}.` }
        : { label: "Polling-day forecast, 7 May 2026", called: pubCtrl.control_right, of: pubCtrl.councils_scored, unit: "councils", source: "control", note: "On the councils every forecast can score." },
      backtest: { label: "Research blend (first ward model with the autumn engine), back-test", called: blendCtrl.control_right, of: blendCtrl.councils_scored, unit: "councils", source: "control", note: `Same ${blendCtrl.councils_scored} councils. Control could be scored in 87 of the 136 councils that voted.` },
    },
    {
      id: "council-byelections",
      label: "Council by-elections",
      question: "Did the forecast name the party that topped the poll?",
      live: { label: "Published forecast, captured before polls opened", from_ledger: "live", forecaster: "uk-elections", unit: "contests", source: "scoreboard", note: "Read from the scoreboard ledger when the page is built." },
      backtest: { label: "Research ward model frozen before 7 May 2026, back-test", from_ledger: "retrospective", forecaster: "uk-elections-research-model", unit: "contests", source: "scoreboard", note: "Run after the polls on by-elections since 7 May 2026." },
    },
    {
      id: "westminster",
      label: "Westminster seats",
      question: "Did the model name the winner in each constituency?",
      live: { label: "No general election forecast published yet", called: null, of: null, unit: "seats", source: null, note: "The site has not yet forecast a general election live, so there is no live record to show." },
      backtest: { label: "Seat model, 2024 from the 2019 result on May 2024 polls", called: geCalled, of: stm.evaluated, unit: "seats", source: "ge_backtest", note: `Uniform swing on the same polls: ${unsCalled} of ${uns.evaluated}.` },
    },
  ];

  const measures = [
    { id: "may26_site", label: "May 2026 wards, the site's 2,897", of: live.wards, unit: "wards", note: "Wards a forecast does not cover count as misses." },
    { id: "may26_research", label: "May 2026 wards, the research dataset's 2,576", of: may26.wards, unit: "wards", note: "Wards in the research dataset only." },
    { id: "by_since_may26", label: "By-elections after 7 May 2026", of: byWmr.model.wards, unit: "contests", note: "Contests to 19 November 2026 with a result and a known ward code." },
    { id: "by_2018_2026", label: "By-elections, May 2018 to November 2026", of: c2By.wards, unit: "contests", note: "Every by-election in the research dataset." },
  ];
  const cell = (measure, called, source, extra = {}) => ({ measure, called, source, ...extra });
  const stages = [
    {
      id: "published-2026",
      label: "Published engine, 7 May 2026",
      kind: "live",
      date: "2026-05-07",
      changed: "The forecast on the site on polling day: each ward's previous result moved by national and local adjustments.",
      source: "like_for_like",
      cells: [cell("may26_site", live.correct, "like_for_like", { kind: "live" }), cell("by_since_may26", byWmr.site.leader_correct, "ward_model_research", { kind: "backtest", word: "rebuilt after the poll", note: "The site's by-election forecast as each contest file holds it now; most were rebuilt after polling day because no published copy was kept, so this is not a live record." })],
    },
    {
      id: "candidate-autumn",
      label: "Autumn candidate engine",
      kind: "backtest",
      date: "2026-10-24",
      changed: "The same engine with corrections fitted after May, replayed on May 2026.",
      source: "ward_model_research",
      cells: [cell("may26_site", wm.candidate.leader_correct, "ward_model_research")],
    },
    {
      id: "ward-model-first",
      label: "First ward model",
      kind: "backtest",
      date: "2026-11-27",
      pr: 185,
      changed: "A model fitted across every ward contest, frozen before 7 May 2026; 301 wards it could not forecast count as misses.",
      source: "ward_model_research",
      cells: [cell("may26_site", wm.model.leader_correct, "ward_model_research"), cell("by_since_may26", byWmr.model.leader_correct, "ward_model_research")],
    },
    {
      id: "ward-model-c2",
      label: "Corrected ward model (C2)",
      kind: "backtest",
      date: "2026-11-28",
      pr: 211,
      changed: "Each party's standing rate added as an input, then refitted on corrected polls.",
      source: "rebuild",
      cells: [cell("may26_research", may26.leader_correct, "rebuild"), cell("by_2018_2026", c2By.leader_correct, "rebuild")],
    },
    {
      id: "averaged",
      label: "Averaged model",
      kind: "backtest",
      date: "2026-11-28",
      pr: 222,
      changed: "Eight fits of C2 averaged: far steadier, but it did not pass its rules.",
      source: "research:averaged_by",
      cells: [cell("may26_research", RESEARCH.averaged_may26.value, "research:averaged_may26"), cell("by_2018_2026", RESEARCH.averaged_by.value, "research:averaged_by")],
    },
    {
      id: "byelection-arm",
      label: "By-election arm",
      kind: "backtest",
      date: "2026-11-28",
      pr: 224,
      changed: "The averaged model with constituency results and 2023 history, for by-elections only. It missed one of three rules and is being run live as a research arm.",
      source: "research:byarm_by",
      cells: [cell("by_2018_2026", RESEARCH.byarm_by.value, "research:byarm_by")],
    },
  ];

  const yearByYear = {
    model: "Research ward model (C2), corrected inputs",
    source: "rebuild",
    years,
    pooled: { wards: pooled.wards, called: pooled.leader_correct, pct: pct(pooled.leader_correct, pooled.wards) },
    note: "May 2021 includes 149 wards the model could not forecast, because Reform UK stood there with too few earlier results to fit; they count as misses.",
    why_weak: "May 2025 and May 2026 were the first elections with Reform UK standing in almost every ward, so the model had little ward history for the party it most needed to place.",
  };

  const s = nat.seat_totals;
  const cv = nat.council_vote_share;
  const rivals = [
    {
      id: "ward-leader",
      label: "Ward leader called, May 2026",
      unit: "%",
      higher_is_better: true,
      rows: [
        { forecaster: "PollCheck", kind: "rival", value: 67.7, display: "67.7% (1,998 of 2,951)", coverage: "its own 2,951 wards", source: "pollcheck_postmortem" },
        { forecaster: "UK Elections, published", kind: "site_live", value: pct(live.correct, live.wards), display: `${pct(live.correct, live.wards).toFixed(1)}% (${live.correct.toLocaleString("en-GB")} of ${live.wards.toLocaleString("en-GB")})`, coverage: "the site's 2,897 wards", source: "like_for_like" },
        { forecaster: "UK Elections research model (C2)", kind: "site_backtest", value: pct(may26.leader_correct, may26.wards), display: `${pct(may26.leader_correct, may26.wards).toFixed(1)}% (${may26.leader_correct.toLocaleString("en-GB")} of ${may26.wards.toLocaleString("en-GB")})`, coverage: "the research dataset's 2,576 wards", source: "rebuild" },
      ],
    },
    {
      id: "council-control",
      label: "Council control called, May 2026",
      unit: "%",
      higher_is_better: true,
      rows: [
        { forecaster: "PollCheck", kind: "rival", value: pct(110, 136), display: "110 of 136", coverage: "all 136 councils voting", source: "pollcheck_postmortem" },
        ...(ownCoverage ? [{ forecaster: "UK Elections, published", kind: "site_live", value: pct(ownCoverage.control_right, ownCoverage.councils_scored), display: `${ownCoverage.control_right} of ${ownCoverage.councils_scored}`, coverage: `the ${ownCoverage.councils_scored} councils where control could be scored`, source: "control" }] : []),
        { forecaster: "UK Elections research blend", kind: "site_backtest", value: pct(blendCtrl.control_right, blendCtrl.councils_scored), display: `${blendCtrl.control_right} of ${blendCtrl.councils_scored}`, coverage: `the ${blendCtrl.councils_scored} councils every arm can score`, source: "control" },
      ],
    },
    {
      id: "council-vote-share",
      label: "Council vote share error, May 2026 (points, lower is better)",
      unit: "pts",
      higher_is_better: false,
      note: "YouGov's article does not say whether its figure is a mean absolute error; this site's figure is the mean absolute error over five parties, with ward shares weighted by votes.",
      rows: [
        { forecaster: "YouGov", kind: "rival", value: 3.0, display: "3.0", coverage: "45 councils: 32 London boroughs and 13 in the West Midlands", source: "yougov_2026" },
        { forecaster: "UK Elections, published", kind: "site_live", value: cv.london_and_west_midlands.mae_pts, display: cv.london_and_west_midlands.mae_pts.toFixed(2), coverage: `the same ${cv.london_and_west_midlands.councils} councils`, source: "national_measures" },
        { forecaster: "More in Common", kind: "rival", value: 3.5, display: "3.5", coverage: "London boroughs and Birmingham, as stated by YouGov", source: "yougov_2026" },
        { forecaster: "UK Elections, published", kind: "site_live", value: cv.london_and_birmingham.mae_pts, display: cv.london_and_birmingham.mae_pts.toFixed(2), coverage: `the same ${cv.london_and_birmingham.councils} councils`, source: "national_measures" },
        { forecaster: "JL Partners", kind: "rival", value: 4.5, display: "4.5", coverage: "every council contested, as stated by YouGov", source: "yougov_2026" },
        { forecaster: "UK Elections, published", kind: "site_live", value: cv.all_councils.mae_pts, display: cv.all_councils.mae_pts.toFixed(2), coverage: `all ${cv.all_councils.councils} councils with results`, source: "national_measures" },
      ],
      blank: "The research model's council share errors were computed once on 27 November 2026 by a script that needs the research cache and is not in the repository, so they are left out.",
    },
    {
      id: "seat-totals",
      label: "National seat totals, May 2026 (root mean square error in seats, lower is better)",
      unit: "seats",
      higher_is_better: false,
      note: "The Week in Polls ranks forecasters by the root mean square error of their seat predictions, rounded to whole seats. Individuals in that ranking are not shown here.",
      rows: [
        ...[
          ["More in Common", 79],
          ["Britain Votes Now", 108],
          ["Politics UK", 108],
          ["PollCheck", 140],
          ["The Elections Centre", 201],
          ["Bombe", 231],
          ["Britain Elects / New Statesman", 314],
          ["Kronaxis", 570],
        ].map(([forecaster, value]) => ({ forecaster, kind: "rival", value, display: String(value), coverage: "its own seat predictions", source: "week_in_polls_2026" })),
        { forecaster: "UK Elections, published", kind: "site_live", value: s.rmse_five, display: s.rmse_five.toFixed(1), coverage: `${s.seats_scored.toLocaleString("en-GB")} seats; every seat in a ward to the forecast leader`, source: "national_measures" },
        { forecaster: "UK Elections research model (C2)", kind: "site_backtest", value: seatC2, display: seatC2.toFixed(1), coverage: `${(seatsCoverage ?? 4266).toLocaleString("en-GB")} seats in the research dataset, before the input correction of 28 November`, source: "seats" },
      ],
    },
    { id: "byelections", label: "Council by-elections", unit: "%", higher_is_better: true, rows: [] },
    { id: "general-elections", label: "General elections", unit: "%", higher_is_better: true, rows: [] },
  ];

  const research_figures = Object.fromEntries(
    Object.entries(RESEARCH).map(([k, r]) => [k, { value: r.value, pr: r.pr, branch: r.branch, commit: r.commit, file: r.file, path: r.path, url: `${GH}/pull/${r.pr}` }]),
  );

  const references = [
    { source: "pollcheck_postmortem", text: "PollCheck (2026) Post-mortem: 2026 English local elections. Available at: https://www.pollcheck.co.uk/locals-2026-post-mortem (Accessed 27 November 2026).", sort: "PollCheck 2026" },
    { source: "week_in_polls_2026", text: "The Week in Polls (2026) 'How did the local election predictions do? A first look', by M. Pack, edition 212, 10 May. Available at: https://theweekinpolls.substack.com/p/how-did-the-local-election-predictions (Accessed 28 November 2026).", sort: "Week in Polls 2026" },
    { source: "ukelections_scorecards", text: "UK Elections (2026a) May 2026 local elections: like-for-like scorecard and published forecast on other forecasters' measures. Repository files data/transparency/may-2026-like-for-like.json and may-2026-national-measures.json. Available at: https://github.com/tompickup23/ukelections (Accessed 28 November 2026).", sort: "UK Elections 2026a" },
    { source: "ukelections_research", text: "UK Elections (2026b) Ward model research, November 2026: results files. Repository folder research/ward-model-2026-11. Available at: https://github.com/tompickup23/ukelections (Accessed 28 November 2026).", sort: "UK Elections 2026b" },
    { source: "ukelections_ge", text: "UK Elections (2026c) General election 2024 back-test from the 2019 result. Repository file data/backtests/ge-2024.json. Available at: https://github.com/tompickup23/ukelections (Accessed 28 November 2026).", sort: "UK Elections 2026c" },
    { source: "yougov_2026", text: "YouGov (2026) How YouGov accurately called the 2026 local elections, 29 May. Available at: https://yougov.com/en-gb/articles/54868-how-yougov-accurately-called-the-2026-local-elections (Accessed 28 November 2026).", sort: "YouGov 2026" },
  ];

  return {
    about:
      "The record behind /forecast-record/: live forecasts, back-tests and other forecasters' own figures, kept apart. Written by scripts/build-model-record.mjs; do not edit by hand.",
    generated_by: "scripts/build-model-record.mjs",
    figures_as_of: "28 November 2026",
    kinds: {
      live: "Published before the count and scored afterwards.",
      backtest: "Scored after the fact. The model did not see these results when it was fitted, but its design was chosen after many of them were known.",
      rival: "Another forecaster's own published figure, on its own wards or councils. Not like for like unless the row is marked comparable.",
    },
    sources: SOURCES,
    tests,
    measures,
    stages,
    studies: STUDIES.map((st) => ({
      ...st,
      source_file: `${RW}/${st.file}`,
      url: `${GH}/pull/${st.pr}`,
      merged: !st.commit,
    })),
    year_by_year: yearByYear,
    rivals,
    research_figures,
    references,
    checks: { research_not_reread: research, studies_not_reread: studyNotes },
  };
}

function main() {
  const record = build();
  // Notes about commits absent from a shallow clone are reported, not stored,
  // so the file does not depend on how deep the clone is.
  const notes = [...record.checks.research_not_reread, ...record.checks.studies_not_reread];
  delete record.checks;
  for (const n of notes) console.warn(`note: ${n}`);
  const out = `${JSON.stringify(record, null, 2)}\n`;
  const path = join(REPO, OUT);
  if (process.argv.includes("--check")) {
    const now = existsSync(path) ? readFileSync(path, "utf8") : "";
    if (now !== out) {
      console.error(`${OUT} is stale: run node scripts/build-model-record.mjs`);
      process.exit(1);
    }
    console.log(`${OUT} is up to date`);
    return;
  }
  writeFileSync(path, out);
  console.log(`Wrote ${OUT}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
