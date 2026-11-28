#!/usr/bin/env node
/**
 * Score published 2024 seat-level estimates against the result, by the rule
 * in SPEC.md (committed before this script was first run).
 *
 * Usage:
 *   node research/ge-public-estimates-2026-11/score.mjs --ipsos=<ipsos-2024-mrp.csv> [--write]
 *
 * The Ipsos CSV is made from the publisher's workbook by extract_ipsos.py and
 * is not in the repository (see MANIFEST.md). With --write the script writes
 * results.json beside itself; without it, it prints only.
 *
 * Read-only use of the site's code: runBacktest() is imported from
 * scripts/run-ge-backtest.mjs and nothing in that file is changed.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runBacktest } from "../../scripts/run-ge-backtest.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(HERE, "../..");
const readJson = (p) => JSON.parse(readFileSync(join(REPO, p), "utf8"));
const arg = (name) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=").slice(1).join("=");

const NAMED = ["Conservative", "Labour", "Liberal Democrats", "Reform UK", "Green Party", "Plaid Cymru", "SNP"];
const BUCKETS = [...NAMED, "Other"];

// --- helpers -------------------------------------------------------------
function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell.replace(/\r$/, "")); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const [h, ...body] = rows;
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(h.map((k, i) => [k, r[i]])));
}
const num = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const normName = (s) => String(s).toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
const bucketOf = (p) => (NAMED.includes(p) ? p : "Other");

/** Collapse a {party: share} map to the eight buckets. */
function toBuckets(shares) {
  const b = Object.fromEntries(BUCKETS.map((k) => [k, 0]));
  for (const [p, v] of Object.entries(shares)) b[bucketOf(p)] += v || 0;
  return b;
}
/** The bucket with the largest value, or null on a tie at the top (SPEC 5). */
function callOf(b) {
  let best = null, top = -Infinity, tie = false;
  for (const k of BUCKETS) {
    const v = b[k] || 0;
    if (v > top) { top = v; best = k; tie = false; } else if (v === top) tie = true;
  }
  return tie ? null : best;
}
const correct = (call, actual) => call !== null && call === bucketOf(actual);
const blend = (a, b) => Object.fromEntries(BUCKETS.map((k) => [k, 0.5 * (a[k] || 0) + 0.5 * (b[k] || 0)]));

// --- seats and actual winners (SPEC 2, 3) ----------------------------------
const bt = readJson("data/backtests/ge-2024.json");
const pcons = readJson("data/identity/pcons-ge-next.json").pcons;
const pconBySlug = Object.fromEntries(pcons.map((p) => [p.slug, p]));
const seats = bt.rows.map((r) => ({
  slug: r.slug, name: r.name, country: r.country,
  code: pconBySlug[r.slug]?.pcon24cd || null,
  actual: r.actual_winner,
}));
const setA = seats;
const setB = seats.filter((s) => s.country !== "northern_ireland" && s.slug !== "chorley");
if (setA.length !== 649 || setB.length !== 630) throw new Error(`seat sets ${setA.length}/${setB.length}, expected 649/630`);

// --- the site's arm (SPEC 6) -------------------------------------------------
const site = runBacktest({
  pcons, dcResults: readJson("data/history/dc-historic-results.json").results,
  baseYear: 2019, targetYear: 2024, mode: "stm", useRealPolling: true,
  notional2019: readJson("data/history/ge-notional-2019.json"),
  pconDemographics: readJson("data/features/pcon-demographics.json"),
});
const siteBySlug = Object.fromEntries(site.rows.map((r) => [r.slug, toBuckets(r.predicted)]));
// Reproduction check, scored the back-test's own way (top party name, unbucketed).
const siteHits = site.rows.filter((r) => Object.entries(r.predicted).sort((a, b) => b[1] - a[1])[0][0] === r.actual_winner).length;
if (site.rows.length !== 649 || siteHits !== 505) throw new Error(`site arm reproduced ${siteHits} of ${site.rows.length}, expected 505 of 649`);

// --- sources ------------------------------------------------------------------
const sources = [];
const ipsosPath = arg("ipsos");
if (!ipsosPath) throw new Error("--ipsos=<csv> is required");
{
  const rows = parseCsv(readFileSync(ipsosPath, "utf8"));
  const col = { con: "Conservative", lab: "Labour", ld: "Liberal Democrats", ref: "Reform UK", grn: "Green Party", pc: "Plaid Cymru", snp: "SNP", oth: "Other" };
  const byCode = Object.fromEntries(seats.filter((s) => s.code).map((s) => [s.code, s]));
  const byName = Object.fromEntries(seats.map((s) => [normName(s.name), s]));
  const est = {}, unmappedSource = [], matchedBy = { code: 0, name: 0 };
  for (const r of rows) {
    let s = byCode[r.pcon];
    if (s) matchedBy.code++;
    else { s = byName[normName(r.pcon_name)]; if (s) matchedBy.name++; }
    if (!s) { unmappedSource.push({ code: r.pcon, name: r.pcon_name }); continue; }
    if (est[s.slug]) throw new Error(`two Ipsos rows map to ${s.slug}`);
    const b = Object.fromEntries(BUCKETS.map((k) => [k, 0]));
    for (const [c, p] of Object.entries(col)) b[p] += num(r[`${c}_est`]);
    est[s.slug] = b;
  }
  sources.push({
    id: "ipsos", label: "Ipsos MRP (fieldwork 7 to 12 June 2024)", sharesPublished: true,
    rowsInFile: rows.length, matchedBy, unmappedSource,
    missingFromSourceSetA: setA.filter((s) => !est[s.slug]).map((s) => s.slug),
    shares: est,
  });
}

