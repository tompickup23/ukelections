#!/usr/bin/env node
// nightly-byelection-tally.mjs
//
// The nightly rebuild of data/tally/, called as a soft step by
// scripts/publish-polling-update.mjs after the contest refresh. It counts
// nothing itself: scripts/build-byelection-tally.mjs does. This file decides
// what a run with nobody watching is allowed to change.
//
//   * It never reads the archive (data/history/dc-historic-results.json). That
//     file is not in git, so on any machine it may be missing or old. Rows that
//     came from it are carried over from the committed file. New results come
//     from the tracked results file and the contest files.
//   * Keep last good. A committed contest stays as it is when tonight's inputs
//     no longer hold it, no longer give its winner, or give it on weaker
//     evidence.
//   * The end date moves to the latest polling day with every winner in, read
//     from the record and never from the clock. It never moves back.
//   * The committed files stay, and the run exits 1, when any period would have
//     fewer contests or seats, a complete period would stop being complete, or
//     a winner would change without a hand-verified source.
//
//   node scripts/nightly-byelection-tally.mjs

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CONTESTS_FILE, PERIODS_FILE, buildTally, loadInputs } from "./build-byelection-tally.mjs";
import { LIVE_EVENT_DATE, parseBallotId, scopeExclusion, tallyPeriod } from "./lib/byelection-tally.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Best evidence first: the order in data/tally/README.md. */
const EVIDENCE = ["hand_verified_declaration", "hand_verified_two_sources", "corrected_against_declaration", "auto_ingested_dc"];
const strength = (row) => (EVIDENCE.includes(row.provenance) ? EVIDENCE.length - EVIDENCE.indexOf(row.provenance) : 0);
const HAND_VERIFIED = new Set(EVIDENCE.slice(0, 2));
const winnerKey = (row) => row.winners.map((w) => `${w.party}|${w.label}`).sort().join("; ");
const byId = (rows) => new Map(rows.map((r) => [r.ballot_paper_id, r]));

/** The last polling day on which any input names a winner. */
function lastDayWithAWinner({ register, sidecar, winnerOnly, contestFiles }) {
  const elected = (candidates) => (candidates || []).some((c) => c.elected === true);
  const ids = [
    ...[...sidecar, ...winnerOnly].filter((r) => elected(r.candidates)).map((r) => r.ballot_paper_id),
    ...contestFiles.filter((d) => d.status !== "cancelled" && elected(d.field?.candidates)).map((d) => d.contest.ballot_paper_id),
  ];
  return ids.filter((id) => !scopeExclusion(id, register[id]?.territory)).map((id) => parseBallotId(id).date).filter((d) => d > LIVE_EVENT_DATE).sort().at(-1) ?? "";
}

/** buildTally(), with every committed contest that tonight's inputs would weaken left as it was. */
function buildKeeping(inputs, asAt) {
  const built = byId(buildTally(inputs, asAt).contestsDoc.contests);
  const kept = inputs.committed.contests.filter((was) => {
    const now = built.get(was.ballot_paper_id);
    return was.date <= asAt && (!now || (was.winners.length > 0 && !now.winners.length) || strength(now) < strength(was));
  });
  const basis = new Map(kept.map((c) => [c.ballot_paper_id, c.basis]));
  const others = (rows, id) => rows.filter((r) => !basis.has(id(r)));
  // The builder carries over committed rows whose basis is the archive. Asking
  // it to carry these the same way leaves every total and period to it.
  const docs = buildTally({
    ...inputs,
    sidecar: others(inputs.sidecar, (r) => r.ballot_paper_id),
    winnerOnly: others(inputs.winnerOnly, (r) => r.ballot_paper_id),
    contestFiles: others(inputs.contestFiles, (d) => d.contest.ballot_paper_id),
    committed: {
      ...inputs.committed,
      contests: inputs.committed.contests.map((c) => (basis.has(c.ballot_paper_id) ? { ...c, basis: "archive" } : c)),
    },
  }, asAt);
  for (const c of docs.contestsDoc.contests) if (basis.has(c.ballot_paper_id)) c.basis = basis.get(c.ballot_paper_id);
  return { ...docs, kept: [...basis.keys()] };
}

