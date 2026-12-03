#!/usr/bin/env node
/**
 * Checks the built site's links to the sister sites.
 *
 *   node scripts/check-sister-links.mjs [dist]
 *
 * Fails when a rendered page links:
 *   - a UK Demographics, UK Places, UK Councils or UK Council Tax page whose
 *     address is not in data/sister-sites/snapshot.json;
 *   - anything on asylumstats.co.uk or ukpubliccontracts.co.uk;
 *   - an aidoge.co.uk page other than one recorded in
 *     data/identity/contextual-link-reviews.json, or from a page other than
 *     the one it was reviewed for.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const SISTER_HOSTS = ["ukdemographics.co.uk", "ukplaces.co.uk", "ukcouncils.co.uk", "ukcounciltax.co.uk"];
const BANNED_HOSTS = ["asylumstats.co.uk", "ukpubliccontracts.co.uk"];

function htmlFiles(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...htmlFiles(full));
    else if (name.endsWith(".html")) out.push(full);
  }
  return out;
}

const hostOf = (url) => new URL(url).hostname.replace(/^www\./, "");

export function checkDist(distDir, root = process.cwd()) {
  const snapshot = JSON.parse(readFileSync(join(root, "data/sister-sites/snapshot.json"), "utf8"));
  const reviews = JSON.parse(readFileSync(join(root, "data/identity/contextual-link-reviews.json"), "utf8"));
  const known = new Set(Object.values(snapshot.sites).flatMap((s) => s.urls));
  const problems = [];
  const counts = {};
  for (const file of htmlFiles(distDir)) {
    const route = `/${relative(distDir, file).split(sep).join("/")}`.replace(/index\.html$/, "");
    const html = readFileSync(file, "utf8");
    for (const match of html.matchAll(/<a\b[^>]*\bhref="(https?:\/\/[^"]+)"/g)) {
      const url = match[1].replace(/&amp;/g, "&");
      let host;
      try { host = hostOf(url); } catch { continue; }
      if (BANNED_HOSTS.includes(host)) problems.push(`${route}: links ${url} (standalone or anonymous site)`);
      else if (host === "aidoge.co.uk") {
        const ok = (reviews[route] || []).some((r) => r.url === url);
        if (!ok) problems.push(`${route}: links ${url}, which has no hand review for this page`);
      } else if (SISTER_HOSTS.includes(host)) {
        counts[host] = (counts[host] || 0) + 1;
        if (!known.has(url)) problems.push(`${route}: links ${url}, which is not in the sister-site snapshot`);
      }
    }
  }
  return { problems, counts };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dist = process.argv[2] || "dist";
  const { problems, counts } = checkDist(dist);
  for (const [host, n] of Object.entries(counts)) console.log(`${host}: ${n} rendered links`);
  if (problems.length) {
    console.error(`${problems.length} sister-link problems:\n  ${problems.slice(0, 50).join("\n  ")}`);
    process.exit(1);
  }
  console.log("sister links: every rendered link is in the snapshot");
}
