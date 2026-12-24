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

let slugs: Map<string, string> | null = null;
/** Result page slug for each ballot with a contest file. */
const contestSlugs = () => (slugs ??= new Map(globSync("data/contests/local-byelections/*.json").map((f) => JSON.parse(readFileSync(f, "utf8")))
  .filter((d) => d.contest).map((d) => [d.contest.ballot_paper_id, d.slug])));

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

  it("shows the chart over time, votes and changes of hands on every page, and the winning share on the main page only", () => {
    for (const { url, html } of pages) if (live) expect([...html.matchAll(/data-chart="([^"]*)"/g)].map((m) => m[1]).sort(), url)
      .toEqual(url === ROOT ? ["over-time", "seat-flows", "votes-cast", "winning-share"] : ["over-time", "seat-flows", "votes-cast"]);
    if (!live) return;
    const html = pages.find((p) => p.url === ROOT)!.html;
    const table = html.match(/<table[^>]*class="tally-table"[\s\S]*?<\/table>/)![0];
    const seats = [...table.matchAll(/<span class="figure"[^>]*>([\d,]+)<\/span>\s*<span class="track"/g)].map((m) => Number(m[1].replace(",", "")));
    const ends = [...html.matchAll(/data-final="(\d+)"/g)].map((m) => Number(m[1]));
    expect(ends.length).toBeGreaterThan(0);
    expect(ends).toEqual(seats);
    expect(html).not.toMatch(/<script[^>]*>[^<]*winning-share/);
  });

  it("draws the chart over time in the page itself, with its table, and sends shared views to the main page", () => {
    if (!live) return;
    for (const { url, html } of pages) {
      const chart = html.match(/<figure class="tot"[\s\S]*?<\/figure>/)![0];
      expect(chart, url).toContain(`data-home="${ROOT}"`);
      expect(chart.match(/class="tot-line"/g)!.length, url).toBe(chart.match(/data-final="/g)!.length);
      expect(chart, url).toMatch(/data-tot="table"[^>]*><table><caption>[^<]+<\/caption><thead>/);
      // The source is under the chart in plain sight, not inside the closed table.
      expect(chart.slice(chart.lastIndexOf("</details>")), url).toContain("Source: ");
    }
  });

  it("keeps every contest reachable: listed on its year's page, which each long count links to", () => {
    if (!live) return;
    const { contests, as_at } = JSON.parse(readFileSync(path.join(process.cwd(), "data/tally/council-byelections.json"), "utf8"));
    const main = pages.find((p) => p.url === ROOT)!.html;
    // An older build is checked against itself, never against newer data.
    if (!main.includes(`datetime="${as_at}"`)) return;
    for (const year of [...new Set<string>(contests.map((c: any) => c.date.slice(0, 4)))]) {
      const address = `/by-elections/archive/${year}/`;
      expect(main).toContain(`href="${address}#contests"`);
      const html = read(`${address.slice(1)}index.html`);
      expect(html).toContain('id="contests"');
      const listed = new Set([...html.matchAll(/data-ballot="([^"]+)"/g)].map((m) => m[1]));
      for (const c of contests.filter((x: any) => x.date.startsWith(year))) {
        const own = contestSlugs().get(c.ballot_paper_id);
        expect(listed.has(c.ballot_paper_id) || (own && html.includes(`href="/by-elections/local/${own}/"`)), c.ballot_paper_id).toBeTruthy();
      }
    }
  });

  it("keeps the main page under 200 kB of HTML", () => {
    if (live) expect(Buffer.byteLength(pages.find((p) => p.url === ROOT)!.html)).toBeLessThan(200_000);
  });

  it("points every tally link at a page that was built, and publishes no data file", () => {
    for (const target of inbound.keys()) expect(existsSync(path.join(DIST, target, "index.html")), target).toBe(true);
    // The figures are on the page only: no data file is published.
    expect(existsSync(path.join(DIST, "data/tally"))).toBe(false);
    for (const { url, html } of pages) expect(html, url).not.toMatch(/\.csv|"DataDownload"/);
  });
});
