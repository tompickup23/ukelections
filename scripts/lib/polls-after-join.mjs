// polls-after-join.mjs
//
// The polls the by-election comparison reads after its join date. The nightly
// polling refresh calls this with the Wikipedia page it has just fetched. It
// uses the same parser as the fixed earlier files, which reads every year's
// table (so a new year's table does not drop the old one) and records each
// poll's sample area, so United Kingdom samples can be left out.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { extractPolls } from "../extract-wikipedia-polls.mjs";
import { AFTER_JOIN_FILE, JOIN_DATE } from "./polls-against-byelections.mjs";

const nextDay = (iso) => new Date(Date.parse(`${iso}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);

/**
 * Write the file, unless the page gave no polls or its latest poll is older
 * than the one already held: then the held file stays and this throws.
 */
export function writePollsAfterJoin({ root, wikitext, page, today, sha256 }) {
  const file = path.join(root, AFTER_JOIN_FILE);
  const from = nextDay(JOIN_DATE);
  const seen = new Set();
  const polls = extractPolls(wikitext, { from, to: today }).filter((p) => {
    const key = JSON.stringify([p.fieldwork_end, p.pollster, p.area, p.shares]);
    return seen.has(key) ? false : seen.add(key);
  });
  const held = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).polls : [];
  const last = polls.at(-1)?.fieldwork_end;
  if (!last) throw new Error("the page gave no polls after the join date");
  if (polls.some((p) => p.area !== "GB" && p.area !== "UK")) throw new Error("the page gave a poll with no sample area");
  if (held.length && last < held.at(-1).fieldwork_end) {
    throw new Error(`the latest poll would move back from ${held.at(-1).fieldwork_end} to ${last}`);
  }
  const doc = {
    source: { page, licence: "CC BY-SA 4.0", wikitext_sha256: sha256 },
    window: { from, to: today },
    extracted_by: "scripts/extract-wikipedia-polls.mjs",
    polls,
  };
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(doc, null, 2) + "\n");
  return polls;
}
