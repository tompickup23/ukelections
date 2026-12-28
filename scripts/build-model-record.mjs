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
 * Every figure is read from, or checked against, a file on main, so it cannot
 * drift. Research figures with no other reader are listed in RESEARCH below,
 * each naming its pull request, file and JSON path, and the script fails if
 * the file disagrees. Every number written into a study's result text, and
 * every number in a rival row taken from the competitor research, must also
 * appear in its source file.
 *
 * The council by-election live record is not written here: the page reads it
 * from the scoreboard ledger at build time, so it moves as results land.
 *
 * No build clock: every date in the output is hand entered beside its source.
 *
 *   node scripts/build-model-record.mjs          # write
 *   node scripts/build-model-record.mjs --check  # fail if the file is stale
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ACTUALS_PATH, POSTAUDIT_PATH, scorePublishedVersion } from "./score-may-2026-like-for-like.mjs";
import { UK_WESTMINSTER_2024_MAY_AVERAGE } from "../src/lib/nationalPolling.js";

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


/* ------------------------------------------------------------------ sources */

// Every figure on the page points at one of these keys. Dates are hand entered.
const SOURCES = {
  like_for_like: {
    publisher: "UK Elections",
    title: "May 2026 local elections, like-for-like scorecard",
    location: "data/transparency/may-2026-like-for-like.json",
    detail: "blocks prereg.vote_leader and live.vote_leader",
    date: "24 October 2026, rescored 28 December 2026",
  },
  skill: {
    publisher: "UK Elections",
    title: "May 2026 forecast against the same party rule",
    location: "data/transparency/may-2026-skill.json",
    detail: "all_wards",
    date: "27 November 2026, rescored 28 December 2026",
  },
  ward_model_research: {
    publisher: "UK Elections",
    title: "All-party ward share model for English local elections: research test, November 2026",
    location: "data/transparency/ward-model-research-2026-11.json",
    detail: "byelections_after_7_may_2026.results.all_scorable; May 2026 wards from research/ward-model-2026-11/results/corrected-2026-12-27/may_2026_arms.json",
    date: "27 November 2026, May 2026 wards rescored 27 December 2026",
    pr: 185,
  },
  control: {
    publisher: "UK Elections",
    title: "Council control on the May 2026 forecasts: results",
    location: `${RW}/CONTROL_RESULTS.md`,
    detail: "results/corrected-2026-12-28/control_summary.json, results.common_set_primary",
    date: "27 November 2026, rescored 28 December 2026",
    pr: 196,
  },
  rebuild: {
    publisher: "UK Elections",
    title: "Checked rebuild of the research inputs, and the six-election baseline on corrected polls: results",
    location: `${RW}/REBUILD_RESULTS.md`,
    detail: "scheduled elections: results/repaired/bridge_level_summary.json, sets.*.arms.c2; by-elections: results/rebuild_bridge_level_summary_corrected.json",
    date: "28 November 2026, refitted 27 December 2026",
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
    date: "28 November 2026, rescored 28 December 2026",
  },
  ge_backtest: {
    publisher: "UK Elections",
    title: "General election 2024 back-test from the 2019 result",
    location: "data/backtests/ge-2024.json",
    detail: "summary.stm_real_polling and summary.uns_real_polling; polls from src/lib/nationalPolling.js, UK_WESTMINSTER_2024_MAY_AVERAGE",
    date: "28 November 2026",
    pr: 233,
  },
  ge_backtest_2019: {
    publisher: "UK Elections",
    title: "General election 2019 back-test from the 2017 result",
    location: "data/backtests/ge-2019.json",
    detail: "summary.stm, summary.uns and polling_now",
    date: "28 November 2026",
    pr: 230,
  },
  ge_calibration: {
    publisher: "UK Elections",
    title: "General election win probability calibration",
    location: "data/calibration/ge-win-probability.json",
    detail: "n and leader_won",
    date: "28 November 2026",
    pr: 233,
  },
  ge_leaderboard_basis: {
    publisher: "UK Elections",
    title: "Published 2024 seat estimates scored against the result: results",
    location: "research/ge-public-estimates-2026-11/RESULTS.md",
    detail: "results.json, results.site_alone.set_b (630 Great Britain seats less Chorley, a predicted tie counted wrong); the same count in data/backtests/ge-round-two-baseline-2026-11.json, results.2024.leaderboard_basis.baseline",
    date: "28 November 2026",
    pr: 229,
  },
  ge_round_two: {
    publisher: "UK Elections",
    title: "Westminster seat model, round two: results",
    location: "docs/ge-model-round-two-results-2026-11.md",
    detail: "sections 2 to 4 and 'What can be read from this'",
    date: "28 November 2026",
    pr: 232,
  },
  ge_diagnosis: {
    publisher: "UK Elections",
    title: "Westminster seat model: where the 2024 back-test misses, seat by seat",
    location: "docs/ge-model-diagnosis-2026-11.md",
    detail: "sections 4, 5 and 8; figures from data/backtests/ge-2024-diagnosis.json",
    date: "28 November 2026",
    pr: 230,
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
    location: "pollcheck.co.uk",
    detail: "figures as recorded on 27 November 2026 in data/transparency/may-2026-like-for-like.json (reference field) and the research plan; not re-read",
    date: "2026",
    url: "https://www.pollcheck.co.uk/locals-2026-post-mortem",
    accessed: "27 November 2026",
    robots_bars_ai: true,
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
    detail: "edition 212, ranking by root mean square error of seat predictions; organisations only shown here; figures as recorded on 27 November 2026, not re-read",
    date: "10 May 2026",
    url: "https://theweekinpolls.substack.com/p/how-did-the-local-election-predictions",
    accessed: "27 November 2026",
    robots_bars_ai: true,
  },
  competitors: {
    publisher: "UK Elections",
    title: "How other UK forecasters have done, and where UK Elections stands",
    location: "research/competitors-2026-11/COMPETITORS.md",
    detail: "section 3, '2024: seats called correctly' and 'What the site's 77.5% is'",
    date: "28 November 2026",
    pr: 225,
  },
  apogee_2024: {
    publisher: "apogee",
    title: "Evaluating Predictions for the General Election: 2024 Leaderboard",
    location: "inglesp.github.io/apogee",
    detail: "'Correct seat calls'; a predicted tie counts as wrong; Great Britain seats",
    date: "undated",
    url: "https://inglesp.github.io/apogee/leaderboard/",
    accessed: "28 November 2026",
  },
  rosenbaum_2024: {
    publisher: "rosenbaum.org.uk",
    title: "Election prediction models: how they fared",
    location: "rosenbaum.org.uk",
    detail: "wrong winners for 13 models; each reconciles with the leaderboard as 631 seats less the number wrong",
    date: "6 July 2024",
    url: "https://rosenbaum.org.uk/election-prediction-models-how-they-fared/",
    accessed: "28 November 2026",
  },
  politicshome_2018: {
    publisher: "PoliticsHome",
    title: "By-election Breakdown 19/04/2018",
    location: "politicshome.com",
    detail: "the column's own running tally of its calls",
    date: "19 April 2018",
    url: "https://www.politicshome.com/members/article/new-byelection-breakdown-19042018",
    accessed: "28 November 2026",
  },
};

