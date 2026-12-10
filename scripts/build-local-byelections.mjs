#!/usr/bin/env node
// build-local-byelections.mjs
//
// One page per council by-election. Builds a contest file for every scheduled
// local by-election, projects the ones with a solid baseline, and grades the
// ones that have already polled.
//
//   node scripts/build-local-byelections.mjs                 # upcoming + recent
//   node scripts/build-local-byelections.mjs --from=2026-08-01
//   node scripts/build-local-byelections.mjs --keep-days=120 # regrade further back
//   node scripts/build-local-byelections.mjs --offline       # rebuild from cache
//
// Inputs
//   Democracy Club EveryElection  scheduled ballots, ward GSS, divisionset,
//                                 voting system, vacancy reason
//   Democracy Club candidates API nomination papers: who is standing, and
//                                 whether the field is locked
//   data/history/dc-historic-results.json   prior ordinary results by ward slug
//   data/history/byelection-appends.json    the weekly sweep's tracked sidecar
//   data/history/leap-history.json          prior ordinary results by ward GSS
//
// Output
//   data/contests/local-byelections/<council>-<ward>-<date>.json
//   data/contests/local-byelections/_meta.json   corpus, swing, back-test
//
// The projection method and its limits are documented in
// scripts/lib/local-byelection-model.mjs. Contests that fail the baseline test
// still get a file and a page: they carry the structure and the reason there is
// no number, which is the Clacton precedent.

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  PARTIES,
  baselineEra,
  canonParty,
  sharesFromCandidates,
  priorSharesFromCandidates,
  fieldFromCandidates,
  buildSwingCorpus,
  estimateSwing,
  projectContest,
  runDraws,
  backtest,
  assessBaseline,
  SIGMA_INFLATION,
  gradeAgainst,
  declaredWinners,
} from "./lib/local-byelection-model.mjs";
import {
  assertFractionalTurnout,
  candidatesFromHistoryResult,
  mergeHistoryRows,
} from "./lib/election-history.mjs";
import { dcAuthHeaders } from "./lib/dc-auth.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const p = (rel) => path.join(ROOT, rel);
const OUT_DIR = p("data/contests/local-byelections");
const CACHE_DIR = p(".cache/local-byelections");

const EE = "https://elections.democracyclub.org.uk/api/elections/";
const DC = "https://candidates.democracyclub.org.uk/api/next/ballots/";
const UA = "ukelections.co.uk contest builder (tompickup23)";

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? true];
  }),
);
const OFFLINE = Boolean(args.offline);
const PRESERVE_FORECASTS = Boolean(args["preserve-forecasts"]);
const KEEP_DAYS = Number(args["keep-days"] ?? 90);
const PACE_MS = Number(args.pace ?? 400);
const today = new Date().toISOString().slice(0, 10);
const from = args.from || isoShift(today, -KEEP_DAYS);
// By-elections are usually called five to seven weeks out, so this reaches
// past the furthest thing anyone has scheduled.
const FUTURE_HORIZON_DAYS = Number(args["horizon-days"] ?? 180);
// A polling day this far back will not gain new ballots, so its list is cached
// permanently. Results still come from the separate candidates call.
const SETTLED_AFTER_DAYS = 21;

