#!/usr/bin/env node
/**
 * Writes data/sister-sites/links.json: the sister-site pages each
 * constituency and council page links to, every one checked against the
 * dated snapshot in data/sister-sites/snapshot.json.
 *
 *   node scripts/build-sister-links.mjs
 *
 * Run scripts/fetch-sister-snapshots.mjs first when the snapshot is stale.
 * This script makes no network request.
 *
 * A link is written only when it passes two tests, as in UK Councils'
 * scripts/build-registry.mjs, whose approach this ports:
 *
 *   identity   the join is by code, never by name. A constituency is matched
 *              to UK Places by its ONS PCON24 code; a council by its GSS code
 *              (UK Places registry, UK Council Tax index), or by the UK Places
 *              slug the GSS code resolves to (UK Councils index, whose slugs
 *              are the UK Places slugs).
 *   existence  the address is in that site's own sitemap in the snapshot.
 *
 * Two different addresses that both pass for one page and one site are an
 * error, not a choice. Asylum Stats, AI DOGE and UK Public Contracts are
 * never targets here (attribution tier rule); the one reviewed AI DOGE link
 * on the Burnley page stays in data/identity/contextual-link-reviews.json.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const read = (p) => JSON.parse(readFileSync(join(ROOT, p), "utf8"));

/** Days after its access date that a snapshot may still be used. */
export const SNAPSHOT_MAX_AGE_DAYS = 60;

// The Barnsley and Sheffield (Boundary Change) Order 2024 reissued both codes
// from 1 April 2025. This repository carries the new codes; a sister index may
// still key either council on the old one. Both are tried, and only one may
// match. Same pair as AIDOGE_CODE_ALIASES in src/lib/siteData.ts.
const CODE_ALIASES = { E08000038: "E08000016", E08000039: "E08000019" };
const codesFor = (gss) => [gss, CODE_ALIASES[gss]].filter(Boolean);

function daysBetween(fromIso, toIso) {
  return Math.floor((Date.parse(toIso) - Date.parse(fromIso)) / 86_400_000);
}