/* ---------------------------------------------------- research branch block */

// Research figures with no reader of their own on the site. Each is read back
// from its results file on main, and the build fails on any disagreement.
const RESEARCH = {
  averaged_may26: { value: 1809, pr: 222, file: `${RW}/results/averaging_summary.json`, path: "scores.corrected.scheduled_2026.arms.a2.leader_correct" },
  averaged_by: { value: 807, pr: 222, file: `${RW}/results/averaging_summary.json`, path: "scores.corrected.byelections_all.arms.a2.leader_correct" },
  averaged_six: { value: 9139, pr: 222, file: `${RW}/results/averaging_summary.json`, path: "scores.corrected.scheduled_pooled_six.arms.a2.leader_correct" },
  byarm_by: { value: 838, pr: 224, file: `${RW}/results/byarm_summary.json`, path: "scores.byelections_all.arms.B1.leader_correct" },
  byarm_by_err: { value: 6.56, pr: 224, file: `${RW}/results/byarm_summary.json`, path: "scores.byelections_all.arms.B1.share_mae_pp_all_lanes" },
  byarm_c2_by: { value: 786, pr: 224, file: `${RW}/results/byarm_summary.json`, path: "scores.byelections_all.arms.C2.leader_correct" },
  swingblend_six: { value: 9169, pr: 216, file: `${RW}/results/swingblend_summary.json`, path: "rules.m50.pooled_six.m50" },
};

