import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  MIN_CONTESTS, byCouncilType, csvCell, daysInTally, leaderRanges, loadTallyData, mainTally, getTallyPaths, pollsSince, tallyData, tallyLinkGroup,
  tallyView, tallyViews, yearTally, chartFiles, runningTotals, winningShare, winningShareCard, type Period, type TallyData,
} from "../src/lib/byElectionTally";
import { voteFigures } from "../scripts/lib/byelection-tally.mjs";
import { renderOgCard } from "../src/lib/ogRenderer";
import { tallySentence } from "../src/lib/pageSummaries";
import { NAV_GROUPS } from "../src/lib/site";
import { SITEMAP_GROUPS, getAllSitemapPaths, sitemapGroupFor } from "../src/lib/sitemapPaths";

/**
 * The by-election tally pages. Most of this runs on made-up wards, so it holds
 * whether or not the real record is complete on the day the tests run. The last
 * block reads the committed record.
 */
const real = loadTallyData();
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** `winners` holds one party for each contest, a week apart from 11 July 2024; every contest has the same four parties standing. */
function made(winners: Array<string | null>, scorecard: any = null): TallyData {
  const contests = winners.map((party, i) => {
    const date = addDays("2024-07-11", i * 7);
    return {
      ballot_paper_id: `local.made-up.ward-${i}.by.${date}`, date, council_slug: "made-up", council: "Made Up", ward_slug: `ward-${i}`, ward: `Ward ${i}`,
      tier: i % 2 ? "district_council" : "unitary_authority", nation: "England", voting_system: "FPTP", seats: 1,
      winners: party ? [{ party, label: party }] : [],
      parties_standing: ["Conservative", "Green Party", "Labour", "Other"].map((p) => ({ party: p, label: p === "Other" ? "Made Up First" : p })),
      provenance: "test", source: "https://example.org/",
    };
  });
  const periods = real.periods.map((p) => ({ ...p, complete: p.default, incomplete_because: p.default ? [] : ["not in this test"] }));
  return tallyData({ as_at: contests.at(-1)!.date, counts_from: "2024-07-05", contests }, { periods }, scorecard);
}
const main = (d: TallyData) => d.periods.find((p) => p.default)!;
const mix = [...Array(20).fill("Labour"), ...Array(15).fill("Conservative"), ...Array(5).fill("Green Party")];
const csvRows = (csv: string) => csv.trim().split("\n").map((l) => l.split(","));

describe("one count behind every part of a tally page", () => {
  const data = made(mix);
  const view = tallyView(main(data), data);

  it("says the same in the sentence, table, card, description and file", () => {
    expect(view.sentence).toBe("After 4 July 2024, 40 council by-elections filled 40 seats. Labour won 20, the Conservatives 15 and the Green Party 5.");
    expect(view.rows.map((r) => [r.party, r.seats, r.contestsStood])).toEqual([["Labour", 20, 40], ["Conservative", 15, 40], ["Green Party", 5, 40], ["Other", 0, 40]]);
    expect(view.description).toContain("40 contests, 40 seats");
    expect(view.card.headline).toBe("40 contests held, 40 seats filled");
    expect(view.card.shares!.map((s: any) => [s.party, s.valueLabel, s.subLabel])).toEqual(
      view.rows.filter((r) => r.seats).map((r) => [r.party, `${r.seats} won`, `stood in ${r.contestsStood}`]));
    const [head, ...rows] = csvRows(view.files[0].csv);
    expect(rows.map((r) => [r[0], Number(r[head.indexOf("seats_won")]), Number(r[head.indexOf("contests_stood_in")])])).toEqual(
      view.rows.map((r) => [r.name, r.seats, r.contestsStood]));
    expect(csvRows(view.files[1].csv)).toHaveLength(1 + view.contests);
  });

  it("writes names that a spreadsheet cannot run as a formula, and leaves numbers alone", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell('@a,"b"')).toBe(`"'@a,""b"""`);
    expect(csvCell(-3)).toBe("-3");
  });

  it("lists every party that stood, with or without a win", () => {
    expect(new Set(view.rows.map((r) => r.party))).toEqual(new Set(data.contests.flatMap((c) => c.parties_standing.map((p) => p.party))));
  });

  it("splits by council type without losing a seat", () => {
    const types = byCouncilType(view);
    types.rows.forEach((r, i) => expect(r.cells.reduce((n, c) => n + c.seats, 0)).toBe(view.rows[i].seats));
  });

  it("adds a polling day to the running total up to that day only", () => {
    const last = data.contests.at(-1)!.date;
    expect(daysInTally(last, last, data)!.join(" ")).toContain("Green Party 5 seats from 40 contests");
    expect(daysInTally("2024-07-11", "2024-07-11", data)!.join(" ")).toContain("Labour 1 seat from 1 contest");
    expect(daysInTally("2024-07-04", "2024-07-04", data)).toBeNull();
    expect(daysInTally(addDays(last, 7), addDays(last, 7), data)).toBeNull();
  });

  it("gives a year only when the record holds it from its first day", () => {
    expect(yearTally("2024", data)).toBeNull();
    expect(yearTally("2025", data)!.contests).toBe(data.contests.filter((c) => c.date.startsWith("2025")).length);
  });
});

