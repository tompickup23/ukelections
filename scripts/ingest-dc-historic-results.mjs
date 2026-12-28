#!/usr/bin/env node
// Bulk ingest historic election results from Democracy Club results API.
// Filter to our 165 May 2026 council/area groups, parse out ward + date,
// persist as data/history/dc-historic-results.json keyed by ballot_paper_id.
//
// Provenance: snapshot_id + sha256 + retrieved_at + licence on the bundle.
// Per-result `source` URL is the official council declaration PDF.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { completeSlate, indexHistory, wardEditions } from "./lib/ward-history-2027.mjs";
import { dcAuthHeaders } from "./lib/dc-auth.mjs";

const API = "https://candidates.democracyclub.org.uk/api/next/results/";
const PAGE_SIZE = 200;
const PAGE_DELAY_MS = 2500;
const MAX_RETRIES = 6;
const USER_AGENT = "ukelections.co.uk historic results ingest (contact: tom@ukelections.co.uk)";
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const CACHE_DIR = path.join(ROOT, ".cache/dc-results");
// The page cache exists to resume a long paged fetch, not to freeze one. It had
// no expiry: every page was written on 26 Apr 2026 and replayed unchanged every
// night for four months, with the last cached page carrying next:null so the
// loop never even looked for newer pages. That, not any lag at Democracy Club,
// is why this file's newest result sat at 23 Apr 2026 all summer. Pages older
// than the TTL are refetched; --fresh ignores the cache entirely.
const ttlArg = process.argv.find((a) => a.startsWith("--cache-ttl-hours="));
const CACHE_TTL_MS = (ttlArg ? Number(ttlArg.split("=")[1]) : 20) * 3600 * 1000;
const IGNORE_CACHE = process.argv.includes("--fresh");
const SCOPE_PATH = path.join(ROOT, "data/identity/wards-may-2026.json");
const APPENDS_PATH = path.join(ROOT, "data/history/byelection-appends.json");
// --scope=2027 keeps every local result, any year, for the councils voting on
// 6 May 2027 (verified and not yet verified, England and Wales), and writes it
// to its own file. The default scope is the May 2026 councils, and its output
// feeds the nightly models, so the 2027 run must never write over it: adding
// another 130 councils' 2016-23 rows would quietly change the by-election
// corpus and every fit that reads the whole file.
const SCOPE_2027 = process.argv.includes("--scope=2027");
const COUNCILS_2027_PATH = path.join(ROOT, "data/identity/councils-2027.json");
const BASELINES_2027_PATH = path.join(ROOT, "data/identity/councils-2027-baselines.json");
const OUT = path.join(ROOT, SCOPE_2027 ? "data/history/dc-historic-results-2027.json" : "data/history/dc-historic-results.json");

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function classifyBallotId(ballotId) {
  // local.adur.buckingham.2022-05-05 → tier=local council=adur ward=buckingham date=2022-05-05
  // local.adur.buckingham.by.2024-03-14 → tier=local council=adur ward=buckingham date=2024-03-14 by-election=true
  // mayor.croydon.2022-05-05 → tier=mayor council=croydon date=2022-05-05
  // sp.c.aberdeen-central.2021-05-06 → tier=sp.c council=null ward=aberdeen-central date=2021-05-06
  const parts = String(ballotId || "").split(".");
  const date = parts[parts.length - 1];
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const isBy = parts[parts.length - 2] === "by";
  const tier = parts[0];
  let council = null;
  let ward = null;
  if (tier === "local") {
    council = parts[1];
    ward = parts.slice(2, isBy ? -2 : -1).join(".");
  } else if (tier === "mayor" || tier === "pcc") {
    council = parts[1];
  } else if (tier === "senedd" || tier === "sp" || tier === "parl") {
    ward = parts.slice(1, isBy ? -2 : -1).join(".");
  }
  return { tier, council, ward, date, year: parseInt(date.slice(0, 4), 10), is_by_election: isBy };
}

