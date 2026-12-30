import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  MIN_CONTESTS, OWN_ROW_CONTESTS, byCouncilType, daysInTally, leaderRanges, loadTallyData, mainTally, nameSmallerParties, getTallyPaths, pollsSince, tallyData, tallyLinkGroup,
  tallyView, tallyViews, yearTally, runningTotals, winningShare,
  LIST_LATEST, LIST_WHOLE, MIN_SHARE_CONTESTS, contestsInYear, listedContests, seatFlows, seatOutcome, votesCast, winningShareCard, type Period, type TallyData,
} from "../src/lib/byElectionTally";
import { seatChanges, voteFigures } from "../scripts/lib/byelection-tally.mjs";
import { PARTIES } from "../scripts/lib/local-byelection-model.mjs";
import { renderOgCard } from "../src/lib/ogRenderer";
import { archiveYears } from "../src/lib/byElections";
import { tallySentence } from "../src/lib/pageSummaries";
import { NAV_GROUPS } from "../src/lib/site";
import { SITEMAP_GROUPS, getAllSitemapPaths, sitemapGroupFor } from "../src/lib/sitemapPaths";
import { getTallyPartyPaths } from "../src/lib/tallyParties";

/**
 * The by-election tally pages. Most of this runs on made-up wards, so it holds
 * whether or not the real record is complete on the day the tests run. The last
 * block reads the committed record.
 */
const real = loadTallyData();
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** `winners` holds one party for each contest, a week apart from 11 July 2024; every contest has the same four parties standing. */
function made(winners: Array<string | null>, { holdersFrom = null, defending = {} }: { holdersFrom?: string | null; defending?: Record<number, string> } = {}): TallyData {
  const contests = winners.map((party, i) => {
    const date = addDays("2024-07-11", i * 7);
    return {
      ballot_paper_id: `local.made-up.ward-${i}.by.${date}`, date, council_slug: "made-up", council: "Made Up", ward_slug: `ward-${i}`, ward: `Ward ${i}`,
      tier: i % 2 ? "district_council" : "unitary_authority", nation: "England", voting_system: "FPTP", seats: 1,
      winners: party ? [{ party, label: party }] : [],
      parties_standing: ["Conservative", "Green Party", "Labour", "Other"].map((p) => ({ party: p, label: p === "Other" ? `Residents of Ward ${i}` : p })),
      provenance: "test", source: "https://example.org/",
      defending: defending[i] ? { seats: [{ party: defending[i], label: defending[i] }], provenance: "test", sources: ["https://example.org/"] } : null,
    };
  });
  const periods = real.periods.map((p) => ({ ...p, complete: p.default, incomplete_because: p.default ? [] : ["not in this test"] }));
  return tallyData({ as_at: contests.at(-1)!.date, counts_from: "2024-07-05", holders_from: holdersFrom, contests }, { periods });
}
const main = (d: TallyData) => d.periods.find((p) => p.default)!;
const mix = [...Array(20).fill("Labour"), ...Array(15).fill("Conservative"), ...Array(5).fill("Green Party")];

