#!/usr/bin/env node
// import-tally-snapshots.mjs
//
// Cuts the dated downloads behind the by-election tally for 1 January 2016 to
// 4 July 2024 down to what the count needs, and records what was downloaded.
// Run once, by hand, on the folder the files were saved to. It makes no
// request: Democracy Club asks automated clients to stay out, so its file was
// taken once, deliberately, and is never fetched on a schedule.
//
//   node scripts/import-tally-snapshots.mjs --raw=<folder>
//
//   <folder>/dc/by.csv, by.time       Democracy Club, all by-elections
//   <folder>/leap/by/<day>.html       Local Elections Archive Project, one page a polling day
//   <folder>/leap/c<year>.html        its yearly indexes
//   <folder>/leap/fetched.log         "<day> <time>" for each page
//   <folder>/ec/by.csv, by.time       Elections Centre, 1983 to March 2020
//
// Writes data/tally/2016-2024/: sources.json, democracy-club.json and leap.json.
// No candidate is named in any of them. The Elections Centre file is only
// recorded here; scripts/build-tally-2016-2024.mjs --elections-centre=<csv>
// cuts it to counts and contest keys, because no licence for it was found and
// its rows are not republished.

import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data/tally/2016-2024");
const FROM = "2016-01-01";
const TO = "2024-07-04";

/** Rows of a CSV with quoted fields. */
export function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { field += '"'; i += 1; } else if (ch === '"') quoted = false; else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; } else if (ch === "\n") { row.push(field.replace(/\r$/, "")); rows.push(row); row = []; field = ""; } else field += ch;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  return body.filter((r) => r.length === head.length).map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), r[i]])));
}

const ENTITIES = { amp: "&", mdash: "\u2014", ndash: "\u2013", nbsp: " ", rsquo: "\u2019", lsquo: "\u2018", quot: '"', apos: "'", lt: "<", gt: ">" };
const LATIN = { grave: "\u0300", acute: "\u0301", circ: "\u0302", uml: "\u0308" };
const text = (html) => html.replace(/<[^>]*>/g, " ")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&([A-Za-z])(grave|acute|circ|uml);/g, (_, l, a) => (l + LATIN[a]).normalize("NFC"))
  .replace(/&([a-z]+);/g, (whole, n) => ENTITIES[n] ?? whole)
  .replace(/\s+/g, " ").trim();

/** One contest for each heading on an archive project polling day page. */
export function parseLeapDay(html, date) {
  const out = [];
  for (const m of html.matchAll(/<h4><a href="\/leap\/ward\/(\d+)\/">([\s\S]*?)<\/a><\/h4>([\s\S]*?)(?=<h4>|$)/g)) {
    // A Welsh council is printed in both languages, the Welsh name first and in italics.
    const heading = text(m[2].replace(/<em>[\s\S]*?<\/em>/g, ""));
    const seats = Number(/\((\d+) (?:seats|vacancies)\)/.exec(heading)?.[1] ?? 1);
    const [council, ...rest] = heading.replace(/\s*\((?:\d+ (?:seats|vacancies)|Quota[^)]*)\)/g, "").split(" \u2014 ");
    const results = m[3].split(/<h5>/)[0];
    const candidates = [...results.matchAll(/class="cand(elected)?">[\s\S]*?<\/th>\s*<td class="party[a-z]*">([\s\S]*?)<\/td>(?:\s*<td class="votes[a-z]*">([\s\S]*?)<\/td>)?/g)]
      .map((c) => ({ party: text(c[2]), votes: /^\d+$/.test(text(c[3] ?? "").replace(/,/g, "")) ? Number(text(c[3]).replace(/,/g, "")) : null, marked: Boolean(c[1]) }));
    const stv = candidates.some((c) => c.marked);
    out.push({
      date, archive_ward: Number(m[1]), council, ward: rest.join(" \u2014 "), seats,
      // Candidates are printed in the order they finished; a transferable vote contest marks the winner instead.
      candidates: candidates.map(({ marked, ...c }, i) => ({ ...c, elected: stv ? marked : i < seats })),
    });
  }
  return out;
}