// --- ensembles (SPEC 7) ---------------------------------------------------------
// Each returns, per seat, a bucket map or null when nothing covers the seat.
const shareSources = sources.filter((s) => s.sharesPublished);
const ensembles = {};
for (const src of sources) ensembles[`${src.id}_alone`] = (slug) => src.shares[slug] || null;
ensembles.share_average = (slug) => {
  const have = shareSources.filter((s) => s.shares[slug]);
  if (!have.length) return null;
  return Object.fromEntries(BUCKETS.map((k) => [k, have.reduce((t, s) => t + s.shares[slug][k], 0) / have.length]));
};
const voteFractions = (slug) => {
  const have = sources.filter((s) => s.shares[slug]);
  if (!have.length) return null;
  const f = Object.fromEntries(BUCKETS.map((k) => [k, 0]));
  for (const s of have) { const c = callOf(s.shares[slug]); if (c) f[c] += 1 / have.length; }
  return f;
};
ensembles.majority_call = voteFractions;
for (const base of Object.keys({ ...ensembles })) {
  ensembles[`${base}_blend_site`] = (slug) => {
    const e = ensembles[base](slug);
    return e ? blend(e, siteBySlug[slug]) : siteBySlug[slug]; // SPEC 7.4: site alone where uncovered
  };
}
ensembles.site_alone = (slug) => siteBySlug[slug];

// --- score -------------------------------------------------------------------------
function score(fn, set) {
  let called = 0, covered = 0, coveredCalled = 0, ties = 0;
  const wrong = [];
  for (const s of set) {
    const b = fn(s.slug);
    const c = b ? callOf(b) : null;
    if (b) covered++;
    if (b && c === null) ties++;
    const ok = b ? correct(c, s.actual) : false;
    if (ok) { called++; if (b) coveredCalled++; } else wrong.push(s.slug);
  }
  return { seats: set.length, called, covered, called_on_covered: coveredCalled, predicted_ties: ties, wrong };
}
const results = {};
for (const [k, fn] of Object.entries(ensembles)) results[k] = { set_a: score(fn, setA), set_b: score(fn, setB) };

const siteWrongB = new Set(results.site_alone.set_b.wrong);
const contrasts = {};
for (const k of Object.keys(ensembles)) {
  if (k === "site_alone") continue;
  const ensWrong = new Set(results[k].set_b.wrong);
  contrasts[k] = {
    site_right_ensemble_wrong: setB.filter((s) => !siteWrongB.has(s.slug) && ensWrong.has(s.slug)).map((s) => s.slug),
    ensemble_right_site_wrong: setB.filter((s) => siteWrongB.has(s.slug) && !ensWrong.has(s.slug)).map((s) => s.slug),
  };
}
const everySourceMissedB = setB.filter((s) => sources.every((src) => results[`${src.id}_alone`].set_b.wrong.includes(s.slug))).map((s) => s.slug);

const detail = (slug) => {
  const s = seats.find((x) => x.slug === slug);
  const row = { slug, name: s.name, actual: s.actual, site_call: callOf(siteBySlug[slug]) };
  for (const src of sources) row[`${src.id}_call`] = src.shares[slug] ? callOf(src.shares[slug]) : null;
  return row;
};

const out = {
  generated_at: new Date().toISOString(),
  rule: "research/ge-public-estimates-2026-11/SPEC.md",
  backtest_file: "data/backtests/ge-2024.json",
  backtest_snapshot: bt.snapshot.snapshot_id,
  site_arm_check: { rows: site.rows.length, called: siteHits },
  sources: sources.map(({ shares, ...rest }) => rest),
  results: Object.fromEntries(Object.entries(results).map(([k, v]) => [k, {
    set_a: { ...v.set_a, wrong: undefined, wrong_count: v.set_a.wrong.length },
    set_b: { ...v.set_b, wrong: v.set_b.wrong },
  }])),
  every_source_missed_set_b: everySourceMissedB.map(detail),
  contrasts_set_b: Object.fromEntries(Object.entries(contrasts).map(([k, v]) => [k, {
    site_right_ensemble_wrong: v.site_right_ensemble_wrong.map(detail),
    ensemble_right_site_wrong_count: v.ensemble_right_site_wrong.length,
  }])),
};

for (const [k, v] of Object.entries(results)) {
  console.log(`${k.padEnd(32)} A ${v.set_a.called}/${v.set_a.seats} (covered ${v.set_a.called_on_covered}/${v.set_a.covered})  B ${v.set_b.called}/${v.set_b.seats} (covered ${v.set_b.called_on_covered}/${v.set_b.covered}) ties ${v.set_b.predicted_ties}`);
}
for (const s of sources) console.log(`${s.id}: ${s.rowsInFile} rows, matched by code ${s.matchedBy.code}, by name ${s.matchedBy.name}, unmapped ${s.unmappedSource.length}, Set A seats missing ${s.missingFromSourceSetA.length}`);
console.log(`every source missed (B): ${everySourceMissedB.length}`);
if (process.argv.includes("--write")) {
  writeFileSync(join(HERE, "results.json"), JSON.stringify(out, null, 2) + "\n");
  console.log("wrote results.json");
}