async function fetchPage(url, attempt = 1) {
  const res = await fetch(url, { headers: { "user-agent": USER_AGENT, accept: "application/json", ...dcAuthHeaders(url) } });
  if (res.status === 429 || res.status >= 500) {
    if (attempt > MAX_RETRIES) throw new Error(`DC results API ${res.status} after ${attempt} attempts on ${url}`);
    const wait = Math.min(60000, 5000 * 2 ** (attempt - 1));
    process.stderr.write(`  rate-limited (${res.status}), backing off ${wait}ms (attempt ${attempt})\n`);
    await sleep(wait);
    return fetchPage(url, attempt + 1);
  }
  if (!res.ok) throw new Error(`DC results API ${res.status} ${res.statusText} on ${url}`);
  return res.json();
}

async function fetchAll() {
  mkdirSync(CACHE_DIR, { recursive: true });
  let url = `${API}?page_size=${PAGE_SIZE}`;
  const all = [];
  let expected;
  let page = 0;
  while (url) {
    page += 1;
    const cachePath = path.join(CACHE_DIR, `page-${String(page).padStart(4, "0")}.json`);
    let body;
    const fresh = existsSync(cachePath) && Date.now() - statSync(cachePath).mtimeMs < CACHE_TTL_MS;
    if (fresh && !IGNORE_CACHE) {
      body = JSON.parse(readFileSync(cachePath, "utf8"));
      process.stderr.write(`page ${page}: cached (${body.results.length})\n`);
    } else {
      body = await fetchPage(url);
      writeFileSync(cachePath, JSON.stringify(body));
      process.stderr.write(`page ${page}: +${body.results.length} (total ${all.length + body.results.length}/${body.count})\n`);
      await sleep(PAGE_DELAY_MS);
    }
    if (process.argv.includes("--model-inputs")) {
      expected ??= body.count;
      if (expected !== body.count || (!body.next && all.length + body.results.length !== expected)) {
        throw Error("DC pagination changed during the snapshot. Retry with --fresh.");
      }
    }
    all.push(...body.results);
    url = body.next ? body.next.replace(/^http:/, "https:") : null;
  }
  return all;
}

function compactCandidate(c) {
  return {
    person_id: c.person?.id ?? null,
    name: c.person?.name || null,
    party_name: c.party?.name || null,
    party_ec_id: c.party?.ec_id || null,
    votes: c.num_ballots ?? null,
    elected: c.elected,
  };
}

function compactResult(r) {
  const ballotId = r.ballot?.ballot_paper_id || null;
  const cls = ballotId ? classifyBallotId(ballotId) : null;
  return {
    ballot_paper_id: ballotId,
    election_date: cls?.date || null,
    year: cls?.year || null,
    tier: cls?.tier || null,
    council_slug: cls?.council || null,
    ward_slug: cls?.ward || null,
    is_by_election: cls?.is_by_election || false,
    turnout_votes: r.num_turnout_reported ?? null,
    turnout_pct: r.turnout_percentage ? Number(r.turnout_percentage) / 100 : null,
    spoilt_ballots: r.num_spoilt_ballots ?? null,
    electorate: r.total_electorate ?? null,
    source: r.source || null,
    candidates: (r.candidate_results || []).map(compactCandidate),
  };
}

// Our council slug → Democracy Club's, where they differ.
const DC_SLUG_2027 = { "folkestone-and-hythe": "folkestone-hythe", "vale-of-glamorgan": "the-vale-of-glamorgan" };

function load2027Councils() {
  const c = JSON.parse(readFileSync(COUNCILS_2027_PATH, "utf8"));
  const rows = [
    ...c.councils.filter((x) => x.nation !== "S").map((x) => ({ ...x, verified: true })),
    ...c.not_verified.map((x) => ({ ...x, nation: "E", verified: false })),
  ];
  return rows.map((x) => ({ ...x, dc_slug: DC_SLUG_2027[x.slug] || x.slug }));
}

