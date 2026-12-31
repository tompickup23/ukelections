#!/usr/bin/env node
/**
 * Checks that every built page gives the same May 2026 ward winner rate.
 *
 *   node scripts/check-accuracy-agreement.mjs [dist]
 *
 * The record is data/transparency/may-2026-like-for-like.json: how many of the
 * scheduled wards the locked forecast and the polling-day forecast named the
 * leading party in. Fails when a page gives a count of those wards with a
 * percentage that is neither of those two, or when a page that should carry
 * the polling-day figure does not. /changelog/ and /releases/ quote earlier
 * figures on purpose, as history, so they are not read.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

export const HEADLINE_PAGES = [
  "index.html",
  "data-quality/index.html",
  "forecast-record/index.html",
  "forecasts/may-2026/index.html",
  "methodology/index.html",
  "past-results/index.html",
];
const HISTORY = /^(changelog|releases)\//;
const n = (value) => value.toLocaleString("en-GB");

export function headlineRecord(likeForLike) {
  const read = ({ wards, correct }) => ({ wards, correct, pct: ((100 * correct) / wards).toFixed(1) });
  return { live: read(likeForLike.live.vote_leader), locked: read(likeForLike.prereg.vote_leader) };
}

export function pageText(html) {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/\s+/g, " ");
}

/** Problems with one page's text; an empty list means it agrees. */
export function headlineProblems(page, text, record) {
  if (HISTORY.test(page)) return [];
  const problems = [];
  const allowed = [record.live, record.locked].map((r) => `${n(r.correct)} ${r.pct}`);
  // "1,665 of 2,945 (56.5%)", with or without the word wards before the rate.
  const claim = new RegExp(`([\\d,]+) of ${n(record.live.wards)}(?: council)?(?: wards)? ?\\( ?([\\d.]+)%`, "g");
  for (const [said, count, pct] of text.matchAll(claim)) {
    if (!allowed.includes(`${count} ${pct}`)) problems.push(`${page}: says "${said})", which is not in the record`);
  }
  if (HEADLINE_PAGES.includes(page) && !text.includes(`${n(record.live.correct)} of ${n(record.live.wards)}`)) {
    problems.push(`${page}: does not state ${n(record.live.correct)} of ${n(record.live.wards)}`);
  }
  if (HEADLINE_PAGES.includes(page) && !text.includes(`${record.live.pct}%`)) {
    problems.push(`${page}: does not state ${record.live.pct}%`);
  }
  return problems;
}

function main(dist) {
  const record = headlineRecord(JSON.parse(readFileSync("data/transparency/may-2026-like-for-like.json", "utf8")));
  const missing = HEADLINE_PAGES.filter((page) => !existsSync(join(dist, page)));
  const problems = missing.map((page) => `${page}: not built`);
  const files = readdirSync(dist, { recursive: true }).filter((name) => name.endsWith(".html"));
  for (const file of files) {
    problems.push(...headlineProblems(relative(".", file), pageText(readFileSync(join(dist, file), "utf8")), record));
  }
  for (const problem of problems) console.error(`! ${problem}`);
  console.log(`${files.length} pages read, ${problems.length} problems.`);
  process.exitCode = problems.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv[2] ?? "dist");
