// One page per council voting on 6 May 2027: each page's figures are the locked
// file's, no page says what the pre-registration bars, and no page is missing.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse } from "parse5";
import { describe, expect, it } from "vitest";
import {
  council2027Card, council2027Description, council2027Heading, council2027Indexed, council2027Lede, council2027Path,
  council2027Title, councils2027, hasForecast2027, partialDate, partyOfLabel, seatsNow, seatsUp, votingNeighbours,
} from "../src/lib/council2027";
import { councilElection2027Summary } from "../src/lib/pageSummaries";
import { isClose, lockedForecast, orderedShares } from "../src/lib/wardForecast2027";

const list = councils2027();
const locked = lockedForecast()!;
const slugs = new Set(locked.wards.map((w) => w.council_slug));
// Terms 9 and F of docs/preregistration-2027.md: no chances, seat totals, ranges or control calls.
const BARRED = [
  /\b(win chance|chance of winning|probability|likely to win|will win|on course|set to (win|gain|lose|take))\b/i,
  /\b(projected|predicted|expected|forecast) seats?\b/i,
  /\b(gain|lose|win)s? (control|a majority)\b/i,
  /\bhung council\b/i,
];
const DASH = /[\u2012-\u2015]| - |&[nm]dash;/;

describe("the copy written for each council", () => {
  it("covers every council on the list once, and every council in the locked file", () => {
    expect(list.length).toBe(248);
    expect(new Set(list.map((c) => c.slug)).size).toBe(list.length);
    for (const slug of slugs) expect(council2027Path(slug)).toBe(`/elections/2027/${slug}/`);
    expect(council2027Path("adur")).toBeNull();
  });
  it("keeps titles within 65 and descriptions within 160, all different", () => {
    const titles = list.map(council2027Title), descriptions = list.map(council2027Description);
    expect(titles.filter((t) => t.length > 65)).toEqual([]);
    expect(descriptions.filter((d) => d.length > 160 || d.length < 70)).toEqual([]);
    expect(new Set(titles).size).toBe(list.length);
    expect(new Set(descriptions).size).toBe(list.length);
    for (const t of titles) expect(t).toMatch(/election 2027/);
  });
  it("says forecast only where there is one, and offers only those pages to search engines", () => {
    for (const c of list) {
      expect([c.slug, hasForecast2027(c.slug)]).toEqual([c.slug, slugs.has(c.slug)]);
      expect(council2027Indexed(c.slug)).toBe(slugs.has(c.slug));
      expect(/forecast/.test(council2027Title(c) + council2027Heading(c))).toBe(slugs.has(c.slug));
    }
  });
  it("has no dashes and nothing the pre-registration bars", () => {
    for (const c of list) {
      const card = council2027Card(c);
      const text = [council2027Title(c), council2027Description(c), council2027Heading(c), council2027Lede(c), card.headline, card.subline, card.sharesCaption].join("\n");
      expect([c.slug, DASH.exec(text)?.[0] ?? null]).toEqual([c.slug, null]);
      for (const barred of BARRED) expect([c.slug, barred.exec(text)?.[0] ?? null]).toEqual([c.slug, null]);
    }
  });
  it("counts wards in the summary as the locked file does", () => {
    for (const c of list.filter((x) => slugs.has(x.slug))) {
      const wards = locked.wards.filter((w) => w.council_slug === c.slug && w.forecast);
      const counts = [...wards.reduce((m, w) => m.set(w.forecast!.leader, (m.get(w.forecast!.leader) ?? 0) + 1), new Map<string, number>()).values()].sort((a, b) => b - a);
      const lede = council2027Lede(c);
      expect(lede).toMatch(new RegExp(`named first in ${counts[0]} of the ${wards.length} (wards|divisions)`));
      const close = wards.filter(isClose).length;
      if (close) expect(lede).toMatch(new RegExp(`The first two are under 5 points apart in ${close} (ward|division)`));
    }
  });
  it("names every party that is first anywhere, and says when it pools the smaller ones", () => {
    const say = (first: Array<[string, number]>) => councilElection2027Summary({
      council: "Test", nation: "E", pollingDay: "2027-05-06", thirds: true, seatsUp: 9, area: { one: "ward", many: "wards" },
      forecast: { wards: 9, close: 1, first: first.map(([party, wards]) => ({ party, wards })) },
    }).join(" ");
    expect(say([["Labour", 5], ["Conservative", 2], ["Green Party", 2]])).toBe("Test votes on Thursday 6 May 2027. A third of the council, 9 seats, is up for election. In our forecast Labour is named first in 5 of the 9 wards, the Conservatives in 2 and the Green Party in 2. The first two are under 5 points apart in 1 ward.");
    expect(say([["Others", 9]])).toContain("independents and smaller parties, counted together, are named first in 9 of the 9 wards.");
  });
});