function daysAgo(iso) {
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${iso}T00:00:00Z`)) / 86400000);
}

function isoShift(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Requests that did not get an answer, as opposed to answering "nothing here".
// Reported at the end because a run that quietly degrades is the failure mode
// this whole pipeline keeps hitting.
const transientFailures = [];
const readJson = (rel) => JSON.parse(readFileSync(p(rel), "utf8"));
const verifiedDeclarations = readJson("data/results/local-byelection-declarations.json").declarations;

// ---------------------------------------------------------------------------
// Fetching, with a cache that expires. A cache with no expiry is how the
// by-election feed sat frozen at 23 April 2026 for four months while every
// timestamp on it looked fresh, so this one is keyed by day.
// ---------------------------------------------------------------------------

// Democracy Club rate-limits a sweep of this length. Backing off after a 429
// costs seconds; spacing requests costs milliseconds, so every uncached request
// goes through one global throttle rather than each caller pacing itself.
const MIN_REQUEST_GAP_MS = Number(args["gap-ms"] ?? 900);
let lastRequestAt = 0;
async function throttle() {
  const wait = lastRequestAt + MIN_REQUEST_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
}

async function getJson(url, cacheKey, { permanent = false, cacheMisses = false } = {}) {
  const cacheFile = cacheKey ? path.join(CACHE_DIR, `${permanent ? "settled" : today}-${cacheKey}.json`) : null;
  if (cacheFile && existsSync(cacheFile)) {
    const hit = JSON.parse(readFileSync(cacheFile, "utf8"));
    if (hit && hit.__miss) throw new Error(`cached miss: ${url}`);
    return hit;
  }
  if (OFFLINE) throw new Error(`offline and not cached: ${url}`);
  for (let attempt = 0; attempt < 5; attempt++) {
    await throttle();
    const res = await fetch(url, { headers: { "User-Agent": UA, ...dcAuthHeaders(url) } });
    if (res.ok) {
      const json = await res.json();
      if (cacheFile) {
        mkdirSync(CACHE_DIR, { recursive: true });
        writeFileSync(cacheFile, JSON.stringify(json));
      }
      return json;
    }
    if (res.status === 429 || res.status >= 500) {
      await sleep(1500 * 2 ** attempt);
      continue;
    }
    // A probe for a ward contest that never happened is a normal answer, not a
    // failure, so record it and stop asking on every run.
    if (cacheMisses && cacheFile && res.status === 404) {
      mkdirSync(CACHE_DIR, { recursive: true });
      writeFileSync(cacheFile, JSON.stringify({ __miss: true, status: 404 }));
    }
    throw new Error(`${res.status} ${url}`);
  }
  throw new Error(`gave up after retries: ${url}`);
}

async function fetchScheduledBallots() {
  // Swept one polling day at a time, NOT by paging a date-range query.
  //
  // EveryElection's range pagination silently drops rows: asking for the 276
  // elections from 25 May 2026 onward and walking `next` to the end returns
  // 256 distinct ids, and adding `ordering=poll_open_date` makes it worse, at
  // 226. Twenty scheduled contests simply never appear, and nothing in the
  // response says so. `limit` is capped at 100 whatever you ask for. A per-day
  // query fits in one page, which is why the weekly sweep in
  // refresh-byelections.mjs works the same way.
  const horizonEnd = isoShift(today, FUTURE_HORIZON_DAYS);
  const days = [];
  for (let d = from; d <= horizonEnd; d = isoShift(d, 1)) days.push(d);

  const byId = new Map();
  let short = 0;
  for (const date of days) {
    // The ballot list for a day well in the past is settled, so it is cached
    // permanently. Recent and future days expire with the daily cache key.
    const settled = daysAgo(date) > SETTLED_AFTER_DAYS;
    let d;
    try {
      d = await getJson(`${EE}?poll_open_date=${date}&limit=100`, `day-${date}`, { permanent: settled });
    } catch (e) {
      console.warn(`  day sweep failed for ${date}: ${e.message}`);
      continue;
    }
    const rows = d.results || [];
    // If a single day carries more than one page we are back in the lossy
    // regime, so say so rather than quietly under-reporting that day.
    if (d.next) {
      short += 1;
      console.warn(`  ${date}: more than 100 elections in one day, contests may be missed`);
    }
    for (const r of rows) {
      if (!/^local\..+\.by\.\d{4}-\d{2}-\d{2}$/.test(r.election_id || "")) continue;
      if (r.group_type || r.cancelled || r.deleted) continue;
      if (!byId.has(r.election_id)) byId.set(r.election_id, r);
    }
  }
  if (short) console.warn(`  ${short} day(s) exceeded one page`);
  console.log(`  swept ${days.length} polling days from ${from} to ${horizonEnd}`);
  return [...byId.values()];
}

// ---------------------------------------------------------------------------
// Prior ordinary results
// ---------------------------------------------------------------------------

export function loadHistory() {
  let archiveRows = [];
  // The big DC history file is gitignored and regenerated on the server. A
  // fresh clone has the tracked sidecar only, which is enough to build the
  // corpus but not the ward baselines, so its absence is reported, not fatal.
  if (existsSync(p("data/history/dc-historic-results.json"))) {
    archiveRows = readJson("data/history/dc-historic-results.json").results || [];
  } else {
    console.warn("  note: data/history/dc-historic-results.json absent, ward baselines will be LEAP-only");
  }
  const sidecarRows = readJson("data/history/byelection-appends.json").results || [];
  const rows = mergeHistoryRows(archiveRows, sidecarRows);
  assertFractionalTurnout(rows);
  return rows;
}

// ---------------------------------------------------------------------------
// Ward demographics
// ---------------------------------------------------------------------------

// The fields worth putting in front of a reader: the ones the model itself
// leans on, plus the tenure and age split that decides who turns out for a
// by-election. Each is shown against the median ward so the number means
// something without a reader knowing the national distribution.
const DEMO_FIELDS = [
  ["no_quals_pct", "No qualifications"],
  ["degree_pct", "Degree or above"],
  ["white_british_pct", "White British"],
  ["muslim_pct", "Muslim"],
  ["owned_outright_pct", "Owned outright"],
  ["social_rented_pct", "Social rented"],
  ["private_rented_pct", "Private rented"],
  ["retired_pct", "Retired"],
  ["avg_imd_decile", "Deprivation decile"],
];

/**
 * Who held the seat. Hand verified, never derived, and absent by default.
 * See data/contests/local-byelection-holders.json for why deriving it is wrong.
 */
/** Names differ in punctuation and middle names between sources; compare on the
 * letters alone so "St. John Smith" and "St John Smith" are one person. */
function normaliseName(name) {
  return String(name || "").toLowerCase().replace(/[^a-z]+/g, "");
}

function isHandVerified(row) {
  return row?.review_status === "hand_verified_declaration" || row?.review_status === "hand_verified_two_sources";
}

const PUBLISHED_PATH = p("data/cards/published-byelection-forecasts.json");

/** What the live page said before the poll, keyed by slug.
 *
 * A contest file is rebuilt every night, and a past contest's projection keeps
 * moving after polling day as older by-elections are ingested into the swing
 * corpus. Sheffield Southey's Green lane read 24.7% in the 23 August 2026 build
 * and 14.0% on the page that was live when polls opened. Grading a result
 * against tonight's rebuild therefore credits or punishes the model for data it
 * did not have, which makes the published record wrong in whichever direction
 * the corpus happened to move. This file is the fix: while a contest is still
 * upcoming every run overwrites its entry, so the last write before polling day
 * is by definition what was live, and once it has polled nothing touches it.
 */
function loadPublished() {
  if (!existsSync(PUBLISHED_PATH)) return { doc: null, forecasts: {} };
  const doc = JSON.parse(readFileSync(PUBLISHED_PATH, "utf8"));
  return { doc, forecasts: doc.forecasts || {} };
}

function loadHolders() {
  const file = p("data/contests/local-byelection-holders.json");
  if (!existsSync(file)) return {};
  return JSON.parse(readFileSync(file, "utf8")).holders || {};
}

export function loadWardDemographics() {
  const file = p("data/features/ward-demographics-2021.json");
  if (!existsSync(file)) return { wards: {}, medians: {} };
  const wards = JSON.parse(readFileSync(file, "utf8")).wards || {};
  const medians = {};
  for (const [key] of DEMO_FIELDS) {
    const xs = Object.values(wards)
      .map((w) => w[key])
      .filter((v) => typeof v === "number")
      .sort((a, b) => a - b);
    if (xs.length) medians[key] = xs[xs.length >> 1];
  }
  return { wards, medians };
}

export function wardProfile(demo, gss) {
  const w = gss ? demo.wards[gss] : null;
  if (!w) return null;
  return {
    gss,
    ward_name: w.ward_name ?? null,
    total_residents: w.total_residents ?? null,
    source: w._source || "ONS Census 2021 (LSOA aggregation) plus IMD 2019",
    lookup_year: w.lookup_year || null,
    lsoa_count: w.lsoa_count || null,
    fields: DEMO_FIELDS.filter(([k]) => typeof w[k] === "number").map(([key, label]) => ({
      key,
      label,
      value: w[key],
      median: demo.medians[key] ?? null,
      is_decile: key === "avg_imd_decile",
    })),
  };
}

export function priorSeatCount(prior) {
  if (Number.isInteger(prior?.seats_contested) && prior.seats_contested > 0) return prior.seats_contested;
  const elected = prior?.candidates?.filter(c => c.elected === true).length || 0;
  return elected > 0 ? elected : null;
}

export function buildPriorIndex(history) {
  const ordinaryBySlug = new Map();
  const byelectionRows = [];
  for (const r of history) {
    if (r.tier !== "local" && r.tier !== undefined) continue;
    if (r.is_by_election) {
      byelectionRows.push(r);
      continue;
    }
    const key = `${r.council_slug}/${r.ward_slug}`;
    if (!ordinaryBySlug.has(key)) ordinaryBySlug.set(key, []);
    ordinaryBySlug.get(key).push(r);
  }
  for (const list of ordinaryBySlug.values()) list.sort((a, b) => a.election_date.localeCompare(b.election_date));

  const leap = existsSync(p("data/history/leap-history.json")) ? readJson("data/history/leap-history.json").by_gss : {};

  /** Most recent ordinary contest in this ward strictly before `before`. */
  function find({ council_slug, ward_slug, gss, before }) {
    const slugRows = (ordinaryBySlug.get(`${council_slug}/${ward_slug}`) || []).filter((r) => r.election_date < before);
    const leapRows = (leap[gss] || [])
      .filter((r) => r.date < before)
      .map((r) => ({
        election_date: r.date,
        seats_contested: r.seats_contested ?? null,
        turnout_votes: r.turnout_votes ?? null,
        electorate: r.electorate ?? null,
        candidates: (r.candidates || []).map((c) => ({ name: c.name || null, party_name: c.party, votes: c.votes })),
        source_label: "Local Elections Archive Project (Andrew Teale), CC BY-SA 3.0",
        source: "https://www.andrewteale.me.uk/leap/",
      }));
    const all = [...slugRows, ...leapRows].sort((a, b) => a.election_date.localeCompare(b.election_date));
    const best = all.at(-1);
    if (!best) return null;
    return {
      ...best,
      source_label: best.source_label || "Democracy Club",
      source: best.source || null,
    };
  }

  return { find, byelectionRows, ordinaryCount: ordinaryBySlug.size };
}

/**
 * The baseline each by-election's own page used, keyed by ballot id, from the
 * committed contest files. The archives miss whole councils (Windsor and
 * Maidenhead, Blackpool, Mid Devon and others have no ordinary rows at all), so
 * the page's prior usually came from Democracy Club directly. Once a contest's
 * result reaches the sidecar it is no longer "fresh", and looking its prior up
 * again by ward name alone found nothing: 13 September and October contests
 * fell out of the swing corpus while their pages showed a baseline.
 */
export function loadPagePriors() {
  const out = new Map();
  if (!existsSync(OUT_DIR)) return out;
  for (const file of readdirSync(OUT_DIR).filter((name) => name.endsWith(".json") && !name.startsWith("_"))) {
    const doc = JSON.parse(readFileSync(path.join(OUT_DIR, file), "utf8"));
    const id = doc.contest?.ballot_paper_id;
    if (!id) continue;
    const prior = doc.prior_result;
    out.set(id, {
      gss: doc.contest.ward_gss || null,
      prior: prior?.candidates?.length ? prior : null,
      usable: prior ? prior.usable_as_baseline !== false : true,
    });
  }
  return out;
}

/**
 * Pairs a by-election with its prior for the swing corpus: the baseline its
 * page showed when there is one, and never one the page itself rejected for a
 * boundary change; otherwise the archives, with the ward's GSS code so the LEAP
 * history (keyed by GSS) is consulted too.
 */
export function corpusPriorFinder(priors, pagePriors = new Map()) {
  return (row) => {
    if (row._prior) return row._prior;
    const page = pagePriors.get(row.ballot_paper_id);
    if (page?.prior) return page.usable ? page.prior : null;
    return priors.find({
      council_slug: row.council_slug,
      ward_slug: row.ward_slug,
      gss: page?.gss ?? null,
      before: row.election_date,
    });
  };
}

// ---------------------------------------------------------------------------
// Baseline of last resort
// ---------------------------------------------------------------------------

// Ordinary local polling days. Democracy Club holds ward results the two local
// archives here do not, and it answers on a predictable ballot id, so where the
// archives have nothing (or nothing recent) these are probed directly. Newest
// first, stopping at the first full result better than what we already hold.
const ORDINARY_DATES = ["2026-05-07", "2025-05-01", "2024-05-02", "2023-05-04", "2022-05-05", "2021-05-06"];

async function fetchPriorFromDc(council_slug, ward_slug, before, haveDate, onFailure = () => {}) {
  for (const date of ORDINARY_DATES) {
    if (date >= before) continue;
    if (haveDate && date <= haveDate) break; // the archive already has this or better
    const id = `local.${council_slug}.${ward_slug}.${date}`;
    let b;
    try {
      b = await getJson(`${DC}${id}/`, `prior-${id}`, { permanent: true, cacheMisses: true });
    } catch (e) {
      // A 404 means the contest never happened and is cached as such. Anything
      // else means we simply did not get an answer, which must not be recorded
      // as "this ward has no history".
      if (!/^cached miss|^404 /.test(e.message)) {
        transientFailures.push({ id, what: "prior", message: e.message });
        onFailure();
      }
      continue;
    }
    const cands = b.candidacies || [];
    const withVotes = cands.filter((c) => Number.isFinite(Number(c.result?.num_ballots)));
    if (!cands.length || withVotes.length !== cands.length) continue;
    return {
      election_date: date,
      seats_contested: b.seats_contested ?? null,
      candidates: cands.map((c) => ({
        name: c.person?.name ?? null,
        party_name: c.party_name ?? c.party?.name ?? null,
        votes: Number(c.result.num_ballots),
      })),
      source_label: "Democracy Club",
      source: `https://candidates.democracyclub.org.uk/elections/${id}/`,
    };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Contest assembly
