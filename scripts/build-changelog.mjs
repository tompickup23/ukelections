#!/usr/bin/env node
// build-changelog.mjs
//
// Writes data/transparency/changelog.json, the source of the public changelog
// at /changelog/, from the pull requests merged into main.
//
// The page reads only the committed JSON, so the site never needs git or the
// GitHub API at build time. This script is the one place either is consulted.
//
//   1. `gh pr list --state merged --base main` gives every merged pull request
//      with its exact merge time. That time is the entry's date: an entry can
//      never claim a change before it reached main.
//   2. `git log --merges` on main confirms the merge commits are present. A PR
//      merged by squash or rebase has no merge commit, so it is reported but
//      still included; GitHub's merge time is authoritative either way.
//   3. The reader-language line and category for each PR, or omit: true with a
//      reason, come from one small file per PR in
//      data/transparency/changelog-copy/, so two open PRs never conflict:
//        <head branch, "/" written as "--">.json   (the number is not yet known)
//        <PR number>.json                          (a reused branch name, or later)
//      changelog-copy.json holds the entries written before December 2026.
//      A dependency bot PR with no file is left out without one being written.
//      Developer titles never reach the page.
//
// Nobody has to run this: .github/workflows/changelog.yml runs it after every
// push to main and commits the result. A merged PR with no usable copy does not
// hold back the others: the rest are written and the script then exits 1. A
// published entry is only removed by copy that says omit, and if GitHub's list
// does not contain every published PR nothing is written.
//
// The file carries no generated-at clock time. `updated_at` is the newest merge it
// covers, so rerunning on the same history produces the same bytes.
//
// Usage:
//   node scripts/build-changelog.mjs              write the file
//   node scripts/build-changelog.mjs --check      fail if the file is out of date
//   node scripts/build-changelog.mjs --since=2026-08-01

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const REPO = "tompickup23/ukelections";
const ROOT = process.cwd();
const COPY_PATH = path.join(ROOT, "data/transparency/changelog-copy.json");
const OUT_PATH = path.join(ROOT, "data/transparency/changelog.json");
export const COPY_DIR = "data/transparency/changelog-copy";
export const DEPENDENCY_REASON = "dependency update, no change readers see";
export const CATEGORIES = ["data", "results", "model", "pages", "corrections"];
export const BANNED_DASHES = /[‒–—―]| - |&[mn]dash;|&#821[12];/;

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? true];
  })
);
const SINCE = typeof args.since === "string" ? args.since : "2026-08-01";

/** YYYY-MM-DD of an instant in UK time, the date a UK reader would give it. */
export function londonDate(iso) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

export const branchSlug = (ref) => ref.replaceAll("/", "--");

export const isDependencyBot = (login) => /^(app\/)?dependabot(\[bot\])?$/.test(login ?? "");

/** What is wrong with one copy entry, or null. */
export function copyProblem(c) {
  if (c?.omit) return c.reason ? null : "is omitted without a reason";
  if (!CATEGORIES.includes(c?.category)) return `has unknown category ${c?.category}`;
  if (typeof c.summary !== "string" || !c.summary || BANNED_DASHES.test(c.summary)) return "has an empty summary or a banned dash";
  return null;
}

/** Every copy entry, from the old single file and the one-per-PR directory. */
export function loadCopy(root = ROOT) {
  const byNumber = { ...JSON.parse(readFileSync(path.join(root, "data/transparency/changelog-copy.json"), "utf8")).entries };
  const byBranch = {};
  const errors = [];
  const dir = path.join(root, COPY_DIR);
  for (const file of existsSync(dir) ? readdirSync(dir).sort() : []) {
    if (!file.endsWith(".json")) {
      errors.push(`${COPY_DIR}/${file} is not a .json file, so it is never read`);
      continue;
    }
    const name = file.slice(0, -".json".length);
    let entry;
    try {
      entry = JSON.parse(readFileSync(path.join(dir, file), "utf8"));
    } catch (error) {
      errors.push(`${COPY_DIR}/${file} is not valid JSON: ${error.message}`);
      continue;
    }
    if (!/^\d+$/.test(name)) byBranch[name] = entry;
    else if (byNumber[name]) errors.push(`#${name} has copy in both changelog-copy.json and ${COPY_DIR}/${file}`);
    else byNumber[name] = entry;
  }
  return { byNumber, byBranch, errors };
}