describe("the facts at the top", () => {
  it("uses the sourced seats up, and otherwise our own ward list, said to be ours", () => {
    const ipswich = list.find((c) => c.slug === "ipswich")!, burnley = list.find((c) => c.slug === "burnley")!;
    expect(seatsUp(ipswich)).toMatchObject({ value: 16 });
    expect(burnley.seats_up.value).toBeNull();
    expect(seatsUp(burnley).value).toBe(locked.wards.filter((w) => w.council_slug === "burnley").reduce((n, w) => n + w.seats_up, 0));
    expect(seatsUp(burnley).note).toContain("our ward list");
    for (const c of list) expect([c.slug, seatsUp(c).value === null || Boolean(seatsUp(c).source)]).toEqual([c.slug, true]);
  });
  it("agrees with the ward list wherever the council also gives a number", () => {
    for (const c of list.filter((x) => slugs.has(x.slug) && x.seats_up.value != null)) {
      expect([c.slug, locked.wards.filter((w) => w.council_slug === c.slug).reduce((n, w) => n + w.seats_up, 0)]).toEqual([c.slug, c.seats_up.value]);
    }
  });
  it("is no more exact about a date than its source", () => {
    expect(["2023-05-04", "2023-05", "2022", null].map(partialDate)).toEqual(["4 May 2023", "May 2023", "2022", ""]);
  });
  it("colours a label only where it plainly names one party", () => {
    for (const label of ["Conservatives", "The Conservative Party", "Scottish Conservative and Unionist Party", "Welsh Conservative Group"]) expect([label, partyOfLabel(label)]).toEqual([label, "Conservative"]);
    for (const label of ["Labour and Co-operative Party", "Scottish Labour", "Labour Group"]) expect([label, partyOfLabel(label)]).toEqual([label, "Labour"]);
    for (const label of ["Reform UK Scotland", "UK Reform", "Reform Group", "ReformUK"]) expect([label, partyOfLabel(label)]).toEqual([label, "Reform UK"]);
    for (const label of ["Scottish National Party (SNP)", "SNP", "Scottish National Party"]) expect([label, partyOfLabel(label)]).toEqual([label, "SNP"]);
    for (const label of ["Green", "The Green Party", "Wales Green Party"]) expect([label, partyOfLabel(label)]).toEqual([label, "Green Party"]);
    for (const label of ["Conservative and Independent Group", "Labour Independent", "Independent/Green", "Plaid Cymru and the Green Party", "Green Independent Group"]) expect([label, partyOfLabel(label)]).toEqual([label, null]);
  });
  it("keeps every seat the council's page lists", () => {
    for (const c of list) {
      const given = Object.values(c.control?.seat_counts ?? {}).reduce((n, x) => n + x, 0);
      expect(seatsNow(c).reduce((n, r) => n + r.seats, 0)).toBe(given);
    }
  });
  it("finds neighbours from the boundary file, both ways round", () => {
    expect(votingNeighbours("burnley").map((c) => c.slug)).toEqual(expect.arrayContaining(["calderdale", "hyndburn"]));
    for (const c of votingNeighbours("burnley")) expect(votingNeighbours(c.slug).map((x) => x.slug)).toContain("burnley");
  });
});

