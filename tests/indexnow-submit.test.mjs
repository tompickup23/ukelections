import { describe, expect, it } from "vitest";
import { releasedUrls, urlsFromSitemapXml, validateUrls } from "../scripts/indexnow-submit.mjs";

describe("IndexNow safety", () => {
  it("selects only sitemap URLs with a truthful lastmod at or after the cutoff", () => {
    const xml = `<?xml version="1.0"?><urlset>
      <url><loc>https://ukelections.co.uk/old/</loc><lastmod>2026-09-01</lastmod></url>
      <url><loc>https://ukelections.co.uk/new/</loc><lastmod>2026-09-20</lastmod></url>
      <url><loc>https://ukelections.co.uk/no-date/</loc></url>
    </urlset>`;
    expect(urlsFromSitemapXml(xml, "2026-09-20")).toEqual(["https://ukelections.co.uk/new/"]);
  });

  it("deduplicates same-host canonicals and rejects query, fragment and foreign-host URLs", () => {
    const canonical = "https://ukelections.co.uk/councils/";
    expect(validateUrls([canonical, canonical], "https://ukelections.co.uk")).toEqual([canonical]);
    expect(() => validateUrls([`${canonical}?preview=1`], "https://ukelections.co.uk")).toThrow(/canonical/);
    expect(() => validateUrls(["https://example.com/councils/"], "https://ukelections.co.uk")).toThrow(/same-host/);
  });
});

describe("the wait for a release is bounded", () => {
  const urls = Array.from({ length: 40 }, (_, i) => `https://ukelections.co.uk/${i}/`);
  const page = (url) => new Response(`<title>t</title><link rel="canonical" href="${url}"><main>x</main>`, { headers: { "content-type": "text/html" } });
  /** A clock that only moves when a read or a wait happens. */
  const clock = () => { let t = 0; return { now: () => t, add: (ms) => { t += ms; } }; };

  it("stops reading a site that hangs, and leaves every unread page queued with a reason", async () => {
    const c = clock();
    let reads = 0;
    const fetchImpl = async () => { reads += 1; c.add(15_000); throw new Error("timed out"); };
    const { live, late } = await releasedUrls({ urls, fetchImpl, waits: [20_000, 40_000], limitMs: 120_000, now: c.now, sleep: async (ms) => c.add(ms) });
    expect(live).toEqual([]);
    expect([...late.keys()]).toEqual(urls);
    expect([...late.values()].every((reason) => typeof reason === "string" && reason)).toBe(true);
    expect(reads).toBeLessThan(urls.length);
    expect(c.now()).toBeLessThanOrEqual(120_000 + 8 * 15_000);
  });

  it("does not start a wait that would pass the limit, and keeps what was already read", async () => {
    const c = clock();
    const sleep = async (ms) => c.add(ms);
    const fetchImpl = async (url) => (url === urls[1] ? new Response("", { status: 404 }) : page(url));
    const { live, late } = await releasedUrls({ urls: urls.slice(0, 3), fetchImpl, waits: [50, 500], limitMs: 100, now: c.now, sleep });
    expect(live).toEqual([urls[0], urls[2]]);
    expect([...late.keys()]).toEqual([urls[1]]);
    expect(c.now()).toBe(50);
  });

  it("reads several pages at once but never more than eight", async () => {
    let open = 0, most = 0;
    const fetchImpl = async (url) => { open += 1; most = Math.max(most, open); await new Promise((r) => setTimeout(r, 1)); open -= 1; return page(url); };
    const { live, late } = await releasedUrls({ urls, fetchImpl, waits: [] });
    expect(live).toEqual(urls);
    expect(late.size).toBe(0);
    expect(most).toBe(8);
  });
});
