#!/usr/bin/env node
// Second pass over data/identity/wards-2027.json: ward cycle, seats up on
// 6 May 2027 checked against the Electoral Changes Orders and LEAP, and the
// source (or the reason for a blank) of every ward's figure.
// See scripts/lib/wards-2027-seats.mjs for the rules.
//
// Run after scripts/build-wards-2027.mjs, which writes the first figures:
//   node scripts/wards-2027-fetch-retirement-orders.mjs   (once; legislation.gov.uk)
//   node scripts/wards-2027-fetch-leap2023.mjs            (once; LEAP)
//   node scripts/wards-2027-seats-up.mjs [--check] [--history=<path>]
// It also brings both files into line with councils-2027.json and applies
// wards-2027-corrections.json (scripts/lib/wards-2027-corrections.mjs), so run
// it whenever either changes. It writes wards-2027.json and the baselines.
//
// Inputs: data/identity/wards-2027.json, wards-2027-baselines.json,
//   councils-2027.json, councils-2027-cycle-evidence.json,
//   wards-2027-retirement-orders-2023.json, wards-2027-leap-2023.json, and
//   the Democracy Club results history: --history if given, else .cache/wards-2027/dc-historic-results-2027.json
//   if present (the 2027-scope export the build uses), else
//   data/history/dc-historic-results.json (gitignored; on vps-main and Tom's Mac).
// The pass is idempotent: running it on its own output changes nothing.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveSeatsUp, seatsSummary, index2023 } from "./lib/wards-2027-seats.mjs";
import { applyCorrections, CORRECTIONS_FILE } from "./lib/wards-2027-corrections.mjs";
import { buildSummary, compactJson } from "./build-wards-2027.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const id = (n) => join(ROOT, "data/identity", n);
const read = (p) => JSON.parse(readFileSync(p, "utf8"));

const OUT = id("wards-2027.json");
const wardsJson = read(OUT);
const BASE_OUT = id("wards-2027-baselines.json");
const baseJson = read(BASE_OUT);
const corrections = read(join(ROOT, CORRECTIONS_FILE));
const councils27 = read(id("councils-2027.json"));
const evidence = read(id("councils-2027-cycle-evidence.json"));
const orders = read(id("wards-2027-retirement-orders-2023.json"));
const leap = read(id("wards-2027-leap-2023.json"));
const histArg = process.argv.find((a) => a.startsWith("--history="))?.slice("--history=".length);
const histPath = [histArg && resolve(histArg), join(ROOT, ".cache/wards-2027/dc-historic-results-2027.json"), join(ROOT, "data/history/dc-historic-results.json")].filter(Boolean).find(existsSync);
if (!histPath) {
  console.error("No Democracy Club results history found (.cache/wards-2027/dc-historic-results-2027.json or data/history/dc-historic-results.json).");
  process.exit(2);
}
const results2023 = index2023(read(histPath).results);

// Calendar moves and hand-sourced corrections first, so the seats rules see
// each council's current block, cycle and total.
const fixes = applyCorrections({ wardsJson, baseJson, councils27, corrections });
const baseRows = baseJson.wards;
const log = resolveSeatsUp({ wardsJson, councils27, evidence, leap, orders, results2023 });

const kept = wardsJson.summary.reconciliation.rivals;
wardsJson.summary = { ...buildSummary(wardsJson.councils, wardsJson.wards, baseRows, councils27), seats_up: seatsSummary(wardsJson) };
wardsJson.summary.reconciliation.rivals = kept;
wardsJson.field_notes.seats_up_basis = [
  "elected_2023_same_ward: winners at the 2023 ordinary poll in the same ward (Democracy Club), whose four-year terms end in 2027.",
  "elected_2023_less_casual_vacancy: as elected_2023_same_ward, less the seat(s) LEAP marks as filling a casual vacancy at that poll, which run only to the end of the predecessor's term (Local Government Act 1972, s.90).",
  "elected_2023_unopposed: seats LEAP records as filled unopposed on 4 May 2023; Democracy Club's results hold only contested ballots.",
  "elected_2023_leap_only: a contested 2023 poll that LEAP holds and Democracy Club does not.",
  "elected_2019_same_ward_code: all-out council, winners in the same ONS ward code in 2019, kept only where the council's wards sum to its sourced total.",
  "order_schedule_all_out: councillors per ward in the 2027 order, all-out council.",
  "order_retirement_2027: the order that drew the current wards says how many of each ward's councillors retire in 2027 (orders made 2023 to 2026, and for nine councils polled whole in 2023 the 2022 or 2023 order in wards-2027-retirement-orders-2023.json).",
  "blank_total_mismatch / blank_2019_unreconciled: a figure was found but did not reconcile, so it is withheld.",
  "hand_sourced: read by hand from a council page, an Electoral Changes Order or LEAP, quoted in wards-2027-corrections.json.",
  "null: not established; seats_up_null_reason and seats_up_null_note say why.",
].join(" ");
wardsJson.field_notes.cycle = "The council's election cycle (all_out, thirds, halves), from councils-2027.json or, for councils with none stored there, councils-2027-cycle-evidence.json. Council rows carry cycle_code and cycle_source.";
wardsJson.field_notes.seats_up_source = "Where the ward's figure came from: dc2027 (Democracy Club ballot id, with LEAP's 2023 record as corroboration where read), leap2023, leap2019, order (title, URL, quote) or hand (read by hand, with the quote). Null when seats_up is null.";
wardsJson.sources.leap2023 = { key: "leap2023", label: `${leap.source.label} (${leap.source.licence})`, url: leap.source.index_url };
wardsJson.sources.orders2023 = { key: "orders2023", label: "Electoral Changes Orders for nine councils polled whole in 2023, legislation.gov.uk, retrieved 13 December 2026", url: "https://www.legislation.gov.uk/uksi" };

wardsJson.sources.hand = baseJson.sources.hand = { key: "hand", label: `Council pages and declarations read by hand, 26 December 2026, each quoted in ${CORRECTIONS_FILE}`, url: null };
baseJson.summary = wardsJson.summary.baselines;

const text = compactJson(wardsJson, ["councils", "wards"]);
const baseText = compactJson(baseJson, ["wards"]);
if (process.argv.includes("--check")) {
  const same = readFileSync(OUT, "utf8") === text && readFileSync(BASE_OUT, "utf8") === baseText;
  console.log(same ? "wards-2027.json and wards-2027-baselines.json are up to date" : "wards-2027.json or wards-2027-baselines.json differs from a fresh pass");
  process.exit(same ? 0 : 1);
}
writeFileSync(OUT, text);
writeFileSync(BASE_OUT, baseText);

console.log(`history: ${histPath.replace(ROOT + "/", "")}`);
console.log("corrections:", JSON.stringify(fixes));
console.log(`changed ${log.changed.length} wards; DC/LEAP seat disagreements ${log.disagreements.length}`);
const byChange = {};
for (const x of log.changed) { const k = `${x.from.basis} -> ${x.to.basis}`; byChange[k] = (byChange[k] || 0) + 1; }
console.log(JSON.stringify(byChange, null, 1));
if (log.disagreements.length) console.log("disagreements:", JSON.stringify(log.disagreements));
console.log(JSON.stringify(wardsJson.summary.seats_up.verified, null, 1));
console.log(JSON.stringify(wardsJson.summary.seats_up.unverified, null, 1));