// Per council: the most recent ordinary (non-by-election) local poll in the
// DC results, and how complete it is. This is what a 2027 baseline needs: the
// 2023 cohort's ward results for all-out councils, and the year each ward's
// seat was last filled for thirds and halves councils.
function summarise2027(councils, results) {
  const byCouncil = new Map();
  for (const r of results) {
    if (r.tier !== "local" || !r.council_slug) continue;
    if (!byCouncil.has(r.council_slug)) byCouncil.set(r.council_slug, []);
    byCouncil.get(r.council_slug).push(r);
  }
  return councils.map((c) => {
    const rows = byCouncil.get(c.dc_slug) || [];
    const ordinary = rows.filter((r) => !r.is_by_election);
    const dates = [...new Set(ordinary.map((r) => r.election_date))].sort();
    const polls = dates.map((d) => {
      const ballots = ordinary.filter((r) => r.election_date === d);
      return {
        date: d,
        ballots: ballots.length,
        elected: ballots.reduce((s, r) => s + r.candidates.filter((x) => x.elected).length, 0),
        ballots_with_votes: ballots.filter((r) => r.candidates.some((x) => x.votes != null)).length,
      };
    });
    // Welsh councils and the unitaries first elected in 2022 are on a
    // five-year first term, so their baseline is the 2022 poll.
    const baselineFrom = c.nation === "W" || polls.at(-1)?.date?.startsWith("2022") ? "2022-01-01" : "2023-01-01";
    const sinceBaseline = polls.filter((p) => p.date >= baselineFrom);
    // The poll a 2027 forecast starts from: the last whole-council poll for an
    // all-out council, the 2023 poll for one electing by thirds or halves (the
    // seats won then are the seats up in 2027).
    const allOut = /all/i.test(c.cycle || "");
    const baseline = allOut ? sinceBaseline.at(-1) : polls.find((p) => p.date.startsWith("2023"));
    const expected = allOut ? c.total_seats?.value : c.seats_up?.value;
    // DC's results endpoint lists contested ballots only, so a shortfall here
    // may be uncontested wards, unfilled seats or a missing result. Not
    // resolved in this file; it is a thing to check, not a figure to publish.
    const shortfall = baseline && expected != null ? expected - baseline.elected : null;
    return {
      slug: c.slug,
      dc_slug: c.dc_slug,
      name: c.name,
      nation: c.nation,
      verified_2027: c.verified,
      cycle: c.cycle || null,
      total_seats: c.total_seats?.value ?? null,
      seats_up_2027: c.seats_up?.value ?? null,
      dc_ordinary_polls: polls,
      latest_ordinary_poll: polls.at(-1)?.date || null,
      has_ordinary_poll_since_2022: sinceBaseline.length > 0,
      baseline_poll: baseline?.date || null,
      baseline_elected: baseline?.elected ?? null,
      baseline_seats_expected: expected ?? null,
      baseline_seat_shortfall: shortfall,
      by_elections: rows.length - ordinary.length,
    };
  });
}

