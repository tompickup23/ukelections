#!/usr/bin/env node
/**
 * Takes a dated, hashed snapshot of the sister sites' own sitemaps and index
 * files, written to data/sister-sites/snapshot.json.
 *
 *   node scripts/fetch-sister-snapshots.mjs [--raw-dir=<dir>]
 *
 * Only sitemap and index files on the estate's own domains are requested,
 * each once. No council website and no page of a sister site is fetched.
 * Each file is recorded with its URL, access time, byte length and the
 * sha256 of the bytes served, so a reader can tell which copy a link was
 * checked against. A sitemap index is followed one level down; the child
 * sitemaps are recorded the same way.
 *
 * The approach is ported from UK Councils' scripts/build-registry.mjs (a
 * sister URL counts only when it is in that site's own sitemap); nothing is
 * imported across repositories.
 *
 * Asylum Stats, AI DOGE and UK Public Contracts are deliberately absent:
 * the attribution tier rule keeps the first two standalone, and the third is
 * anonymous and linked from nowhere.
 *
 * After this, run scripts/build-sister-links.mjs to write the verified links.
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = process.cwd();
const OUT = join(ROOT, "data", "sister-sites", "snapshot.json");
const rawDirArg = process.argv.find((a) => a.startsWith("--raw-dir="));
const RAW_DIR = rawDirArg ? rawDirArg.slice("--raw-dir=".length) : null;

/** The files read per site. `sitemaps` are followed through any index. */
export const SOURCES = {
  ukdemographics: {
    name: "UK Demographics",
    origin: "https://ukdemographics.co.uk",
    sitemaps: ["/sitemap.xml"],
    indexes: [],
  },
  ukcouncils: {
    name: "UK Councils",
    origin: "https://ukcouncils.co.uk",
    sitemaps: ["/sitemap.xml"],
    indexes: ["/council-index.json"],
  },
  ukcounciltax: {
    name: "UK Council Tax",
    origin: "https://ukcounciltax.co.uk",
    sitemaps: ["/sitemap.xml"],
    indexes: ["/council-index.json"],
  },
  ukplaces: {
    name: "UK Places",
    origin: "https://ukplaces.co.uk",
    sitemaps: ["/sitemap.xml"],
    indexes: ["/data/registry/places.json", "/data/registry/constituencies.json"],
  },
};

const files = [];

/**
 * Keeps only the join fields of each index file. The sha256 in `files`
 * still describes the whole file as served; these are extracts of it.
 */
export function slimIndex(site, path, body) {
  if (site === "ukplaces" && path === "/data/registry/places.json") {
    return Object.fromEntries(Object.values(body.places ?? body).map((p) => [p.gss, {
      slug: p.slug,
      name: p.name,
      ukdemographics_slug: p.coverage?.ukdemographics?.hasPage ? p.coverage.ukdemographics.slug ?? null : null,
    }]));
  }
  if (site === "ukplaces" && path === "/data/registry/constituencies.json") {
    return Object.fromEntries(Object.values(body).map((c) => [c.slug, {
      pcon24cd: c.pcon24cd,
      name: c.name,
      ukdemographics_slug: c.ukdemographics?.hasPage ? c.ukdemographics.slug ?? null : null,
    }]));
  }
  if (site === "ukcouncils" && path === "/council-index.json") {
    return body.map((r) => ({ slug: r.slug, name: r.name, url: r.url }));
  }
  if (site === "ukcounciltax" && path === "/council-index.json") {
    return body.map((r) => ({ gss: r.gss, name: r.name, url: r.url }));
  }
  throw new Error(`no extract rule for ${site} ${path}`);
}

async function get(url) {
  const response = await fetch(url, {
    headers: { "User-Agent": "ukelections sister-link snapshot" },
    redirect: "follow",
  });
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const record = {
    url,
    final_url: response.url,
    accessed_at: new Date().toISOString(),
    status: response.status,
    content_type: response.headers.get("content-type"),
    bytes: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  files.push(record);
  if (RAW_DIR) {
    mkdirSync(RAW_DIR, { recursive: true });
    writeFileSync(join(RAW_DIR, url.replace(/^https:\/\//, "").replace(/[^a-z0-9.]+/gi, "_")), bytes);
  }
  return bytes.toString("utf8");
}

async function sitemapUrls(origin, paths) {
  const urls = new Set();
  const queue = paths.map((p) => `${origin}${p}`);
  const seen = new Set();
  while (queue.length) {
    const url = queue.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    const body = await get(url);
    const locs = [...body.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1].replace(/&amp;/g, "&"));
    if (/<sitemapindex\b/.test(body)) {
      // Only child sitemaps on the same host are followed.
      for (const loc of locs) if (loc.startsWith(origin)) queue.push(loc);
    } else {
      for (const loc of locs) urls.add(loc);
    }
  }
  return [...urls].sort();
}

async function main() {
  const sites = {};
  for (const [key, source] of Object.entries(SOURCES)) {
    const urls = await sitemapUrls(source.origin, source.sitemaps);
    if (urls.length < 100) throw new Error(`${key}: sitemap lists only ${urls.length} URLs`);
    const indexes = {};
    for (const path of source.indexes) {
      indexes[path] = slimIndex(key, path, JSON.parse(await get(`${source.origin}${path}`)));
    }
    sites[key] = { name: source.name, origin: source.origin, url_count: urls.length, urls, indexes };
  }
  const accessedOn = files.map((f) => f.accessed_at.slice(0, 10)).sort()[0];
  const snapshot = {
    note: "Sister-site sitemaps and index files as served on the access date. A sister link is published only when its address is in one of these sitemaps. Written by scripts/fetch-sister-snapshots.mjs; read by scripts/build-sister-links.mjs.",
    accessed_on: accessedOn,
    files,
    sites,
  };
  mkdirSync(join(ROOT, "data", "sister-sites"), { recursive: true });
  writeFileSync(OUT, `${JSON.stringify(snapshot, null, 1)}\n`);
  for (const f of files) console.log(`${f.sha256.slice(0, 12)}  ${String(f.bytes).padStart(9)}  ${f.url}`);
  for (const [key, site] of Object.entries(sites)) console.log(`${key}: ${site.url_count} sitemap URLs`);
}

// Importing this file (tests read SOURCES) must never fetch anything.
if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
