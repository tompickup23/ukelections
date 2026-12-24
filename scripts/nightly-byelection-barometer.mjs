#!/usr/bin/env node
// nightly-byelection-barometer.mjs
//
// The nightly rebuild of the by-election barometer, called as a soft step by
// scripts/publish-polling-update.mjs. scripts/build-byelection-barometer.mjs
// does the work; this file runs it and then decides whether to keep the result.
//
// The barometer needs every ward's previous result, which is in the archive
// (data/history/dc-historic-results.json, not in git). The committed file holds
// monthly medians, not contests, so nothing can be added to it without the
// archive. A missing or older archive therefore leaves the committed files
// alone and exits 1.
//
//   * No month may lose contests, no party may lose its line and the latest
//     contest may not move back.
//   * When only the date of the run differs, the committed bytes stay, so a
//     quiet night changes nothing.
//
//   node scripts/nightly-byelection-barometer.mjs

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const BAROMETER_FILE = "data/transparency/byelection-barometer.json";
/** Everything the builder may write. A file it does not write yet is ignored. */
const OUTPUTS = [BAROMETER_FILE, "data/transparency/polls-against-byelections.json"];

/** Every reason a rebuilt barometer may not replace the committed one. */
export function barometerProblems(was, now) {
  const problems = [];
  if ((now.latest_contest_date ?? "") < was.latest_contest_date) problems.push(`the latest contest would move back from ${was.latest_contest_date} to ${now.latest_contest_date}`);
  const months = new Map(now.months.map((m) => [m.month, m]));
  for (const m of was.months) {
    const contests = months.get(m.month)?.contests ?? 0;
    if (contests < m.contests) problems.push(`${m.month} would fall from ${m.contests} to ${contests} contests`);
  }
  for (const p of was.parties_shown) if (!now.parties_shown.includes(p)) problems.push(`${p} would lose its line`);
  return problems;
}

const withoutDate = (text) => JSON.stringify({ ...JSON.parse(text), generated_at: null });

/** Run `build`, then keep its files or put the committed ones back. Returns the problems found. */
export function refreshBarometer({ root, build }) {
  const files = OUTPUTS.map((f) => path.join(root, f));
  const before = files.map((f) => (existsSync(f) ? readFileSync(f, "utf8") : null));
  const restore = (i) => (before[i] === null ? rmSync(files[i], { force: true }) : writeFileSync(files[i], before[i]));
  let problems;
  try {
    build();
    problems = barometerProblems(JSON.parse(before[0]), JSON.parse(readFileSync(files[0], "utf8")));
    if (!problems.length) {
      files.forEach((f, i) => {
        if (before[i] !== null && withoutDate(readFileSync(f, "utf8")) === withoutDate(before[i])) restore(i);
      });
    }
  } catch (error) {
    problems = [error.message];
  }
  if (problems.length) files.forEach((_, i) => restore(i));
  return problems;
}

function main() {
  const read = () => JSON.parse(readFileSync(path.join(ROOT, BAROMETER_FILE), "utf8"));
  const was = read();
  const problems = refreshBarometer({
    root: ROOT,
    build: () => {
      const run = spawnSync("node", ["scripts/build-byelection-barometer.mjs"], { cwd: ROOT, stdio: "inherit" });
      if (run.status !== 0) throw new Error(`the builder failed (exit ${run.status ?? "unknown"})`);
    },
  });
  if (problems.length) {
    console.error("Barometer not updated; the committed files stay:");
    for (const p of problems) console.error(`  ${p}`);
    process.exitCode = 1;
    return;
  }
  const now = read();
  console.log(`Barometer: ${now.contests_in_window} contests to ${now.latest_contest_date} (committed: ${was.contests_in_window} to ${was.latest_contest_date}).`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
