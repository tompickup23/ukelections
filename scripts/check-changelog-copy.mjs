#!/usr/bin/env node
// check-changelog-copy.mjs
//
// The pull request gate for the public changelog: this pull request must carry
// its own reader copy, so a gap is caught before merge. Run by site-checks.yml
// on a checkout of the pull request's merge commit (fetch-depth 2), with
// PR_NUMBER, PR_HEAD_REF and PR_AUTHOR in the environment.

import { execFileSync } from "node:child_process";
import { COPY_DIR, branchSlug, copyProblem, isDependencyBot, loadCopy } from "./build-changelog.mjs";

/** The messages that fail the check; an empty list passes it. */
export function checkCopy({ number, headRef, author, added, byNumber, byBranch, errors = [] }) {
  const failures = [...errors];
  for (const [name, c] of [...Object.entries(byNumber), ...Object.entries(byBranch)]) {
    const problem = copyProblem(c);
    if (problem) failures.push(`changelog copy "${name}" ${problem}`);
  }
  if (isDependencyBot(author) || byNumber[String(number)]) return failures;

  const slug = branchSlug(headRef);
  const file = `${COPY_DIR}/${slug}.json`;
  if (added.includes(file) && !/^\d+$/.test(slug)) return failures;

  const target = byBranch[slug] ? `${COPY_DIR}/${number}.json (${file} already belongs to an earlier pull request from this branch name)` : file;
  failures.push(
    [
      `Pull request #${number} has no changelog copy. Add the file ${target} containing either`,
      `  { "category": "pages", "summary": "One or two plain sentences saying what a reader now sees." }`,
      `  (category is one of data, results, model, pages, corrections; no dashes used as punctuation)`,
      `or, if readers see no change,`,
      `  { "omit": true, "reason": "why" }`,
    ].join("\n"),
  );
  return failures;
}

function main() {
  const { PR_NUMBER, PR_HEAD_REF, PR_AUTHOR } = process.env;
  if (!PR_NUMBER || !PR_HEAD_REF) throw new Error("PR_NUMBER and PR_HEAD_REF must be set");
  // HEAD is GitHub's merge of the pull request into its base, so HEAD^1 is the base.
  const added = execFileSync("git", ["diff", "--name-only", "--no-renames", "--diff-filter=A", "HEAD^1", "HEAD"], { encoding: "utf8" })
    .split("\n")
    .filter(Boolean);
  const failures = checkCopy({ number: PR_NUMBER, headRef: PR_HEAD_REF, author: PR_AUTHOR, added, ...loadCopy() });
  if (failures.length) {
    for (const f of failures) console.error(f);
    process.exit(1);
  }
  console.log(`changelog copy for #${PR_NUMBER} is in order`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
