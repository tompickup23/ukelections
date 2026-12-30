import { gzipSync } from "node:zlib";
import { existsSync, globSync, readFileSync, readdirSync } from "node:fs";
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
/** An apostrophe is one character to a reader, however the page writes it. */
const one = (html: string, re: RegExp) => html.match(re)?.[1].replace(/&#39;/g, "'") ?? null;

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
  const PARTIES = `${ROOT}party/`;
  /** The pages for a starting point. Party pages and their list have their own checks below. */
  const periodPages = pages.filter((p) => !p.url.startsWith(PARTIES));
  const partyPages = pages.filter((p) => p.url.startsWith(PARTIES) && p.url !== PARTIES);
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
    for (const { url } of pages.filter((p) => !noindex(p.html))) expect(inbound.get(url)?.size ?? 0, url).toBeGreaterThanOrEqual(5);
  });

  it("links to nothing while the count is incomplete, and never to an address with a query", () => {
    expect(withQuery).toEqual([]);
    if (!live) expect([...(inbound.get(ROOT) ?? [])].filter((u) => !u.startsWith(ROOT))).toEqual([]);
  });

  it("leaves no tally page an orphan: each links to every other from its start dates", () => {
    if (!live) return;
    for (const { url, html } of periodPages) {
      const presets = html.match(/<nav[^>]*class="tally-presets"[\s\S]*?<\/nav>/)?.[0] ?? "";
      for (const other of periodPages) expect(presets, `${url} does not link ${other.url}`).toContain(`href="${other.url}"`);
    }
  });

  it("shows the chart over time and votes on every page, changes of hands where holders are on record, and the winning share on the main page only", () => {
    const { holders_from } = JSON.parse(readFileSync(path.join(process.cwd(), "data/tally/council-byelections.json"), "utf8"));
    const { periods } = JSON.parse(readFileSync(path.join(process.cwd(), "data/tally/periods.json"), "utf8"));
    const ended = new Set(periods.filter((p: any) => p.end_date && p.end_date <= holders_from).map((p: any) => `${ROOT}${p.id}/`));
    for (const { url, html } of periodPages) if (live) expect([...html.matchAll(/data-chart="([^"]*)"/g)].map((m) => m[1]).sort(), url)
      .toEqual(url === ROOT ? ["over-time", "seat-flows", "votes-cast", "winning-share"] : ended.has(url) ? ["over-time", "votes-cast"] : ["over-time", "seat-flows", "votes-cast"]);
    if (!live) return;
    const html = pages.find((p) => p.url === ROOT)!.html;
    const table = html.match(/<table class="tl-table[\s\S]*?<\/table>/)![0];
    const most = (xs: number[]) => xs.filter(Boolean).sort((x, y) => y - x);
    // The first figure in each row of the league table is seats won.
    const seats = most([...table.matchAll(/<tr[^>]* data-key="[^"]*">.*?<td>([\d,]+)<\/td>/g)].map((m) => Number(m[1].replace(",", ""))));
    const ends = most([...html.matchAll(/data-final="(\d+)"/g)].map((m) => Number(m[1])));
    expect(ends.length).toBeGreaterThan(0);
    expect(ends).toEqual(seats);
    expect(html).not.toMatch(/<script[^>]*>[^<]*winning-share/);
  });

  it("draws the chart over time in the page itself, with its table, and sends shared views to the main page", () => {
    if (!live) return;
    for (const { url, html } of periodPages) {
      const chart = html.match(/<figure class="tot"[\s\S]*?<\/figure>/)![0];
      expect(chart, url).toContain(`data-home="${ROOT}"`);
      expect(chart.match(/class="tot-line"/g)!.length, url).toBe(chart.match(/data-final="/g)!.length);
      expect(chart, url).toMatch(/data-tot="table"[^>]*><table><caption>[^<]+<\/caption><thead>/);
      // The source is under the chart in plain sight, not inside the closed table.
      expect(chart.slice(chart.lastIndexOf("</details>")), url).toContain("Source: ");
    }
  });

  it("draws the league table and the polls view, or the reason there is none, in the page itself", () => {
    if (!live) return;
    let drawn = 0;
    for (const { url, html } of periodPages) {
      const league = html.match(/<section class="tl"[\s\S]*?<\/section>/)![0];
      expect(league, url).toMatch(/<h2 id="seats"[^>]*>Council seats /);
      expect(league, url).toContain('id="expected"');
      const [net, polls] = league.split('data-panel="polls"');
      expect(net, url).toMatch(/<table class="tl-table tl-(net|won)"/);
      if (/<table class="tl-table tl-polls"/.test(polls)) drawn += 1;
      else expect(polls, url).toMatch(/class="tl-note">(Only \d+% of these|This comparison needs)/);
      // No verdict on a party: the band shows how far chance alone could reach.
      expect(html, url).not.toMatch(/unusually (high|low)|could be luck|beating the polls/i);
    }
    expect(drawn).toBeGreaterThan(0);
    expect(pages.find((p) => p.url === ROOT)!.html).toContain('id="expected-method"');
    for (const { url, html } of partyPages) expect(html, url).not.toContain('class="tl"');
  });

  it("keeps every contest reachable: listed on its year's page, which each long count links to", () => {
    if (!live) return;
    const { contests: live26, as_at } = JSON.parse(readFileSync(path.join(process.cwd(), "data/tally/council-byelections.json"), "utf8"));
    const { contests: before } = JSON.parse(readFileSync(path.join(process.cwd(), "data/tally/council-byelections-2016-2024.json"), "utf8"));
    const { reconciled_from: agreed } = JSON.parse(readFileSync(path.join(process.cwd(), "data/tally/reconciliation.json"), "utf8"));
    const contests = [...before.filter((c: any) => agreed && c.date >= agreed), ...live26];
    const main = pages.find((p) => p.url === ROOT)!.html;
    // An older build is checked against itself, never against newer data.
    if (!main.includes(`datetime="${as_at}"`)) return;
    for (const year of [...new Set<string>(contests.map((c: any) => c.date.slice(0, 4)))]) {
      const address = `/by-elections/archive/${year}/`;
      const counts = pages.find((p) => p.html.includes(`href="${address}#contests"`));
      expect(counts, `no count links ${address}`).toBeTruthy();
      if (year >= "2024") expect(main).toContain(`href="${address}#contests"`);
      const html = read(`${address.slice(1)}index.html`);
      expect(html).toContain('id="contests"');
      const listed = new Set([...html.matchAll(/data-ballot="([^"]+)"/g)].map((m) => m[1]));
      for (const c of contests.filter((x: any) => x.date.startsWith(year))) {
        const own = contestSlugs().get(c.ballot_paper_id);
        expect(listed.has(c.ballot_paper_id) || (own && html.includes(`href="/by-elections/local/${own}/"`)), c.ballot_paper_id).toBeTruthy();
      }
    }
  });

  it("names no former member where a contest page says who held the seat", () => {
    const read = (f: string) => JSON.parse(readFileSync(f, "utf8"));
    const records = read("data/contests/local-byelection-holder-records.json").contests;
    const hand = read("data/contests/local-byelection-holders.json").holders;
    let checked = 0;
    for (const f of readdirSync("data/contests/local-byelections").filter((x) => x.endsWith(".json") && !x.startsWith("_"))) {
      const d = read(`data/contests/local-byelections/${f}`);
      const page = `dist/by-elections/local/${d.slug}/index.html`;
      if (!existsSync(page)) continue;
      const card = readFileSync(page, "utf8").match(/<section class="card holder"[\s\S]*?<\/section>/)?.[0]
        // A cited source keeps its own title.
        .replace(/<a [\s\S]*?<\/a>/g, "");
      if (!card) continue;
      const id = d.contest.ballot_paper_id;
      const names = [hand[id]?.member, ...(records[id]?.seats ?? []).map((s: any) => s.member)].filter(Boolean);
      for (const name of names) expect(card.includes(name), d.slug).toBe(false);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(150);
  });

  // The chart over time adds about 43 kB to every page (its drawing, table and a 20 kB series
  // for the ten year record), so the limit is on what a phone downloads: the compressed page.
  // The limit was 40 kB until each contest's chances joined the series, for the league table's polls view.
  it("keeps every tally page under 45 kB compressed and 250 kB of HTML", () => {
    if (live) for (const { url, html } of pages) {
      expect(gzipSync(html).byteLength, url).toBeLessThan(45_000);
      expect(Buffer.byteLength(html), url).toBeLessThan(250_000);
    }
  });

  it("gives each party page the same sections in the same order, with the chart's line on for that party alone", () => {
    if (!live) return;
    expect(partyPages.length).toBeGreaterThan(0);
    const list = pages.find((p) => p.url === PARTIES)!.html;
    const order = [/^Results over time$/, /^Counted from each starting point$/, /^Where it stood and won$/, /^Seats changing hands since /,
      /^Year by year$/, /^Latest seats won$/, /^Latest contests stood in$/, /^How this is counted$/];
    /** Seat changes and seats won are left out where the record holds none. */
    const optional = new Set([3, 5]);
    for (const { url, html } of partyPages) {
      expect(list, `${url} is not in the list of parties`).toContain(`href="${url}"`);
      const headings = [...body(html).matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((m) => m[1].trim());
      const found = headings.map((h) => order.findIndex((re) => re.test(h))).filter((i) => i >= 0);
      expect(found, url).toEqual([...found].sort((a, b) => a - b));
      for (const [i] of order.entries()) if (!optional.has(i)) expect(found, `${url} ${order[i]}`).toContain(i);
      const chart = html.match(/<figure class="tot"[\s\S]*?<\/figure>/)![0];
      expect(chart, url).toContain(`data-home="${url}"`);
      expect(chart.match(/class="tot-line"/g), url).toHaveLength(1);
    }
  });

  it("asks search engines to leave out the starts before July 2024 and the year pages before 2024", () => {
    if (!live) return;
    const { periods } = JSON.parse(readFileSync(path.join(process.cwd(), "data/tally/periods.json"), "utf8"));
    for (const p of periods.filter((x: any) => x.complete && x.start_date < "2024-07-04")) {
      const page = pages.find((x) => x.url === `${ROOT}${p.id}/`)!;
      expect(noindex(page.html), p.id).toBe(true);
      expect(page.html, p.id).toMatch(/Local Elections Archive Project/);
    }
    const years = files.filter((f) => /^by-elections\/archive\/\d{4}\//.test(f)).map((f) => ({ url: urlOf(f), html: read(f) }));
    for (const { url, html } of years) {
      const indexed = url.slice(-5, -1) >= "2024";
      expect(noindex(html), url).toBe(!indexed);
      expect(sitemaps.includes(`<loc>https://ukelections.co.uk${url}</loc>`), url).toBe(indexed);
    }
    // At most 16 pages of the tally and its years may be indexed: the paper's limit.
    expect(pages.filter((p) => !noindex(p.html)).length + years.filter((y) => !noindex(y.html)).length).toBeLessThanOrEqual(16);
  });

  it("points every tally link at a page that was built, and publishes no data file", () => {
    for (const target of inbound.keys()) expect(existsSync(path.join(DIST, target, "index.html")), target).toBe(true);
    // The figures are on the page only: no data file is published.
    expect(existsSync(path.join(DIST, "data/tally"))).toBe(false);
    for (const { url, html } of pages) expect(html, url).not.toMatch(/\.csv|"DataDownload"/);
  });
});
