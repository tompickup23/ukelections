import { pageFingerprint } from "./lib/discovery-manifest.mjs";
import process from "node:process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";

export const SITE_URL = "https://ukelections.co.uk";
export const KEY = "a91c7dba7c9e4ce28d52336e9b1c76e9";

export function option(args, name) {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}

export function values(args, name) {
  return args.flatMap((arg, index) => arg === name && args[index + 1] ? [args[index + 1]] : []);
}

export function urlsFromSitemapXml(xml, cutoff) {
  return [...xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?\s*<\/url>/g)]
    .filter(([, , lastmod]) => lastmod && lastmod >= cutoff)
    .map(([, url]) => url.replaceAll("&amp;", "&"));
}

/** Child sitemap URLs when the XML is a sitemap index on this host; otherwise none. */
export function childSitemapUrls(xml, siteUrl = SITE_URL) {
  if (!/<sitemapindex[\s>]/.test(xml)) return [];
  return [...xml.matchAll(/<sitemap>\s*<loc>([^<]+)<\/loc>/g)]
    .map(([, url]) => url.replaceAll("&amp;", "&"))
    .filter((url) => new URL(url).origin === siteUrl);
}

export function validateUrls(urls, siteUrl = SITE_URL) {
  if (urls.length > 10_000) {
    throw new Error("IndexNow accepts at most 10,000 canonical URLs per notification.");
  }
  const unique = [...new Set(urls)];
  for (const value of unique) {
    let url;
    try {
      url = new URL(value);
    } catch {
      throw new Error(`IndexNow URL is not absolute: ${value}`);
    }
    if (url.origin !== siteUrl || url.search || url.hash) {
      throw new Error(`IndexNow URL must be a same-host canonical URL without query or fragment: ${value}`);
    }
  }
  return unique;
}

function verifyPublicKeyFile(key) {
  const keyPath = resolve(process.cwd(), "public", `${key}.txt`);
  const published = readFileSync(keyPath, "utf8").trim();
  if (published !== key) throw new Error("The public IndexNow key file does not match the configured key.");
}

async function verifyLiveKey({ siteUrl, key, fetchImpl }) {
  const keyLocation = `${siteUrl}/${key}.txt`;
  const response = await fetchImpl(keyLocation, { signal: AbortSignal.timeout(15000), redirect: "manual", headers: { "Cache-Control": "no-cache" } });
  if (!response.ok || (await response.text()).trim() !== key) {
    throw new Error(`The public verification file is not live at ${keyLocation}.`);
  }
}

async function urlsForArgs({ args, siteUrl, cutoff, fetchImpl }) {
  const manifest = option(args, "--file");
  if (manifest) return JSON.parse(readFileSync(resolve(process.cwd(), manifest), "utf8"));

  const localSitemap = option(args, "--sitemap-file");
  if (localSitemap) {
    const file = resolve(process.cwd(), localSitemap);
    const xml = readFileSync(file, "utf8");
    // A local sitemap index: its children sit beside it, as in dist/.
    return childSitemapUrls(xml, siteUrl).length
      ? childSitemapUrls(xml, siteUrl).flatMap((u) => urlsFromSitemapXml(readFileSync(resolve(dirname(file), `.${new URL(u).pathname}`), "utf8"), cutoff))
      : urlsFromSitemapXml(xml, cutoff);
  }
  if (args.includes("--sitemap")) {
    const read = async (url) => {
      const response = await fetchImpl(url);
      if (!response.ok) throw new Error(`Could not read ${url}: HTTP ${response.status}`);
      return response.text();
    };
    const xml = await read(`${siteUrl}/sitemap.xml`);
    const children = childSitemapUrls(xml, siteUrl);
    if (!children.length) return urlsFromSitemapXml(xml, cutoff);
    const out = [];
    for (const child of children) out.push(...urlsFromSitemapXml(await read(child), cutoff));
    return out;
  }
  return values(args, "--url");
}

/**
 * Waits between checks of the pages still serving the previous release. A new
 * release takes a minute or two to reach every page. The check used to run
 * once and stop at the first old page, so nothing was sent after 6 of the 14
 * releases to 30 December 2026, including both that day. The waits add up to
 * four minutes; CHECK_LIMIT_MS bounds the waits and the reads together.
 */
export const RELEASE_WAITS_MS = [20_000, 40_000, 60_000, 120_000];
/**
 * A batch is up to 1,000 pages, each read allowed 15 seconds and tried five
 * times, so a site that hangs could hold the nightly for hours. No read starts
 * after this; whatever has not been read live stays queued.
 */
export const CHECK_LIMIT_MS = 10 * 60_000;
const READERS = 8;