// ---------------------------------------------------------------------------

const REASON_TEXT = {
  RESIGNATION: "the sitting councillor resigned",
  DEATH: "the sitting councillor died",
  DISQUALIFICATION: "the sitting councillor was disqualified",
  ELECTED_SCOTTISH_PARLIAMENT: "the sitting councillor was elected to the Scottish Parliament",
  ELECTED_SENEDD: "the sitting councillor was elected to the Senedd",
  ELECTED_PARLIAMENT: "the sitting councillor was elected to the House of Commons",
  ELECTED_STRATEGIC_AUTHORITY_MAYOR: "the sitting councillor was elected a strategic authority mayor",
  ELECTED_MAYOR: "the sitting councillor was elected mayor",
  FAILURE_TO_ATTEND: "the sitting councillor ceased to be a member through failure to attend",
};

function slugFor(id) {
  const m = id.match(/^local\.([^.]+)\.(.+)\.by\.(\d{4}-\d{2}-\d{2})$/);
  return m ? { council_slug: m[1], ward_slug: m[2], date: m[3], slug: `${m[1]}-${m[2]}-${m[3]}` } : null;
}

/**
 * Everything that needs the network: the ballot record, who is standing, and
 * the ward's prior ordinary result. Kept separate from the projection so that
 * results declared since the last archive refresh can be folded into the swing
 * corpus BEFORE anything is projected off it.
 */