function verifyResearch() {
  for (const [key, r] of Object.entries(RESEARCH)) {
    expectEqual(`${key} (${r.file} ${r.path})`, get(readJson(r.file), r.path), r.value);
  }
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
  { id: "standing-rates", date: "2026-11-27", pr: 197, file: "BRIDGE_LEVEL_RESULTS.md", tried: "Each party's standing rate as a model input (arm C2)", rule: "More leaders pooled over six Mays, lower share error, at least as many in four years, no year worse by more than 1%", verdict: "pass", result: "Supported: 9,146 wards called against 8,952, but 179 of the 194 extra came from May 2025 and May 2026." },
  { id: "byelection-level", date: "2026-11-27", pr: 197, file: "BRIDGE_LEVEL_RESULTS.md", tried: "Correcting May forecasts by the year's by-election error (arm C1)", rule: "The same four rules as C2", verdict: "fail", result: "Not supported: it loses in 2019 (1), 2022 (6) and 2023 (12)." },
  { id: "safe-call", date: "2026-11-27", pr: 195, file: "SAFECALL_RESULTS.md", tried: "A 'safe call' label for wards the model is confident about", rule: "Right at least 87% of the time, on at least 15% of wards", verdict: "fail", result: "Right 285 of 312 times, but 312 wards are 10.8% of 2,897, short of the 15% the rule needs." },
  { id: "strength", date: "2026-11-27", pr: 202, file: "STRENGTH_RESULTS.md", tried: "Local party strength as model inputs", rule: "The four rules used for C2", verdict: "fail", result: "9,137 wards called over six Mays against 9,146, and May 2022 worse by 26 wards." },
  { id: "seats", date: "2026-11-27", pr: 203, file: "SEATS_RESULTS.md", tried: "Five ways to turn ward forecasts into national seat totals", rule: "A method had to beat the simpler counts in most of six elections", verdict: "fail", result: "Under C2, no method is supported; every seat to the ward leader has the lowest mean, 98.9." },
  { id: "estate", date: "2026-11-27", pr: 205, file: "ESTATE_RESULTS.md", tried: "Local series from sister sites as explanations of the model's misses", rule: "A series had to line up with the misses in both stages and within region", verdict: "fail", result: "Five of 72 pairs lined up in both stages; one survived taking out region, and it is not a moving series." },
  { id: "oot-census-region", date: "2026-11-28", pr: 214, file: "OOT_CENSUS_REGION_RESULTS.md", tried: "A ward Census correction and a regional level, tested out of time", rule: "More leaders with lower share error on a later election than the one fitted", verdict: "fail", result: "Share error rose on both sets for both; neither is supported." },
  { id: "swing-blend", date: "2026-11-28", pr: 216, file: "SWINGBLEND_RESULTS.md", tried: "Half the ward model, half the swing from last time (M50)", rule: "Six rules against C2, including by-elections and the five Mays without 2026", verdict: "pass", result: "Supported narrowly: 9,169 of 12,175 against 9,135, and 788 of 1,190 by-elections against 786; May 2026 went the wrong way." },
  { id: "party-level", date: "2026-11-28", pr: 218, file: "LEVEL_RESULTS.md", tried: "A per-party level correction (L1 and L2)", rule: "Eight rules against C2", verdict: "fail", result: "Every gain was at May 2026; over the five Mays without it, 7,366 and 7,361 against 7,371." },
  { id: "reform-spread", date: "2026-11-28", pr: 220, file: "SPREAD_RESULTS.md", tried: "Ward signals for where Reform UK is strong (S1 and S2)", rule: "Seven rules; the seventh, the point of the study, on Reform UK's first places", verdict: "fail", result: "S1 passed rules 1 to 6 (812 of 1,190 by-elections against 786) and failed rule 7." },
  { id: "history", date: "2026-11-28", pr: 221, file: "HISTORY_RESULTS.md", tried: "Extending the dataset with 2023 contests for the 2027 councils", rule: "Six rules against C2", verdict: "fail", result: "9,104 wards called against 9,135, with share error 6.15 against 6.08." },
  { id: "averaging", date: "2026-11-28", pr: 222, file: "AVERAGING_RESULTS.md", tried: "Averaging several fits of C2 (A1 and A2)", rule: "Far steadier, and no less accurate by five rules", verdict: "fail", result: "Much steadier (81 changed leaders against 243), but all of A2's gain was May 2026: 1,809 against 1,764." },
  { id: "entry", date: "2026-11-28", pr: 223, file: "ENTRY_RESULTS.md", tried: "2023 contests as previous results, and a Reform UK entry input (H and E)", rule: "Six general rules, and two for wards a party contests for the first time", verdict: "fail", result: "H called more by-elections (831 of 1,190 against 807) but lost 31 wards in May 2025." },
  { id: "ge-nations", date: "2026-11-28", pr: 230, path: "docs/ge-model-nations-results-2026-11.md", model: "westminster", tried: "Westminster: separate swings for Scotland and Wales from their own polls", rule: "Eleven rules on the 2024 and 2019 back-tests, including no fewer seats called in England and in 2019", verdict: "fail", result: "2024 rose from 505 to 514 seats called, but England fell from 435 to 427 and 2019 from 593 to 582." },
  { id: "ge-local-strength", date: "2026-11-28", pr: 231, path: "docs/ge-model-local-strength-results-2026-11.md", model: "westminster", tried: "Westminster: council results as a guide to where each party gains (L1 all parties, L2 Liberal Democrats and Greens)", rule: "Four rules on the 2024 back-test, the first more seats called than the current model", verdict: "fail", result: "L1 called 495 of 649 and L2 503, against 505." },
  { id: "ge-nations-2", date: "2026-11-28", pr: 232, path: "docs/ge-model-round-two-results-2026-11.md", model: "westminster", tried: "Westminster: Scottish and Welsh own-poll swings with England left as it was (N2)", rule: "No fewer seats called overall or in any nation, in 2024 and in 2019", verdict: "fail", result: "2024 rose from 505 to 522, but 2019 fell from 593 to 588, with Scotland down from 56 to 51." },
  { id: "ge-targeting-t1", date: "2026-11-28", pr: 232, path: "docs/ge-model-round-two-results-2026-11.md", model: "westminster", tried: "Westminster: council results as a targeting signal for the Liberal Democrats and Greens (T1)", rule: "Four rules, the first a coefficient that holds steady between 2019 and 2024", verdict: "fail", result: "The coefficient fitted on 2019 was below zero (minus 0.05) and on 2024 was 0.35; share error 5.09 against 5.08." },
  { id: "ge-targeting-t2", date: "2026-11-28", pr: 232, path: "docs/ge-model-round-two-results-2026-11.md", model: "westminster", tried: "Westminster: the same targeting signal for all six parties (T2)", rule: "The same four rules as T1", verdict: "fail", result: "The coefficient was 0.10 on 2019 and 0.35 on 2024; 510 seats called against 505, with no Liberal Democrat gain." },
  { id: "byelection-arm", date: "2026-11-28", pr: 224, file: "BYARM_RESULTS.md", tried: "A combined arm for by-elections (B1)", rule: "Three rules against the averaged model, including each half year", verdict: "fail", result: "838 of 1,190 against 807, share error 6.56 against 7.19, but 55 of 87 against 59 in 2026 H2, past the limit of 2." },
];

const studyPath = (s) => s.path ?? `${RW}/${s.file}`;
function studyText(s) {
  return readText(studyPath(s));
}

/** The numbers in `result` that are missing from `text`. */
export function missingNumbers(result, text) {
  const plain = text.replace(/\*/g, "");
  const numbers = result.match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g) || [];
  return numbers.filter((n) => !plain.includes(n));
}

