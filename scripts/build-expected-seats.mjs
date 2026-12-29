#!/usr/bin/env node
/**
 * Writes data/transparency/expected-seats.json: each party's chance of winning
 * every council by-election the method covers. The method and its reasons are at
 * the top of scripts/lib/expected-seats.mjs. Results are not in the file; the
 * pages join it to the tally.
 *
 *   node scripts/build-expected-seats.mjs            add contests not yet in the file
 *   node scripts/build-expected-seats.mjs --refit    fit again and rewrite every contest
 *
 * The first form is the nightly step. It takes the committed parameters, never
 * changes a contest already there, and writes nothing on a night with no new
 * result. It needs no archive: a new contest's page file holds the ward's
 * previous result. --refit needs data/history/dc-historic-results.json, which
 * is not in git. Refit when the method changes or after a round of May
 * elections, not nightly: expectations already published should not drift.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadHistory, buildPriorIndex, loadPagePriors, corpusPriorFinder } from "./build-local-byelections.mjs";
import { contestRow, fitAll, fitRows } from "./lib/expected-seats.mjs";
import { buildSwingCorpus } from "./lib/local-byelection-model.mjs";
import { AFTER, loadPolls, makeAverage } from "./lib/polls-against-byelections.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const FILE = "data/transparency/expected-seats.json";
const read = (file) => JSON.parse(readFileSync(path.join(ROOT, file), "utf8"));

/** The committed file with tonight's new contests added. Null where there are none. */
export function addNew(doc, rows) {
  const have = new Set(doc.contests.map((c) => c.ballot_paper_id));
  const fresh = rows.filter((r) => !have.has(r.id));
  if (!fresh.length) return null;
  const contests = [...doc.contests, ...fresh.map((r) => contestRow(r, doc.parameters))];
  return { ...doc, contests: contests.sort((a, b) => a.date.localeCompare(b.date) || a.ballot_paper_id.localeCompare(b.ballot_paper_id)) };
}

function main() {
  const refit = process.argv.includes("--refit");
  if (refit && !existsSync(path.join(ROOT, "data/history/dc-historic-results.json"))) {
    throw new Error("--refit needs data/history/dc-historic-results.json. Nothing written.");
  }
  const priors = buildPriorIndex(loadHistory());
  const corpus = buildSwingCorpus(priors.byelectionRows, corpusPriorFinder(priors, loadPagePriors())).filter((c) => c.date > AFTER);
  const rows = fitRows(corpus, read("data/tally/council-byelections.json").contests, makeAverage(loadPolls(read).polls));
  let doc;
  if (refit) {
    const { parameters, contests, calibration } = fitAll(rows);
    doc = {
      generated_by: "scripts/build-expected-seats.mjs",
      method: "Each party's chance of winning, from the ward's previous ordinary result moved by the change in Great Britain polls. Set out in scripts/lib/expected-seats.mjs. A description of past contests, not a forecast.",
      sources: "Results: Democracy Club and councils' own declarations. Polls: Great Britain Westminster polls parsed from Wikipedia's opinion polling tables (CC BY-SA 4.0).",
      fitted_from: rows[0].date,
      fitted_to: rows.at(-1).date,
      fitted_on: rows.length,
      parameters,
      calibration,
      contests,
    };
  } else {
    doc = addNew(read(FILE), rows);
  }
  if (!doc) { console.log("Expected seats: no new contest."); return; }
  const { contests, ...head } = doc;
  const text = `${JSON.stringify(head, null, 1).slice(0, -2)},\n "contests": [\n${contests.map((c) => `  ${JSON.stringify(c)}`).join(",\n")}\n ]\n}\n`;
  writeFileSync(path.join(ROOT, FILE), text);
  console.log(`Expected seats: ${contests.length} contests to ${contests.at(-1).date}; parameters ${doc.parameters.join(", ")}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
