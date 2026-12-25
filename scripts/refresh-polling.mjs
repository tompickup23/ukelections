#!/usr/bin/env node
// refresh-polling.mjs — fetch the UK Westminster, Welsh and Scottish polling
// averages from Wikipedia (most defensible single-source aggregator) and
// write a runtime override at data/polling/override.json that
// nationalPolling.js loads at module-init time.
//
// Why Wikipedia: transparent methodology, every poll cited to its primary
// source, updated within hours of publication, public-domain.
//
// Stages:
//   1. Fetch wikitext via the MediaWiki API for each polling page.
//   2. Parse the polling tables into rows: every table under a "=== YYYY ==="
//      heading, or the first wikitable on a page with no year headings.
//   3. Take all polls within the last 14 days, share-weighted average per
//      party, write to data/polling/override.json.
//   4. If parse fails, surface an error and keep the prior override (do
//      NOT overwrite a known-good override with a parse failure).
//
// Usage:
//   node scripts/refresh-polling.mjs              # update override
//   node scripts/refresh-polling.mjs --dry-run    # parse + report, no write
//
// Designed to run weekly via vps-main cron — see ops/cron.d/ukelections.

import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import {
  ROAD_TO_326_ARCHIVE_URL,
  averagePollRecords,
  recentRoadTo326Polls,
} from "./lib/polling-reconciliation.mjs";
import { buildVerificationLedger } from "./lib/polling-verification.mjs";
import { repairYearTypos } from "./lib/poll-date-sequence.mjs";
import { writePollsAfterJoin } from "./lib/polls-after-join.mjs";
import { isGreatBritainSample, isUnitedKingdomSample, sampleArea } from "./lib/poll-sample-area.mjs";
import { plainFieldwork } from "./extract-wikipedia-polls.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OVERRIDE = path.join(ROOT, "data/polling/override.json");
const LEDGER = path.join(ROOT, "data/polling/ledger.json");
const LATEST = path.join(ROOT, "data/polling/latest.json");
const POLL_RECORDS = path.join(ROOT, "data/polling/current-polls.json");
const SOURCE_REGISTRY = path.join(ROOT, "data/polling/source-registry.json");
const PRIMARY_VERIFICATIONS = path.join(ROOT, "data/polling/primary-verifications.json");
const VERIFICATION_LEDGER = path.join(ROOT, "data/polling/verification-ledger.json");
const LEFT_OUT = path.join(ROOT, "data/polling/left-out-of-gb-series.json");
const USER_AGENT = "ukelections.co.uk polling-refresh (contact: tom@ukelections.co.uk)";

const DRY_RUN = process.argv.includes("--dry-run");
const WINDOW_DAYS = 14;

// Each source maps a Wikipedia page → the column-order Wikipedia uses for
// shares in its first wikitable, plus the canonical party labels we want
// to write. Column counts include the date / pollster / client / area /
// sample preamble so the parser can skip them; only the share columns
// matter for averaging.
// Each source needs:
//   preamble: number of cells before the first share column (date / pollster
//             / client / [area] / sample varies per page)
//   columns:  ordered share-column labels (matching Wikipedia table order;
//             we discard "Lead" trailing column by only reading N share cols)
//   filter_area: true → require a Great Britain sample in the area cell, by the
//             rule in lib/poll-sample-area.mjs (only the UK page has this
//             column; Welsh/Scottish pages don't and shouldn't be filtered)
const SOURCES = {
  uk_westminster: {
    page: "Opinion_polling_for_the_next_United_Kingdom_general_election",
    constant: "UK_WESTMINSTER_2026_APRIL_AVERAGE",
    preamble: 5,
    filter_area: true,
    // Wikipedia added a dedicated Restore Britain column between Plaid Cymru
    // and Others in June 2026. Polls that don't prompt for RB carry {{sdash}}
    // there (parses to null → treated as 0), and their RB support stays inside
    // the Others cell. We therefore fold the RB column mean back into "Other"
    // for the headline shares (so "Other" means the same thing across all
    // polls) and report the RB where-reported mean separately, which
    // nationalPolling.js uses as the Restore Britain overlay.
    columns: [
      "Labour", "Conservative", "Reform UK",
      "Liberal Democrats", "Green Party", "SNP", "Plaid Cymru",
      "Restore Britain", "Other",
    ],
    fold_into_other: ["Restore Britain"],
    // Tables for earlier years have no column for a party that did not yet
    // exist. Each is recognised by its header link.
    optional_columns: { "Restore Britain": /\|RB\]\]/ },
    // SNP, Plaid Cymru and Restore Britain can all be blank in one row (JL
    // Partners reports none of them), so three blank share cells are allowed;
    // the 0.85 sum floor still guards row validity.
    max_missing: 3,
    label: "UK Westminster",
  },
  welsh: {
    page: "Opinion_polling_for_the_2026_Senedd_election",
    constant: "WELSH_2026_APRIL_AVERAGE",
    preamble: 4,
    filter_area: false,
    // Election held 7 May 2026 (Plaid Cymru minority government). The polling
    // page is frozen; keep the final pre-election snapshot instead of
    // re-fetching. Remove this flag if a "next Senedd election" polling page
    // appears and we want to track it.
    concluded: { on: "2026-05-07", note: "2026 Senedd election held; final pre-election snapshot retained" },
    columns: [
      "Labour", "Conservative", "Plaid Cymru",
      "Green Party", "Liberal Democrats", "Reform UK", "Other",
    ],
    label: "Welsh Senedd",
  },
  scottish: {
    page: "Opinion_polling_for_the_2026_Scottish_Parliament_election",
    constant: "SCOTTISH_2026_APRIL_AVERAGE",
    preamble: 4,
    filter_area: false,
    // Election held 7 May 2026 (SNP fifth term, Swinney minority government).
    // Same freeze rationale as the Welsh source above.
    concluded: { on: "2026-05-07", note: "2026 Scottish Parliament election held; final pre-election snapshot retained" },
    // Scottish page has an Alba column between Greens and Reform — we
    // ingest it as "Other Scottish" so the share is preserved without
    // needing a top-level Alba constant.
    columns: [
      "SNP", "Conservative", "Labour", "Liberal Democrats",
      "Green Party", "Alba", "Reform UK", "Other",
    ],
    label: "Scottish Parliament",
  },
};

