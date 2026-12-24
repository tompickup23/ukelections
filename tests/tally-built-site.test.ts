import { existsSync, globSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The tally as built. Reads dist/ only, so an old build is checked against
 * itself and never against newer data. Skipped where there is no build.
 */
const DIST = path.join(process.cwd(), "dist");
const ROOT = "/by-elections/tally/";
const built = existsSync(path.join(DIST, ROOT, "index.html"));
const read = (file: string) => readFileSync(path.join(DIST, file), "utf8");
const urlOf = (file: string) => `/${file.replace(/index\.html$/, "")}`;
const noindex = (html: string) => /<meta name="robots" content="[^"]*noindex/.test(html);
const one = (html: string, re: RegExp) => html.match(re)?.[1] ?? null;

/** Body text only: inside main, without navigation. */
const body = (html: string) => (html.match(/<main[\s\S]*<\/main>/)?.[0] ?? "").replace(/<nav[\s\S]*?<\/nav>/g, "");

describe.skipIf(!built)("tally pages in the built site", () => {
  const files = built ? globSync("**/*.html", { cwd: DIST }).map((f) => f.split(path.sep).join("/")) : [];
  const inbound = new Map<string, Set<string>>();
  const titles = new Map<string, number>();
  const descriptions = new Map<string, number>();
  const withQuery: string[] = [];
  const pages: Array<{ url: string; html: string }> = [];
  for (const file of files) {
    const html = read(file);
    const url = urlOf(file);
    const title = one(html, /<title>([^<]*)<\/title>/)!;
    const description = one(html, /<meta name="description" content="([^"]*)"/)!;
    titles.set(title, (titles.get(title) || 0) + 1);
    descriptions.set(description, (descriptions.get(description) || 0) + 1);
    if (url.startsWith(ROOT)) pages.push({ url, html });
    for (const [, href] of html.matchAll(/href="(\/by-elections\/tally\/[^"]*\?[^"]*)"/g)) withQuery.push(`${url} ${href}`);
    for (const [, href] of body(html).matchAll(/href="(\/by-elections\/tally\/[^"#?]*)/g)) {
      if (href !== url) inbound.set(href, (inbound.get(href) ?? new Set()).add(url));
    }
  }
  const live = pages.some((p) => p.url === ROOT && !noindex(p.html));
  const sitemaps = built ? globSync("sitemap*.xml", { cwd: DIST }).map(read).join("") : "";

  it("gives every page one h1, its own canonical, a breadcrumb and a unique title and description", () => {
    expect(pages.length).toBeGreaterThan(0);
    for (const { url, html } of pages) {
      expect(html.match(/<h1[\s>]/g), url).toHaveLength(1);
      expect(one(html, /<link rel="canonical" href="([^"]*)"/), url).toBe(`https://ukelections.co.uk${url}`);
      expect(html, url).toContain('"BreadcrumbList"');
      const title = one(html, /<title>([^<]*)<\/title>/)!;
      const description = one(html, /<meta name="description" content="([^"]*)"/)!;
      expect(title.length, title).toBeLessThanOrEqual(60);
      expect(description.length, description).toBeLessThanOrEqual(155);
      expect(titles.get(title), title).toBe(1);
      expect(descriptions.get(description), description).toBe(1);
    }
  });

  it("puts indexed pages in a sitemap and no other tally page in any", () => {
    for (const { url, html } of pages) expect(sitemaps.includes(`<loc>https://ukelections.co.uk${url}</loc>`), url).toBe(!noindex(html));
  });

  it("links to every indexed page from the body text of at least five others", () => {
    for (const { url, html } of pages.filter((p) => !noindex(p.html))) expect(inbound.get(url)?.size ?? 0, url).toBeGreaterThanOrEqual(5);
  });

  it("links to nothing while the count is incomplete, and never to an address with a query", () => {
    expect(withQuery).toEqual([]);
    if (!live) expect([...(inbound.get(ROOT) ?? [])].filter((u) => !u.startsWith(ROOT))).toEqual([]);
  });

  it("leaves no tally page an orphan: each links to every other from its start dates", () => {
    if (!live) return;
    for (const { url, html } of pages) {
      const presets = html.match(/<nav[^>]*class="tally-presets"[\s\S]*?<\/nav>/)?.[0] ?? "";
      for (const other of pages) expect(presets, `${url} does not link ${other.url}`).toContain(`href="${other.url}"`);
    }
  });

  it("draws the charts on the main page only, each ending on the table's figures", () => {
    for (const { url, html } of pages) expect([...html.matchAll(/data-chart="([^"]*)"/g)].map((m) => m[1]), url)
      .toEqual(live && url === ROOT ? ["winning-share", "running-total"] : []);
    if (!live) return;
    const html = pages.find((p) => p.url === ROOT)!.html;
    const table = html.match(/<table[^>]*class="tally-table"[\s\S]*?<\/table>/)![0];
    const seats = [...table.matchAll(/<span class="figure"[^>]*>([\d,]+)<\/span>\s*<span class="track"/g)].map((m) => Number(m[1].replace(",", "")));
    const ends = [...html.matchAll(/data-final="(\d+)"/g)].map((m) => Number(m[1]));
    expect(ends.length).toBeGreaterThan(0);
    expect(ends).toEqual(seats.filter((n) => n > 0));
    expect(html).not.toMatch(/<script[^>]*>[^<]*(winning-share|running-total)/);
  });

  it("points every tally link at a page that was built, and publishes no data file", () => {
    for (const target of inbound.keys()) expect(existsSync(path.join(DIST, target, "index.html")), target).toBe(true);
    // The figures are on the page only: no data file is published.
    expect(existsSync(path.join(DIST, "data/tally"))).toBe(false);
    for (const { url, html } of pages) expect(html, url).not.toMatch(/\.csv|"DataDownload"/);
  });
});
