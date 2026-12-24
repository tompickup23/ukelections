#!/usr/bin/env node
// report-tally-holders.mjs
//
// How much of the by-election tally has a defending party, by period, with the
// seats defended, gained and lost, and what kind of source each entry rests on.
// Reads the committed files and writes nothing.
//
//   node scripts/report-tally-holders.mjs            the working tree
//   node scripts/report-tally-holders.mjs --built    rebuild in memory first

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildTally, loadInputs } from "./build-byelection-tally.mjs";
import { contestsInPeriod, seatChanges } from "./lib/byelection-tally.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => JSON.parse(readFileSync(path.join(ROOT, file), "utf8"));
const IDS = ["since-general-election-2024", "since-may-2025", "since-may-2026", "since-makerfield-june-2026"];

let tally = read("data/tally/council-byelections.json");
if (process.argv.includes("--built")) tally = buildTally(loadInputs(), tally.as_at).contestsDoc;
const periods = read("data/tally/periods.json").periods;
const records = read("data/contests/local-byelection-holder-records.json").contests;

for (const id of IDS) {
  const period = periods.find((p) => p.id === id);
  const inside = contestsInPeriod(tally.contests, period, tally.as_at);
  const known = inside.filter((c) => c.defending);
  console.log(`\n${period.label}: defending party on record for ${known.length} of ${inside.length} contests`);
  const tiers = Object.groupBy(known, (c) => c.defending.provenance);
  for (const [tier, list] of Object.entries(tiers)) console.log(`  ${tier}: ${list.length}`);
  console.table(Object.fromEntries(seatChanges(inside).parties.map(({ party, ...r }) => [party, r])));
}

const kinds = {};
for (const r of Object.values(records)) {
  const have = new Set((r.sources || []).map((s) => s.kind));
  const kind = !r.seats ? "not established" : have.has("council_live") ? "live council page" : have.has("council_archived") ? "archived council page" : "published sources only";
  kinds[kind] = (kinds[kind] || 0) + 1;
}
console.log("\nWhat each entry in the holder records rests on");
console.table(kinds);
console.log("Not established:");
for (const [id, r] of Object.entries(records)) if (!r.seats) console.log(`  ${id}: ${r.not_established}`);
console.log("Differs from an earlier record:");
for (const [id, r] of Object.entries(records)) for (const d of r.disagrees_with || []) console.log(`  ${id}: now ${r.seats.map((s) => s.party).join(", ")}; ${d.record} had ${d.party}`);