async function main2027() {
  const councils = load2027Councils();
  const target = new Set(councils.map((c) => c.dc_slug));
  process.stderr.write(`2027 scope: ${target.size} councils (England and Wales, verified and not).\n`);
  const raw = await fetchAll();
  process.stderr.write(`Fetched ${raw.length} raw results.\n`);
  const inScope = raw
    .map(compactResult)
    .filter((r) => r.ballot_paper_id && r.election_date && r.tier === "local" && target.has(r.council_slug));
  const sha = createHash("sha256").update(JSON.stringify(inScope)).digest("hex");
  const byYear = {};
  for (const r of inScope) byYear[r.year] = (byYear[r.year] || 0) + 1;
  const retrievedAt = new Date().toISOString();
  const snapshot = {
    snapshot_id: `dc-historic-results-2027-${sha.slice(0, 12)}`,
    source_name: "Democracy Club Candidates API, results endpoint",
    source_url: API,
    retrieved_at: retrievedAt,
    sha256: sha,
    licence: "Contest and result data from Democracy Club, which must be credited wherever it is used. Its candidates site states CC BY 4.0 and its Who Can I Vote For site states CC BY-SA; which applies is not yet confirmed. Party metadata from the Electoral Commission (OGL).",
    quality_status: "imported_quarantined",
    review_notes: "Every local result, any year, for the councils in data/identity/councils-2027.json (councils and not_verified, Scotland excluded). Not read by the nightly models.",
  };
  if (process.argv.includes("--model-inputs")) {
    // Do not change the ward builder's local-only results array, hash or
    // tracked council summary. The engine adds these reference polls on load.
    const references = raw.map(compactResult).filter(r =>
      (r.tier === "parl" && r.election_date === "2024-07-04") ||
      (r.tier === "local" && r.election_date === "2025-05-01" && !r.is_by_election && !target.has(r.council_slug))
    ).filter(completeSlate);
    const ge = references.filter(r => r.tier === "parl");
    if (new Set(ge.map(r => r.ballot_paper_id)).size !== 650 || ge.length !== 650) throw Error("Incomplete GE2024");
    const read = name => JSON.parse(readFileSync(path.join(ROOT, "data/identity", name), "utf8")).wards;
    const wards = read("wards-2027.json"), baselines = read("wards-2027-baselines.json");
    const appends = JSON.parse(readFileSync(APPENDS_PATH, "utf8")).results;
    const editions = wardEditions(ROOT);
    const indexes = indexHistory(inScope, wards, baselines, editions, appends);
    const codes = new Map(read("wards-may-2026.json").filter(w => w.tier === "local" && /^E58[0-9]{6}$/.test(w.gss_code))
      .map(w => [w.ballot_paper_id, w.gss_code]));
    for (const [code, ids] of Object.entries(indexes.by_code)) {
      for (const id of ids) {
        if (codes.has(id) && codes.get(id) !== code) throw Error("Inconsistent ward code " + id);
        codes.set(id, code);
      }
    }
    const archive = raw.map(compactResult).map(r => {
      const code = r.tier === "local" && (codes.get(r.ballot_paper_id) ||
        editions.get(r.year)?.(r.council_slug, r.ward_slug));
      return { ...r, gss: code || null };
    });
    if (new Set(archive.map(r => r.ballot_paper_id)).size !== archive.length) throw Error("Duplicate DC ballot");
    writeFileSync(path.join(ROOT, ".cache/dc-archive.json"), JSON.stringify(archive));
    const model = { snapshot, election_date_target: "2027-05-06", raw_results_fetched: raw.length,
      by_year: byYear, results: inScope, references, ...indexes };
    writeFileSync(OUT, JSON.stringify(model));
    console.log("Model history:", inScope.length, "local ballots,", references.length, "references,",
      Object.keys(indexes.by_ward_slug).length, "current wards,", Object.keys(indexes.held).length, "held for review");
    return;
  }
  mkdirSync(path.dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ snapshot, election_date_target: "2027-05-06", raw_results_fetched: raw.length, by_year: byYear, results: inScope }));

  const summary = summarise2027(councils, inScope);
  const missing = summary.filter((s) => !s.has_ordinary_poll_since_2022);
  writeFileSync(
    BASELINES_2027_PATH,
    JSON.stringify(
      {
        snapshot: { ...snapshot, note: "Summary of the 2027-scope results file, which is gitignored. One row per council." },
        totals: {
          councils: summary.length,
          with_ordinary_poll_since_2022: summary.length - missing.length,
          without: missing.length,
        },
        councils: summary,
      },
      null,
      2,
    ) + "\n",
  );
  process.stdout.write(`\nWrote ${OUT} (${inScope.length} results) and ${BASELINES_2027_PATH}\n`);
  process.stdout.write(`Councils with an ordinary poll since 2022 in DC: ${summary.length - missing.length} of ${summary.length}\n`);
  if (missing.length) process.stdout.write(`Without: ${missing.map((s) => s.slug).join(", ")}\n`);
  for (const [y, n] of Object.entries(byYear).sort()) process.stdout.write(`  ${y}: ${n}\n`);
}