/** Every number in the result text must appear in the results file. */
function verifyStudies() {
  for (const s of STUDIES) {
    const text = studyText(s);
    for (const n of missingNumbers(s.result, text)) {
      fail(`study ${s.id}: "${n}" is not in ${studyPath(s)}`);
    }
  }
}

/* ------------------------------------------- why 2019 went well, 2024 not */

// Each paragraph names its source; every number in it must appear there.
const DIAGNOSIS_FILE = "docs/ge-model-diagnosis-2026-11.md";
const WESTMINSTER_REVIEW = [
  { source: "ge_diagnosis", file: DIAGNOSIS_FILE, section: "section 8", text: "In 2019 the seats moved together. Swinging the 2017 result by one national polling average called 593 of 650 seats. It did this even though the early October 2019 polls had the Brexit Party at 13% and the Liberal Democrats at 20%, against 2% and 12% on the day." },
  { source: "ge_diagnosis", file: DIAGNOSIS_FILE, section: "section 4", text: "In 2024 they did not, and most misses were close. Of the 144 seats the 2024 back-test missed when it was diagnosed, 96 were seats it had called by under five points." },
  { source: "ge_diagnosis", file: DIAGNOSIS_FILE, section: "section 5", text: "A national swing cannot see three things, and they lie behind most of the misses, close or not. The first is Labour's national level. The May 2024 polls had Labour at 44% against about 34% on the day, and 45 seats called for Labour were held by the Conservatives. The second is concentration. The Liberal Democrat vote fell nationally but rose by six points where the party was second, so 28 seats called Conservative and 17 called Labour went to the Liberal Democrats. The third is movement within one nation. The SNP fell from 45% to 30% in Scotland, far more than its Great Britain figure showed, and 21 seats called SNP were won by Labour." },
  { source: "ge_round_two", file: "docs/ge-model-round-two-results-2026-11.md", section: "'What can be read from this'", text: "Changes aimed at concentration and at movement within one nation all failed their pre-set rules (see the studies below). Scottish polls helped in 2024 but hurt in 2019. Council results did not show where Liberal Democrat gains would come in a way that held across both elections." },
];

function verifyWestminsterReview() {
  for (const p of WESTMINSTER_REVIEW) {
    for (const n of missingNumbers(p.text, readText(p.file))) fail(`Westminster review: "${n}" is not in ${p.file}`);
  }
}

/* ------------------------------------------------- general election rivals */

// Seats called correctly at the 2024 general election, from the apogee
// leaderboard, for the 13 organisations whose counts also reconcile with the
// wrong winner tally on rosenbaum.org.uk (6 July 2024). Recorded in
// research/competitors-2026-11/COMPETITORS.md, section 3; every count and rate
// is checked against that file below.
const GE_LEADERBOARD = [
  ["YouGov", 573, 90.8],
  ["electionmaps", 569, 90.2],
  ["The Economist", 555, 88.0],
  ["Britain Predicts (New Statesman)", 551, 87.3],
  ["Focaldata", 551, 87.3],
  ["More in Common", 548, 86.8],
  ["JL Partners", 540, 85.6],
  ["Financial Times", 538, 85.3],
  ["Ipsos (18 June MRP, mid campaign)", 538, 85.3],
  ["Survation", 531, 84.2],
  ["Electoral Calculus MRP", 508, 80.5],
  ["Savanta (mid campaign)", 497, 78.8],
  ["We Think", 497, 78.8],
];
// The site's 2024 back-test on the leaderboard's own basis: Great Britain less
// Chorley (630 seats), a predicted tie counted wrong, as apogee counts one.
// PR 229 scored it (results.json, site_alone.set_b) and PR 232 reached the same
// count (ge-round-two-baseline-2026-11.json). COMPETITORS.md gives 491: the
// back-test's own sort happens to break the Torridge and Tavistock tie the
// right way, which the leaderboard's rule does not allow. Re-checked against
// the back-test after PR 233 (standing rule and SDLP label): still 490.
const GE_GB = { called: 490, of: 630, ties: 2 };
const GE_GB_FILE = "research/ge-public-estimates-2026-11/results.json";
const GE_ROUND_TWO_FILE = "data/backtests/ge-round-two-baseline-2026-11.json";
const COMPETITORS_FILE = "research/competitors-2026-11/COMPETITORS.md";
// Parties listed in the 2019 back-test note, keys as data/backtests/ge-2019.json has them.
// PollCheck and The Week in Polls bar automated readers, so their figures are
// carried from the reading of 27 November 2026 and marked so on every row.
const CARRIED = "27 November 2026";
const GE19_PARTIES = [["Conservative", "Conservative"], ["Labour", "Labour"], ["Liberal Democrats", "Liberal Democrats"], ["SNP", "SNP"], ["Plaid Cymru", "Plaid Cymru"], ["Green Party", "Green"]];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const longDay = (iso) => { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };

