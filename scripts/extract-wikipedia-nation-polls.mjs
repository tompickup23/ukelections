#!/usr/bin/env node
/**
 * extract-wikipedia-nation-polls.mjs: read the Scotland or Wales Westminster
 * voting intention table out of a saved Wikipedia page (rendered HTML, as
 * served at https://en.wikipedia.org/wiki/<page>; robots.txt allows /wiki/
 * and disallows /w/, so the raw-wikitext route the GB extractor uses is not
 * taken here), keeping every poll row with its pollster, client, fieldwork
 * dates, sample and party shares as printed.
 *
 * Offline and reproducible: the saved page carries its revision id
 * ("wgRevisionId"), which goes into the output so a reader can open
 * https://en.wikipedia.org/w/index.php?oldid=<revid> and see the same table.
 *
 * Usage:
 *   node scripts/extract-wikipedia-nation-polls.mjs --html=<file> --page=<title>
 *     --section=<Scotland|Wales> [--next=<id of the following heading>]
 *     --from=YYYY-MM-DD --to=YYYY-MM-DD [--out=<path>]
 *
 * --from/--to filter on fieldwork END date, inclusive. Event rows ("X is
 * elected leader") and election result rows are skipped and counted.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const MONTHS = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const PARTY = { SNP: "SNP", Con: "Conservative", Lab: "Labour", LD: "Liberal Democrats", Grn: "Green Party", Ref: "Reform UK", Brx: "Brexit Party", BXP: "Brexit Party", UKIP: "UKIP", PC: "Plaid Cymru", Plaid: "Plaid Cymru", ChUK: "Change UK", TIG: "Change UK" };
const pad = (n) => String(n).padStart(2, "0");

function decode(s) {
  return s
    .replace(/<sup[\s\S]*?<\/sup>/g, "")
    .replace(/<style[\s\S]*?<\/style>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;|&#160;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#8211;|&ndash;|\u2013|\u2014/g, "-")
    .replace(/&#91;|&#93;/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Fieldwork end date from cells like "28 Jun - 2 Jul 2024", "17-20 Apr 2023", "27 Mar 2023". */
export function parseFieldwork(cell, yearHint) {
  const t = cell.replace(/\s*-\s*/g, "-");
  // end part is after the last "-" if any
  const parts = t.split("-");
  const end = parts[parts.length - 1].trim();
  const m = end.match(/^(\d{1,2}) ([A-Z][a-z]{2})[a-z]*(?: (\d{4}))?$/);
  if (!m) return null;
  const year = Number(m[3] || yearHint);
  if (!year || !MONTHS[m[2]]) return null;
  const endIso = `${year}-${pad(MONTHS[m[2]])}-${pad(Number(m[1]))}`;
  let startIso = null;
  if (parts.length > 1) {
    const s = parts[0].trim();
    const sm = s.match(/^(\d{1,2})(?: ([A-Z][a-z]{2})[a-z]*)?(?: (\d{4}))?$/);
    if (sm) {
      const mon = sm[2] ? MONTHS[sm[2]] : MONTHS[m[2]];
      let sy = Number(sm[3] || year);
      if (!sm[3] && mon > MONTHS[m[2]]) sy = year - 1;
      startIso = `${sy}-${pad(mon)}-${pad(Number(sm[1]))}`;
    }
  } else startIso = endIso;
  return { start: startIso, end: endIso };
}

function pct(c) {
  const m = c.match(/^(\d+(?:\.\d+)?)%?$/);
  return m ? Number(m[1]) / 100 : null;
}