async function gather(ballot, priors, resultRows) {
  const ids = slugFor(ballot.election_id);
  if (!ids) return null;
  const division = ballot.division || {};
  const gss = String(division.official_identifier || "").replace(/^gss:/, "");
  const votingSystem = ballot.voting_system?.slug || null;

  let dc = null;
  let fieldUnavailable = false;
  // A contest that has polled and declared a full result never changes again,
  // so once we have one it is cached permanently. Without this every nightly
  // run re-fetches all ~120 contests; with it, only the live ones move.
  const settledKey = `settled-dc-${ballot.election_id}`;
  const settledFile = path.join(CACHE_DIR, `${settledKey}.json`);
  try {
    dc = existsSync(settledFile)
      ? JSON.parse(readFileSync(settledFile, "utf8"))
      : await getJson(`${DC}${ballot.election_id}/`, `dc-${ballot.election_id}`);
  } catch (e) {
    // A rate-limited fetch is NOT an empty ballot paper. Recorded as unknown
    // so the run reports it and the next one retries, rather than publishing
    // "fewer than two parties on the ballot" for a six-candidate contest.
    fieldUnavailable = true;
    transientFailures.push({ id: ballot.election_id, what: "candidates", message: e.message });
  }
  const candidacies = dc?.candidacies || [];
  const candidates = candidacies.map((c) => ({
    name: c.person?.name ?? null,
    party_name: c.party_name ?? c.party?.name ?? null,
    party: canonParty(c.party_name ?? c.party?.name),
    votes: Number.isFinite(Number(c.result?.num_ballots)) ? Number(c.result.num_ballots) : null,
    // Democracy Club exposes this on the candidacy, not within the optional
    // result object. Keep the nested fallback for any older cached responses.
    elected: c.elected ?? c.result?.elected ?? null,
  }));
  let resultSource = null;
  const row = resultRows.get(ballot.election_id);
  const historicalCandidates = candidatesFromHistoryResult(row);

  // Upstream candidacy records can disappear after polling day even though the
  // result is already present in the durable history archive. Restore the full
  // archived field when that happens, instead of regressing a concluded page to
  // "result awaited". The helper accepts only complete numeric result rows.
  if (ids.date <= today && historicalCandidates.length > candidates.length) {
    candidates.splice(
      0,
      candidates.length,
      ...historicalCandidates.map(({ ballot_name, ...candidate }) => ({
        ...candidate,
        party: canonParty(candidate.party_name),
      })),
    );
    resultSource = row.source || null;
  }

  // Democracy Club can record a by-election's winner before it records the
  // counts. The merged history prefers tracked, hand-verified declarations and
  // lets those durable counts fill that gap. Match every candidate: a partial
  // fill would grade a contest on half a result.
  if (candidates.length && row) {
    const restored = restoreHistoryCandidates(candidates, row);
    if (restored) {
      candidates.splice(0, candidates.length, ...restored);
      resultSource = row.source || null;
    }
  }

  const field = fieldFromCandidates(candidates);

  // Promote to the permanent cache once the result is complete and the poll is
  // comfortably past, so a late correction still has a window to land.
  const declared = candidates.length > 0 && candidates.every((c) => c.votes !== null);
  if (dc && declared && daysAgo(ids.date) > SETTLED_AFTER_DAYS && !existsSync(settledFile)) {
    mkdirSync(CACHE_DIR, { recursive: true });
    writeFileSync(settledFile, JSON.stringify(dc));
  }

  let prior = priors.find({
    council_slug: ids.council_slug,
    ward_slug: ids.ward_slug,
    gss,
    before: ids.date,
  });
  // The two local archives miss whole councils (Dover has no rows at all) and
  // lag the most recent ordinary round, so ask Democracy Club directly for
  // anything better than what they hold.
  // A prior that did not answer is not a prior that does not exist: the archive
  // row it falls back to is thinner (no seat count on multi-member wards) and
  // can be older, so the contest keeps its last good baseline (see main()).
  let priorUnavailable = false;
  const fromDc = await fetchPriorFromDc(ids.council_slug, ids.ward_slug, ids.date, prior?.election_date ?? null, () => {
    priorUnavailable = true;
  });
  if (fromDc) prior = fromDc;

  // A boundary review invalidates the baseline. The divisionset start date is
  // the authoritative test: a prior contest fought before the current set began
  // was fought on different lines, whatever the ward is called now.
  const setStart = division.divisionset?.start_date || null;
  const boundaryChanged = Boolean(prior && setStart && prior.election_date < setStart);

  const resultReview = row?.reviewed_at && row.source === resultSource
    ? { checked_at: row.reviewed_at, accessed_at: row.accessed_at || row.reviewed_at, review_status: row.review_status, note: row.verification_note }
    : null;
  return { ballot, ids, division, gss, setStart, votingSystem, dc, candidates, field, prior, boundaryChanged, fieldUnavailable, priorUnavailable, resultSource, resultReview };
}

/** Restore complete council counts while keeping ambiguous candidate matches unresolved. */
export function restoreHistoryCandidates(candidates, row) {
  const rowCandidates = candidatesFromHistoryResult(row);
  if (!rowCandidates.length) return null;
  // `ballot_name` is the feed's spelling where it differs from the declaration
  // the row was checked against, so a feed typo neither blocks the match nor
  // reaches the page. Party alone cannot pair them in a multi-seat contest,
  // where a party runs several candidates: Castle Bromwich's Jacqueline Sheila
  // Howse is "Shiela" in the feed and one of three Reform UK candidates.
  const byName = new Map(
    rowCandidates.flatMap((candidate) =>
      [candidate.name, candidate.ballot_name].filter(Boolean).map((name) => [normaliseName(name), candidate]),
    ),
  );
  const filled = candidates.map((candidate) => {
    const named = byName.get(normaliseName(candidate.name));
    if (named) return named;
    const party = canonParty(candidate.party_name || candidate.party);
    const matches = rowCandidates.filter((entry) => canonParty(entry.party_name) === party);
    return matches.length === 1 ? matches[0] : null;
  });
  if (!filled.every(Boolean) || new Set(filled).size !== filled.length || filled.length !== rowCandidates.length) return null;
  const agrees = filled.every((source, index) => candidates[index].votes === null || source.votes === candidates[index].votes);
  // Both hand-verified tiers outrank the feed, as they do in the sidecar sweep
  // (scripts/refresh-byelections.mjs). Until 3 November 2026 only the council
  // declaration tier did here, so a hand_verified_two_sources row lost to any
  // feed count it disagreed with: Wychavon Hartlebury's Reform UK 238, the only
  // figure that reconciles with the declared 633 ballot papers, went back to
  // Democracy Club's 248 on the next nightly. Keep ours and print the conflict.
  const verified = isHandVerified(row);
  if (!verified && (!agrees || !candidates.every((candidate) => candidate.votes === null))) return null;
  if (verified && !agrees) {
    const diffs = filled
      .map((source, index) => ({ name: source.name, ours: source.votes, feed: candidates[index].votes }))
      .filter((entry) => entry.feed !== null && entry.feed !== entry.ours)
      .map((entry) => `${entry.name} ${entry.ours} (feed ${entry.feed})`);
    console.warn(`  ! ${row.ballot_paper_id} (kept ${row.review_status}; feed disagrees on ${diffs.join(", ")})`);
  }
  return filled.map(({ ballot_name, ...candidate }) => ({
    ...candidate,
    party: canonParty(candidate.party_name),
    source: row.source,
    accessed_at: row.accessed_at || row.reviewed_at,
  }));
}