function verifyGeRivals() {
  const text = readText(COMPETITORS_FILE);
  for (const [name, called, rate] of GE_LEADERBOARD) {
    const row = `| ${name} | ${called} (${rate.toFixed(1)}%) |`;
    if (!text.includes(row)) fail(`GE leaderboard row not in ${COMPETITORS_FILE}: ${row}`);
    if (!new RegExp(`\\| ${name.replace(/[()]/g, "\\$&")} \\| ${called} \\([0-9.]+%\\) \\| [^|]*\\| \\[15\\], \\[16\\] \\|`).test(text)) fail(`${name}: not cited to both the leaderboard and rosenbaum.org.uk in ${COMPETITORS_FILE}`);
  }
  const site = readJson(GE_GB_FILE).results.site_alone.set_b;
  expectEqual(`${GE_GB_FILE} site_alone.set_b.called`, site.called, GE_GB.called);
  expectEqual(`${GE_GB_FILE} site_alone.set_b.seats`, site.seats, GE_GB.of);
  expectEqual(`${GE_GB_FILE} site_alone.set_b.predicted_ties`, site.predicted_ties, GE_GB.ties);
  const r2 = readJson(GE_ROUND_TWO_FILE).results["2024"].leaderboard_basis.baseline;
  expectEqual(`${GE_ROUND_TWO_FILE} leaderboard_basis.baseline.correct`, r2.correct, GE_GB.called);
  expectEqual(`${GE_ROUND_TWO_FILE} leaderboard_basis.baseline.seats`, r2.seats, GE_GB.of);
  if (!text.includes("80 of 101")) fail(`PoliticsHome tally not in ${COMPETITORS_FILE}`);
}

/* ---------------------------------------------------------------- the build */