function main() {
  const snapshot = read("data/sister-sites/snapshot.json");
  const today = new Date().toISOString().slice(0, 10);
  const age = daysBetween(snapshot.accessed_on, today);
  if (age > SNAPSHOT_MAX_AGE_DAYS) {
    throw new Error(`snapshot accessed ${snapshot.accessed_on} is ${age} days old (limit ${SNAPSHOT_MAX_AGE_DAYS}); run scripts/fetch-sister-snapshots.mjs`);
  }
  const live = Object.fromEntries(Object.entries(snapshot.sites).map(([k, s]) => [k, new Set(s.urls)]));
  const origin = Object.fromEntries(Object.entries(snapshot.sites).map(([k, s]) => [k, s.origin]));
  const ukpPlaces = snapshot.sites.ukplaces.indexes["/data/registry/places.json"];
  const ukpSeats = snapshot.sites.ukplaces.indexes["/data/registry/constituencies.json"];
  const ukcIndex = snapshot.sites.ukcouncils.indexes["/council-index.json"];
  const ukctIndex = snapshot.sites.ukcounciltax.indexes["/council-index.json"];

  const conflicts = [];
  /** The one candidate address present in the site's sitemap, or a reason. */
  function pick(site, key, candidates) {
    const found = [...new Set(candidates.filter(Boolean))].filter((url) => live[site].has(url));
    if (found.length > 1) conflicts.push(`${key} ${site}: ${found.join(" and ")}`);
    if (found.length === 1) return { url: found[0] };
    return { url: null, reason: candidates.filter(Boolean).length ? "address not in sitemap" : "no match in index" };
  }

  // Constituencies: every GE model record, code from the record or, for the
  // 77 records without one, the repository's own lookup (the fallback the
  // seat page uses for its map).
  const ge = read("data/predictions/ge-next/constituencies.json").predictions;
  const lookup = read("data/identity/parliament-lookup-codes.json").entries;
  const ukpByCode = new Map(Object.entries(ukpSeats).map(([slug, s]) => [s.pcon24cd, { slug, ...s }]));
  const constituencies = {};
  const unmatchedSeats = [];
  for (const slug of Object.keys(ge).sort()) {
    const code = ge[slug].pcon24cd || lookup[slug]?.code || null;
    const ukp = code ? ukpByCode.get(code) : null;
    const links = {};
    if (!code) {
      unmatchedSeats.push({ slug, site: "all", reason: "no PCON24 code" });
      constituencies[slug] = { pcon24cd: null, ukdemographics: null, ukplaces: null };
      continue;
    }
    const sites = {
      ukplaces: ukp ? [`${origin.ukplaces}/constituencies/${ukp.slug}/`] : [],
      // UK Places records the UK Demographics slug for each seat; the
      // shared-slug address is the second candidate, and both must agree.
      ukdemographics: ukp ? [
        ukp.ukdemographics_slug && `${origin.ukdemographics}/constituencies/${ukp.ukdemographics_slug}/`,
        `${origin.ukdemographics}/constituencies/${ukp.slug}/`,
      ] : [],
    };
    for (const [site, candidates] of Object.entries(sites)) {
      const result = ukp ? pick(site, slug, candidates) : { url: null, reason: "code not in UK Places registry" };
      links[site] = result.url;
      if (!result.url) unmatchedSeats.push({ slug, site, reason: result.reason });
    }
    constituencies[slug] = { pcon24cd: code, ...links };
  }

  // Councils: every slug with a council page. Covered councils come from the
  // May 2026 ward identity; stub pages from council-next-elections.json.
  const wards = read("data/identity/wards-may-2026.json").wards;
  const next = read("data/identity/council-next-elections.json").councils;
  const ladMap = read("data/identity/council-slug-to-lad24.json").map;
  const slugs = new Set();
  for (const w of wards) if (w.tier === "local" || w.tier === "mayor") slugs.add(w.council_slug);
  for (const [slug, r] of Object.entries(next)) if (r.lad24cd) slugs.add(slug);
  const ukcBySlug = new Map(ukcIndex.map((r) => [r.slug, r]));
  const ukctByGss = new Map(ukctIndex.map((r) => [r.gss, r]));
  const councils = {};
  const unmatchedCouncils = [];
  for (const slug of [...slugs].sort()) {
    const a = ladMap[slug]?.lad24cd ?? null;
    const b = next[slug]?.lad24cd ?? null;
    if (a && b && !codesFor(a).includes(b)) conflicts.push(`${slug}: council-slug-to-lad24 ${a} but council-next-elections ${b}`);
    const gss = a || b;
    if (!gss) {
      unmatchedCouncils.push({ slug, site: "all", reason: "no GSS code in this repository's council registries" });
      councils[slug] = { gss: null, ukdemographics: null, ukcouncils: null, ukcounciltax: null, ukplaces: null };
      continue;
    }
    const placeCodes = codesFor(gss).filter((c) => ukpPlaces[c]);
    if (placeCodes.length > 1) conflicts.push(`${slug}: both ${placeCodes.join(" and ")} in UK Places registry`);
    const place = placeCodes.length ? ukpPlaces[placeCodes[0]] : null;
    const ctRows = codesFor(gss).map((c) => ukctByGss.get(c)).filter(Boolean);
    const ukcRow = place ? ukcBySlug.get(place.slug) : null;
    const sites = {
      ukdemographics: place ? [
        place.ukdemographics_slug && `${origin.ukdemographics}/places/${place.ukdemographics_slug}/`,
        `${origin.ukdemographics}/places/${place.slug}/`,
      ] : [],
      ukcouncils: ukcRow ? [`${origin.ukcouncils}${ukcRow.url}`] : [],
      ukcounciltax: ctRows.map((r) => `${origin.ukcounciltax}${r.url}`),
      ukplaces: place ? [`${origin.ukplaces}/places/${place.slug}/`] : [],
    };
    const links = {};
    for (const [site, candidates] of Object.entries(sites)) {
      let result;
      if (!place && site !== "ukcounciltax") result = { url: null, reason: "GSS code not in UK Places registry" };
      else result = pick(site, slug, candidates);
      links[site] = result.url;
      if (!result.url) unmatchedCouncils.push({ slug, site, reason: result.reason });
    }
    councils[slug] = { gss, ...links };
  }

  if (conflicts.length) throw new Error(`conflicting sister links:\n  ${conflicts.join("\n  ")}`);

  const count = (rows, site) => Object.values(rows).filter((r) => r[site]).length;
  const out = {
    note: "Sister-site links for constituency and council pages, generated by scripts/build-sister-links.mjs. Every address is in that site's sitemap in snapshot.json. Do not edit by hand.",
    snapshot_accessed_on: snapshot.accessed_on,
    snapshot_max_age_days: SNAPSHOT_MAX_AGE_DAYS,
    counts: {
      constituency_pages: Object.keys(constituencies).length,
      council_pages: Object.keys(councils).length,
      constituencies: { ukdemographics: count(constituencies, "ukdemographics"), ukplaces: count(constituencies, "ukplaces") },
      councils: {
        ukdemographics: count(councils, "ukdemographics"),
        ukcouncils: count(councils, "ukcouncils"),
        ukcounciltax: count(councils, "ukcounciltax"),
        ukplaces: count(councils, "ukplaces"),
      },
    },
    constituencies,
    councils,
    unmatched: { constituencies: unmatchedSeats, councils: unmatchedCouncils },
  };
  writeFileSync(join(ROOT, "data/sister-sites/links.json"), `${JSON.stringify(out, null, 1)}\n`);
  console.log(JSON.stringify(out.counts, null, 2));
  console.log(`unmatched rows: ${unmatchedSeats.length} constituency, ${unmatchedCouncils.length} council`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    main();
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