/** The pure half: assess, project, grade, and shape the contest file. */
export function assemble(ctx, corpus, demo, holders, published = {}, turnoutFacts = null) {
  const { ballot, ids, division, gss, setStart, votingSystem, dc, candidates, field, prior, boundaryChanged, fieldUnavailable, resultSource } = ctx;

  const reformEntering =
    prior !== null && field.has("Reform UK")
      ? (priorSharesFromCandidates(prior.candidates)["Reform UK"] || 0) < 0.02
      : null;
  const era = prior ? baselineEra(prior.election_date) : null;
  const swing = estimateSwing(corpus, { asOf: ids.date, era, reformEntering });

  const baseline = assessBaseline({ prior, field, swing, votingSystem, boundaryChanged, fieldLocked: dc?.candidates_locked ?? false });
  if (fieldUnavailable) {
    baseline.forecastable = false;
    baseline.blockers = ["The candidate list could not be read from Democracy Club when this page was built, so we do not know who is standing."];
  }

  // Has it polled, and do we have the result?
  const polled = ids.date <= today;
  const declaredCandidates = candidates.filter((c) => c.votes !== null);
  // First preferences can be complete even when transfers elect someone else.
  const haveResult = votingSystem !== "STV" && declaredCandidates.length > 0 && declaredCandidates.length === candidates.length;

  let forecast = null;
  if (baseline.forecastable) {
    const base = priorSharesFromCandidates(prior.candidates);
    const projected = projectContest(base, field, swing);
    const draws = runDraws(projected.central, swing, ids.slug);
    forecast = {
      method: "ward_prior_plus_byelection_swing",
      method_label: `${prior.election_date} ward result plus measured by-election swing`,
      never_blended: true,
      baseline: {
        election_date: prior.election_date,
        seats_contested: priorSeatCount(prior),
        notional_single_seat: (prior.seats_contested ?? 1) > 1,
        shares: base,
        source_label: prior.source_label,
        source: prior.source,
      },
      swing: {
        stratum: swing.stratum,
        stratum_used: swing.stratum_used,
        contests_used: swing.n,
        window_days: swing.window_days,
        logodds_shifts: swing.shifts,
        ratio_at_25pct: swing.ratios,
        entry_shares: swing.entry,
        // The sample size behind each entry share. It was computed and thrown
        // away, so a reader could see that Reform was priced at 25.9% but not
        // whether that rested on five first-time entries or fifty. An audit
        // page that publishes the number without its n is not publishing much.
        entry_counts: swing.entry_counts,
        party_counts: swing.counts,
      },
      central: projected.central,
      win_probability: draws.win_probability,
      bands: draws.bands,
      winner: draws.winner,
      runner_up: draws.runner_up,
      margin_pp: draws.margin_pp,
      leader_probability: draws.leader_probability,
      too_close_to_call: draws.too_close_to_call,
      sigma_inflation: draws.sigma_inflation,
      caveats: projected.notes,
      unpriced_parties: projected.unpriced,
      // Which parties on this ballot rest on an entry prior rather than on the
      // ward's own last result. Machine-readable so the accuracy work can split
      // its error by the two cases, which is how the Brighton miss was found.
      entry_priced_parties: projected.entry_priced ?? [],
      cannot_see: [
        "Candidate quality and local name recognition, which decide more local by-elections than national swing does.",
        "Any ward-level campaign, and which parties actually knocked on doors.",
        turnoutFacts
          ? `Turnout, which across the ${turnoutFacts.n} council by-elections we hold a figure for has run from ` +
            `${turnoutFacts.min}% to ${turnoutFacts.max}%, median ${turnoutFacts.median}%. A small electorate moves fast ` +
            `and nothing here has a view on who turns out.`
          : "Turnout. A small electorate moves fast and nothing here has a view on who turns out.",
      ],
    };
  }

  let result = null;
  // A contest filling several seats has a winner per seat. Until 2 December
  // 2026 this block assumed one, so Castle Bromwich (Solihull, three seats,
  // 26 November) would have printed a "majority" between two Reform UK
  // winners. declaredWinners refuses elected flags that do not match the seats
  // filled; such a contest stays unconcluded rather than publish a guess.
  let won = null;
  if (haveResult) {
    try {
      won = declaredWinners(candidates, ballot.seats_contested ?? 1);
    } catch (error) {
      console.warn(`  ! ${ballot.election_id}: counts present but not published as a result (${error.message})`);
    }
  }
  if (won) {
    const { ordered, shares } = won;
    const multi = won.seats_contested > 1;
    const winnerParty = ordered[0] ? canonParty(ordered[0].party_name) : null;
    const holder = holders[ballot.election_id];
    result = {
      declared: true,
      seats_contested: won.seats_contested,
      shares,
      winner_party: winnerParty,
      winner_candidate: won.winner_candidate,
      // "Other" pools every minor label, so Flintshire People's Voice's 566
      // votes at Higher Kinnerton read as an "Other" win on 92.9%, which was
      // the Heritage Party's 10 added in. Keep the winner's own label and votes.
      winner_party_name: ordered[0]?.party_name ?? null,
      winner_votes: won.winner_votes,
      ...(multi
        ? {
            winners: won.winners.map((c) => ({ name: c.name, party: canonParty(c.party_name), party_name: c.party_name, votes: c.votes })),
            last_seat_margin_votes: won.last_seat_margin_votes,
          }
        : {}),
      runner_up_party: won.runner_up ? canonParty(won.runner_up.party_name) : null,
      majority_votes: won.majority_votes,
      total_votes: won.total_votes,
      source: resultSource || `https://candidates.democracyclub.org.uk/elections/${ballot.election_id}/`,
      // A hold or gain is a one-seat statement; a holder record covers one seat.
      outcome: holder && !multi
        ? winnerParty === holder.party
          ? `${winnerParty} hold`
          : `${winnerParty === "Other" ? ordered[0].party_name : winnerParty} gain from ${holder.party}`
        : null,
      grading: gradeAgainst(published[ids.slug], forecast, shares, field, winnerParty),
      ...(ctx.resultReview || {}),
    };
  }

  // Scottish STV by-elections are declared, but their counts never arrive in
  // the shape the block above needs. Democracy Club records the elected member
  // on the ballots endpoint and the council publishes a declaration, yet no
  // per-candidate total comparable to an FPTP count is ever entered, because
  // under STV the winner emerges after transfers: a single "votes" number would
  // not mean what it means everywhere else on this site. The sidecar fill above
  // cannot rescue them for the same reason, which is why it never has.
  //
  // Left alone this is not a gap that closes itself. On 10 September 2026 six
  // STV contests sat at "Polls closed, result awaited", four of them for 63 to
  // 77 days, each with its winner sitting unmarked in its own candidate list.
  // Not one STV contest in the corpus had ever reached "concluded".
  //
  // So publish the weaker claim and label it as weaker: who won, the turnout
  // where the source reports one, and a link to the declaration. It is less
  // than a result and it must not be graded, ranked or fed to the swing corpus
  // like one. It is still enormously more than "result awaited" three months on.
  let declaration = null;
  if (!result && polled) {
    const winner = candidates.find((c) => c.elected === true);
    if (winner) {
      const dcResults = dc?.results || null;
      declaration = {
        declared: true,
        counts_published: false,
        winner_party: canonParty(winner.party_name),
        winner_candidate: winner.name ?? null,
        turnout_votes: Number.isFinite(Number(dcResults?.num_turnout_reported))
          ? Number(dcResults.num_turnout_reported)
          : null,
        turnout_pct: Number.isFinite(Number(dcResults?.turnout_percentage))
          ? Number(dcResults.turnout_percentage)
          : null,
        source: dcResults?.source || resultSource || `https://candidates.democracyclub.org.uk/elections/${ballot.election_id}/`,
        note:
          votingSystem === "STV"
            ? "This contest was held under the single transferable vote. The returning officer has declared it and our source records who was elected, but not a per-candidate vote total, because the winner is reached through transfers rather than a single count. No shares, forecast grading or swing figure is published for it."
            : "Our source records who was elected but has not yet published the per-candidate vote counts. No shares or forecast grading are published until it does.",
      };
    }
  }

  if (!result && polled && verifiedDeclarations[ballot.election_id]) {
    declaration = verifiedDeclarations[ballot.election_id];
  }
  const status = result ? "concluded" : polled ? "polls_closed" : "upcoming";

  return {
    schema_version: "1.0.0",
    generated_at: new Date().toISOString(),
    slug: ids.slug,
    status,
    contest: {
      ballot_paper_id: ballot.election_id,
      polling_day: ids.date,
      council_slug: ids.council_slug,
      council_name: ballot.organisation?.common_name || ids.council_slug,
      ward_name: division.name || ids.ward_slug,
      ward_slug: ids.ward_slug,
      ward_gss: gss || null,
      division_type: division.division_type || null,
      seats_contested: ballot.seats_contested ?? 1,
      seats_total: division.seats_total ?? null,
      territory: division.territory_code || null,
      voting_system: votingSystem,
      boundary_set_start: setStart,
      boundary_changed_since_prior: boundaryChanged,
      vacancy_reason_code: ballot.by_election_reason || null,
      vacancy_reason: REASON_TEXT[ballot.by_election_reason] || null,
      requires_voter_id: ballot.requires_voter_id ?? null,
      nominations_close: ballot.timetable?.close_of_nominations || null,
      registration_deadline: ballot.timetable?.registration_deadline || null,
      postal_vote_deadline: ballot.timetable?.postal_vote_application_deadline || null,
      // The whole statutory timetable as Democracy Club publishes it (notice,
      // nominations, candidate list, registration, postal, proxy, voter ID
      // certificate, replacement pack). The vote tracker shows these dates
      // and computes none of its own.
      timetable: ballot.timetable || null,
    },
    field: {
      candidate_count: candidates.length,
      locked: dc?.candidates_locked ?? false,
      sopn_published: Boolean(dc?.sopn),
      sopn_url: dc?.sopn?.uploaded_file || dc?.sopn?.source_url || null,
      parties: [...field].sort(),
      candidates,
    },
    previous_holder: holders[ballot.election_id]
      ? { ...holders[ballot.election_id], established: true }
      : {
          established: false,
          note: "We have not established which party held this seat. Local by-elections are usually reported as a gain or a hold, and we will not say which until the previous holder is verified: in a ward that returns several councillors the last ordinary result does not tell you.",
        },
    ward_profile: wardProfile(demo, gss),
    prior_result: prior
      ? {
          election_date: prior.election_date,
          seats_contested: priorSeatCount(prior),
          shares: priorSharesFromCandidates(prior.candidates),
          candidates: prior.candidates,
          source_label: prior.source_label,
          source: prior.source,
          usable_as_baseline: !boundaryChanged,
        }
      : null,
    forecast,
    no_forecast_reason: baseline.forecastable ? null : baseline.blockers,
    result,
    declaration,
    sources: [
      ...(declaration?.review_status === "hand_verified_declaration"
        ? [{ label: "Returning officer declaration (verified)", url: declaration.source }]
        : []),
      ...(result?.review_status === "hand_verified_declaration" && result.source
        ? [{ label: "Returning officer declaration (verified)", url: result.source }]
        : []),
      { label: "Democracy Club, EveryElection", url: `https://elections.democracyclub.org.uk/elections/${ballot.election_id}/` },
      { label: "Democracy Club, candidates", url: `https://candidates.democracyclub.org.uk/elections/${ballot.election_id}/` },
    ],
  };
}