function run(cmd, cmdArgs) {
  return execFileSync(cmd, cmdArgs, { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
}

function mergedPullRequests() {
  const json = run("gh", [
    "pr", "list", "--repo", REPO, "--state", "merged", "--base", "main",
    // No --search: GitHub's search index lags a merge by minutes.
    "--limit", "2000",
    "--json", "number,title,mergedAt,headRefName,author",
  ]);
  return JSON.parse(json).filter((pr) => pr.mergedAt && londonDate(pr.mergedAt) >= SINCE);
}

function mergeCommitPrNumbers() {
  let ref = "origin/main";
  try {
    run("git", ["rev-parse", "--verify", "--quiet", ref]);
  } catch {
    ref = "main";
  }
  const log = run("git", ["log", ref, "--merges", `--since=${SINCE}`, "--format=%s"]);
  const numbers = new Set();
  for (const line of log.split("\n")) {
    const m = line.match(/^Merge pull request #(\d+)/);
    if (m) numbers.add(Number(m[1]));
  }
  return numbers;
}

/**
 * Which PR each branch-named file belongs to. Branch names get reused, so a
 * file goes to the earliest merged PR of that branch that has no numbered copy.
 */
function assignBranchCopy(prs, byNumber, byBranch) {
  const assigned = new Map();
  const claimed = new Set();
  const oldestFirst = [...prs].sort((a, b) => (a.mergedAt < b.mergedAt ? -1 : a.mergedAt > b.mergedAt ? 1 : a.number - b.number));
  for (const pr of oldestFirst) {
    const slug = branchSlug(pr.headRefName ?? "");
    if (byNumber[String(pr.number)] || claimed.has(slug) || !Object.hasOwn(byBranch, slug)) continue;
    assigned.set(pr.number, byBranch[slug]);
    claimed.add(slug);
  }
  return assigned;
}

export function buildEntries(prs, byNumber, byBranch = {}) {
  const missing = [];
  const problems = [];
  const entries = [];
  const omitted = new Set();
  const fromBranch = assignBranchCopy(prs, byNumber, byBranch);
  for (const pr of prs) {
    let c = byNumber[String(pr.number)] ?? fromBranch.get(pr.number);
    if (!c && isDependencyBot(pr.author?.login)) c = { omit: true, reason: DEPENDENCY_REASON };
    if (!c) {
      missing.push(`#${pr.number} ${pr.title}`);
      continue;
    }
    const problem = copyProblem(c);
    if (problem) problems.push(`#${pr.number} ${problem}`);
    if (c.omit) {
      omitted.add(pr.number);
      continue;
    }
    if (problem) continue;
    entries.push({
      date: londonDate(pr.mergedAt),
      merged_at: pr.mergedAt,
      pr: pr.number,
      url: `https://github.com/${REPO}/pull/${pr.number}`,
      category: c.category,
      summary: c.summary,
    });
  }
  entries.sort(newestFirst);
  return { entries, missing, problems, omitted };
}

function newestFirst(a, b) {
  return a.merged_at < b.merged_at ? 1 : a.merged_at > b.merged_at ? -1 : b.pr - a.pr;
}

/**
 * A published entry stays unless its copy now says omit. `unlisted` names
 * published PRs that GitHub's answer does not contain, which means the answer
 * is incomplete and nothing should be written from it.
 */
export function keepPublished(previous, built, prs) {
  const listed = new Set(prs.map((pr) => pr.number));
  const present = new Set(built.entries.map((e) => e.pr));
  const unlisted = previous.filter((e) => !listed.has(e.pr)).map((e) => e.pr);
  const kept = previous.filter((e) => listed.has(e.pr) && !present.has(e.pr) && !built.omitted.has(e.pr));
  return { entries: [...built.entries, ...kept].sort(newestFirst), kept: kept.map((e) => e.pr), unlisted };
}

function main() {
  const { byNumber, byBranch, errors } = loadCopy();
  const prs = mergedPullRequests();
  const merges = mergeCommitPrNumbers();
  const current = existsSync(OUT_PATH) ? readFileSync(OUT_PATH, "utf8") : "";
  const previous = current ? JSON.parse(current).entries : [];

  const built = buildEntries(prs, byNumber, byBranch);
  const { entries, kept, unlisted } = keepPublished(previous, built, prs);
  if (unlisted.length) {
    console.error(`GitHub's list is missing published pull request(s) #${unlisted.join(", #")}; nothing written`);
    process.exit(1);
  }

  const noMergeCommit = prs.filter((pr) => !merges.has(pr.number)).map((pr) => pr.number);
  if (noMergeCommit.length) {
    console.warn(`  note: no merge commit on main for #${noMergeCommit.join(", #")} (squash or rebase merge); GitHub's merge time used`);
  }

  const omitted = built.omitted.size;
  const doc = {
    _about:
      "Public changelog for ukelections.co.uk, one entry per merged pull request on main since " +
      `${SINCE}. Written by scripts/build-changelog.mjs from GitHub's merge records and the reader copy ` +
      "kept with the code. date is the UK date of the merge. Dependency updates, CI and internal tooling are left out.",
    since: SINCE,
    updated_at: entries[0]?.merged_at ?? null,
    omitted_count: omitted,
    entries,
  };
  const text = JSON.stringify(doc, null, 2) + "\n";

  if (args.check) {
    if (current !== text) {
      console.error("changelog.json is out of date; run node scripts/build-changelog.mjs");
      process.exitCode = 1;
    } else console.log(`changelog.json is current: ${entries.length} entries`);
  } else {
    writeFileSync(OUT_PATH, text);
    console.log(`wrote ${path.relative(ROOT, OUT_PATH)}: ${entries.length} entries, ${omitted} chores left out`);
  }

  if (errors.length || built.missing.length || built.problems.length) {
    if (built.missing.length) {
      console.error(`${built.missing.length} merged pull request(s) have no reader copy. Add ${COPY_DIR}/<PR number>.json for each:`);
      for (const m of built.missing) console.error(`  ${m}`);
    }
    for (const p of [...errors, ...built.problems]) console.error(`  ! ${p}`);
    if (kept.length) console.error(`  published entries left as they were: #${kept.join(", #")}`);
    process.exitCode = 1;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main();