const DIST = join(process.cwd(), "dist");
const page = (slug: string) => readFileSync(join(DIST, "elections/2027", slug, "index.html"), "utf8");
const built = existsSync(join(DIST, "elections/2027/burnley/index.html"));

function walk(node: any, out: any[] = []): any[] { out.push(node); for (const child of node.childNodes ?? []) walk(child, out); return out; }
const attr = (n: any, k: string) => n.attrs?.find((a: any) => a.name === k)?.value;
const text = (n: any): string => (["script", "style", "title"].includes(n.tagName) ? "" : n.nodeName === "#text" ? n.value : (n.childNodes ?? []).map(text).join(" ").replace(/\s+/g, " "));

describe.skipIf(!built)("the built pages", () => {
  it("has exactly one page per council on the list", () => {
    const dirs = readdirSync(join(DIST, "elections/2027"), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
    expect(dirs.sort()).toEqual(list.map((c) => c.slug).sort());
  });
  it("is linked from the 2027 hub and from the council's own page", () => {
    const hub = readFileSync(join(DIST, "elections/2027/index.html"), "utf8");
    for (const c of list) {
      const href = `href="/elections/2027/${c.slug}/"`;
      expect([c.slug, hub.includes(href), readFileSync(join(DIST, "seats", c.slug, "index.html"), "utf8").includes(href)]).toEqual([c.slug, true, true]);
    }
  });
  it("prints the locked file's shares and first party for every ward, and no others", () => {
    for (const slug of slugs) {
      const nodes = walk(parse(page(slug)));
      const wards = locked.wards.filter((w) => w.council_slug === slug);
      const cards = new Map(nodes.filter((n) => attr(n, "data-ward")).map((n) => [attr(n, "data-ward"), text(n)]));
      const rows = new Map(nodes.filter((n) => attr(n, "data-shares")).map((n) => [attr(n, "data-shares"), text(n)]));
      expect([...cards.keys()].sort()).toEqual(wards.map((w) => w.id).sort());
      expect([...rows.keys()].sort()).toEqual(wards.filter((w) => w.forecast).map((w) => w.id).sort());
      for (const w of wards) {
        if (!w.forecast) { expect(cards.get(w.id)).toContain("No forecast"); continue; }
        const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
        const shares = orderedShares(w);
        const given = [...cards.get(w.id)!.matchAll(/\d+\.\d%/g)].map((m) => m[0]);
        expect([w.id, given]).toEqual([w.id, shares.slice(0, 2).map(([, x]) => pct(x))]);
        const inTable = [...rows.get(w.id)!.matchAll(/\d+\.\d%/g)].map((m) => m[0]).sort();
        expect([w.id, inTable]).toEqual([w.id, shares.map(([, x]) => pct(x)).sort()]);
      }
    }
  }, 60_000);
  it("carries no win chance, seat total, control call or dash", () => {
    for (const c of list) {
      const nodes = walk(parse(page(c.slug)));
      const main = text(nodes.find((n) => n.tagName === "main")).replace(/No chances of winning are given,|This counts \w+, not seats, and is not a forecast of who will run the council/g, "");
      for (const barred of BARRED) expect([c.slug, barred.exec(main)?.[0] ?? null]).toEqual([c.slug, null]);
      expect([c.slug, /[\u2012-\u2015]/.exec(main)?.[0] ?? null]).toEqual([c.slug, null]);
    }
  }, 60_000);
  it("gives the lock, the polls, the plan and the fingerprint wherever it gives a forecast", () => {
    for (const slug of slugs) for (const part of [locked.sha256, "docs/preregistration-2027.md", "30 December 2026", "23 December 2026", "mixN"]) expect([slug, part, page(slug).includes(part)]).toEqual([slug, part, true]);
  });
  it("has its own canonical, and asks for indexing only with a forecast", () => {
    for (const c of list) {
      const html = page(c.slug);
      expect(html).toContain(`<link rel="canonical" href="https://ukelections.co.uk/elections/2027/${c.slug}/"`);
      expect([c.slug, /<meta name="robots" content="index/.test(html)]).toEqual([c.slug, slugs.has(c.slug)]);
    }
  });
});