describe("one count behind every part of a tally page", () => {
  const data = made(mix);
  const view = tallyView(main(data), data);

  it("says the same in the sentence, table, card and description", () => {
    expect(view.sentence).toBe("After 4 July 2024, 40 council by-elections filled 40 seats. Labour won 20, the Conservatives 15 and the Green Party 5.");
    expect(view.rows.map((r) => [r.party, r.seats, r.contestsStood])).toEqual([["Labour", 20, 40], ["Conservative", 15, 40], ["Green Party", 5, 40], ["Other", 0, 40]]);
    expect(view.description).toContain("40 contests, 40 seats");
    expect(view.card.headline).toBe("Council seats won since the 2024 general election");
    expect(view.card.subline).toContain("40 council by-elections, 5 July 2024 to ");
    // Every row of the count, in the table's names, with independents and pooled groups last.
    expect(view.card.league!.map((r: any) => [r.name, r.won, r.net])).toEqual([["Labour", 20, null], ["Conservatives", 15, null], ["Green Party", 5, null], ["Other parties", 0, null]]);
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
    const early: Period = { ...main(data), start_date: "2015-05-07", counts_from: "2015-05-08" };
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
    const data = made(mix, { holdersFrom: "2024-07-05", defending: { 0: "Conservative", 1: "Labour" } });
    const view = tallyView(main(data), data);
    expect(view.changes).toEqual({ known: 2, from: "2024-07-05" });
    expect(view.rows.reduce((n, r) => n + r.net!, 0)).toBe(0);
    expect(view.rows.find((r) => r.party === "Labour")).toMatchObject({ gained: 1, lost: 0, net: 1 });
    expect(view.rows.find((r) => r.party === "Conservative")).toMatchObject({ gained: 0, lost: 1, net: -1 });
  });

  it("are left out where the count starts before the record of holders", () => {
    const data = made(mix, { holdersFrom: "2025-01-01" });
    const view = tallyView(main(data), data);
    expect(view.changes).toBeNull();
    expect(view.rows.every((r) => r.net === null)).toBe(true);
  });
});

