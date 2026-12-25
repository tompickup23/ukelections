#!/usr/bin/env node
/**
 * january_u1.mjs: rebuild U1's ward by ward May 2026 forecast (JANUARY_SPEC.md).
 *
 * U1 is the arm scored as S3 in docs/local-engine-london-v2-2026-11.md. Its
 * published totals are on file; its per ward output was never stored. This
 * script takes the two engine outputs of docs/local-engine-full-run-2026-11.md,
 * applies the S3 steps with the functions that made S3, and stops unless both
 * checks of the specification hold:
 *   run 0  equals the polling-day file at 5e85c84 in every ward;
 *   run 1  with the S3 steps gives every published figure for the wards outside
 *          London (data/transparency/may-2026-london-free-2026-11.json).
 *
 * To make the two engine outputs, in an empty folder outside the repository:
 *   git archive 5e85c84 | tar -x -C <folder>
 *   node scripts/rebuild-history-as-at.mjs --as-at=2026-04-25 --out=<folder>/data/history/dc-historic-results.json
 *   run 0: node scripts/run-bulk-predictions.mjs in <folder>, then keep data/predictions/may-2026/local-and-mayor.json
 *   run 1: replace the Westminster shares in <folder>/data/polling/override.json with inputs.polls_run1.shares
 *          of data/transparency/may-2026-full-run-2026-04-25.json (nothing else in the file), and run again
 *
 * Usage: node january_u1.mjs --run0=<path> --run1=<path>
 * Output: results/january_u1_wards.csv, results/january_u1_check.json
 * Needs the full git history and the gitignored data/history/dc-historic-results.json.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { ge2024ForArea } from "../../src/lib/localElectionTarget.js";
import { LONDON } from "../../scripts/fit-candidate-engine-2026-10-24.mjs";
import { londonLsoaBaseline } from "../../scripts/fit-c2-london-2026-11.mjs";
import { atCommit, baseTargets, pre9bStage, sharesOf, step9b } from "../../scripts/replay-may-2026-candidate.mjs";
import { councilType, runArm, score } from "../../scripts/replay-may-2026-c2-london.mjs";
import { outsideLondon } from "../../scripts/score-london-free-2026-11.mjs";
import { ROSTER_COMMIT, reformSlateFractions, rostersAt, slateStep } from "../../scripts/score-london-v2-2026-11.mjs";
import { ACTUALS_PATH, POOLED, POSTAUDIT_PATH, localRows, pooledShares, readJson, topParty } from "../../scripts/score-may-2026-like-for-like.mjs";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const KEY = { "Reform UK": "ref", Labour: "lab", Conservative: "con", "Liberal Democrats": "ld", "Green Party": "grn", Others: "oth" };

const stop = (why) => { throw new Error(`STOP: ${why}`); };
function load(p) {
  const buf = readFileSync(path.resolve(p));
  return { doc: JSON.parse(buf.toString("utf8")), sha256: createHash("sha256").update(buf).digest("hex") };
}

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const m = a.match(/^--([^=]+)=(.*)$/); return m ? [m[1], m[2]] : [a.replace(/^--/, ""), true]; }));
if (!args.run0 || !args.run1) stop("--run0 and --run1 are required");
const run0 = load(args.run0);
const run1 = load(args.run1);

// ---- check 1: run 0 is the polling-day file
const published = atCommit("data/predictions/may-2026/local-and-mayor.json").predictions;
const top = (sh) => Object.entries(sh).sort((a, b) => b[1] - a[1])[0]?.[0];
const repro = { wards: 0, missing: 0, different_top_party: 0, max_share_difference: 0 };
for (const [id, e] of Object.entries(published)) {
  if (!e.prediction) continue;
  repro.wards += 1;
  if (!run0.doc.predictions[id]?.prediction) { repro.missing += 1; continue; }
  const a = sharesOf(run0.doc.predictions[id]);
  const b = sharesOf(e);
  if (top(a) !== top(b)) repro.different_top_party += 1;
  for (const p of new Set([...Object.keys(a), ...Object.keys(b)])) repro.max_share_difference = Math.max(repro.max_share_difference, Math.abs((a[p] || 0) - (b[p] || 0)));
}
console.log("run 0 against the polling-day file at 5e85c84:", JSON.stringify(repro));
if (repro.missing || repro.different_top_party || repro.max_share_difference) stop("run 0 does not reproduce the polling-day file");

const note = readJson("data/transparency/may-2026-full-run-2026-04-25.json");
const wanted = note.inputs.polls_run1.shares;
for (const [p, v] of Object.entries(wanted)) if (run1.doc.snapshot.input_polling[p] !== v) stop(`run 1 did not use the 24 April poll average (${p})`);

// ---- the S3 steps, as scripts/score-london-v2-2026-11.mjs applies them
const history = readJson("data/history/dc-historic-results.json");
const actuals = readJson(ACTUALS_PATH).by_ballot;
const c1Doc = readJson("data/calibration/candidate-2026-10-24/reform-regional-multiplier.json");
const ratioOct = readJson("data/calibration/candidate-2026-10-24/local-national-ratio.json");
const ratioNov = readJson("data/calibration/candidate-2026-11/local-national-ratio.json");
const C1 = Object.fromEntries(Object.entries(c1Doc.tiers).map(([t, v]) => [t, v.multiplier]));
const pre = pre9bStage(run1.doc.predictions);
const { stage } = slateStep(pre, step9b(pre, baseTargets(), C1), reformSlateFractions(rostersAt(ROSTER_COMMIT)));
const ids = localRows(readJson(POSTAUDIT_PATH), "prereg").map((r) => r.ballot_paper_id);
const types = Object.fromEntries(ids.map((id) => [id, councilType(id, pre)]));
const nameCache = new Map();
const nameMatched = (slug) => { if (!nameCache.has(slug)) nameCache.set(slug, ge2024ForArea(history, slug)?.shares || null); return nameCache.get(slug); };
const lsoa = londonLsoaBaseline(history);
const s3 = runArm(stage, {
  poll: ratioOct.polls_to_cutoff.shares,
  ge24National: ratioOct.snapshot.ge2024_national,
  nationalRatio: ratioNov.ratio,
  areaShares: (slug) => (LONDON.has(slug) ? lsoa[slug]?.shares || null : nameMatched(slug)),
}, { mode: "exclude" }).shares;

// ---- check 2: every published figure outside London
const mine = outsideLondon(score(s3, ids, actuals, types));
const { label, ...theirs } = readJson("data/transparency/may-2026-london-free-2026-11.json").runs.candidate_london_free;
if (JSON.stringify(mine) !== JSON.stringify(theirs)) stop(`S3 not reproduced: ${JSON.stringify(mine)} against ${JSON.stringify(theirs)}`);
console.log(`S3 reproduced: ${mine.called} of ${mine.wards} outside London, by type ${JSON.stringify(mine.by_council_type)}, named first ${JSON.stringify(mine.named_first)}`);

// ---- write the wards outside London, pooled to the six lanes
const rows = [];
let leadersMoved = 0;
for (const id of ids.filter((i) => types[i] !== "london").sort()) {
  const full = pooledShares(s3[id]);
  const cells = Object.fromEntries(POOLED.map((p) => [p, Number((full[p] || 0).toFixed(6))]));
  if (topParty(cells) !== topParty(full)) leadersMoved += 1;
  rows.push([id, types[id], ...POOLED.map((p) => cells[p])].join(","));
}
if (leadersMoved) stop(`rounding to six decimals moves ${leadersMoved} leaders`);
const csv = path.join(HERE, "results/january_u1_wards.csv");
writeFileSync(csv, `ballot_paper_id,council_type,${POOLED.map((p) => `u1_${KEY[p]}`).join(",")}\n${rows.join("\n")}\n`);
writeFileSync(path.join(HERE, "results/january_u1_check.json"), JSON.stringify({
  spec: "JANUARY_SPEC.md",
  engine: "scripts/run-bulk-predictions.mjs at 5e85c84, unchanged; inputs as docs/local-engine-full-run-2026-11.md",
  arm: "S3 of docs/local-engine-london-v2-2026-11.md",
  run0_sha256: run0.sha256,
  run1_sha256: run1.sha256,
  hash_note: "The engine writes the time of the run into its output, so these hashes differ from the November run's. The checks below are on the forecasts themselves.",
  history: note.inputs.history,
  run0_against_polling_day_file: repro,
  s3_outside_london: mine,
  equals_published: "data/transparency/may-2026-london-free-2026-11.json, runs.candidate_london_free",
  wards_written: rows.length,
}, null, 1) + "\n");
console.log(`wrote ${rows.length} wards to ${path.relative(process.cwd(), csv)}`);