/** Contests named in one yearly index, as "date|council|ward". */
export function parseLeapIndex(html) {
  const out = [];
  const list = html.split('id="by"')[1] ?? "";
  for (const m of list.matchAll(/\/leap\/by\/(\d{4}-\d\d-\d\d)\/">[\s\S]*?<\/b>:([\s\S]*?)<\/li>/g)) {
    for (const w of m[2].matchAll(/<em>([\s\S]*?)<\/em>/g)) out.push({ date: m[1], ward: text(w[1]) });
  }
  return out;
}

const file = (raw, name, url, accessed_at, publisher, title) => {
  const bytes = readFileSync(path.join(raw, name));
  return { publisher, title, url, accessed_at, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
};

function main() {
  const raw = path.resolve(process.argv.find((a) => a.startsWith("--raw="))?.slice(6) || "");
  const read = (f, enc = "utf8") => readFileSync(path.join(raw, f), enc);
  const files = [];

  // Democracy Club ----------------------------------------------------------
  files.push(file(raw, "dc/by.csv", "https://candidates.democracyclub.org.uk/data/export_csv/?by_election=True&extra_fields=elected&extra_fields=votes_cast&extra_fields=by_election_reason&extra_fields=organisation_name&extra_fields=turnout_percentage&extra_fields=results_source&extra_fields=tied_vote_winner&extra_fields=party_description_text&format=csv",
    read("dc/by.time").trim(), "Democracy Club", "Candidates and results data, all by-elections"));
  const ballots = new Map();
  for (const r of parseCsv(read("dc/by.csv"))) {
    if (!r.ballot_paper_id.startsWith("local.") || r.election_date < FROM || r.election_date > TO) continue;
    if (!ballots.has(r.ballot_paper_id)) {
      ballots.set(r.ballot_paper_id, {
        id: r.ballot_paper_id, council: r.organisation_name.replace(/\s+/g, " "), ward: r.post_label, seats: Number(r.seats_contested) || null,
        cancelled: r.cancelled_poll === "t", source: r.results_source.trim() || null, candidates: [],
      });
    }
    ballots.get(r.ballot_paper_id).candidates.push({
      party: r.party_name, register: r.party_id, votes: r.votes_cast === "" ? null : Number(r.votes_cast), elected: r.elected === "t",
    });
  }
  const dc = [...ballots.values()].sort((a, b) => (a.id.slice(-10) + a.id < b.id.slice(-10) + b.id ? -1 : 1));

  // Local Elections Archive Project ----------------------------------------
  const CREDIT = "Local Elections Archive Project";
  const seen = new Map(read("leap/fetched.log").trim().split("\n").map((l) => l.split(" ")));
  const index = [];
  for (const f of readdirSync(path.join(raw, "leap")).filter((x) => /^c\d{4}\.html$/.test(x)).sort()) {
    const year = f.slice(1, 5);
    files.push(file(raw, `leap/${f}`, `https://www.andrewteale.me.uk/leap/councils/${year}/`, statSync(path.join(raw, "leap", f)).mtime.toISOString(), CREDIT, `Council elections of ${year}, with the list of by-elections`));
    index.push(...parseLeapIndex(read(`leap/${f}`)).filter((w) => w.date >= FROM && w.date <= TO));
  }
  const leap = [];
  for (const f of readdirSync(path.join(raw, "leap/by")).filter((x) => x.endsWith(".html")).sort()) {
    const day = f.slice(0, 10);
    files.push(file(raw, `leap/by/${f}`, `https://www.andrewteale.me.uk/leap/by/${day}/`, seen.get(day), CREDIT, `Local by-elections, ${day}`));
    leap.push(...parseLeapDay(read(`leap/by/${f}`), day));
  }

  // Elections Centre --------------------------------------------------------
  files.push(file(raw, "ec/by.csv", "https://www.electionscentre.co.uk/wp-content/uploads/2020/06/Council_Byelections_1983to2020.csv", read("ec/by.time").trim(), "Elections Centre (Rallings and Thrasher)", "Council by-elections 1983 to 2020"));

  const ISSUED = {
    "Democracy Club": "Creative Commons Attribution 4.0 on its data terms page; Attribution ShareAlike on whocanivotefor.co.uk/about. Both need credit.",
    [CREDIT]: "Creative Commons Attribution ShareAlike 3.0 Unported. Compiled by Andrew Teale. leap.json is an adaptation and carries the same licence.",
    "Elections Centre (Rallings and Thrasher)": "No licence found. Used to check counts; its rows are not republished.",
  };
  const write = (name, doc) => writeFileSync(path.join(OUT, name), doc);
  const lines = (about, key, rows, extra = {}) => `${JSON.stringify({ _about: about, ...extra }, null, 1).replace(/\n}$/, "")},\n "${key}": [\n${rows.map((r) => `  ${JSON.stringify(r)}`).join(",\n")}\n ]\n}\n`;
  write("sources.json", lines("Every file read for the tally from 1 January 2016 to 4 July 2024: address, time of access, size and SHA-256. Taken once by hand. Written by scripts/import-tally-snapshots.mjs.", "files", files, { terms: ISSUED }));
  write("democracy-club.json", lines("Council by-elections to 4 July 2024 in Democracy Club's by-elections file, one row a ballot, no candidate named. `register` is the Electoral Commission's party number. Credit: Democracy Club.", "ballots", dc));
  write("leap.json", lines("Council by-elections from 1 January 2016 to 4 July 2024 on the Local Elections Archive Project's polling day pages, no candidate named. Adapted from the Local Elections Archive Project, copyright Andrew Teale, https://www.andrewteale.me.uk/leap/, under Creative Commons Attribution ShareAlike 3.0 Unported, https://creativecommons.org/licenses/by-sa/3.0/. This file carries the same licence.", "contests", leap, { index_wards: index.length }));
  console.log({ democracy_club: dc.length, archive_contests: leap.length, archive_index_wards: index.length, files: files.length });

  // Wards an index names and a day page does not, or the reverse.
  const key = (d, w) => `${d}|${w.toLowerCase().replace(/[^a-z]/g, "")}`;
  const onDays = new Set(leap.map((c) => key(c.date, c.ward)));
  for (const w of index) if (!onDays.has(key(w.date, w.ward))) console.log("index only", w.date, w.ward);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
