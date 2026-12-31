import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { parse } from 'parse5';
const ORIGIN = 'https://ukelections.co.uk';
export const MAX_UNREVIEWED_BATCH = 1000;
const attr = (node, name) => node.attrs?.find(a => a.name === name)?.value;
function nodes(node, predicate, out = []) {
  if (predicate(node)) out.push(node);
  for (const child of node.childNodes || []) nodes(child, predicate, out);
  return out;
}
function visible(node) {
  if (['script', 'style', 'nav', 'footer'].includes(node.tagName) || attr(node, 'data-discovery-ignore') !== undefined) return '';
  if (node.nodeName === '#text') return node.value;
  const fields = node.namespaceURI === 'http://www.w3.org/2000/svg'
    ? ['aria-label', 'd', 'points', 'x', 'y', 'cx', 'cy', 'r', 'width', 'height', 'fill']
    : ['href', 'alt', 'aria-label'];
  const accessible = fields.map(k => attr(node, k) || '').join(' ');
  return ` ${accessible} ${(node.childNodes || []).map(visible).join(' ')} `;
}
/** Reader-visible content, title and description; excludes build assets and chrome. */
export function pageFingerprint(html, expectedUrl) {
  const doc = parse(html);
  const find = (tag) => nodes(doc, n => n.tagName === tag);
  const canonical = find('link').find(n => attr(n, 'rel') === 'canonical');
  if (attr(canonical || {}, 'href') !== expectedUrl) throw new Error(`Canonical mismatch: ${expectedUrl}`);
  const robots = find('meta').filter(n => ['robots', 'googlebot'].includes(attr(n, 'name')));
  if (robots.some(n => /noindex/i.test(attr(n, 'content') || ''))) throw new Error(`Not indexable: ${expectedUrl}`);
  const main = find('main')[0];
  if (!main) throw new Error(`Missing main content: ${expectedUrl}`);
  // A page that marks its headline with data-discovery-headline is dated only
  // when that headline changes. Constituency pages do this: a polling refresh
  // moves every projected share by a tenth of a point most nights, which
  // re-dated all 650 of them nightly; their headline is the projected winner,
  // runner-up and whole-point share and margin, and only that re-dates them.
  const headlines = nodes(main, n => attr(n, 'data-discovery-headline') !== undefined).map(n => attr(n, 'data-discovery-headline'));
  if (headlines.length) {
    return createHash('sha256').update([visible(find('title')[0] || {}), ...headlines].join(' ').replace(/\s+/g, ' ').trim()).digest('hex');
  }
  const description = find('meta').find(n => attr(n, 'name') === 'description');
  const ordered = value => Array.isArray(value) ? value.map(ordered)
    : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])])) : value;
  const structured = find('script').filter(n => attr(n, 'type') === 'application/ld+json')
    .map(n => {
      const value = JSON.parse((n.childNodes || []).map(c => c.value || '').join(''));
      // Publication-ledger dates are output metadata, not a reason to re-date content.
      if (expectedUrl.startsWith(`${ORIGIN}/by-elections/`) && value['@type'] === 'WebPage') delete value.dateModified;
      return JSON.stringify(ordered(value));
    }).sort();
  const text = [visible(find('title')[0] || {}), attr(description || {}, 'content') || '', visible(main), ...structured]
    .join(' ').replace(/\s+/g, ' ').trim();
  return createHash('sha256').update(text).digest('hex');
}
/**
 * The URL-list files behind dist/sitemap.xml. Since the quality reset
 * (November 2026) sitemap.xml is a sitemap index whose children are
 * sitemap-<group>.xml; a plain urlset is still accepted, so a ledger or a test
 * fixture from before the split reads the same way.
 */
export function sitemapFiles(dist) {
  const index = join(dist, 'sitemap.xml');
  const xml = readFileSync(index, 'utf8');
  if (!/<sitemapindex[\s>]/.test(xml)) return [index];
  return [...xml.matchAll(/<sitemap>\s*<loc>([^<]+)<\/loc>/g)].map(m => {
    const child = new URL(m[1].replaceAll('&amp;', '&'));
    if (child.origin !== ORIGIN || !/^\/sitemap-[a-z-]+\.xml$/.test(child.pathname)) throw new Error(`Invalid child sitemap: ${m[1]}`);
    return join(dist, child.pathname);
  });
}
/**
 * Fingerprints every sitemap route and dates the changes.
 *
 * `changedAt[url]` is the time of the publication run that first deployed the
 * route's current content: carried forward while the fingerprint holds, set to
 * `now` when it changes, and null where the ledger has no record of when the
 * current content arrived (the baseline run, or a ledger written before dates
 * were kept). `feedSeen[guid]` is the time an RSS item first appeared in a
 * deployed feed, null for items already in the feed when dating began. Neither
 * is ever a build time for unchanged content, a polling day or a guess.
 */