describe("what the page will not do", () => {
  it("refuses a period not marked complete", () => {
    const data = made(mix);
    for (const p of data.periods.filter((x) => !x.default)) expect(() => tallyView(p, data), p.id).toThrow(/not complete/);
    expect(tallyViews(data)).toHaveLength(1);
  });

  it("refuses a period marked complete that has a contest with no winner", () => {
    const data = made([...mix, null]);
    expect(() => tallyView(main(data), data)).toThrow(/no winner/);
  });

  it("refuses a start before the record", () => {
    const data = made(mix);
    const early: Period = { ...main(data), start_date: "2024-05-02", counts_from: "2024-05-03" };
    expect(() => tallyView(early, data)).toThrow();
  });

  it("names no leader in a tie", () => {
    const data = made([...Array(18).fill("Labour"), ...Array(18).fill("Conservative"), "Green Party"]);
    const { sentence, rows } = tallyView(main(data), data);
    expect(sentence).toContain("The Conservatives and Labour are level on 18 each and the Green Party won 1.");
    expect(rows.slice(0, 2).map((r) => r.party)).toEqual(["Conservative", "Labour"]);
    expect(leaderRanges(data).ranges.some((r) => r.parties.length === 2)).toBe(true);
  });

  it("draws no order below the minimum number of contests", () => {
    const data = made(mix.slice(0, MIN_CONTESTS - 1).map((p, i) => (i < 5 ? "Conservative" : p)));
    const view = tallyView(main(data), data);
    expect(view.ranked).toBe(false);
    expect(view.rows.map((r) => r.party)).toEqual([...view.rows.map((r) => r.party)].sort());
    expect(view.sentence).toContain("too few to compare parties");
    expect(view.sentence).not.toMatch(/Labour|Conservative/);
    expect(leaderRanges(data).ranges).toEqual([]);
  });

  it("keeps independents and pooled small parties out of the sentence", () => {
    const s = tallySentence({ span: "After 4 July 2024", contests: 100, seats: 100, ranked: true, rows: [{ party: "Independent", seats: 60 }, { party: "Other", seats: 30 }, { party: "Labour", seats: 10 }] });
    expect(s).toBe("After 4 July 2024, 100 council by-elections filled 100 seats. Labour won 10.");
  });
});

describe("gains and losses", () => {
  it("add up to nothing across parties, and count only contests with a known holder", () => {
    const scorecard = {
      window: { from: "2024-07-05" },
      dates: [{ date: "2024-07-11", contests: [{ ward: "Ward 0", council: "Made Up", winner: "Labour", previous: "Conservative" }] },
        { date: "2024-07-18", contests: [{ ward: "Ward 1", council: "Made Up", winner: "Labour", previous: "Labour" }] }],
    };
    const data = made(mix, scorecard);
    const view = tallyView(main(data), data);
    expect(view.changes).toEqual({ known: 2, from: "2024-07-05" });
    expect(view.rows.reduce((n, r) => n + r.net!, 0)).toBe(0);
    expect(view.rows.find((r) => r.party === "Labour")).toMatchObject({ gained: 1, lost: 0, net: 1 });
    expect(view.rows.find((r) => r.party === "Conservative")).toMatchObject({ gained: 0, lost: 1, net: -1 });
  });

  it("are left out where the count starts before the record of holders", () => {
    const data = made(mix, { window: { from: "2025-01-01" }, dates: [] });
    const view = tallyView(main(data), data);
    expect(view.changes).toBeNull();
    expect(view.rows.every((r) => r.net === null)).toBe(true);
  });
});