// ---------------------------------------------------------------------------

async function main() {
  console.log(`Local by-election contests, ${from} onward`);
  const history = loadHistory();
  const priors = buildPriorIndex(history);
  const resultRows = new Map(
    history
      .filter((row) => row?.is_by_election && row?.ballot_paper_id)
      .map((row) => [row.ballot_paper_id, row]),
  );
  console.log(`  history: ${history.length} rows, ${priors.ordinaryCount} wards with an ordinary result`);

  const holders = loadHolders();
  console.log(`  verified seat holders: ${Object.keys(holders).length}`);
  const demo = loadWardDemographics();
  console.log(`  ward demographics: ${Object.keys(demo.wards).length} wards`);

  const ballots = await fetchScheduledBallots();
  console.log(`  ${ballots.length} scheduled ballots`);

  // Pass one: everything that touches the network.
  const gathered = [];
  for (const b of ballots.sort((x, y) => x.poll_open_date.localeCompare(y.poll_open_date))) {
    const ctx = await gather(b, priors, resultRows);
    if (ctx) gathered.push(ctx);
  }

  // Pass one-and-a-half: retry the candidate fetches that got no answer.
  //
  // The sweep is several hundred requests over about eight minutes and
  // Democracy Club rate-limits its tail, so a handful of ballots lose their
  // candidate list to a 429 that outlives the backoff in getJson. A lost list
  // is not cosmetic: the contest is written with an empty field and its page
  // tells readers we do not know who is standing. On 26 September 2026 three
  // were lost, and one of them, North West Leicestershire's Long Whatton and
  // Diseworth, polls on 1 October. Its page said the field was unknown while
  // Democracy Club held a locked six-candidate SOPN that answered a single
  // curl instantly.
  //
  // The end-of-run warning already said "re-run to pick them up", and a re-run
  // by hand recovered all three on the first attempt. So do it here rather
  // than depend on somebody reading a warning in a log, in a step that is
  // deliberately soft and therefore never fails the build. By this point the
  // burst is over, so the retry is a few paced requests against a recovered
  // endpoint.
  const lostCandidates = [...new Set(transientFailures.filter((t) => t.what === "candidates").map((t) => t.id))];
  if (lostCandidates.length) {
    // Clear their first-attempt entries before retrying. gather() re-records
    // anything that fails again, so leaving these behind would exit 2 on a run
    // that actually recovered, and exit 2 is the signal the publisher's soft
    // step reports. A recovered run should look recovered.
    for (let i = transientFailures.length - 1; i >= 0; i--) {
      const t = transientFailures[i];
      if (t.what === "candidates" && lostCandidates.includes(t.id)) transientFailures.splice(i, 1);
    }
    // Worded to avoid the phrase the failure block below uses. A log line that
    // matches the grep for "got no answer" while reporting a recovery makes the
    // run look like it failed when it fixed itself.
    console.log(`\n  retrying ${lostCandidates.length} candidate list(s) the sweep could not fetch`);
    for (const b of ballots.filter((x) => lostCandidates.includes(x.election_id))) {
      // resultRows is not optional: gather() dereferences it for the history
      // fallback. The rebase that brought that parameter in merged this file
      // without a conflict, because the two changes sit on different lines,
      // and left this call passing two arguments. It would have thrown on the
      // first rate-limited fetch, which is most nights.
      const ctx = await gather(b, priors, resultRows);
      if (!ctx) continue;
      const at = gathered.findIndex((g) => g.ballot.election_id === b.election_id);
      if (at >= 0) gathered[at] = ctx;
      else gathered.push(ctx);
    }
  }

  // Results declared since the archive was last refreshed are folded into the
  // corpus before anything is projected off it. The archive rebuild runs on the
  // server on its own schedule, so without this the model is systematically a
  // round or two behind the results it has already fetched and is displaying:
  // the corpus stopped at 13 August while the pages carried the 20 August round.
  const fresh = [];
  const known = new Set(priors.byelectionRows.map((r) => r.ballot_paper_id));
  for (const ctx of gathered) {
    if (known.has(ctx.ballot.election_id)) continue;
    if (ctx.votingSystem === "STV") continue;
    const withVotes = ctx.candidates.filter((c) => c.votes !== null);
    if (!ctx.candidates.length || withVotes.length !== ctx.candidates.length) continue;
    if (!ctx.prior || ctx.boundaryChanged) continue;
    fresh.push({
      ballot_paper_id: ctx.ballot.election_id,
      election_date: ctx.ids.date,
      tier: "local",
      council_slug: ctx.ids.council_slug,
      ward_slug: ctx.ids.ward_slug,
      is_by_election: true,
      candidates: ctx.candidates,
      _prior: ctx.prior,
    });
  }

  // Tonight's gathered priors override the committed files they will replace.
  const pagePriors = loadPagePriors();
  for (const ctx of gathered) {
    pagePriors.set(ctx.ballot.election_id, { gss: ctx.gss || null, prior: ctx.prior, usable: !ctx.boundaryChanged });
  }
  const corpus = buildSwingCorpus([...priors.byelectionRows, ...fresh], corpusPriorFinder(priors, pagePriors));
  console.log(
    `  swing corpus: ${corpus.length} by-elections paired with a prior ward result` +
      (fresh.length ? `, including ${fresh.length} declared since the archive was last rebuilt` : ""),
  );
  console.log(`  newest contest in the corpus: ${corpus.at(-1)?.date ?? "none"}`);

  const bt = backtest(corpus);
  // The pooled variant of the same backtest: identical corpus, stratification
  // off. Published on /methodology/local-by-elections/ as the evidence that
  // the era-and-Reform-entry comparison groups earn their place, rather than
  // asking readers to take the design on trust.
  const btPooled = backtest(corpus, { stratify: false });
  console.log(
    `  back-test, all time: n=${bt.n}, MAE ${bt.mae_pp === null ? "n/a" : bt.mae_pp.toFixed(2)}pp, winner ${bt.winner_called}/${bt.n}`,
  );
  console.log(
    `  back-test, since ${bt.recent_since}: n=${bt.recent.n}, MAE ${bt.recent.mae_pp?.toFixed(2)}pp, ` +
      `winner ${bt.recent.winner_called}/${bt.recent.n} (${(bt.recent.winner_called_pct * 100).toFixed(1)}%), ` +
      `excluding too-close ${bt.recent.confident_called}/${bt.recent.confident_n}`,
  );
  for (const b of bt.calibration) {
    console.log(`    said ${(b.from * 100).toFixed(0)}-${(b.to * 100).toFixed(0)}%: n=${b.n}, right ${(b.observed * 100).toFixed(0)}%`);
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const written = new Set();
  let forecast = 0;
  const { doc: publishedDoc, forecasts: published } = loadPublished();
  const existingContests = new Map();
  if (existsSync(OUT_DIR)) {
    for (const file of readdirSync(OUT_DIR).filter((name) => name.endsWith(".json") && !name.startsWith("_"))) {
      const existing = JSON.parse(readFileSync(path.join(OUT_DIR, file), "utf8"));
      if (existing.slug) existingContests.set(existing.slug, existing);
    }
    if (PRESERVE_FORECASTS) console.log(`  preserving forecast outputs for ${existingContests.size} existing contests`);
  }

  // The caveat used to assert that council by-elections "routinely fall below a
  // quarter of the electorate". Measured across the corpus on 28 August 2026
  // that was simply false: the median is 32% and only a quarter of contests are
  // under 25%. Deriving it means the sentence cannot drift away from the data
  // again.
  const turnouts = history
    .filter((r) => r.is_by_election && typeof r.turnout_pct === "number" && r.turnout_pct > 0)
    .map((r) => r.turnout_pct)
    .sort((a, b) => a - b);
  const turnoutFacts = turnouts.length >= 20
    ? {
        n: turnouts.length,
        min: Math.round(turnouts[0] * 100),
        max: Math.round(turnouts[turnouts.length - 1] * 100),
        median: Math.round(turnouts[turnouts.length >> 1] * 100),
      }
    : null;
  let snapshotsWritten = 0;
  for (const ctx of gathered) {
    const contest = assemble(ctx, corpus, demo, holders, published, turnoutFacts);
    if (!contest) continue;

    // A release-readiness data repair may need fresh statuses, declared
    // results and corpus facts without silently republishing a different
    // forecast. Preserve the prior forecast verbatim, replacing only the
    // corpus-derived turnout sentence whose source data this run validates.
    if (PRESERVE_FORECASTS) {
      const existing = existingContests.get(contest.slug);
      if (existing) {
        const freshTurnout = contest.forecast?.cannot_see?.find((line) => line.startsWith("Turnout, which across the "));
        contest.forecast = existing.forecast;
        contest.no_forecast_reason = existing.no_forecast_reason;
        contest.prior_result = existing.prior_result;
        if (freshTurnout && contest.forecast?.cannot_see) {
          contest.forecast.cannot_see = contest.forecast.cannot_see.map((line) =>
            line.startsWith("Turnout, which across the ") ? freshTurnout : line,
          );
        }
        if (contest.result) {
          // assemble() grades against the freshly calculated projection. A
          // data-only run replaces that projection with the published one, so
          // its grade must also stay paired with the forecast readers saw.
          contest.result.grading = existing.result
            ? existing.result.grading
            : gradeAgainst(
                published[contest.slug],
                contest.forecast,
                contest.result.shares,
                new Set(contest.field.parties),
                contest.result.winner_party,
              );
        }
      } else {
        contest.forecast = null;
        contest.no_forecast_reason = [
          "Forecast not generated during a data-only refresh.",
        ];
        if (contest.result) contest.result.grading = null;
      }
    }

    // A candidate list Democracy Club did not return is unknown, not empty, and
    // tonight's rebuild of this contest is the weaker of the two copies we hold.
    // On 20 October 2026 one timeout on Newcastle-under-Lyme Town left a declared
    // contest graded against its published snapshot but with no forecast, the
    // test gate refused it, and nothing deployed that night. Keep what the last
    // good build knew: its field, result and declaration where tonight found
    // none (an STV winner is only ever read from that candidate list), and its
    // assessment whole (forecast, the prior it rests on and the boundary test it
    // passed). Mixing tonight's degraded boundary read with last night's
    // forecast is how a rate-limited run publishes a projection across a
    // boundary change.
    //
    // The same holds when only the prior failed to load (Democracy Club began
    // refusing unauthenticated requests on about 28 November 2026): tonight's
    // fallback baseline came from the thinner archive, so on 10 December a run
    // stripped the seat count from multi-member priors and would have rebuilt
    // forecasts on them. And a candidate list that did not load is kept even
    // when a declaration did, which on the same run emptied the field of two
    // declared STV contests.
    const existing =
      !PRESERVE_FORECASTS && (ctx.fieldUnavailable || ctx.priorUnavailable) ? existingContests.get(contest.slug) : null;
    if (existing && ctx.fieldUnavailable) {
      if (existing.field?.candidate_count > 0) {
        contest.field = existing.field;
        if (!existing.forecast) contest.no_forecast_reason = existing.no_forecast_reason;
      }
      if (!contest.result && !contest.declaration) {
        contest.result = existing.result;
        contest.declaration = existing.declaration;
        if (existing.result) contest.status = existing.status;
      }
    }
    if (existing && !existing.forecast && existing.prior_result) {
      // Keep the assessment whole, as below: tonight's projection rests on the
      // fallback baseline this replaces, so it goes with it.
      contest.forecast = null;
      contest.no_forecast_reason = existing.no_forecast_reason;
      contest.prior_result = existing.prior_result;
      contest.contest.boundary_changed_since_prior = existing.contest.boundary_changed_since_prior;
    }
    if (existing) {
      if (existing.forecast) {
        contest.forecast = existing.forecast;
        contest.no_forecast_reason = existing.no_forecast_reason;
        contest.prior_result = existing.prior_result;
        contest.contest.boundary_changed_since_prior = existing.contest.boundary_changed_since_prior;
        if (contest.result) {
          contest.result.grading =
            existing.result?.grading ??
            gradeAgainst(
              published[contest.slug],
              contest.forecast,
              contest.result.shares,
              new Set(contest.field.parties),
              contest.result.winner_party,
            );
        }
        console.log(
          `  kept the last good build of ${contest.slug}: its ${ctx.fieldUnavailable ? "candidate list" : "prior result"} did not load`,
        );
      }
    }

    // Snapshot the projection while the contest is still ahead of us. The last
    // run before polling day is the one that matters, and it is the one this
    // will have left behind. A contest that has polled is never rewritten: that
    // is the whole point, and rewriting it would quietly restore the drift this
    // file exists to stop.
    if (
      publishedDoc &&
      !PRESERVE_FORECASTS &&
      !ctx.fieldUnavailable &&
      contest.forecast &&
      contest.contest.polling_day > today &&
      !published[contest.slug]
    ) {
      const f = contest.forecast;
      published[contest.slug] = {
        ...(published[contest.slug] || {}),
        captured_at: today,
        page: `https://ukelections.co.uk/by-elections/local/${contest.slug}/`,
        verdict: f.too_close_to_call ? "Too close to call" : `${f.winner} favoured`,
        projected_winner: f.winner,
        leader_probability_pct: Math.round(f.leader_probability * 100),
        too_close_to_call: Boolean(f.too_close_to_call),
        central_pct: Object.fromEntries(
          Object.entries(f.central)
            .filter(([, v]) => v > 0)
            .map(([q, v]) => [q, Number((v * 100).toFixed(1))]),
        ),
      };
      snapshotsWritten += 1;
    }
    writeFileSync(path.join(OUT_DIR, `${contest.slug}.json`), `${JSON.stringify(contest, null, 2)}\n`);
    written.add(`${contest.slug}.json`);
    if (contest.forecast) forecast += 1;
    const tag = contest.forecast
      ? `${contest.forecast.winner} ${(contest.forecast.central[contest.forecast.winner] * 100).toFixed(1)}%`
      : `no forecast (${contest.no_forecast_reason.length})`;
    console.log(`  ${contest.contest.polling_day} ${contest.contest.council_name} / ${contest.contest.ward_name}: ${tag}`);
  }

  // An offline, data-only repair can have a shorter cached future horizon than
  // the last successful online run. Never interpret that missing cache as a
  // cancellation and delete a still-upcoming published contest. The next
  // online refresh remains responsible for confirming, updating or removing it.
  if (PRESERVE_FORECASTS) {
    for (const [slug, existing] of existingContests) {
      const file = `${slug}.json`;
      if (written.has(file)) continue;
      written.add(file);
      if (existing.forecast) forecast += 1;
      console.log(`  preserved uncached contest ${file}`);
    }
  }

  // Retain previously published routes. Missing fetches and age alone do not
  // establish cancellation or justify deleting an indexed result archive.
  for (const [slug, existing] of existingContests) {
    const file = `${slug}.json`;
    if (written.has(file)) continue;
    written.add(file);
    if (existing.forecast) forecast += 1;
  }

  if (publishedDoc) {
    publishedDoc.forecasts = published;
    writeFileSync(PUBLISHED_PATH, `${JSON.stringify(publishedDoc, null, 2)}\n`);
    console.log(`  snapshotted ${snapshotsWritten} projection(s) as published; ${Object.keys(published).length} held`);
  }

  writeFileSync(
    path.join(OUT_DIR, "_meta.json"),
    `${JSON.stringify(
      {
        generated_at: new Date().toISOString(),
        window_from: from,
        contests: written.size,
        forecast_count: forecast,
        corpus_size: corpus.length,
        corpus_newest: corpus.at(-1)?.date ?? null,
        corpus_oldest: corpus[0]?.date ?? null,
        backtest: {
          n: bt.n,
          mae_pp: bt.mae_pp,
          winner_called: bt.winner_called,
          winner_called_pct: bt.winner_called_pct,
          reform_bias_pp: bt.reform_bias_pp,
          reform_n: bt.reform_n,
          recent_since: bt.recent_since,
          recent: bt.recent,
        },
        calibration_table: bt.calibration,
        method_comparison: {
          note: "Same corpus, same window, one switch: the stratified method measures swing only from by-elections in the same era and the same Reform-entry condition; pooled uses every paired contest at once.",
          stratified: bt.recent,
          pooled: btPooled.recent,
        },
        party_accuracy: bt.party_accuracy,
        sigma_inflation: SIGMA_INFLATION,
        method_note:
          "One method, never blended: the ward's own last ordinary result moved by the median swing measured across recent council by-elections that we hold a paired prior result for. Contests without a like-for-like baseline get no number.",
      },
      null,
      2,
    )}\n`,
  );
  console.log(`  wrote ${written.size} contests, ${forecast} with a projection`);
  if (transientFailures.length) {
    console.warn(`\n  ${transientFailures.length} request(s) got no answer and were NOT recorded as absence:`);
    for (const t of transientFailures) console.warn(`    ${t.what}: ${t.id}`);
    console.warn("  Re-run to pick them up. Failures are deliberately not cached.");
    process.exitCode = 2;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => {
  console.error(e);
  process.exit(1);
});