export function planDiscovery(dist, previous = null, now = new Date().toISOString()) {
  const urls = sitemapFiles(dist).flatMap(file => [...readFileSync(file, 'utf8').matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].replaceAll('&amp;', '&')));
  const pages = {};
  for (const url of urls) {
    const parsed = new URL(url);
    if (parsed.origin !== ORIGIN || parsed.search || parsed.hash || !parsed.pathname.endsWith('/')) throw new Error(`Invalid sitemap URL: ${url}`);
    pages[url] = pageFingerprint(readFileSync(join(dist, parsed.pathname, 'index.html'), 'utf8'), url);
  }
  // A schema change or missing baseline establishes a baseline without submitting the site.
  const baselineOnly = previous?.version !== 1;
  const changed = baselineOnly ? [] : urls.filter(url => pages[url] !== previous.pages[url]);
  const changedSet = new Set(changed);
  const changedAt = {};
  for (const url of urls) {
    changedAt[url] = baselineOnly ? null
      : changedSet.has(url) ? now
      : previous.changedAt?.[url] ?? null;
  }
  const feedSeen = { ...(previous?.feedSeen || {}) };
  const datingFeed = !baselineOnly && Boolean(previous.feedSeen);
  for (const guid of feedGuids(dist)) {
    if (!(guid in feedSeen)) feedSeen[guid] = datingFeed ? now : null;
  }
  return { version: 1, pages, changed, baselineOnly, changedAt, feedSeen };
}
const unescapeXml = (value) => value.replaceAll('&quot;', '"').replaceAll('&gt;', '>').replaceAll('&lt;', '<').replaceAll('&amp;', '&');
const escapeXml = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
function feedGuids(dist) {
  const file = join(dist, 'rss.xml');
  if (!existsSync(file)) return [];
  return [...readFileSync(file, 'utf8').matchAll(/<guid[^>]*>([^<]+)<\/guid>/g)].map(m => unescapeXml(m[1]));
}
/** W3C date-time to the second, which is all a sitemap reader uses. */
const w3c = (iso) => iso.replace(/\.\d+Z$/, 'Z');
/**
 * Writes the ledger's dates into the built sitemap and feed before deployment.
 * Routes and items without a recorded date are left undated rather than given
 * the build time.
 */
