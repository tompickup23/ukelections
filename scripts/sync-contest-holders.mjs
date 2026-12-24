#!/usr/bin/env node
// sync-contest-holders.mjs
//
// Gives every committed contest file the previous holder that
// scripts/lib/seat-holders.mjs settles, and the hold or gain that follows from
// it. The nightly rebuild does the same; this is for a change to the holder
// files that should be right on the page as soon as it is merged.
//
//   node scripts/sync-contest-holders.mjs           rewrite the files that differ
//   node scripts/sync-contest-holders.mjs --check   list them, write nothing

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { HAND_HOLDERS_FILE, HOLDER_RECORDS_FILE, pageHolder, seatOutcome, winnerLabel } from "./lib/seat-holders.mjs";

const DIR = "data/contests/local-byelections";
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const files = { records: read(HOLDER_RECORDS_FILE).contests, holders: read(HAND_HOLDERS_FILE).holders };
const check = process.argv.includes("--check");
let differ = 0;
for (const name of readdirSync(DIR).filter((f) => f.endsWith(".json") && !f.startsWith("_"))) {
  const file = path.join(DIR, name);
  const text = readFileSync(file, "utf8");
  const doc = JSON.parse(text);
  const before = [doc.previous_holder?.party ?? null, doc.result?.outcome ?? null];
  doc.previous_holder = pageHolder(doc.contest.ballot_paper_id, files);
  if (doc.result && (doc.contest.seats_contested ?? 1) === 1) {
    doc.result.outcome = seatOutcome(doc.result.winner_party, winnerLabel(doc), doc.previous_holder);
  }
  const next = `${JSON.stringify(doc, null, 2)}${text.endsWith("\n") ? "\n" : ""}`;
  if (next === text) continue;
  differ += 1;
  console.log(`${doc.contest.ballot_paper_id}: ${before.join(", ")} to ${doc.previous_holder.party ?? doc.previous_holder.seats?.join(" and ") ?? null}, ${doc.result?.outcome ?? null}`);
  if (!check) writeFileSync(file, next);
}
console.log(`${differ} contest files ${check ? "differ" : "changed"}.`);
if (check && differ) process.exitCode = 1;