describe("the committed record", () => {
  it("matches every scorecard row to one contest", () => {
    expect(real.holders.unmatched).toEqual([]);
  });

  it("has a title and a neutral heading for every period it could show", () => {
    const filled: TallyData = {
      ...real,
      // Stand-in winners, in memory only, so the wording can be read before the last results are in.
      contests: real.contests.map((c) => (c.winners.length ? c : { ...c, winners: Array(c.seats).fill(c.parties_standing[0]) })),
      periods: real.periods.map((p) => ({ ...p, complete: true })),
    };
    const views = tallyViews(filled);
    expect(views.length).toBeGreaterThanOrEqual(6);
    for (const key of ["title", "description", "h1", "path"] as const) expect(new Set(views.map((v) => v[key])).size, key).toBe(views.length);
    for (const v of views) {
      expect(v.title.length, v.title).toBeLessThanOrEqual(60);
      expect(v.description.length, v.description).toBeLessThanOrEqual(155);
      const copy = [v.title, v.description, v.h1, v.sentence, v.short, v.crumb, v.card.headline, v.card.eyebrow].join(" ");
      expect(copy).not.toMatch(/[\u2013\u2014]| - /);
      expect(copy).not.toMatch(/Starmer|Sunak|Burnham|Farage|Badenoch|Davey|Polanski/);
      if (v.changes) expect(v.rows.reduce((n, r) => n + r.net!, 0), v.id).toBe(0);
    }
    expect(views.filter((v) => v.indexed).map((v) => v.id).sort()).toEqual(["since-general-election-2024", "since-may-2025", "since-may-2026"]);
  });

  it("offers links and sitemap entries only while the main count is complete", () => {
    const live = mainTally() !== null;
    expect(getTallyPaths().length > 0).toBe(live);
    expect(tallyLinkGroup().links.length > 0).toBe(live);
    expect(SITEMAP_GROUPS.includes("tally")).toBe(live);
    // The ward history behind the full path list is not in the repository, so CI has no full list.
    if (!existsSync("data/history/dc-historic-results.json")) return;
    const listed = getAllSitemapPaths().filter((p) => p.startsWith("/by-elections/tally/"));
    expect(listed.sort()).toEqual(getTallyPaths().sort());
    for (const p of listed) expect(sitemapGroupFor(p)).toBe("tally");
    for (const v of tallyViews().filter((x) => !x.indexed)) expect(listed).not.toContain(v.path);
  });

  it("counts polls held since its last day", () => {
    const poll = (id: string, status = "polls_closed") => ({ status, contest: { ballot_paper_id: id, territory: "ENG" } });
    const list = [poll("local.adur.a.by.2027-01-07"), poll("local.adur.b.by.2027-01-07", "cancelled"), poll("local.adur.c.by.2027-01-21"), poll("local.adur.d.by.2026-12-10")];
    expect(pollsSince("2026-12-23", "2027-01-08", list)).toBe(1);
  });
});