/**
 * Every reason tonight's record may not replace the committed one. `early` is
 * the contests to 4 July 2024. Nothing here writes them, so both sides count the
 * same rows; if that file is damaged or cut short its periods stop being
 * complete, and that is a reason too.
 */
export function tallyProblems(was, now, early = []) {
  const problems = [];
  const both = (doc) => [...early, ...doc.contestsDoc.contests];
  const [before, after] = [both(was), both(now)];
  const periods = new Map(now.periodsDoc.periods.map((p) => [p.id, p]));
  if (now.contestsDoc.as_at < was.contestsDoc.as_at) problems.push(`the end date would move back from ${was.contestsDoc.as_at} to ${now.contestsDoc.as_at}`);
  for (const p of was.periodsDoc.periods) {
    const next = periods.get(p.id);
    if (!next) { problems.push(`${p.id} would disappear`); continue; }
    if (p.complete && !next.complete) problems.push(`${p.id} would stop being complete: ${next.incomplete_because.join(" ")}`);
    const a = tallyPeriod(before, p, was.contestsDoc.as_at);
    const b = tallyPeriod(after, next, now.contestsDoc.as_at);
    for (const [key, words] of [["contests", "contests"], ["seats", "seats"], ["seats_with_a_winner", "seats with a winner"]]) {
      if (b[key] < a[key]) problems.push(`${p.id} would fall from ${a[key]} to ${b[key]} ${words}`);
    }
  }
  const rows = byId(now.contestsDoc.contests);
  for (const c of was.contestsDoc.contests) {
    const next = rows.get(c.ballot_paper_id);
    if (!next) problems.push(`${c.ballot_paper_id} would disappear`);
    else if (c.winners.length && winnerKey(next) !== winnerKey(c) && !HAND_VERIFIED.has(next.provenance)) {
      problems.push(`${c.ballot_paper_id} would change winner from ${winnerKey(c)} to ${winnerKey(next) || "nobody"} with no hand-verified source`);
    }
  }
  return problems;
}

/** Tonight's record from inputs already read. Nothing here touches a file or the clock. */
export function nightlyTally(input, committedPeriods) {
  const inputs = { ...input, archive: null };
  const { committed } = inputs;
  if (!committed) throw new Error("there is no committed tally to build on");

  // Look as far as the last winner on record, then stop before the first day
  // that is still waiting for one.
  const latest = [committed.as_at, lastDayWithAWinner(inputs)].sort().at(-1);
  const rows = buildKeeping(inputs, latest).contestsDoc.contests.filter((c) => c.date > committed.as_at);
  const waiting = rows.filter((c) => c.winners.length !== c.seats);
  const stop = waiting[0]?.date ?? "9999-12-31";
  const asAt = rows.filter((c) => c.date < stop).at(-1)?.date ?? committed.as_at;

  const { contestsDoc, periodsDoc, kept } = buildKeeping(inputs, asAt);
  return {
    contestsDoc, periodsDoc, kept,
    waiting: waiting.map((c) => c.ballot_paper_id),
    problems: tallyProblems({ contestsDoc: committed, periodsDoc: committedPeriods }, { contestsDoc, periodsDoc }, inputs.early?.contests),
  };
}

function main() {
  const periodsPath = path.join(ROOT, PERIODS_FILE);
  const inputs = loadInputs();
  const night = nightlyTally(inputs, JSON.parse(readFileSync(periodsPath, "utf8")));
  if (night.kept.length) console.log(`Kept as committed, on better evidence than tonight's inputs: ${night.kept.join(", ")}.`);
  if (night.waiting.length) console.log(`The end date stops before the first contest with no winner yet: ${night.waiting.join(", ")}.`);
  if (night.problems.length) {
    console.error("Tally not updated; the committed files stay:");
    for (const p of night.problems) console.error(`  ${p}`);
    process.exitCode = 1;
    return;
  }
  const { totals, as_at: asAt } = night.contestsDoc;
  const was = inputs.committed;
  writeFileSync(path.join(ROOT, CONTESTS_FILE), `${JSON.stringify(night.contestsDoc, null, 1)}\n`);
  writeFileSync(periodsPath, `${JSON.stringify(night.periodsDoc, null, 2)}\n`);
  console.log(`Tally: ${totals.contests} contests and ${totals.seats} seats to ${asAt} (committed: ${was.totals.contests} and ${was.totals.seats} to ${was.as_at}).`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
