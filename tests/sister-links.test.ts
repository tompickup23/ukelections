import { describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  constituencySisterLinks,
  councilSisterLinks,
  loadSisterLinks,
  snapshotAgeDays,
  SISTER_HOSTS,
} from "../src/lib/sisterLinks";
import { SOURCES } from "../scripts/fetch-sister-snapshots.mjs";
import { SNAPSHOT_MAX_AGE_DAYS } from "../scripts/build-sister-links.mjs";
import { checkDist } from "../scripts/check-sister-links.mjs";

const snapshot = JSON.parse(readFileSync("data/sister-sites/snapshot.json", "utf8"));
const links = loadSisterLinks() as any;
const known = new Set<string>(Object.values(snapshot.sites).flatMap((s: any) => s.urls));
const BANNED = ["asylumstats.co.uk", "aidoge.co.uk", "ukpubliccontracts.co.uk"];
const ALLOWED = new Set(Object.values(SISTER_HOSTS));

const allLinkUrls = (): string[] => [
  ...Object.values(links.constituencies).flatMap((r: any) => [r.ukdemographics, r.ukplaces]),
  ...Object.values(links.councils).flatMap((r: any) => [r.ukdemographics, r.ukcouncils, r.ukcounciltax, r.ukplaces]),
].filter(Boolean);

describe("sister-site snapshot", () => {
  it(`is no older than ${SNAPSHOT_MAX_AGE_DAYS} days`, () => {
    // Refresh with scripts/fetch-sister-snapshots.mjs, then
    // scripts/build-sister-links.mjs, when this fails.
    expect(links.snapshot_accessed_on).toBe(snapshot.accessed_on);
    expect(links.snapshot_max_age_days).toBe(SNAPSHOT_MAX_AGE_DAYS);
    expect(snapshotAgeDays()).toBeGreaterThanOrEqual(0);
    expect(snapshotAgeDays()).toBeLessThanOrEqual(SNAPSHOT_MAX_AGE_DAYS);
  });

  it("records every file read with its URL, access time and sha256, on the four sister domains only", () => {
    expect(snapshot.files.length).toBeGreaterThanOrEqual(8);
    for (const f of snapshot.files) {
      expect(f.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(f.accessed_at.slice(0, 10)).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(ALLOWED.has(new URL(f.url).hostname)).toBe(true);
      // Only sitemap and index files are ever fetched.
      expect(new URL(f.url).pathname).toMatch(/(sitemap[^/]*\.xml|index\.json|\/data\/registry\/[a-z]+\.json)$/);
    }
    expect(Object.keys(snapshot.sites).sort()).toEqual(Object.keys(SOURCES).sort());
  });

  it("lists no standalone or anonymous site as a source", () => {
    for (const source of Object.values(SOURCES) as any[]) {
      for (const host of BANNED) expect(source.origin).not.toContain(host);
    }
  });
});

describe("generated sister links", () => {
  it("writes only addresses that are in the snapshot", () => {
    const urls = allLinkUrls();
    expect(urls.length).toBeGreaterThan(2000);
    const missing = urls.filter((u) => !known.has(u));
    expect(missing).toEqual([]);
  });

  it("never links Asylum Stats, AI DOGE or UK Public Contracts", () => {
    const raw = readFileSync("data/sister-sites/links.json", "utf8");
    for (const host of BANNED) expect(raw).not.toContain(host);
    for (const u of allLinkUrls()) expect(ALLOWED.has(new URL(u).hostname)).toBe(true);
  });

  it("matches the counts the file states", () => {
    const n = (rows: any, site: string) => Object.values(rows).filter((r: any) => r[site]).length;
    expect(links.counts.constituencies.ukdemographics).toBe(n(links.constituencies, "ukdemographics"));
    expect(links.counts.constituencies.ukplaces).toBe(n(links.constituencies, "ukplaces"));
    for (const site of ["ukdemographics", "ukcouncils", "ukcounciltax", "ukplaces"]) {
      expect(links.counts.councils[site]).toBe(n(links.councils, site));
    }
    expect(Object.keys(links.constituencies)).toHaveLength(650);
  });

  it("joins constituencies by code, and the matched slugs are this site's slugs", () => {
    // UK Places is joined on PCON24 code; the slug it returns should be ours.
    for (const [slug, row] of Object.entries<any>(links.constituencies)) {
      if (row.ukplaces) expect(row.ukplaces).toBe(`https://ukplaces.co.uk/constituencies/${slug}/`);
      if (row.ukdemographics) expect(row.ukdemographics).toBe(`https://ukdemographics.co.uk/constituencies/${slug}/`);
    }
  });

  it("gives Makerfield its UK Demographics page from the generated file, not a typed address", () => {
    expect(constituencySisterLinks("makerfield", "Makerfield").map((l) => l.url)).toContain(
      "https://ukdemographics.co.uk/constituencies/makerfield/",
    );
    for (const page of ["src/pages/seats/parliament/[constituency]/index.astro", "src/pages/by-elections/makerfield/index.astro"]) {
      expect(readFileSync(page, "utf8")).not.toContain("ukdemographics.co.uk/constituencies/");
    }
  });

  it("labels each link with the site name and what is there", () => {
    const burnley = councilSisterLinks("burnley", "Burnley");
    expect(burnley.map((l) => l.siteName)).toEqual(["UK Demographics", "UK Councils", "UK Council Tax", "UK Places"]);
    for (const l of burnley) {
      expect(l.label).toContain("Burnley");
      expect(l.label).not.toMatch(/[\u2013\u2014]| - /);
    }
  });

  it("keeps the hand review file for exceptions only, with the one reviewed AI DOGE link", () => {
    const reviews = JSON.parse(readFileSync("data/identity/contextual-link-reviews.json", "utf8"));
    const all = Object.values<any[]>(reviews).flat().map((r) => r.url);
    expect(all).toEqual(["https://aidoge.co.uk/councils/burnley/"]);
  });
});

describe("rendered sister-link check", () => {
  function fakeDist(pages: Record<string, string>) {
    const dir = mkdtempSync(join(tmpdir(), "uke-sister-"));
    for (const [route, html] of Object.entries(pages)) {
      mkdirSync(join(dir, route), { recursive: true });
      writeFileSync(join(dir, route, "index.html"), html);
    }
    return dir;
  }

  it("passes snapshot links and the reviewed AI DOGE link", () => {
    const dist = fakeDist({
      "seats/burnley": `<a href="https://aidoge.co.uk/councils/burnley/">x</a><a href="${links.councils.burnley.ukplaces}">y</a>`,
    });
    expect(checkDist(dist).problems).toEqual([]);
  });

  it("fails an address outside the snapshot, a banned host, and an unreviewed AI DOGE link", () => {
    const dist = fakeDist({
      "seats/pendle": [
        `<a href="https://ukplaces.co.uk/places/not-a-real-place/">a</a>`,
        `<a href="https://asylumstats.co.uk/places/pendle/">b</a>`,
        `<a href="https://ukpubliccontracts.co.uk/">c</a>`,
        `<a href="https://aidoge.co.uk/councils/pendle/">d</a>`,
      ].join(""),
    });
    expect(checkDist(dist).problems).toHaveLength(4);
  });
});