export function extractNationPolls(html, { section, next }) {
  const i = html.indexOf(`id="${section}"`);
  if (i < 0) throw new Error(`section ${section} not found`);
  let j = next ? html.indexOf(`id="${next}"`, i) : -1;
  if (j < 0) j = html.length;
  const seg = html.slice(i, j);
  const tables = seg.split(/<table/).slice(1);
  const polls = [];
  const counts = { tables_read: 0, rows_seen: 0, event_rows: 0, result_rows: 0, unparsed: [] };
  for (const tbl of tables) {
    const body = tbl.slice(0, tbl.indexOf("</table>"));
    const rows = [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => m[1]);
    if (!rows.length) continue;
    const header = [...rows[0].matchAll(/<th([^>]*)>([\s\S]*?)<\/th>/g)].map((m) => decode(m[2]));
    if (!header.some((h) => /Pollster/i.test(h))) continue;
    counts.tables_read += 1;
    const sampleIdx = header.findIndex((h) => /Sample/i.test(h));
    const pollsterIdx = header.findIndex((h) => /Pollster/i.test(h));
    const clientIdx = header.findIndex((h) => /^Client/i.test(h));
    const partyCols = [];
    for (let k = sampleIdx + 1; k < header.length; k++) {
      const key = PARTY[header[k]];
      if (key) partyCols.push([k, key]);
      else if (/Others?/i.test(header[k])) partyCols.push([k, "Other"]);
    }
    let yearHint = null;
    for (const r of rows.slice(1)) {
      const cellsRaw = [...r.matchAll(/<t[hd]([^>]*)>([\s\S]*?)<\/t[hd]>/g)];
      const cells = cellsRaw.map((m) => decode(m[2]));
      if (cells.length < 3) continue;
      counts.rows_seen += 1;
      const yr = cells[0].match(/(\d{4})/);
      if (yr) yearHint = Number(yr[1]);
      if (/general election|election$/i.test(cells[1]) || /general election/i.test(cells.join(" ")) && cells.length < header.length) {
        counts.result_rows += 1;
        continue;
      }
      if (cells.length < header.length - 1) {
        counts.event_rows += 1;
        continue;
      }
      const fw = parseFieldwork(cells[0], yearHint);
      if (!fw) { counts.unparsed.push(cells[0]); continue; }
      const shares = {};
      for (const [k, key] of partyCols) {
        const v = pct(cells[k] || "");
        if (v != null) shares[key] = v;
      }
      // The 2019 page writes "Pollster/Client" in one column; the 2024 page has two.
      let pollster = cells[pollsterIdx].replace(/\s*Archived .*? at the Wayback Machine\s*/g, "").trim();
      let client = clientIdx >= 0 ? cells[clientIdx] : null;
      if (clientIdx < 0 && pollster.includes("/")) {
        const k = pollster.indexOf("/");
        client = pollster.slice(k + 1).trim();
        pollster = pollster.slice(0, k).trim();
      }
      polls.push({
        fieldwork_cell: cells[0].replace(/\s*-\s*/g, " to "),
        fieldwork_start: fw.start,
        fieldwork_end: fw.end,
        pollster,
        client: client || null,
        sample: Number(String(cells[sampleIdx] || "").replace(/,/g, "")) || null,
        shares,
      });
    }
  }
  return { polls, counts };
}

function main() {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split(/=(.*)/s).slice(0, 2)));
  const html = readFileSync(args.html, "utf8");
  const revid = Number((html.match(/"wgRevisionId":(\d+)/) || [])[1]) || null;
  const { polls, counts } = extractNationPolls(html, { section: args.section, next: args.next });
  const kept = polls.filter((p) => (!args.from || p.fieldwork_end >= args.from) && (!args.to || p.fieldwork_end <= args.to));
  const out = {
    source: {
      publisher: "Wikipedia",
      page: args.page,
      section: args.section,
      revision_id: revid,
      url: `https://en.wikipedia.org/w/index.php?title=${encodeURIComponent(args.page.replace(/ /g, "_"))}&oldid=${revid}`,
      licence: "CC BY-SA 4.0; each row names the pollster, whose published tables are the primary source",
      read_from: "rendered /wiki/ page saved to disk; robots.txt disallows /w/ for general crawlers",
    },
    window: { fieldwork_end_from: args.from || null, fieldwork_end_to: args.to || null },
    extracted_by: "scripts/extract-wikipedia-nation-polls.mjs",
    counts: { ...counts, polls_in_section: polls.length, kept: kept.length },
    polls: kept,
  };
  const json = JSON.stringify(out, null, 2) + "\n";
  if (args.out) writeFileSync(args.out, json);
  else process.stdout.write(json);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