export function build() {
  const lfl = readJson("data/transparency/may-2026-like-for-like.json");
  const skill = readJson("data/transparency/may-2026-skill.json");
  const wmr = readJson("data/transparency/ward-model-research-2026-11.json");
  const control = readJson(`${RW}/results/corrected-2026-12-28/control_summary.json`);
  const rebuild = readJson(`${RW}/results/rebuild_bridge_level_summary_corrected.json`);
  // Scheduled elections: C2 refitted after the results corrections of 27 December
  // 2026. By-elections stay on the run the later by-election arms were tested
  // against, because those arms have not been refitted.
  const repaired = readJson(`${RW}/results/repaired/bridge_level_summary.json`);
  const corrected = readJson(`${RW}/results/corrected-2026-12-27/may_2026_arms.json`);
  const seatsSummary = readJson(`${RW}/results/seats_summary.json`);
  const seatsCoverage = seatsSummary.coverage?.["2026"]?.scored_seats;
  const nat = readJson("data/transparency/may-2026-national-measures.json");
  const ge = readJson("data/backtests/ge-2024.json");
  const ge19 = readJson("data/backtests/ge-2019.json");
  const geCal = readJson("data/calibration/ge-win-probability.json");

  // May 2026 wards, site set.
  const live = lfl.live.vote_leader;
  const locked = lfl.prereg.vote_leader;
  expectEqual("skill polling-day calls", skill.all_wards.polling_day_forecast_called, live.correct);
  expectEqual("skill locked calls", skill.all_wards.locked_forecast_called, locked.correct);
  const wm = corrected.may_2026.all_2897;
  // The research arms never forecast the 68 wards added on 28 December 2026, so
  // that comparison stays on the 2,897 scored before then. Check it still adds up.
  const added = new Set(Object.keys(readJson("data/results/may-2026/missing-results.json").results));
  const audit = readJson(POSTAUDIT_PATH);
  const kept = scorePublishedVersion({ live: { rows: audit.live.rows.filter((r) => !added.has(r.ballot_paper_id)) } }, readJson(ACTUALS_PATH).by_ballot, "live", { shares: false });
  expectEqual("corrected research arms, wards", wm.published.wards, kept.vote_leader.wards + kept.same_day_byelections.wards);
  expectEqual("corrected research arms, published", wm.published.leader_correct, kept.vote_leader.correct + kept.same_day_byelections.correct);

  // Research ward model, six Mays.
  const c2 = (set) => repaired.sets[set].arms.c2;
  const years = ["2019", "2021", "2022", "2023", "2025", "2026"].map((y) => {
    const a = c2(`scheduled_${y}`);
    return { year: Number(y), wards: a.wards, called: a.leader_correct, pct: pct(a.leader_correct, a.wards), share_error_pp: a.share_mae_pp_all_lanes };
  });
  const pooled = c2("scheduled_pooled_six");
  const c2By = rebuild.sets.byelections_all.arms.c2;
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

  // Westminster, 2019 from 2017 (PR 230; standing rule on since PR 233).
  const s19 = ge19.summary.stm;
  const win19 = ge19.polling_now.window;
  const polls19 = ge19.polling_now.polls.length;
  expectEqual("2019 back-test seats", s19.seats, 650);
  const seatList = (pred, won) => GE19_PARTIES.map(([key, name]) => `${name} ${pred[key] ?? 0} (${won[key] ?? 0})`).join(", ");
  const fw24 = UK_WESTMINSTER_2024_MAY_AVERAGE._meta.fieldwork.match(/^(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})$/);
  if (!fw24) fail("UK_WESTMINSTER_2024_MAY_AVERAGE fieldwork not in the form YYYY-MM-DD to YYYY-MM-DD");

  const seatC2 = seatsSummary.arms.c2.scores.M0["2026"].rmse_five;

  verifyResearch();
  verifyWestminsterReview();
  verifyStudies();
  verifyGeRivals();

  const byWmr = wmr.byelections_after_7_may_2026.results.all_scorable;

  const tests = [
    {
      id: "council-wards",
      label: "Council wards",
      question: "Did the forecast name the party that topped the poll in each ward?",
      live: { label: "Polling-day forecast, 7 May 2026", called: live.correct, of: live.wards, unit: "wards", source: "like_for_like", locked: { label: "Locked forecast, 26 April 2026", called: locked.correct, of: locked.wards }, note: `The version locked 11 days earlier named ${locked.correct.toLocaleString("en-GB")} of ${locked.wards.toLocaleString("en-GB")}. These are all the wards that voted in the scheduled elections. By-elections held the same day are scored apart.` },
      backtest: { label: "Research ward model (C2), back-test of May 2026", called: may26.leader_correct, of: may26.wards, unit: "wards", source: "rebuild", note: "On the 2,576 wards in the research dataset, scored after the count. Shown as 68.5% until 27 December 2026, when wrong results in the dataset were corrected and the model was fitted again." },
    },
    {
      id: "council-control",
      label: "Council control",
      question: "Did the forecast call who controls each council after the election?",
      live: ownCoverage
        ? { label: "Polling-day forecast, 7 May 2026", called: ownCoverage.control_right, of: ownCoverage.councils_scored, unit: "councils", source: "control", note: `On the ${pubCtrl.councils_scored} councils the back-test also scores, it called ${pubCtrl.control_right}.` }
        : { label: "Polling-day forecast, 7 May 2026", called: pubCtrl.control_right, of: pubCtrl.councils_scored, unit: "councils", source: "control", note: "On the councils every forecast can score." },
      backtest: { label: "Research blend (first ward model with the autumn engine), back-test", called: blendCtrl.control_right, of: blendCtrl.councils_scored, unit: "councils", source: "control", note: `Same ${blendCtrl.councils_scored} councils. Control could be scored in ${ownCoverage?.councils_scored ?? pubCtrl.councils_scored} of the 136 councils that voted.` },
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
      backtest: { label: `2024 election. Baseline: the 2019 result, notional on the new boundaries where a seat changed. Polls: an average with fieldwork ${longDay(fw24[1])} to ${longDay(fw24[2])}, about nine weeks before polling day`, called: geCalled, of: stm.evaluated, unit: "seats", source: "ge_backtest", note: `Uniform swing on the same polls: ${unsCalled} of ${uns.evaluated}. Montgomeryshire and Glyndwr has no row in the back-test.` },
      backtests_more: [
        { label: `2019 election. Baseline: the 2017 result, on the same boundaries. Polls: the average of ${polls19} polls with fieldwork ending between ${longDay(win19.from)} and ${longDay(win19.to)}. That is the same distance before polling day as in 2024`, called: s19.correct, of: s19.seats, unit: "seats", source: "ge_backtest_2019", note: `Seats called (won in brackets): ${seatList(s19.seats_predicted, s19.seats_actual)}. Uniform swing on the same polls: ${ge19.summary.uns.correct} of ${ge19.summary.uns.seats}.` },
      ],
    },
  ];

  const measures = [
    { id: "may26_site", label: "May 2026, the 2,897 contests with a result before 28 December", of: wm.published.wards, unit: "wards", note: "Wards a forecast does not cover count as misses. The research models never forecast the 68 wards added on 28 December 2026, so this comparison stays on the earlier set, which includes 20 by-elections held the same day. The published forecast's full score is at the top of the page." },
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
      cells: [cell("may26_site", wm.published.leader_correct, "ward_model_research", { kind: "live" }), cell("by_since_may26", byWmr.site.leader_correct, "ward_model_research", { kind: "backtest", word: "rebuilt after the poll", note: "Rebuilt after polling day, so not a live record. No published copy was kept, so most contest files were regenerated after the poll." })],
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
      changed: "Eight fits of C2 averaged: far steadier, but it did not pass its rules. Its May 2026 figure predates the results corrections of 27 December, so it cannot be compared with C2's.",
      source: "research:averaged_by",
      cells: [cell("may26_research", RESEARCH.averaged_may26.value, "research:averaged_may26", { note: "Scored before the results were corrected on 27 December 2026 and not refitted since, so it cannot be compared with the row above." }), cell("by_2018_2026", RESEARCH.averaged_by.value, "research:averaged_by")],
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
    note: "May 2021 includes 149 wards where Reform UK stood but had too few earlier results for the model to fit, so they could not be forecast; they count as misses.",
    why_weak: "May 2025 and May 2026 were the first elections with Reform UK standing in almost every ward. The model had little ward history for the party it most needed to place.",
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
        { forecaster: "PollCheck", kind: "rival", basis: "own", carried: CARRIED, value: 67.7, display: "67.7% (1,998 of 2,951)", coverage: "its own 2,951 wards", source: "pollcheck_postmortem" },
        { forecaster: "UK Elections, published", kind: "site_live", value: pct(live.correct, live.wards), display: `${pct(live.correct, live.wards).toFixed(1)}% (${live.correct.toLocaleString("en-GB")} of ${live.wards.toLocaleString("en-GB")})`, coverage: `all ${live.wards.toLocaleString("en-GB")} wards that voted in the scheduled elections`, source: "like_for_like" },
        { forecaster: "UK Elections research model (C2)", kind: "site_backtest", value: pct(may26.leader_correct, may26.wards), display: `${pct(may26.leader_correct, may26.wards).toFixed(1)}% (${may26.leader_correct.toLocaleString("en-GB")} of ${may26.wards.toLocaleString("en-GB")})`, coverage: "the research dataset's 2,576 wards", source: "rebuild" },
      ],
    },
    {
      id: "council-control",
      label: "Council control called, May 2026",
      unit: "%",
      higher_is_better: true,
      rows: [
        { forecaster: "PollCheck", kind: "rival", basis: "own", carried: CARRIED, value: pct(110, 136), display: "110 of 136", coverage: "all 136 councils voting", source: "pollcheck_postmortem" },
        ...(ownCoverage ? [{ forecaster: "UK Elections, published", kind: "site_live", value: pct(ownCoverage.control_right, ownCoverage.councils_scored), display: `${ownCoverage.control_right} of ${ownCoverage.councils_scored}`, coverage: `the ${ownCoverage.councils_scored} councils where control could be scored`, source: "control" }] : []),
        { forecaster: "UK Elections research blend", kind: "site_backtest", value: pct(blendCtrl.control_right, blendCtrl.councils_scored), display: `${blendCtrl.control_right} of ${blendCtrl.councils_scored}`, coverage: `the ${blendCtrl.councils_scored} councils every arm can score`, source: "control" },
      ],
    },
    {
      id: "council-vote-share",
      label: "Council vote share error, May 2026 (points, lower is better)",
      unit: "pts",
      higher_is_better: false,
      note: "YouGov does not say whether its figure is a mean absolute error. This site's figure is: five parties, ward shares weighted by votes. Each pollster's error is over its own councils, as YouGov describes them; the site's figure beside it is on the councils that description names.",
      rows: [
        { forecaster: "YouGov", kind: "rival", basis: "own", home: "council-wards", value: 3.0, display: "3.0", coverage: "45 councils: 32 London boroughs and 13 in the West Midlands", source: "yougov_2026" },
        { forecaster: "UK Elections, published", kind: "site_live", home: "council-wards", value: cv.london_and_west_midlands.mae_pts, display: cv.london_and_west_midlands.mae_pts.toFixed(2), coverage: `the same ${cv.london_and_west_midlands.councils} councils`, source: "national_measures" },
        { forecaster: "More in Common", kind: "rival", basis: "competitor_assessment", assessed_by: "YouGov", value: 3.5, display: "3.5", coverage: "\u201call London boroughs, plus Birmingham\u201d, in YouGov's words; YouGov gives no count", source: "yougov_2026" },
        { forecaster: "UK Elections, published", kind: "site_live", value: cv.london_and_birmingham.mae_pts, display: cv.london_and_birmingham.mae_pts.toFixed(2), coverage: `the 32 London boroughs and Birmingham, ${cv.london_and_birmingham.councils} councils`, source: "national_measures" },
        { forecaster: "JL Partners", kind: "rival", basis: "competitor_assessment", assessed_by: "YouGov", value: 4.5, display: "4.5", coverage: "\u201cevery council being contested\u201d, in YouGov's words; YouGov gives no count", source: "yougov_2026" },
        { forecaster: "UK Elections, published", kind: "site_live", value: cv.all_councils.mae_pts, display: cv.all_councils.mae_pts.toFixed(2), coverage: `all ${cv.all_councils.councils} councils with results`, source: "national_measures" },
      ],
      blank: "The research model's council share errors are left out. They were computed once, on 27 November 2026, by a script that is not in the repository.",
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
        ].map(([forecaster, value]) => ({ forecaster, kind: "rival", basis: "independent", carried: CARRIED, value, display: String(value), coverage: "its own seat predictions", source: "week_in_polls_2026" })),
        { forecaster: "UK Elections, published", kind: "site_live", value: s.rmse_five, display: s.rmse_five.toFixed(1), coverage: `${s.seats_scored.toLocaleString("en-GB")} seats; every seat in a ward to the forecast leader`, source: "national_measures" },
        { forecaster: "UK Elections research model (C2)", kind: "site_backtest", value: seatC2, display: seatC2.toFixed(1), coverage: `${(seatsCoverage ?? 4266).toLocaleString("en-GB")} seats in the research dataset, before the input correction of 28 November and the results corrections of 27 December`, source: "seats" },
      ],
    },
    {
      id: "byelections",
      label: "Council by-elections, leading party called",
      unit: "%",
      higher_is_better: true,
      note: "No forecaster was found publishing a council by-election hit rate for 2025 or 2026. The only published tally found is eight years old, on different contests, and is the column's own count. The site's figure is its live record from the scoreboard.",
      rows: [
        { forecaster: "PoliticsHome By-election Breakdown", kind: "rival", basis: "own", home: "council-byelections", value: pct(80, 101), display: "80 of 101 (79.2%)", coverage: "its own calls, late 2017 to 19 April 2018", source: "politicshome_2018" },
        { forecaster: "UK Elections, published", kind: "site_live", home: "council-byelections", from_ledger: "live", ledger_forecaster: "uk-elections", value: null, display: null, coverage: "live entries captured before polls opened, read from the scoreboard when the page is built", source: "scoreboard" },
      ],
    },
    {
      id: "general-elections",
      label: "General election 2024, seats where the winner was called",
      unit: "%",
      higher_is_better: true,
      note: "Seats called correctly, Great Britain, as counted by the apogee leaderboard; a predicted tie counts as wrong. Only 13 organisations are shown: those whose counts also reconcile with the wrong winner tally on rosenbaum.org.uk. Each is a forecast published before polling day, on final polls except where marked mid campaign. The site's figure is a back-test on the leaderboard's own basis. It was run in 2026 on polls taken from mid April to 1 May 2024, before the campaign began, while most of the others forecast in its final days. Its engine was also designed after the result. It is not a forecast, and it is weaker evidence. It trails every organisation shown.",
      rows: [
        ...GE_LEADERBOARD.map(([forecaster, called, rate], i) => ({ forecaster, kind: "rival", basis: "independent", ...(i === 0 ? { home: "westminster" } : {}), value: rate, display: `${called} seats (${rate.toFixed(1)}%)`, coverage: "Great Britain seats, forecast before polling day", source: "apogee_2024" })),
        { forecaster: "UK Elections seat model, back-test", kind: "site_backtest", home: "westminster", value: pct(GE_GB.called, GE_GB.of), display: `${GE_GB.called} of ${GE_GB.of} (${pct(GE_GB.called, GE_GB.of).toFixed(1)}%)`, coverage: `the leaderboard's 631 seats less Montgomeryshire and Glyndwr, which the back-test does not hold; its ${GE_GB.ties} predicted ties counted wrong, as the leaderboard counts them; on pre-campaign polls`, source: "ge_leaderboard_basis" },
      ],
    },
  ];

  const research_figures = Object.fromEntries(
    Object.entries(RESEARCH).map(([k, r]) => [k, { value: r.value, pr: r.pr, file: r.file, path: r.path, url: `${GH}/blob/main/${r.file}` }]),
  );

  const references = [
    { source: "pollcheck_postmortem", text: "PollCheck (2026) Post-mortem: 2026 English local elections. Available at: https://www.pollcheck.co.uk/locals-2026-post-mortem (Accessed 27 November 2026).", sort: "PollCheck 2026" },
    { source: "week_in_polls_2026", text: "The Week in Polls (2026) 'How did the local election predictions do? A first look', edition 212, 10 May. Available at: https://theweekinpolls.substack.com/p/how-did-the-local-election-predictions (Accessed 27 November 2026).", sort: "Week in Polls 2026" },
    { source: "ukelections_scorecards", text: "UK Elections (2026a) May 2026 local elections: like-for-like scorecard and published forecast on other forecasters' measures. Repository files data/transparency/may-2026-like-for-like.json and may-2026-national-measures.json. Available at: https://github.com/tompickup23/ukelections (Accessed 28 November 2026).", sort: "UK Elections 2026a" },
    { source: "ukelections_research", text: "UK Elections (2026b) Ward model research, November 2026: results files. Repository folder research/ward-model-2026-11. Available at: https://github.com/tompickup23/ukelections (Accessed 28 November 2026).", sort: "UK Elections 2026b" },
    { source: "ukelections_ge", text: "UK Elections (2026c) General election 2024 back-test from the 2019 result. Repository file data/backtests/ge-2024.json. Available at: https://github.com/tompickup23/ukelections (Accessed 28 November 2026).", sort: "UK Elections 2026c" },
    { source: "apogee_2024", text: "apogee (n.d.) Evaluating Predictions for the General Election: 2024 Leaderboard, 'Correct seat calls'. Available at: https://inglesp.github.io/apogee/leaderboard/ (Accessed 28 November 2026).", sort: "apogee n.d." },
    { source: "politicshome_2018", text: "PoliticsHome (2018) By-election Breakdown 19/04/2018. Available at: https://www.politicshome.com/members/article/new-byelection-breakdown-19042018 (Accessed 28 November 2026).", sort: "PoliticsHome 2018" },
    { source: "rosenbaum_2024", text: "rosenbaum.org.uk (2024) 'Election prediction models: how they fared', 6 July. Available at: https://rosenbaum.org.uk/election-prediction-models-how-they-fared/ (Accessed 28 November 2026).", sort: "rosenbaum.org.uk 2024" },
    { source: "ukelections_competitors", text: "UK Elections (2026d) How other UK forecasters have done, and where UK Elections stands. Repository file research/competitors-2026-11/COMPETITORS.md. Available at: https://github.com/tompickup23/ukelections (Accessed 28 November 2026).", sort: "UK Elections 2026d" },
    { source: "yougov_2026", text: "YouGov (2026) How YouGov accurately called the 2026 local elections, 29 May. Available at: https://yougov.com/en-gb/articles/54868-how-yougov-accurately-called-the-2026-local-elections (Accessed 28 November 2026).", sort: "YouGov 2026" },
  ];

  return {
    about:
      "The record behind /forecast-record/: live forecasts, back-tests and other forecasters' own figures, kept apart. Written by scripts/build-model-record.mjs; do not edit by hand.",
    generated_by: "scripts/build-model-record.mjs",
    figures_as_of: "28 December 2026",
    kinds: {
      live: "Published before the count and scored afterwards.",
      backtest: "Scored after the fact. The model did not see these results when it was fitted, but its design was chosen after many of them were known.",
      rival: "Another forecaster's figure, as it published it or as a named independent source counted it, on its own wards, councils or seats. Not like for like unless the row is marked comparable.",
    },
    bases: {
      own: "own figure: the forecaster's published figure about its own forecast",
      independent: "independent count: a named third party's published count",
      competitor_assessment: "assessed by another forecaster: one competitor's published figure about another",
    },
    rules: "docs/comparison-publication-rules.md",
    sources: SOURCES,
    tests,
    measures,
    stages,
    studies: STUDIES.map((st) => ({
      ...st,
      source_file: studyPath(st),
      url: `${GH}/pull/${st.pr}`,
    })),
    year_by_year: yearByYear,
    westminster_review: {
      heading: "Why the Westminster model did well in 2019 and not in 2024",
      paragraphs: WESTMINSTER_REVIEW.map(({ source, section, text }) => ({ text, source, section })),
    },
    rivals,
    research_figures,
    references,
  };
}

function main() {
  const record = build();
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