const MONTHS = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
  may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8,
  oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};

function parseOpdrts(s) {
  // {{opdrts|22|24|Apr|2026}} → mid-date 23 Apr 2026 (UTC). Variants:
  //   {{opdrts|D|Mon|YYYY}}        — single-day poll
  //   {{opdrts|D1|D2|Mon|YYYY}}    — two-day fieldwork window
  //   {{opdrts|D1|D2|Mon|YYYY|year}} — formatted-year flag, ignore extra args
  const m = s.match(/\{\{opdrts\|([^}]+)\}\}/i);
  if (!m) return parseTextDates(s);
  const parts = m[1].split("|").map((p) => p.trim()).filter(Boolean);
  // Find the year (4 digits)
  const yearIdx = parts.findIndex((p) => /^\d{4}$/.test(p));
  if (yearIdx < 0) return null;
  const year = parseInt(parts[yearIdx], 10);
  // Find the month
  const monthIdx = parts.findIndex((p) => MONTHS[p.toLowerCase()] != null);
  if (monthIdx < 0) return null;
  const month = MONTHS[parts[monthIdx].toLowerCase()];
  // Day(s) are the numeric parts that aren't the year
  const dayParts = parts.filter((p, i) => i !== yearIdx && i !== monthIdx && /^\d{1,2}$/.test(p));
  if (dayParts.length === 0) return null;
  // The last day given is the completion date, and the month is its month.
  // Not the largest day: {{opdrts|30|2|October|2026}} is 30 September to
  // 2 October, and taking the maximum dated it 30 October, a future date the
  // averaging then discarded (Opinium for the Observer, 7 Oct 2026).
  const day = parseInt(dayParts[dayParts.length - 1], 10);
  return new Date(Date.UTC(year, month, day));
}

// A few rows write fieldwork as text ("8 Aug to 15 Sep") with the end date in a
// sort value instead of the date template.
function parseTextDates(s) {
  const m = s.match(TEXT_DATE_CELL);
  if (!m) return null;
  const dates = plainFieldwork(m[2], Number(m[1]));
  return dates ? new Date(`${dates.end}T00:00:00Z`) : null;
}