export function stampDiscoveryDates(dist, plan) {
  const newestByFile = new Map();
  for (const sitemapFile of sitemapFiles(dist)) {
    let newest = null;
    const sitemap = readFileSync(sitemapFile, 'utf8').replace(/<url>([\s\S]*?)<\/url>/g, (entry, inner) => {
      const existing = inner.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1];
      if (existing) { if (!newest || existing > newest) newest = existing; return entry; }
      const loc = inner.match(/<loc>([^<]+)<\/loc>/)?.[1];
      const when = loc && plan.changedAt?.[unescapeXml(loc)];
      if (!when) return entry;
      const stamp = w3c(when);
      if (!newest || stamp > newest) newest = stamp;
      return entry.replace('</loc>', `</loc>\n    <lastmod>${escapeXml(stamp)}</lastmod>`);
    });
    writeFileSync(sitemapFile, sitemap);
    newestByFile.set(sitemapFile, newest);
  }
  // Each index entry is dated by the newest route in its child file, and left
  // undated when none of its routes has a recorded date.
  const indexFile = join(dist, 'sitemap.xml');
  if (!newestByFile.has(indexFile)) {
    const index = readFileSync(indexFile, 'utf8').replace(/<sitemap>([\s\S]*?)<\/sitemap>/g, (entry, inner) => {
      if (inner.includes('<lastmod>')) return entry;
      const loc = inner.match(/<loc>([^<]+)<\/loc>/)?.[1];
      const newest = loc && newestByFile.get(join(dist, new URL(unescapeXml(loc)).pathname));
      return newest ? entry.replace('</loc>', `</loc>\n    <lastmod>${escapeXml(newest)}</lastmod>`) : entry;
    });
    writeFileSync(indexFile, index);
  }
  for (const [url, when] of Object.entries(plan.changedAt || {})) {
    const route = new URL(url);
    if (!when || route.origin !== ORIGIN || !route.pathname.startsWith('/by-elections/')) continue;
    const file = join(dist, route.pathname, 'index.html');
    if (!existsSync(file)) continue;
    const iso = w3c(when);
    const label = new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/London' });
    const html = readFileSync(file, 'utf8')
      .replace(/<p\b[^>]*data-content-updated[^>]*>[\s\S]*?<\/p>/g,
        `<p class="caption" data-content-updated data-discovery-ignore data-pagefind-ignore>Last updated <time datetime="${iso}">${label}</time>.</p>`)
      .replace(/(<script\b[^>]*type="application\/ld\+json"[^>]*>)([\s\S]*?)(<\/script>)/g, (match, start, json, end) => {
        const value = JSON.parse(json);
        if (value['@type'] !== 'WebPage') return match;
        value.dateModified = iso;
        return start + JSON.stringify(value).replaceAll('<', '\\u003c') + end;
      });
    writeFileSync(file, html);
  }
  const feedFile = join(dist, 'rss.xml');
  if (existsSync(feedFile)) {
    const feed = readFileSync(feedFile, 'utf8').replace(/<item>([\s\S]*?)<\/item>/g, (item, inner) => {
      if (inner.includes('<pubDate>')) return item;
      const guid = inner.match(/<guid[^>]*>([^<]+)<\/guid>/)?.[1];
      const when = guid && plan.feedSeen?.[unescapeXml(guid)];
      return when ? item.replace('</guid>', `</guid>\n<pubDate>${new Date(when).toUTCString()}</pubDate>`) : item;
    });
    writeFileSync(feedFile, feed);
  }
}
export function readDiscoveryState(file) {
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
}
function atomicJson(file, value) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(value, null, 2) + '\n');
  renameSync(`${file}.tmp`, file);
}
/** Call ONLY after deployment succeeds. Disabled runs do not build a submission backlog. */
export async function finishDiscovery({ plan, stateFile, enabled = false, submit }) {
  const old = readDiscoveryState(stateFile);
  const urls = enabled && !plan.baselineOnly ? [...new Set([...(old?.pending || []), ...plan.changed])].filter(u => plan.pages[u]) : [];
  const state = { version: 1, pages: plan.pages, pending: urls, changedAt: plan.changedAt || {}, feedSeen: plan.feedSeen || {} };
  atomicJson(stateFile, state); // retain pending work across a network failure
  if (!urls.length) return { submitted: false, urls };
  // The cap stops an accidental whole-site submission (3,970 routes), not an
  // ordinary night. A polling refresh genuinely changes every constituency
  // page, so most nights carry 650 to 800 changed routes. Under the old cap of
  // 200 the queue on vps-main held 788 URLs on 4 Oct 2026, every recent run
  // stopped at the cap, and nothing was sent. IndexNow accepts up to 10,000
  // URLs per request.
  //
  // The cap applies to tonight's changes, not to the retained queue. Checking
  // the queue meant one deliberate site-wide change (3,721 routes on 4 Oct
  // 2026) left more than the cap pending, and since every later night only
  // added to it, nothing was ever sent again. A backlog drains in capped
  // batches instead: tonight's changes first, then the oldest pending routes.
  const tonight = enabled && !plan.baselineOnly ? [...new Set(plan.changed)].filter(u => plan.pages[u]) : [];
  if (tonight.length > MAX_UNREVIEWED_BATCH) return { submitted: false, urls, reason: `More than ${MAX_UNREVIEWED_BATCH} changes; review this batch before submitting.` };
  const tonightSet = new Set(tonight);
  const batch = [...tonight, ...urls.filter(u => !tonightSet.has(u))].slice(0, MAX_UNREVIEWED_BATCH);
  try {
    const result = await submit(batch, plan.pages);
    if (result.submitted) {
      // Only what was sent leaves the queue: a page still serving the previous
      // release is held back by the submitter and stays pending.
      const sent = new Set(result.urls ?? batch);
      atomicJson(stateFile, { ...state, pending: urls.filter(u => !sent.has(u)) });
    }
    return result;
  } catch (error) {
    return { submitted: false, urls, reason: String(error.message || error) };
  }
}