describe("menu and page source", () => {
  it("keeps the menu at 25 entries, with the tally named under By-elections", () => {
    const items = NAV_GROUPS.flatMap((g) => g.items);
    expect(items).toHaveLength(25);
    expect(items.some((i) => i.href.startsWith("/by-elections/tally/"))).toBe(false);
    expect(items.find((i) => i.href === "/by-elections/")!.desc).toMatch(/wins by party/i);
  });

  it("uses no script and no literal colour in the tally components", () => {
    for (const file of ["TallyPage", "TallyTable", "TallyPresets", "LeaderByStart", "ChartFooter"]) {
      const s = readFileSync(path.join("src/components", `${file}.astro`), "utf8");
      expect(s, file).not.toMatch(/<script/);
      expect(s, file).not.toMatch(/#[0-9a-f]{3,8}\b(?=[;\s"])/i);
      expect(s, file).not.toMatch(/[\u2013\u2014]/);
    }
  });
});

describe("the share it takes to win", () => {
  const candidates = (...votes: number[]) => votes.map((v, i) => ({ party_name: `P${i}`, votes: v, elected: i === 0 }));
  const fptp = { seats: 1, votingSystem: "FPTP" };

  it("takes share and margin from the votes, and says why where it cannot", () => {
    expect(voteFigures(candidates(50, 30, 20), fptp)).toEqual({ votes: 100, winning_share: 50, margin: 20, reason: null });
    expect(voteFigures(candidates(50, 30), { seats: 1, votingSystem: "STV" }).reason).toContain("transferable");
    expect(voteFigures(candidates(50, 40, 30), { seats: 2, votingSystem: "FPTP" })).toMatchObject({ votes: 120, winning_share: null });
    expect(voteFigures(candidates(50), fptp).reason).toContain("One candidate");
    expect(voteFigures([{ party_name: "A", elected: true }], fptp).reason).toContain("No count");
  });

  it("gives every contest in the record a share or a reason", () => {
    for (const c of real.contests) expect(typeof c.winning_share === "number" ? !c.left_out!.shares : Boolean(c.left_out!.shares), c.ballot_paper_id).toBe(true);
  });

  // The record as it stood at the research's date, so later results do not move the check.
  const until = "2026-12-23";
  const then: TallyData = { ...real, asAt: until, contests: real.contests.filter((c) => c.date <= until) };
  const chart = winningShare(tallyView(main(then), then))!;

  it("reproduces the research's figures for the years the record covers", () => {
    expect(chart.years.map((y) => [y.label, y.contests, y.share.toFixed(1), y.margin.toFixed(1)])).toEqual([
      // The research counts all of 2024; this record starts on 5 July.
      ["2024 from 5 July", 140, "46.8", "18.0"],
      ["2025", 320, "43.7", "16.4"],
      ["2026 so far", 234, "42.7", "14.1"],
    ]);
  });

  it("accounts for every contest, counted or left out", () => {
    const left = then.contests.filter((c) => typeof c.winning_share !== "number");
    expect(chart.counted + left.length).toBe(chart.polled);
    const said = [...chart.leftOut.matchAll(/([\d,]+) contests? /g)].reduce((n, m) => n + Number(m[1].replace(",", "")), 0);
    expect(said).toBe(left.length);
  });

  it("names no party in its summary or card", () => {
    const view = tallyView(main(then), then);
    const card = winningShareCard(chart, view);
    const words = [chart.summary, card.headline, card.subline, ...card.points!.map((p) => p.label)].join(" ");
    for (const row of view.rows) expect(words).not.toContain(row.party);
    expect(words).not.toMatch(/Reform|Labour|Conservative|Liberal|Green|Plaid|SNP/);
  });
});

describe("the running total", () => {
  const view = mainTally()!;
  const chart = runningTotals(view)!;

  it("draws every party with a seat, in the table's order, and ends on its figure", () => {
    const won = view.rows.filter((r) => r.seats > 0);
    expect(chart.series.map((s) => [s.party, s.total])).toEqual(won.map((r) => [r.party, r.seats]));
    for (const s of chart.series) {
      expect(s.steps.at(-1)!.total, s.party).toBe(s.total);
      expect(s.total, s.party).toBeLessThanOrEqual(chart.top);
    }
  });

  it("marks the May election days inside the period", () => {
    expect(chart.elections).toEqual(["2025-05-01", "2026-05-07"]);
  });

  it("names no party as ahead when the top two are level", () => {
    const data = made([...Array(20).fill("Labour"), ...Array(20).fill("Conservative")]);
    const { summary } = runningTotals(tallyView(main(data), data), data)!;
    expect(summary).toContain("end level: the Conservatives and Labour, on 20 seats each");
    expect(summary).not.toContain("followed by");
  });

  it("names no party below the minimum number of contests", () => {
    const data = made(["Labour", "Labour", "Conservative"]);
    expect(runningTotals(tallyView(main(data), data), data)!.summary).not.toMatch(/Labour|Conservative/);
  });

  it("is drawn, with the share chart, for no period that starts before the record", () => {
    const early = { ...view, period: { ...view.period, start_date: "2024-05-02" } };
    expect(() => runningTotals(early)).toThrow("before the record");
    expect(() => winningShare(early)).toThrow("before the record");
  });

  it("gives its files to the main page only", () => {
    expect(chartFiles(view)).toHaveLength(2);
    for (const other of tallyViews().filter((v) => !v.main)) expect(chartFiles(other)).toEqual([]);
  });
});

describe("share card", () => {
  it("draws at 1200 by 630 under 300 kB", async () => {
    const data = made(mix);
    const png = await renderOgCard(tallyView(main(data), data).card as any);
    const meta = await sharp(png).metadata();
    expect([meta.width, meta.height]).toEqual([1200, 630]);
    expect(png.length).toBeLessThan(300_000);
  }, 60_000);
});