function stripWikiMarkup(cell) {
  // Strip the leading "style=..."| if present, refs, bold, hidden templates.
  let s = cell;
  s = s.replace(/^\s*style="[^"]*"\s*\|\s*/, "");
  s = s.replace(/^\s*\|\s*/, "");
  s = s.replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, "");
  s = s.replace(/<ref[^/]*\/>/g, "");
  s = s.replace(/'''/g, "");
  // Hidden templates: {{Hidden|VISIBLE|...}} → keep VISIBLE
  s = s.replace(/\{\{Hidden\|([^|}]+)\|[^}]*\}\}/gi, "$1");
  return s.trim();
}

function parsePercent(cell) {
  const stripped = stripWikiMarkup(cell);
  const m = stripped.match(/(\d+(?:\.\d+)?)\s*%/);
  if (!m) return null;
  return parseFloat(m[1]) / 100;
}

const TEXT_DATE_CELL = /data-sort-value="(\d{4})-\d{2}-\d{2}"\s*\|([^\n<{]*)/;

async function fetchWikitext(page) {
  const url = `https://en.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(page)}&prop=wikitext%7Crevid&format=json&formatversion=2`;
  const r = await fetch(url, { headers: { "user-agent": USER_AGENT, accept: "application/json" } });
  if (!r.ok) throw new Error(`HTTP ${r.status} for ${page}`);
  const d = await r.json();
  if (!d.parse?.wikitext) throw new Error(`no wikitext in response for ${page}`);
  return { wikitext: d.parse.wikitext, revid: d.parse.revid ?? null };
}

async function fetchRoadTo326Archive() {
  const r = await fetch(ROAD_TO_326_ARCHIVE_URL, {
    headers: { "user-agent": USER_AGENT, accept: "application/json" },
  });
  if (!r.ok) throw new Error(`HTTP ${r.status} for Road to 326 archive`);
  const payload = await r.json();
  if (!Array.isArray(payload?.polls)) throw new Error("Road to 326 archive has no polls array");
  return payload;
}

function extractFirstTable(wt) {
  const start = wt.indexOf('{| class="wikitable');
  if (start < 0) throw new Error("no wikitable found");
  const after = wt.slice(start);
  const end = after.indexOf("\n|}");
  if (end < 0) throw new Error("unterminated wikitable");
  return after.slice(0, end);
}

// The page keeps one table per year under "=== YYYY ===" headings, newest
// first. Tables under any other heading (sub-national, sub-sample) are not
// national polls.
function extractYearTables(wt) {
  const tables = [];
  let heading = "";
  for (const m of wt.matchAll(/^(={2,6})[ \t]*(.*?)[ \t]*\1[ \t]*$|^\{\| class="wikitable/gm)) {
    if (m[1]) { heading = m[2]; continue; }
    if (!/^\d{4}$/.test(heading)) continue;
    const table = extractFirstTable(wt.slice(m.index));
    if (/Pollster/.test(table)) tables.push(table);
  }
  return tables;
}

// Rows from every year table, newest first. A table without one of the
// optional columns gets a blank cell there, so every row has the same layout.
function pollRows(wt, spec) {
  const tables = extractYearTables(wt);
  if (!tables.length) return parseRows(extractFirstTable(wt));
  return tables.flatMap((table) => {
    const rows = parseRows(table);
    const absent = Object.entries(spec.optional_columns || {})
      .filter(([, header]) => !header.test(table))
      .map(([label]) => spec.columns.indexOf(label))
      .sort((a, b) => a - b);
    if (!absent.length) return rows;
    return rows
      .filter((cells) => cells.length >= spec.preamble + spec.columns.length - absent.length)
      .map((cells) => {
        const out = cells.slice();
        for (const i of absent) out.splice(spec.preamble + i, 0, "");
        return out;
      });
  });
}

function insideMarkup(text) {
  const count = (re) => (text.match(re) || []).length;
  return count(/\{\{/g) > count(/\}\}/g)
    || count(/\[\[/g) > count(/\]\]/g)
    || count(/<ref(?![^>]*\/>)[^>]*>/g) > count(/<\/ref>/g);
}

function parseRows(tableBody) {
  // Header rows are everything before the first "|-" data separator that
  // follows the header "!" lines. We split on "\n|-" and skip rows that
  // don't have a date template at the start.
  const chunks = tableBody.split(/\n\|-/);
  const rows = [];
  for (const chunk of chunks) {
    if (!/\{\{opdrts/i.test(chunk) && !/^\|data-sort-value="\d{4}-/m.test(chunk)) continue;
    const cells = [];
    // Cells in MediaWiki row syntax can be on separate lines starting with `|`,
    // or pipe-separated on one line. Normalise to one cell per `|` boundary.
    const lines = chunk.split(/\n/);
    let buf = "";
    for (const line of lines) {
      if (!line.trim()) continue;
      // A citation can run over several lines, and its continuation lines
      // start with "|url=" and the like. Those belong to the open cell: read as
      // new cells they shift every column, and the row fails the area check
      // (YouGov 4 to 5 Oct 2026 was dropped this way).
      if (line.startsWith("|") && !insideMarkup(buf)) {
        if (buf.trim()) cells.push(buf);
        buf = line.slice(1);
      } else {
        buf += "\n" + line;
      }
    }
    if (buf.trim()) cells.push(buf);
    rows.push(cells.flatMap(splitInlineCells));
  }
  return rows;
}

// "|4%||0%||1%" is three cells on one line. A "||" inside a template, link or
// citation belongs to that cell.
function splitInlineCells(cell) {
  const parts = [];
  for (const piece of cell.split("||")) {
    if (parts.length && insideMarkup(parts[parts.length - 1])) parts[parts.length - 1] += `||${piece}`;
    else parts.push(piece);
  }
  return parts;
}

// Fieldwork date per table row, with year typos repaired against the rows
// around it (scripts/lib/poll-date-sequence.mjs).
function rowDates(rows) {
  return repairYearTypos(rows.map((cells) => parseOpdrts(cells[0] || "")));
}

function averageRecentPolls(rows, spec, windowDays) {
  const { preamble, filter_area, columns: columnLabels } = spec;
  const maxMissing = spec.max_missing ?? 1;
  const cutoff = Date.now() - windowDays * 86400 * 1000;
  const sums = {};
  const counts = {};
  const reportedSums = {};
  const reportedCounts = {};
  let used = 0;
  let earliest = null;
  let latest = null;

  const dates = rowDates(rows);
  for (const [rowIdx, cells] of rows.entries()) {
    if (cells.length < preamble + columnLabels.length) continue;
    const date = dates[rowIdx];
    if (!date) continue;
    if (date.getTime() < cutoff) continue;
    if (date.getTime() > Date.now() + 86400 * 1000) continue;
    if (filter_area && !isGreatBritainSample(stripWikiMarkup(cells[3] || ""))) continue;

    const shareCells = cells.slice(preamble, preamble + columnLabels.length);
    const parsed = shareCells.map(parsePercent);
    // Allow up to `max_missing` blank columns (Alba/Plaid/RB are sometimes
    // dashes rather than numbers).
    const missing = parsed.filter((v) => v == null).length;
    if (missing > maxMissing) continue;
    const filled = parsed.map((v) => v == null ? 0 : v);

    const sum = filled.reduce((s, v) => s + v, 0);
    if (sum < 0.85 || sum > 1.15) continue;

    for (let i = 0; i < columnLabels.length; i++) {
      const label = columnLabels[i];
      sums[label] = (sums[label] || 0) + filled[i];
      counts[label] = (counts[label] || 0) + 1;
      if (parsed[i] != null) {
        reportedSums[label] = (reportedSums[label] || 0) + parsed[i];
        reportedCounts[label] = (reportedCounts[label] || 0) + 1;
      }
    }
    used += 1;
    if (!earliest || date.getTime() < earliest.getTime()) earliest = date;
    if (!latest || date.getTime() > latest.getTime()) latest = date;
  }

  if (used === 0) return null;
  const shares = {};
  for (const label of columnLabels) {
    shares[label] = counts[label] ? sums[label] / counts[label] : 0;
  }

  // Fold designated columns back into "Other" so the headline shares stay in
  // the canonical party shape (polls that don't break the party out leave it
  // inside their Others cell, so folding keeps "Other" comparable across
  // polls). The where-reported mean is returned separately so downstream
  // consumers (the Restore Britain overlay) can use the honest number.
  const folded = {};
  for (const label of spec.fold_into_other || []) {
    if (!(label in shares)) continue;
    folded[label] = {
      share_where_reported: reportedCounts[label]
        ? reportedSums[label] / reportedCounts[label]
        : 0,
      polls_reporting: reportedCounts[label] || 0,
    };
    shares["Other"] = (shares["Other"] || 0) + shares[label];
    delete shares[label];
  }

  // Re-normalise (averaging doesn't preserve sum-to-1 strictly).
  const total = Object.values(shares).reduce((s, v) => s + v, 0);
  if (total > 0) for (const k of Object.keys(shares)) shares[k] = shares[k] / total;

  return {
    shares,
    polls_used: used,
    fieldwork_window: {
      earliest: earliest ? earliest.toISOString().slice(0, 10) : null,
      latest: latest ? latest.toISOString().slice(0, 10) : null,
    },
    folded: Object.keys(folded).length ? folded : null,
  };
}

// ---- full poll series (for /polling/trends/) --------------------------------
// Every valid Great Britain poll row in the table, with pollster attribution, canonical
// folded shares, and the where-reported Restore Britain figure. Same parse,
// same validity rules as the averaging above, no recency cutoff.
function stripPollsterCell(cell) {
  let s = stripWikiMarkup(cell);
  // [[YouGov]] → YouGov; [[Survation|Survation (MRP)]] → Survation (MRP)
  s = s.replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, "$2");
  s = s.replace(/\[\[([^\]]+)\]\]/g, "$1");
  s = s.replace(/\{\{[^}]*\}\}/g, "");
  s = s.replace(/<[^>]+>/g, "");
  s = s.replace(/''+/g, "");
  return s.replace(/\s+/g, " ").trim();
}

function extractPollSeries(rows, spec) {
  const { preamble, filter_area, columns: columnLabels } = spec;
  const maxMissing = spec.max_missing ?? 1;
  const polls = [];
  const dates = rowDates(rows);
  for (const [rowIdx, cells] of rows.entries()) {
    if (cells.length < preamble + columnLabels.length) continue;
    const date = dates[rowIdx];
    if (!date) continue;
    if (date.getTime() > Date.now() + 86400 * 1000) continue;
    if (filter_area && !isGreatBritainSample(stripWikiMarkup(cells[3] || ""))) continue;
    const shareCells = cells.slice(preamble, preamble + columnLabels.length);
    const parsed = shareCells.map(parsePercent);
    const missing = parsed.filter((v) => v == null).length;
    if (missing > maxMissing) continue;
    const filled = parsed.map((v) => (v == null ? 0 : v));
    const sum = filled.reduce((s, v) => s + v, 0);
    if (sum < 0.85 || sum > 1.15) continue;

    const shares = {};
    for (let i = 0; i < columnLabels.length; i++) shares[columnLabels[i]] = filled[i];
    let rbReported = null;
    for (const label of spec.fold_into_other || []) {
      if (label === "Restore Britain" && parsed[columnLabels.indexOf(label)] != null) {
        rbReported = parsed[columnLabels.indexOf(label)];
      }
      shares["Other"] = (shares["Other"] || 0) + (shares[label] || 0);
      delete shares[label];
    }
    polls.push({
      date: date.toISOString().slice(0, 10),
      pollster: stripPollsterCell(cells[1] || "") || "Unknown",
      shares,
      ...(rbReported != null ? { restore_britain_reported: rbReported } : {}),
    });
  }
  polls.sort((a, b) => a.date.localeCompare(b.date));
  return polls;
}

// Trailing 14-day mean per party at each poll date: the same method the model
// anchor uses, computed retrospectively so the "UK Elections average" line
// spans the whole series.
function rollingAverageSeries(polls, windowDays) {
  const out = [];
  for (let i = 0; i < polls.length; i++) {
    const end = new Date(polls[i].date).getTime();
    const start = end - windowDays * 86400 * 1000;
    const win = polls.filter((p) => {
      const t = new Date(p.date).getTime();
      return t > start && t <= end;
    });
    if (win.length < 2) continue;
    const sums = {};
    for (const p of win) for (const [k, v] of Object.entries(p.shares)) sums[k] = (sums[k] || 0) + v;
    const shares = {};
    for (const [k, v] of Object.entries(sums)) shares[k] = v / win.length;
    const total = Object.values(shares).reduce((s, v) => s + v, 0) || 1;
    for (const k of Object.keys(shares)) shares[k] = shares[k] / total;
    // one point per date (last poll of the day wins; identical window anyway)
    if (out.length && out[out.length - 1].date === polls[i].date) out.pop();
    out.push({ date: polls[i].date, shares, polls_in_window: win.length });
  }
  return out;
}

// Every dated row the area rule keeps out, with the area as the source states it.
function rowsLeftOut(rows) {
  const dates = rowDates(rows);
  return rows.flatMap((cells, i) => {
    const date = dates[i];
    if (!date || date.getTime() > Date.now() + 86400 * 1000) return [];
    // A political event written across the table is not a poll.
    if (/colspan\s*=\s*"?\d\d/.test(cells[1] || "")) return [];
    const stated = stripWikiMarkup(cells[3] || "");
    if (isGreatBritainSample(stated)) return [];
    const template = (cells[0] || "").match(/\{\{opdrts\|([^}]+)\}\}/i);
    const sample = Number(stripPollsterCell(cells[4] || "").replace(/[^0-9]/g, ""));
    return [{
      pollster: stripPollsterCell(cells[1] || "") || "Unknown",
      fieldwork: template
        ? template[1].split("|").map((x) => x.trim()).filter((x) => x && x !== "year").join(" ")
        : (cells[0].match(TEXT_DATE_CELL)?.[2] || "").replace(/\s*[\u2013\u2014]\s*/g, " to ").trim(),
      fieldwork_end: date.toISOString().slice(0, 10),
      area_as_stated: stated,
      sample: sample || null,
      reason: isUnitedKingdomSample(stated) ? "United Kingdom sample" : "sample area not stated",
    }];
  });
}

function mergeCurrentPolls(wikipediaPolls, reconciledPolls) {
  // A source-linked record with the same pollster, end date and party shares is
  // the same observation, not extra evidence. Keep it once and retain the
  // richer provenance from the reconciled record. Rows that cannot be matched
  // exactly remain separate rather than being guessed into a duplicate.
  const keyFor = (poll) => JSON.stringify([
    poll.date,
    poll.pollster,
    Object.entries(poll.shares).sort(([a], [b]) => a.localeCompare(b)),
  ]);
  const merged = new Map(wikipediaPolls.map((poll) => [keyFor(poll), poll]));
  for (const poll of reconciledPolls) {
    const chartPoll = {
      date: poll.fieldwork_end,
      pollster: poll.pollster,
      shares: poll.shares,
      ...(poll.restore_britain_reported != null ? { restore_britain_reported: poll.restore_britain_reported } : {}),
      source_url: poll.source_url,
      source_name: poll.source_name,
      source_status: poll.source_status,
    };
    merged.set(keyFor(chartPoll), chartPoll);
  }
  return [...merged.values()].sort((left, right) => (
    left.date.localeCompare(right.date) || left.pollster.localeCompare(right.pollster)
  ));
}

function loadExistingOverride() {
  if (!existsSync(OVERRIDE)) return null;
  try { return JSON.parse(readFileSync(OVERRIDE, "utf8")); } catch { return null; }
}

function loadJson(file, fallback) {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return fallback; }
}

async function main() {
  mkdirSync(path.dirname(OVERRIDE), { recursive: true });
  const now = new Date().toISOString();
  const result = { generated_at: now, sources: {} };
  const errors = [];

  for (const [key, spec] of Object.entries(SOURCES)) {
    // Concluded elections: the polling page is frozen, so retain the final
    // pre-election snapshot verbatim rather than re-fetching a dead page.
    if (spec.concluded) {
      const prior = loadExistingOverride();
      const priorEntry = prior?.sources?.[key];
      if (priorEntry?.shares) {
        result.sources[key] = {
          ...priorEntry,
          concluded: spec.concluded,
          retained_from: priorEntry.retained_from || priorEntry.retrieved_at,
        };
        process.stdout.write(`— ${spec.label}: election concluded ${spec.concluded.on}; final snapshot retained\n`);
      } else {
        errors.push({ source: key, error: "concluded election with no prior snapshot" });
        result.sources[key] = {
          constant: spec.constant,
          error: "concluded election with no prior snapshot to retain",
          retrieved_at: now,
          review_status: "parse_failed",
        };
      }
      continue;
    }
    try {
      const { wikitext: wt, revid } = await fetchWikitext(spec.page);
      const sha = createHash("sha256").update(wt).digest("hex");
      const rows = pollRows(wt, spec);
      let avg = averageRecentPolls(rows, spec, WINDOW_DAYS);
      if (!avg) throw new Error(`no valid polls in last ${WINDOW_DAYS} days`);
      let refreshMethod = "Wikipedia table, unweighted trailing 14-day mean";
      let sourceDetail = {
        page: spec.page,
        url: `https://en.wikipedia.org/wiki/${spec.page}`,
        wikitext_sha256: sha,
      };
      let reconciledPolls = [];
      let selectedCurrentRecords = [];

      // The Wikipedia table remains a transparent fallback and full-history
      // source. For the live Westminster window, use the newer source-linked
      // archive when it is at least as fresh: it supplies fieldwork dates,
      // sample sizes and direct pollster URLs that Wikipedia parsing loses.
      if (key === "uk_westminster") {
        try {
          const archive = await fetchRoadTo326Archive();
          const archiveSha = createHash("sha256").update(JSON.stringify(archive)).digest("hex");
          reconciledPolls = recentRoadTo326Polls(archive, { now: new Date(), windowDays: WINDOW_DAYS });
          const reconciledAverage = averagePollRecords(reconciledPolls);
          if (reconciledAverage && reconciledAverage.polls_used >= 2
            && reconciledAverage.fieldwork_window.latest >= avg.fieldwork_window.latest) {
            avg = reconciledAverage;
            refreshMethod = "Source-linked GB poll records, unweighted trailing 14-day mean";
            sourceDetail = {
              archive_url: ROAD_TO_326_ARCHIVE_URL,
              archive_generated_at: archive.generated_at || null,
              archive_sha256: archiveSha,
              source_note: "Each recent record links to the publishing pollster; this archive is reconciled against the existing Wikipedia parser.",
            };
            selectedCurrentRecords = reconciledPolls;
          }
        } catch (err) {
          process.stderr.write(`! ${spec.label}: Road to 326 reconciliation unavailable; retaining Wikipedia result (${String(err.message || err)})\n`);
        }
      }

      const wikipediaPolls = key === "uk_westminster" ? extractPollSeries(rows, spec) : [];
      if (key === "uk_westminster" && !selectedCurrentRecords.length) {
        const cutoff = Date.now() - WINDOW_DAYS * 86400 * 1000;
        selectedCurrentRecords = wikipediaPolls
          .filter((poll) => Date.parse(`${poll.date}T00:00:00Z`) >= cutoff)
          .map((poll, index) => ({
            poll_id: `wikipedia:${poll.date}:${poll.pollster}:${index}`,
            fieldwork_start: null,
            fieldwork_end: poll.date,
            publication_date: null,
            pollster: poll.pollster,
            client: null,
            sample_size: null,
            mode: null,
            geography: "GB",
            question_type: "general_election_voting_intention",
            shares: poll.shares,
            ...(poll.restore_britain_reported != null ? { restore_britain_reported: poll.restore_britain_reported } : {}),
            source_name: "Wikipedia polling table",
            source_url: `https://en.wikipedia.org/wiki/${spec.page}`,
            source_status: "wikipedia_fallback_pending_primary_verification",
          }));
      }
      if (key === "uk_westminster" && !DRY_RUN) {
        const currentPolls = {
          generated_at: now,
          source: sourceDetail,
          method: refreshMethod,
          window_days: WINDOW_DAYS,
          records: selectedCurrentRecords,
          data_quality: selectedCurrentRecords === reconciledPolls
            ? "source_linked_secondary"
            : "wikipedia_fallback_pending_primary_verification",
        };
        writeFileSync(POLL_RECORDS, JSON.stringify(currentPolls, null, 2));
        const verificationLedger = buildVerificationLedger(
          currentPolls,
          loadJson(SOURCE_REGISTRY, { target_series: {}, pollsters: {} }),
          loadJson(PRIMARY_VERIFICATIONS, { records: [] }),
          now,
        );
        writeFileSync(VERIFICATION_LEDGER, JSON.stringify(verificationLedger, null, 2));
        process.stdout.write(`✓ ${spec.label}: wrote current-polls.json (${selectedCurrentRecords.length} current records; ${selectedCurrentRecords === reconciledPolls ? "source-linked" : "Wikipedia fallback"})\n`);
      }

      const leftOut = key === "uk_westminster" ? rowsLeftOut(rows) : [];
      if (key === "uk_westminster" && !DRY_RUN) {
        writeFileSync(LEFT_OUT, JSON.stringify({
          generated_at: now,
          about: "Rows of the Wikipedia polling table left out of the Great Britain series because of their sample area. The rule is scripts/lib/poll-sample-area.mjs; the area is as the table states it.",
          source: { page: spec.page, revision_id: revid, url: `https://en.wikipedia.org/w/index.php?title=${spec.page}&oldid=${revid}`, licence: "CC BY-SA 4.0", wikitext_sha256: sha },
          rows: leftOut,
        }, null, 2) + "\n");
      }

      result.sources[key] = {
        constant: spec.constant,
        label: spec.label,
        shares: avg.shares,
        polls_used: avg.polls_used,
        fieldwork_window: avg.fieldwork_window,
        ...(avg.folded?.["Restore Britain"]
          ? { restore_britain: avg.folded["Restore Britain"] }
          : {}),
        refresh_method: refreshMethod,
        wikipedia: {
          page: spec.page,
          url: `https://en.wikipedia.org/wiki/${spec.page}`,
          wikitext_sha256: sha,
        },
        ...sourceDetail,
        retrieved_at: now,
        review_status: reconciledPolls.length && sourceDetail.archive_url ? "auto_reconciled" : "auto_parsed",
      };
      // Full poll series + retrospective UK Elections rolling average, for
      // /polling/trends/. UK-page only; concluded sources stay frozen.
      if (key === "uk_westminster" && !DRY_RUN) {
        // Do not mix an archive that is behind the selected fallback into the
        // historical chart: a same-day row with slightly different published
        // formatting would otherwise look like a second poll. Reconciliation
        // only enriches the series when that source was current enough to be
        // the actual model input above.
        const polls = sourceDetail.archive_url
          ? mergeCurrentPolls(wikipediaPolls, reconciledPolls)
          : wikipediaPolls;
        const series = {
          generated_at: now,
          source: {
            wikipedia: { page: spec.page, url: `https://en.wikipedia.org/wiki/${spec.page}`, wikitext_sha256: sha },
            ...(sourceDetail.archive_url ? { reconciled_current_window: sourceDetail } : {}),
          },
          method: (sourceDetail.archive_url
            ? `Every valid GB-wide poll row parsed from the Wikipedia table, with source-linked records reconciled into the current window when they are at least as fresh. The UK Elections average is the trailing ${WINDOW_DAYS}-day unweighted mean per party, renormalised, computed retrospectively at each poll date; it is exactly the series the seat model anchors on.`
            : `Every valid GB-wide poll row parsed from the Wikipedia table. The source-linked archive was not as fresh as this run's selected data, so it was not mixed into the series. The UK Elections average is the trailing ${WINDOW_DAYS}-day unweighted mean per party, renormalised, computed retrospectively at each poll date; it is exactly the series the seat model anchors on.`)
            + ` Polls with United Kingdom samples are left out of this Great Britain series; ${leftOut.filter((r) => r.reason === "United Kingdom sample").length} rows of the table since July 2024 are left out for that reason.`,
          left_out_record: "data/polling/left-out-of-gb-series.json",
          window_days: WINDOW_DAYS,
          polls,
          uke_average: rollingAverageSeries(polls, WINDOW_DAYS),
        };
        writeFileSync(path.join(ROOT, "data/polling/timeseries.json"), JSON.stringify(series, null, 2));
        process.stdout.write(`✓ ${spec.label}: wrote timeseries.json (${polls.length} polls, ${series.uke_average.length} average points)\n`);
        // The by-election comparison's polls after its join date. A failure here
        // keeps the file already held and never stops the polling refresh.
        try {
          const added = writePollsAfterJoin({ root: ROOT, wikitext: wt, page: spec.page, today: now.slice(0, 10), sha256: sha });
          process.stdout.write(`✓ ${spec.label}: wrote ${added.length} polls for the by-election comparison\n`);
        } catch (error) {
          process.stdout.write(`! Polls for the by-election comparison not updated: ${error.message}\n`);
        }
      }
      process.stdout.write(`✓ ${spec.label}: averaged ${avg.polls_used} polls from ${avg.fieldwork_window.earliest} to ${avg.fieldwork_window.latest} (${refreshMethod})\n`);
      for (const [p, v] of Object.entries(avg.shares)) {
        process.stdout.write(`    ${p.padEnd(20)} ${(v * 100).toFixed(1)}%\n`);
      }
      for (const [p, f] of Object.entries(avg.folded || {})) {
        process.stdout.write(`    ${p.padEnd(20)} ${(f.share_where_reported * 100).toFixed(1)}% where reported (${f.polls_reporting} polls; folded into Other above)\n`);
      }
    } catch (err) {
      const msg = String(err.message || err);
      errors.push({ source: key, error: msg });
      result.sources[key] = { constant: spec.constant, error: msg, retrieved_at: now, review_status: "parse_failed" };
      process.stderr.write(`✗ ${spec.label}: ${msg}\n`);
    }
  }

  if (DRY_RUN) {
    process.stdout.write(`\n[dry-run] not writing override\n`);
    return;
  }

  // Refuse to overwrite a working override with an all-failing run.
  const allFailed = Object.values(result.sources).every((v) => v.review_status === "parse_failed");
  if (allFailed) {
    const prior = loadExistingOverride();
    process.stderr.write(`\nAll sources failed — keeping prior override (if any).\n`);
    writeFileSync(LATEST, JSON.stringify(result, null, 2));
    process.exit(1);
  }

  // Merge: any source that failed this run keeps its prior values; new
  // successful runs overwrite. This makes the cron resilient against
  // single-source Wikipedia outages.
  const prior = loadExistingOverride();
  if (prior?.sources) {
    for (const [k, v] of Object.entries(prior.sources)) {
      if (result.sources[k]?.review_status === "parse_failed" && v.review_status === "auto_parsed") {
        result.sources[k] = { ...v, retained_from: v.retrieved_at };
        process.stdout.write(`  (retained prior ${k} from ${v.retrieved_at})\n`);
      }
    }
  }

  writeFileSync(OVERRIDE, JSON.stringify(result, null, 2));
  writeFileSync(LATEST, JSON.stringify(result, null, 2));

  // Append to ledger
  let ledger = [];
  if (existsSync(LEDGER)) {
    try { ledger = JSON.parse(readFileSync(LEDGER, "utf8")); } catch { ledger = []; }
  }
  ledger.push({
    generated_at: now,
    sources: Object.fromEntries(Object.entries(result.sources).map(([k, v]) => [k, {
      review_status: v.review_status,
      polls_used: v.polls_used,
      shares: v.shares,
      error: v.error,
    }])),
  });
  ledger = ledger.slice(-90);
  writeFileSync(LEDGER, JSON.stringify(ledger, null, 2));

  process.stdout.write(`\nWrote ${OVERRIDE} (${Object.keys(result.sources).length} sources).\n`);
  process.stdout.write(`nationalPolling.js will load this override at module init.\n`);
  // Partial failures are non-fatal: prior values were retained for any
  // source that failed this run. Only an all-fail aborts above.
  if (errors.length) process.stdout.write(`(${errors.length} source(s) failed; prior values retained)\n`);
}

main().catch((err) => { console.error(err); process.exit(1); });