describe("the committed record", () => {
  it("gives every contest left out of the votes exactly one reason, on every page", () => {
    for (const view of tallyViews()) {
      const votes = votesCast(view)!;
      expect(votes.leftOut, view.period.id).not.toMatch(/-\d/);
      const said = [...votes.leftOut.matchAll(/([\d,]+) contests?/g)].map((m) => Number(m[1].replace(",", "")));
      expect(said.reduce((a, b) => a + b, 0), view.period.id).toBe(view.contests - votes.counted);
    }
  });

  it("gives every party with enough contests its own row, and pools only the rest", () => {
    const stood = new Map<string, number>();
    for (const c of real.contests) for (const l of new Set(c.parties_standing.filter((p) => p.party === "Other").map((p) => p.label))) stood.set(l, (stood.get(l) || 0) + 1);
    expect(Math.max(...stood.values())).toBeLessThan(OWN_ROW_CONTESTS);
    // Named for how often they stood in the whole record, on every page alike.
    const named = [...new Set(real.contests.flatMap((c) => c.parties_standing.map((p) => p.party)))].filter((p) => !PARTIES.includes(p)).sort();
    expect(named).toEqual(["Scottish Family Party", "Trade Unionist and Socialist Coalition", "UK Independence Party (UKIP)", "Women's Equality Party", "Workers Party of Britain", "Yorkshire Party"]);
    const sample = (n: number) => nameSmallerParties(Array.from({ length: n }, () => ({ ...real.contests[0], winners: [], parties_standing: [{ party: "Other", label: "Small Party" }] })));
    expect(sample(OWN_ROW_CONTESTS)[0].parties_standing[0].party).toBe("Small Party");
    expect(sample(OWN_ROW_CONTESTS - 1)[0].parties_standing[0].party).toBe("Other");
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
      const copy = [v.title, v.description, v.h1, v.sentence, v.short, v.crumb, v.card.headline, v.card.subline].join(" ");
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
    expect(listed.sort()).toEqual([...getTallyPaths(), ...getTallyPartyPaths()].sort());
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

  it("uses no literal colour in the tally components, and script only in the chart over time", () => {
    for (const file of ["TallyPage", "TallyTable", "TallyPresets", "LeaderByStart", "ChartFooter", "SeatFlows", "VotesTable", "TallyContests", "TallyLeague", "ExpectedMethod", "TallyOverTime"]) {
      const s = readFileSync(path.join("src/components", `${file}.astro`), "utf8");
      if (file !== "TallyOverTime") expect(s, file).not.toMatch(/<script/);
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
    const left = tallyView(main(then), then).list.filter((c) => typeof c.winning_share !== "number");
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
    const early = { ...view, period: { ...view.period, start_date: "2015-05-07" } };
    expect(() => runningTotals(early)).toThrow("before the record");
    expect(() => winningShare(early)).toThrow("before the record");
  });
});

// The record at the research's date, so later results do not move the checks.
const thenAt = "2026-12-23";
const atResearch: TallyData = { ...real, asAt: thenAt, contests: real.contests.filter((c) => c.date <= thenAt) };
const viewsThen = tallyViews(atResearch);

describe("seats changing hands", () => {
  it("reconciles for every party on every page: net is won less defended, and gained less lost", () => {
    const { holdersFrom } = loadTallyData();
    for (const view of tallyViews()) {
      const f = seatFlows(view)!;
      // A period that ended before the record of holders began has no such table, and never a nought.
      if (!view.list.some((c) => c.defending)) { expect(view.to <= holdersFrom!, view.id).toBe(true); expect(f, view.id).toBeNull(); continue; }
      if (view.from < holdersFrom!) { expect(f.before, view.id).toBeGreaterThan(0); expect(f.coverage, view.id).toContain("are not counted here"); }
      for (const r of f.rows) {
        expect(r.net, `${view.id} ${r.party}`).toBe(r.won - r.defended);
        expect(r.net, `${view.id} ${r.party}`).toBe(r.gained - r.lost);
        expect(r.held + r.lost).toBe(r.defended);
        expect(r.held + r.gained).toBe(r.won);
        const sum = (key: "from" | "to") => f.flows.filter((x) => x[key] === r.party).reduce((n, x) => n + x.seats, 0);
        // A contest nobody can pair is outside the grid, so its seats are added back here.
        const loose = seatChanges(view.list.filter((c) => seatChanges([c]).unpaired)).parties.find((x) => x.party === r.party);
        expect([sum("from") + (loose?.lost ?? 0), sum("to") + (loose?.gained ?? 0)], `${view.id} ${r.party}`).toEqual([r.lost, r.gained]);
      }
      const total = (key: "defended" | "won" | "gained" | "lost" | "net") => f.rows.reduce((n, r) => n + r[key], 0);
      expect([total("defended"), total("won"), total("net")]).toEqual([f.seats, f.seats, 0]);
      expect(f.held + f.changed).toBe(f.seats);
      expect(f.flows.reduce((n, x) => n + x.seats, 0) + f.unpaired).toBe(f.changed);
      // Every contest is counted, before the record of holders, or named as open.
      expect(f.contests + f.before + f.open.length).toBe(view.contests);
      expect(f.coverage).toContain(`${f.contests} of the ${view.contests.toLocaleString("en-GB")} contests`);
    }
  });

  it("counts seats won only in contests whose holder is known, against the raw record", () => {
    const f = seatFlows(viewsThen.find((v) => v.main)!, atResearch)!;
    const known = atResearch.contests.filter((c) => c.defending);
    for (const r of f.rows) {
      expect(r.won).toBe(known.flatMap((c) => c.winners).filter((w) => w.party === r.party).length);
      expect(r.defended).toBe(known.flatMap((c) => c.defending!.seats).filter((w) => w.party === r.party).length);
    }
  });

  it("counts the flows as the rows give them, and names what is left open", () => {
    // Recounted here from the rows, so the figures move with the record and not with this file.
    const view = viewsThen.find((v) => v.main)!;
    const f = seatFlows(view, atResearch)!;
    const known = view.list.filter((c) => c.defending);
    const pairs = new Map<string, number>();
    let held = 0;
    for (const c of known) {
      const gone = c.defending!.seats.map((s) => s.party as string);
      for (const w of c.winners) {
        const same = gone.indexOf(w.party);
        if (same >= 0) { gone.splice(same, 1); held++; }
        else if (c.seats === 1) pairs.set(`${gone[0]}>${w.party}`, (pairs.get(`${gone[0]}>${w.party}`) ?? 0) + 1);
      }
    }
    const seats = known.reduce((n, c) => n + c.seats, 0);
    expect([f.contests, f.seats, f.held, f.changed, f.of]).toEqual([known.length, seats, held, seats - held, view.list.length]);
    // Every seat that changed hands is in the grid or counted as one nobody can pair.
    expect(f.flows.reduce((n, x) => n + x.seats, 0) + f.unpaired).toBe(f.changed);
    expect(known.length).toBeGreaterThan(165);
    for (const x of f.flows.slice(0, 5)) expect(x.seats, `${x.from} to ${x.to}`).toBeGreaterThanOrEqual(pairs.get(`${x.from}>${x.to}`) ?? 0);
    expect(f.open.map((c) => c.ballot_paper_id).sort()).toEqual(view.list.filter((c) => c.date >= atResearch.holdersFrom! && !c.defending).map((c) => c.ballot_paper_id).sort());
  });

  it("agrees with the table's net change where the table has one", () => {
    for (const view of tallyViews().filter((v) => v.changes)) {
      const rows = new Map(seatFlows(view)!.rows.map((r) => [r.party, r]));
      expect(view.changes!.known).toBe(seatFlows(view)!.contests);
      for (const r of view.rows) expect([r.gained, r.lost, r.net], `${view.id} ${r.party}`).toEqual([rows.get(r.party)?.gained ?? 0, rows.get(r.party)?.lost ?? 0, rows.get(r.party)?.net ?? 0]);
    }
  });

  it("names level flows together, and none below the minimum number of contests", () => {
    const parties = [...Array(20).fill("Labour"), ...Array(20).fill("Conservative")];
    const defending = Object.fromEntries(parties.map((p, i) => [i, p === "Labour" ? "Conservative" : "Labour"]));
    const data = made(parties, { holdersFrom: "2024-07-05", defending });
    expect(seatFlows(tallyView(main(data), data), data)!.summary).toContain("was from the Conservatives to Labour and from Labour to the Conservatives: 20 seats each.");
    const few = made(parties.slice(0, 5), { holdersFrom: "2024-07-05", defending: { 0: "Conservative" } });
    expect(seatFlows(tallyView(main(few), few), few)!.summary).not.toMatch(/Labour|Conservative/);
    const none = made(parties, { holdersFrom: "2024-07-05" });
    expect(seatFlows(tallyView(main(none), none), none)).toBeNull();
  });

  it("does not pair parties when two lose and two gain in one contest", () => {
    const p = (party: string) => ({ party, label: party });
    const c = { seats: 2, defending: { seats: [p("Labour"), p("Conservative")] }, winners: [p("Reform UK"), p("Green Party")] };
    expect(seatChanges([c])).toMatchObject({ changed: 2, unpaired: 2, flows: [] });
    expect(seatChanges([{ ...c, winners: [p("Reform UK"), p("Labour")] }])).toMatchObject({ changed: 1, held: 1, unpaired: 0, flows: [{ from: "Conservative", to: "Reform UK", seats: 1 }] });
  });

  it("says what happened to a seat only where the holder is known", () => {
    for (const c of real.contests) {
      const { held, changed } = seatChanges([c]);
      expect(Boolean(seatOutcome(c)), c.ballot_paper_id).toBe(Boolean(c.defending) && !(held && changed));
    }
    const of = (id: string) => seatOutcome(real.contests.find((c) => c.ballot_paper_id === id)!);
    const three = Array(3).fill({ party: "Reform UK", label: "Reform UK" });
    expect(seatOutcome({ ...real.contests[0], seats: 3, winners: three, defending: { seats: three, provenance: "council_record", sources: [] } })).toBe("all 3 held");
    expect(of("local.staffordshire.brewood.by.2026-12-17")).toBe("gained from an independent");
    expect(of("local.edinburgh.colintonfairmilehead.by.2025-01-23")).toBe("gained from the SNP and the Liberal Democrats");
  });
});

describe("votes cast", () => {
  const table = votesCast(viewsThen.find((v) => v.main)!)!;
  // The research read Democracy Club's raw file. Our record follows the declaration in three wards where that was higher.
  const RAW: Record<string, [string, number]> = {
    "local.nuneaton-and-bedworth.camp-hill.by.2026-06-25": ["Reform UK", 2],
    "local.wychavon.hartlebury.by.2026-10-22": ["Reform UK", 10],
    "local.halton.beechwood-heath.by.2026-10-29": ["Independent", 71],
  };
  const asRead = votesCast({ ...viewsThen.find((v) => v.main)!, list: viewsThen.find((v) => v.main)!.list.map((c) => {
    const [party, extra] = RAW[c.ballot_paper_id] ?? [];
    return party ? { ...c, votes: c.votes! + extra!, parties_standing: c.parties_standing.map((p) => (p.party === party ? { ...p, votes: p.votes! + extra! } : p)) } : c;
  }) })!;
  const row = (party: string) => table.rows.find((r) => r.party === party)!;

  it("reproduces the research's votes, contests and average shares", () => {
    const raw = (party: string) => asRead.rows.find((r) => r.party === party)!;
    expect([asRead.counted, asRead.votes, table.votes]).toEqual([694, 1_228_615, 1_228_615 - 83]);
    expect(["Conservative", "Green Party", "Labour", "Liberal Democrats", "Plaid Cymru", "Reform UK", "Restore Britain", "Independent"]
      .map((p) => [p, raw(p).votes, raw(p).counted, raw(p).share!.toFixed(1)])).toEqual([
      ["Conservative", 255546, 680, "21.3"], ["Green Party", 145140, 555, "13.4"], ["Labour", 224081, 628, "19.9"], ["Liberal Democrats", 233011, 592, "21.4"],
      ["Plaid Cymru", 18118, 55, "31.1"], ["Reform UK", 269822, 585, "26.4"], ["Restore Britain", 5500, 40, "7.1"], ["Independent", 61125, 245, "16.1"]]);
  });

  it("adds up to the votes cast on every page, with every party of the seats table", () => {
    for (const view of tallyViews()) {
      const t = votesCast(view)!;
      expect(t.rows.reduce((n, r) => n + (r.votes ?? 0), 0), view.id).toBe(t.votes);
      expect(t.rows.map((r) => r.party).sort()).toEqual(view.rows.map((r) => r.party).sort());
      for (const r of t.rows) {
        expect(r.counted).toBeLessThanOrEqual(r.stood);
        expect(r.share === null, `${view.id} ${r.party}`).toBe(r.counted < MIN_SHARE_CONTESTS);
      }
      const votes = t.rows.map((r) => r.votes ?? -1);
      expect(votes).toEqual([...votes].sort((a, b) => b - a));
    }
  });

  it("shows a party with no count as not held, never as nought", () => {
    expect(row("SNP")).toMatchObject({ votes: null, counted: 0, stood: 65, share: null });
    for (const c of real.contests.filter((x) => x.voting_system === "STV")) expect(c.parties_standing.every((p) => p.votes === null), c.ballot_paper_id).toBe(true);
  });
});

describe("the shorter list of contests", () => {
  it("lists a long count's latest contests by whole polling days, and links the year of every other", () => {
    for (const view of tallyViews()) {
      const { shown, years } = listedContests(view);
      if (view.contests <= LIST_WHOLE) { expect(shown).toHaveLength(view.contests); continue; }
      expect(shown.length).toBeGreaterThanOrEqual(LIST_LATEST);
      const last = shown.at(-1)!.date;
      expect(shown).toHaveLength(view.list.filter((c) => c.date >= last).length);
      expect(years.reduce((n, y) => n + y.contests, 0)).toBe(view.contests);
    }
  });

  it("loses no contest: every one is on the page of its year", () => {
    const years = [...new Set(real.contests.map((c) => c.date.slice(0, 4)))];
    expect(years.flatMap((y) => contestsInYear(y)).map((c) => c.ballot_paper_id).sort()).toEqual(real.contests.map((c) => c.ballot_paper_id).sort());
    expect(archiveYears("2027-01-01")).toEqual(expect.arrayContaining(years));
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