/** Null when the live page is the released one, otherwise why it is not. */
async function notReady({ url, fetchImpl, expectedHashes }) {
  try {
    const page = await fetchImpl(url, { redirect: "manual", signal: AbortSignal.timeout(15000), headers: { "Cache-Control": "no-cache" } });
    if (page.status !== 200 || !/text\/html/i.test(page.headers.get("content-type") || "") || /noindex/i.test(page.headers.get("x-robots-tag") || "")) return `Live URL is not indexable HTML: ${url}`;
    const hash = pageFingerprint(await page.text(), url);
    return expectedHashes && hash !== expectedHashes[url] ? `Deployment has not reached the canonical URL: ${url}` : null;
  } catch (error) {
    return `${error instanceof Error ? error.message : String(error)} (${url})`;
  }
}

/** Splits the URLs into those live as released and those still not, with the reason. */
export async function releasedUrls({ urls, fetchImpl, expectedHashes = null, waits = RELEASE_WAITS_MS, limitMs = CHECK_LIMIT_MS, now = Date.now, sleep = (ms) => new Promise((done) => setTimeout(done, ms)) }) {
  const end = now() + limitMs;
  const live = new Set();
  const late = new Map(urls.map((url) => [url, `Not checked within the time limit: ${url}`]));
  for (const wait of [0, ...waits]) {
    if (now() + wait >= end) break;
    if (wait) await sleep(wait);
    const queue = [...late.keys()];
    await Promise.all(Array.from({ length: READERS }, async () => {
      while (queue.length && now() < end) {
        const url = queue.shift();
        const reason = await notReady({ url, fetchImpl, expectedHashes });
        if (reason) late.set(url, reason);
        else { late.delete(url); live.add(url); }
      }
    }));
    if (!late.size) break;
  }
  return { live: urls.filter((url) => live.has(url)), late };
}

export async function submitIndexNow({
  siteUrl = SITE_URL,
  key = KEY,
  args = process.argv.slice(2),
  fetchImpl = fetch,
  expectedHashes = null,
  waits = RELEASE_WAITS_MS,
  sleep,
} = {}) {
  if (args.includes("--help")) {
    console.log("Usage: node scripts/indexnow-submit.mjs [--dry-run] (--url URL ... | --file FILE | --sitemap | --sitemap-file FILE) [--lastmod YYYY-MM-DD]");
    console.log("Live submission additionally requires INDEXNOW_SUBMIT=1 and must run only after a successful production deploy.");
    return { submitted: false, urls: [], status: null };
  }

  const dryRun = args.includes("--dry-run");
  if (!dryRun && process.env.INDEXNOW_SUBMIT !== "1") {
    console.log("IndexNow disabled (use --dry-run locally, or set INDEXNOW_SUBMIT=1 after a successful production deploy).");
    return { submitted: false, urls: [], status: null };
  }

  verifyPublicKeyFile(key);
  const cutoff = option(args, "--lastmod") ?? new Date().toISOString().slice(0, 10);
  let urls = validateUrls(await urlsForArgs({ args, siteUrl, cutoff, fetchImpl }), siteUrl);
  if (!urls.length) {
    console.log(`IndexNow: no canonical URLs changed on or after ${cutoff}.`);
    return { submitted: false, urls, status: null };
  }

  if (dryRun) {
    console.log(`IndexNow dry run: validated ${urls.length} same-host canonical URL${urls.length === 1 ? "" : "s"}; no request sent.`);
    return { submitted: false, urls, status: null };
  }

  await verifyLiveKey({ siteUrl, key, fetchImpl });
  const { live, late } = await releasedUrls({ urls, fetchImpl, expectedHashes, waits, ...(sleep ? { sleep } : {}) });
  if (!live.length) throw new Error([...late.values()][0]);
  // Every URL sent has been read live as released. The rest stay queued, so one
  // slow page no longer holds back all the others.
  if (late.size) console.warn(`IndexNow: ${late.size} of ${urls.length} URLs left for the next run. First: ${[...late.values()][0]}`);
  urls = live;
  const response = await fetchImpl("https://api.indexnow.org/indexnow", {
    method: "POST",
    signal: AbortSignal.timeout(15000),
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify({
      host: new URL(siteUrl).host,
      key,
      keyLocation: `${siteUrl}/${key}.txt`,
      urlList: urls,
    }),
  });
  if (!response.ok) throw new Error(`IndexNow rejected ${urls.length} URLs: HTTP ${response.status}`);
  console.log(`IndexNow accepted ${urls.length} changed canonical URL${urls.length === 1 ? "" : "s"}: HTTP ${response.status}.`);
  return { submitted: true, urls, status: response.status };
}

const isEntryPoint = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isEntryPoint) {
  try {
    await submitIndexNow();
  } catch (error) {
    // Search notification happens after deployment; log a transient failure
    // without turning an already successful production swap into a false
    // deployment failure.
    console.warn(`IndexNow warning: ${error instanceof Error ? error.message : String(error)}`);
  }
}