async function main() {
  if (SCOPE_2027) return main2027();
  if (process.argv.includes("--model-inputs")) throw Error("--model-inputs requires --scope=2027");
  process.stderr.write(`Loading scope identity ...\n`);
  const identity = JSON.parse(readFileSync(SCOPE_PATH, "utf8"));
  const targetCouncils = new Set(identity.wards.map((w) => w.council_slug).filter(Boolean));
  const targetTiers = new Set(identity.wards.map((w) => w.tier));
  process.stderr.write(`Targeting ${targetCouncils.size} council slugs across ${targetTiers.size} tiers.\n`);

  process.stderr.write(`Fetching DC results ...\n`);
  const raw = await fetchAll();
  process.stderr.write(`Fetched ${raw.length} raw results.\n`);

  // Filter + compact
  const compact = raw.map(compactResult).filter((r) => r.ballot_paper_id && r.election_date);
  const inScope = compact.filter((r) => {
    // Always keep parl (Westminster) results — needed for stale-baseline GE2024 fallback
    // and Senedd super-constituency baselines.
    if (r.tier === "parl" || r.tier === "parl-by") return true;
    if (!targetTiers.has(r.tier)) {
      // Also allow tiers like sp.c, sp.r, senedd which our identity has as 'holyrood' / 'senedd'
      if (r.tier === "sp" && targetTiers.has("holyrood")) return true;
      if (r.tier === "senedd" && targetTiers.has("senedd")) return true;
      return false;
    }
    if (r.tier === "local" || r.tier === "mayor" || r.tier === "pcc") {
      // Keep results from May 2026 scope councils for ward-level baselines AND
      // ALL May 2024-2026 results from any council slug for the parent-county
      // 2025-baseline fallback (used to factor Reform's 2025 county breakthroughs
      // into district-level 2026 predictions where the district's parent county
      // had elections in 2025).
      if (targetCouncils.has(r.council_slug)) return true;
      if (r.year >= 2024 && r.year <= 2026) return true;
      return false;
    }
    return true; // senedd / holyrood — keep all (national)
  });

  // -------------------------------------------------------------------------
  // Fold in the by-election sidecar. The *ballots* endpoint carries a by-election
  // result as soon as the returning officer publishes it, days before the
  // *results* endpoint this script reads transcribes it, so
  // scripts/refresh-byelections.mjs sweeps it weekly. That sweep used to write
  // straight into this script's output file, and this script overwrote it every
  // night: six contests ingested on 14 Aug 2026 were gone by the 15th, with the
  // sweep's own dead-man monitor still green. The sweep now keeps a tracked
  // sidecar and we merge it here, so a rebuild cannot drop it. DC rows win on
  // conflict: they carry turnout and the declaration-PDF source URL.
  // -------------------------------------------------------------------------
  let sidecarMerged = 0;
  if (existsSync(APPENDS_PATH)) {
    const sidecar = JSON.parse(readFileSync(APPENDS_PATH, "utf8"));
    const seen = new Set(inScope.map((r) => r.ballot_paper_id));
    for (const row of sidecar.results || []) {
      if (!row.ballot_paper_id || seen.has(row.ballot_paper_id)) continue;
      inScope.push(row);
      seen.add(row.ballot_paper_id);
      sidecarMerged += 1;
    }
    process.stderr.write(
      `Merged ${sidecarMerged} by-election rows from the sidecar (${(sidecar.results || []).length} held).\n`,
    );
  } else {
    process.stderr.write(`No by-election sidecar at ${APPENDS_PATH}; skipping merge.\n`);
  }

  // Index
  const byBallot = {};
  const byCouncil = {};
  const byWardSlug = {};
  for (const r of inScope) {
    byBallot[r.ballot_paper_id] = r;
    if (r.council_slug) {
      const k = `${r.tier}::${r.council_slug}`;
      if (!byCouncil[k]) byCouncil[k] = [];
      byCouncil[k].push(r.ballot_paper_id);
    }
    if (r.council_slug && r.ward_slug) {
      const k = `${r.tier}::${r.council_slug}::${r.ward_slug}`;
      if (!byWardSlug[k]) byWardSlug[k] = [];
      byWardSlug[k].push(r.ballot_paper_id);
    }
  }

  // Coverage stats vs identity
  const wardsWithAnyHistory = new Set();
  const wardsWithCycleHistory = new Set(); // had a non-by-election result
  for (const r of inScope) {
    if (r.council_slug && r.ward_slug) {
      const k = `${r.tier}::${r.council_slug}::${r.ward_slug}`;
      wardsWithAnyHistory.add(k);
      if (!r.is_by_election) wardsWithCycleHistory.add(k);
    }
  }

  const targetWardKeys = identity.wards.filter((w) => w.tier === "local" || w.tier === "mayor")
    .map((w) => `${w.tier}::${w.council_slug}::${w.ward_slug}`);
  const targetWardSet = new Set(targetWardKeys);
  const matchedAny = [...targetWardSet].filter((k) => wardsWithAnyHistory.has(k)).length;
  const matchedCycle = [...targetWardSet].filter((k) => wardsWithCycleHistory.has(k)).length;

  // Per-year breakdown
  const byYear = {};
  for (const r of inScope) {
    byYear[r.year] = (byYear[r.year] || 0) + 1;
  }

  const sha = createHash("sha256").update(JSON.stringify(inScope)).digest("hex");
  const out = {
    snapshot: {
      snapshot_id: `dc-historic-results-${sha.slice(0, 12)}`,
      source_name: "Democracy Club Candidates API, results endpoint",
      source_url: API,
      retrieved_at: new Date().toISOString(),
      sha256: sha,
      licence: "Contest and result data from Democracy Club, which must be credited wherever it is used. Its candidates site states CC BY 4.0 and its Who Can I Vote For site states CC BY-SA; which applies is not yet confirmed. Party metadata from the Electoral Commission (OGL).",
      quality_status: "imported_quarantined",
      review_notes: "Bulk fetch of all DC results, filtered to May 2026 scope councils + national tiers, plus the by-election sidecar written by scripts/refresh-byelections.mjs. Per-result `source` is the official declaration PDF for DC rows and the DC ballot page for sidecar rows.",
    },
    election_date_target: identity.election_date,
    totals: {
      raw_results_fetched: raw.length,
      in_scope_results: inScope.length,
      byelection_sidecar_rows_merged: sidecarMerged,
      target_local_or_mayor_wards: targetWardKeys.length,
      target_wards_with_any_dc_history: matchedAny,
      target_wards_with_cycle_history: matchedCycle,
      coverage_pct_any: targetWardKeys.length ? Math.round((matchedAny / targetWardKeys.length) * 1000) / 10 : 0,
      coverage_pct_cycle: targetWardKeys.length ? Math.round((matchedCycle / targetWardKeys.length) * 1000) / 10 : 0,
    },
    by_year: byYear,
    results: inScope,
    by_ballot: byBallot,
    by_council: byCouncil,
    by_ward_slug: byWardSlug,
  };

  mkdirSync(path.dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify(out, null, 2));
  process.stdout.write(`\nWrote ${OUT}\n`);
  process.stdout.write(`  Raw results: ${raw.length}\n`);
  process.stdout.write(`  In-scope results: ${inScope.length}\n`);
  process.stdout.write(`  Target wards (local + mayor): ${targetWardKeys.length}\n`);
  process.stdout.write(`  Target wards with ANY DC history: ${matchedAny} (${out.totals.coverage_pct_any}%)\n`);
  process.stdout.write(`  Target wards with cycle history: ${matchedCycle} (${out.totals.coverage_pct_cycle}%)\n`);
  process.stdout.write(`\nResults by year:\n`);
  for (const [y, n] of Object.entries(byYear).sort()) process.stdout.write(`  ${y}: ${n}\n`);
}

main().catch((err) => { console.error(err); process.exit(1); });
