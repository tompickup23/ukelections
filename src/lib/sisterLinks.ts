import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Sister-site links for constituency and council pages. Every address comes
 * from data/sister-sites/links.json, written by scripts/build-sister-links.mjs,
 * and every one of those was in the target site's own sitemap on the snapshot
 * date. Nothing here builds an address: a page links only what the file holds.
 *
 * A generated, sitemap-verified link is a reviewed link. The hand review file
 * data/identity/contextual-link-reviews.json remains for exceptions outside
 * this generated set (today, the one AI DOGE link on the Burnley page).
 */

export type SisterSite = "ukdemographics" | "ukplaces" | "ukcouncils" | "ukcounciltax";

export interface SisterLink {
  site: SisterSite;
  siteName: string;
  url: string;
  /** What the reader finds there, in a sentence naming the place and the site. */
  label: string;
}

interface LinksFile {
  snapshot_accessed_on: string;
  snapshot_max_age_days: number;
  constituencies: Record<string, { pcon24cd: string | null } & Partial<Record<SisterSite, string | null>>>;
  councils: Record<string, { gss: string | null } & Partial<Record<SisterSite, string | null>>>;
}

export const SISTER_SITE_NAMES: Record<SisterSite, string> = {
  ukdemographics: "UK Demographics",
  ukplaces: "UK Places",
  ukcouncils: "UK Councils",
  ukcounciltax: "UK Council Tax",
};

/** The only hosts this module may ever link to. */
export const SISTER_HOSTS: Record<SisterSite, string> = {
  ukdemographics: "ukdemographics.co.uk",
  ukplaces: "ukplaces.co.uk",
  ukcouncils: "ukcouncils.co.uk",
  ukcounciltax: "ukcounciltax.co.uk",
};

let cached: LinksFile | null = null;
export function loadSisterLinks(): LinksFile {
  if (!cached) {
    cached = JSON.parse(readFileSync(resolve(process.cwd(), "data/sister-sites/links.json"), "utf8")) as LinksFile;
  }
  return cached;
}

/** Whole days from the snapshot's access date to `today` (ISO date). */
export function snapshotAgeDays(today = new Date().toISOString().slice(0, 10)): number {
  const file = loadSisterLinks();
  return Math.floor((Date.parse(today) - Date.parse(file.snapshot_accessed_on)) / 86_400_000);
}

/**
 * A stale snapshot is not trusted at build time: past the age limit the pages
 * render no sister links at all, rather than links nobody has re-checked.
 * The test suite fails at the same limit, which is what should prompt the
 * refresh; the nightly polling build is deliberately not stopped by it.
 */
function snapshotUsable(): boolean {
  const file = loadSisterLinks();
  const age = snapshotAgeDays();
  if (age > file.snapshot_max_age_days) {
    if (!warned) {
      console.warn(`[sister-links] snapshot of ${file.snapshot_accessed_on} is ${age} days old (limit ${file.snapshot_max_age_days}); sister links withheld. Run scripts/fetch-sister-snapshots.mjs then scripts/build-sister-links.mjs.`);
      warned = true;
    }
    return false;
  }
  return true;
}
let warned = false;

function link(site: SisterSite, url: string | null | undefined, label: string): SisterLink[] {
  if (!url) return [];
  if (new URL(url).hostname !== SISTER_HOSTS[site]) throw new Error(`sister link ${url} is not on ${SISTER_HOSTS[site]}`);
  return [{ site, siteName: SISTER_SITE_NAMES[site], url, label }];
}

export function constituencySisterLinks(slug: string, name: string): SisterLink[] {
  if (!snapshotUsable()) return [];
  const row = loadSisterLinks().constituencies[slug];
  if (!row) return [];
  return [
    ...link("ukdemographics", row.ukdemographics, `Population and demographic profile of ${name}, with its local authorities`),
    ...link("ukplaces", row.ukplaces, `Official codes, local authorities and source records for ${name}`),
  ];
}

export function councilSisterLinks(slug: string, name: string): SisterLink[] {
  if (!snapshotUsable()) return [];
  const row = loadSisterLinks().councils[slug];
  if (!row) return [];
  return [
    ...link("ukdemographics", row.ukdemographics, `Population, age and demographic profile of ${name}`),
    ...link("ukcouncils", row.ukcouncils, `Council tax bands in ${name}, how Band D has changed and who sets each share`),
    ...link("ukcounciltax", row.ukcounciltax, `Council tax in ${name}: bands, what makes up the bill and next steps`),
    ...link("ukplaces", row.ukplaces, `The local-authority record for ${name}, with codes and sources`),
  ];
}
