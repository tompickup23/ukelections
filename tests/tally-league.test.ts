import { JSDOM } from "jsdom";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { seatChanges } from "../scripts/lib/byelection-tally.mjs";
import { laneOf } from "../scripts/lib/expected-seats.mjs";
import { loadTallyData, loadTallyViews } from "../src/lib/byElectionTally";
import { chancesById, MIN_COVERAGE } from "../src/lib/expectedSeats";
import { cardFile, cardSvg } from "../src/lib/tallyCard";
import {
  decodeChances, encodeChances, inOrder, ADJUSTED, leagueBasis, leagueContests, leagueNote, leagueOf, leagueSpan, leagueTitle, pollsFrom, renderLeague, renderPanel, type League,
} from "../src/lib/tallyLeague";
import { MEASURES, countDays, dayNumber, isoOf, readHash, settle, writeHash, type State } from "../src/lib/tallyOverTime";
import { initTallyOverTime } from "../src/lib/tallyOverTimeClient";
import { loadTallySeries, pollsPagePath } from "../src/lib/tallyOverTimeData";

/** The league table against the record it is packed from, on the committed data. */
const data = loadTallyData();
const views = loadTallyViews();
const series = loadTallySeries()!;
const days = countDays(series);
const contests = leagueContests(series);
const league = (start: string, end = series.last) => leagueOf(series, days, contests, start, end);
const viewOf = (id: string) => views.find((v) => v.id === id)!;
const shown = views.filter((v) => v.period.start_date >= series.first).map((v) => ({ v, l: league(v.period.start_date, v.period.end_date && v.period.end_date < series.last ? v.period.end_date : series.last) }));
const withPolls = shown.filter((x) => x.l.polls);
const add = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
/** A start from which the polls view can be drawn: not a date written here, so it moves with the record. */
const usable = () => pollsFrom(series, contests, series.last)!;

describe("the packed chances", () => {
  it("come back as they went in", () => {
    const given = [null, { chances: [[0, 0.7989], [2, 0.2011]] as Array<[number, number]>, won: [2], held: [] }, null, null, { chances: [[1, 1]] as Array<[number, number]>, won: [1, 1], held: [1, 0] }];
    expect([...decodeChances(encodeChances(given))]).toEqual([[1, given[1]], [4, given[4]]]);
    expect(decodeChances("").size).toBe(0);
  });

  it("belong to the right contest, with the lanes of its winners and holders", () => {
    const lanes = series.league!.polls!.lanes.map((l) => l.key);
    const list = data.contests.filter((c) => c.date > series.first && c.date <= series.last).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    expect(contests).toHaveLength(list.length);
    let held = 0;
    list.forEach((c, i) => {
      const q = chancesById().get(c.ballot_paper_id);
      const got = contests[i].chances;
      expect(Boolean(got), c.ballot_paper_id).toBe(Boolean(q));
      if (!got) return;
      expect(got.chances.map(([lane]) => lanes[lane]), c.ballot_paper_id).toEqual(Object.keys(q!.chances));
      // The last is what the others leave, so it can differ by the rounding of the file.
      for (const [lane, x] of got.chances) expect(Math.abs(x - q!.chances[lanes[lane]]), c.ballot_paper_id).toBeLessThan(0.0006);
      expect(got.won.map((x) => lanes[x])).toEqual(c.winners.map(laneOf));
      expect(got.held.map((x) => lanes[x])).toEqual((c.defending?.seats ?? []).map(laneOf));
      held += Number(Boolean(c.defending));
    });
    expect(held).toBeGreaterThan(100);
  });
});

describe("gained and lost", () => {
  it("is the page's own count for every starting point", () => {
    expect(shown.length).toBeGreaterThan(15);
    for (const { v, l } of shown) {
      expect([l.contests, l.seats], v.id).toEqual([v.contests, v.seats]);
      expect(l.changes, v.id).toBe(v.changes !== null);
      if (v.changes) expect(l.known, v.id).toBe(v.changes.known);
      for (const r of l.rows) {
        const own = v.rows.find((x) => x.party === r.key)!;
        expect([r.won, r.stood, r.gained, r.lost, r.net], `${v.id} ${r.key}`).toEqual([own.seats, own.contestsStood, own.gained, own.lost, own.net]);
      }
      // Every party that stood is in the table or named under it, and none that won or lost is only named.
      expect(l.rows.length + l.rest.length, v.id).toBe(v.rows.length);
      expect(add(l.rows.map((r) => r.won)), v.id).toBe(v.seats);
      if (l.changes) expect(add(l.rows.map((r) => r.net!)), v.id).toBe(0);
    }
  });

  it("gives no gains or losses before the record of holders, and says why", () => {
    const early = league(isoOf(dayNumber(series.league!.holdersFrom!) - 2));
    expect(early.changes).toBe(false);
    expect(early.rows.every((r) => r.net === null)).toBe(true);
    expect(leagueBasis(series, early, "net")).toContain("Our record of who held each seat before begins on");
    expect(leagueTitle(series, early, "net")).toMatch(/^Council seats won /);
    // Nor does it say a party lost none.
    expect(early.rest.length).toBeGreaterThan(0);
    expect(leagueBasis(series, early, "net")).toContain("Also stood, without winning a seat:");
    expect(league(isoOf(dayNumber(series.league!.holdersFrom!) - 1)).changes).toBe(true);
  });

  it("does not blame the start of the record for a later contest whose holder is not known", () => {
    const l = { ...league(series.league!.holdersFrom!), changes: false, known: 0 };
    expect(leagueBasis(series, l, "net")).toContain("We do not know who held these seats before");
    expect(leagueBasis(series, l, "net")).not.toContain("begins on");
  });

  it("states the order it is in, and none where it draws none", () => {
    const drawn = { live: false };
    expect(renderPanel(series, league(usable()), "net", contests, drawn)).toContain("listed by net, then seats won, with independents and other parties last");
    expect(renderPanel(series, league(usable()), "polls", contests, drawn)).toContain("listed by result, with");
    expect(renderPanel(series, league(series.first), "net", contests, drawn)).toContain("listed by seats won, with");
    expect(renderPanel(series, { ...league(usable()), ranked: false }, "net", contests, drawn)).not.toContain("Parties are listed by");
  });

  it("puts parties by net, then seats won, then name, with independents and pooled groups after them", () => {
    const r = (key: string, net: number, won: number) => ({ key, net, won });
    const rows = [r("Other", 9, 9), r("B", 1, 2), r("A", 1, 2), r("C", 1, 5), r("Independent", 20, 20), r("D", 3, 0)];
    expect(inOrder(rows, true).map((x) => x.key)).toEqual(["D", "C", "A", "B", "Independent", "Other"]);
    expect(inOrder(rows, false).map((x) => x.key)).toEqual(["A", "B", "C", "D", "Independent", "Other"]);
  });

  it("draws no order below the minimum number of contests, and says so on the page and the picture", () => {
    const last = [...days].reverse();
    let start = last[0].date;
    for (const d of last) { if (league(isoOf(dayNumber(d.date) - 1)).basis >= series.minContests) break; start = d.date; }
    const few = league(isoOf(dayNumber(start) - 1));
    expect(few.ranked).toBe(false);
    const parties = few.rows.filter((r) => !["Independent", "Other"].includes(r.key)).map((r) => r.key);
    expect(parties).toEqual([...parties].sort());
    expect(leagueNote(series, few)).toContain("alphabetical order");
    expect(cardSvg(series, few, "net")).toContain("alphabetical order");
    expect(few.polls).toBeNull();
  });

  it("has nothing to draw for dates with no contest", () => {
    const gap = days.findIndex((d, i) => i > 0 && dayNumber(d.date) - dayNumber(days[i - 1].date) > 3);
    const none = league(days[gap - 1].date, isoOf(dayNumber(days[gap].date) - 1));
    expect(none.contests).toBe(0);
    expect(renderPanel(series, none, "net", contests, { live: true })).toBe('<p class="tl-note">No council by-election is on our record in these dates.</p>');
  });
});

describe("against the polls", () => {
  it("is drawn only where enough contests are covered, and names the page that has the longest", () => {
    expect(withPolls.length).toBeGreaterThan(0);
    for (const { v, l } of shown) {
      expect(Boolean(l.polls), v.id).toBe(l.used >= series.minContests && l.covered / l.contests >= MIN_COVERAGE);
      if (!l.polls) expect(renderPanel(series, l, "polls", contests, { live: false }), v.id).toMatch(/Only \d+% of these|needs at least/);
    }
    expect(withPolls.map((x) => x.v.path)).toContain(pollsPagePath());
  });

  it("adds up: seats won, held and expected are the same seats, and every printed figure follows from another", () => {
    for (const { v, l } of withPolls) {
      const list = v.list.filter((c) => c.defending && chancesById().has(c.ballot_paper_id));
      const seats = add(list.map((c) => c.seats));
      const rows = l.polls!;
      expect(l.used, v.id).toBe(list.length);
      expect(add(rows.map((r) => r.won)), v.id).toBe(seats);
      expect(add(rows.map((r) => r.held)), v.id).toBe(seats);
      expect(Math.abs(add(rows.map((r) => r.expected)) - seats), v.id).toBeLessThan(0.5);
      for (const r of rows) {
        expect(r.net, r.key).toBe(r.won - r.held);
        expect(r.polls, r.key).toBeCloseTo(r.expected - r.held, 6);
        expect(r.low, r.key).toBeLessThanOrEqual(r.polls + 1);
        expect(r.high, r.key).toBeGreaterThanOrEqual(r.polls - 1);
      }
      // A party with a row of its own has the net change the record gives it on the same contests.
      const known = new Map<string, number>(seatChanges(list).parties.map((r: any) => [r.party, r.net]));
      for (const r of rows.filter((x) => !["Independent", "Other"].includes(x.key))) expect(r.net, `${v.id} ${r.key}`).toBe(known.get(r.key) ?? 0);
    }
  });

  it("says how many of the contests held it covers, which parties are pooled and that favourites were adjusted, on the page and the picture", () => {
    for (const { v, l } of withPolls) {
      const of = l.used < l.contests ? `${l.used} of ${l.contests} council by-elections, ` : `${l.contests} council by-elections, `;
      expect(leagueSpan(l, "polls").startsWith(of), v.id).toBe(true);
      expect(renderPanel(series, l, "polls", contests, { live: false }), v.id).toContain(ADJUSTED);
      expect(renderPanel(series, l, "polls", contests, { live: false }), v.id).toContain("won and expected, is counted with other parties");
      const svg = new JSDOM(cardSvg(series, l, "polls"), { contentType: "image/svg+xml" }).window.document.documentElement.textContent;
      expect(svg, v.id).toContain(ADJUSTED);
      expect(svg, v.id).toContain(of);
    }
  });

  it("offers the earliest start that works, and none earlier does", () => {
    const from = usable();
    expect(league(from).polls).not.toBeNull();
    for (const d of days.filter((x) => x.date <= from)) expect(league(isoOf(dayNumber(d.date) - 1)).polls, d.date).toBeNull();
    const whole = views.find((v) => v.main)!.period.start_date;
    if (whole < from) expect(renderPanel(series, league(whole), "polls", contests, { live: true })).toContain(`data-from="${from}"`);
  });

  it("passes no verdict on a party", () => {
    const files = ["src/lib/tallyLeague.ts", "src/lib/tallyCard.ts", "src/components/TallyLeague.astro", "src/components/ExpectedMethod.astro", "src/components/TallyPage.astro"];
    for (const f of files) expect(readFileSync(f, "utf8"), f).not.toMatch(/unusually|could be luck|beating the polls/i);
  });
});

describe("the title and the picture", () => {
  const cases: Array<[string, League]> = [...shown.map((x): [string, League] => [x.v.id, x.l]), ["chosen", league(usable(), isoOf(dayNumber(series.last) - 1))]];

  it("take their words from the dates and never name a party", () => {
    for (const [id, l] of cases) {
      for (const view of ["net", "polls"] as const) {
        const title = leagueTitle(series, l, view);
        for (const p of series.parties.filter((x) => !x.group)) expect(title, id).not.toContain(p.key);
        expect(title, id).not.toMatch(/[\u2013\u2014]| - /);
      }
    }
    expect(leagueTitle(series, league(viewOf("since-may-2026").period.start_date), "net")).toBe("Council seats gained and lost since the May 2026 elections");
    expect(leagueTitle(series, league("2026-05-31", "2026-06-30"), "polls")).toBe("Council seats against the polls, 1 June 2026 to 30 June 2026");
  });

  it("carries the dates, the site, a source and every row, with no text under 30 pixels", () => {
    for (const [id, l] of cases) {
      for (const view of l.polls ? ["net", "polls"] as const : ["net"] as const) {
        const svg = cardSvg(series, l, view);
        const dom = new JSDOM(svg, { contentType: "image/svg+xml" }).window.document;
        const texts = [...dom.querySelectorAll("text")];
        const words = texts.map((t) => t.textContent).join("\n");
        expect(words, id).toContain("ukelections.co.uk");
        expect(words, id).toContain("Democracy Club");
        expect(words, id).toMatch(/council by-elections?, \d+ \w+ \d{4} to \d+ \w+ \d{4}/);
        if (l.start < series.league!.archiveTo && view === "net") expect(words, id).toContain("Local Elections Archive Project");
        // A line at the foot has 968 pixels, about 13.5 for each character.
        for (const t of texts.filter((x) => x.getAttribute("x") === "56" && x.getAttribute("font-size") === "30")) expect(t.textContent!.length, `${id} ${t.textContent}`).toBeLessThanOrEqual(71);
        for (const t of texts) expect(Number(t.getAttribute("font-size")), `${id} ${t.textContent}`).toBeGreaterThanOrEqual(30);
        expect(texts.filter((t) => t.getAttribute("x") === "84").length, id).toBe((view === "polls" ? l.polls! : l.rows).length);
      }
    }
  });

  it("names its file for the view and the days counted", () => {
    const l = league(usable());
    const first = isoOf(dayNumber(usable()) + 1);
    expect(cardFile(l, "net")).toBe(`uk-elections-seats-gained-and-lost-${first}-to-${series.last}.png`);
    expect(cardFile(l, "polls")).toBe(`uk-elections-against-the-polls-${first}-to-${series.last}.png`);
  });
});

describe("the shared address", () => {
  const home: State = { start: viewOf("since-may-2026").period.start_date, end: series.last, measure: "seats", hidden: [] };
  it("keeps the table's view, and reads addresses made before there was one", () => {
    const state = settle(series, { ...home, table: "polls" });
    expect(writeHash(state)).toMatch(/&table=polls$/);
    expect(readHash(series, `#${writeHash(state)}`, home)).toEqual(state);
    expect(readHash(series, `#from=${home.start}&to=${home.end}&show=net`, home)!.table).toBeUndefined();
    expect(readHash(series, `#from=${home.start}&to=${home.end}&table=x`, home)!.table).toBeUndefined();
  });
});

describe("the controls", () => {
  let dom: JSDOM | null = null;
  afterEach(() => { dom?.window.close(); vi.unstubAllGlobals(); });

  /** The parts of TallyOverTime.astro and TallyLeague.astro that the script needs. */
  function mount(start: string, hash = "") {
    const l = league(start);
    const part = (name: string, tag = "div") => `<${tag} data-tot="${name}"></${tag}>`;
    const input = (name: string, type: string) => `<input data-tot="${name}" type="${type}">`;
    dom = new JSDOM(`<figure class="tot" data-start="${start}" data-end="${series.last}" data-home="/by-elections/tally/">
      <section data-tot="league"><h2 data-tot="league-title"></h2><p data-tot="league-span"></p>
        <button data-view="net"></button><button data-view="polls"></button>
        <div data-panel="net">${renderPanel(series, l, "net", contests, { live: false })}</div><div data-panel="polls"></div></section>
      ${MEASURES.map((m) => `<input type="radio" name="tot-measure" value="${m.id}">`).join("")}
      ${["plot", "track", "table"].map((n) => part(n)).join("")}${["summary", "title", "moved"].map((n) => part(n, "p")).join("")}${["caption", "copied"].map((n) => part(n, "span")).join("")}
      ${input("start-range", "range")}${input("end-range", "range")}${input("start-date", "date")}${input("end-date", "date")}${input("manual", "text")}${part("parties", "ul")}
      <span><a data-tot="page" href="/"></a></span>${["known", "reset", "copy", "all", "none", "save"].map((n) => part(n, "button")).join("")}
      <script type="application/json" data-tot="series">${JSON.stringify(series)}</script></figure>`, { url: `https://ukelections.co.uk/by-elections/tally/${hash}` });
    const w = dom.window as any;
    w.HTMLElement.prototype.scrollIntoView = () => {};
    for (const key of ["location", "history", "document"]) vi.stubGlobal(key, w[key]);
    vi.stubGlobal("window", w);
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => { f(); return 1; });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const root = w.document.querySelector("figure");
    initTallyOverTime(root);
    return { w, root, q: (s: string) => root.querySelector(s), find: (name: string) => root.querySelector(`[data-tot="${name}"]`) };
  }

  it("switches the table to the polls and back, and leaves the chart's measure alone", () => {
    const { q, find } = mount(usable());
    q('[data-view="polls"]').click();
    expect(q('[data-panel="polls"] table').className).toContain("tl-polls");
    expect(q('[data-panel="net"]').hidden).toBe(true);
    expect(find("league-title").textContent).toMatch(/^Council seats against the polls/);
    expect(find("title").textContent).toBe(MEASURES[0].title);
    q('[data-view="net"]').click();
    expect(q('[data-panel="net"] table').className).toContain("tl-net");
  });

  it("opens a party's row, keeps the focus on it and shows where its seats came from", () => {
    const { w, q } = mount(usable());
    const key = league(usable()).flows.find((f) => f.from !== f.to)!.to;
    q(`[data-row="${key}"]`).click();
    expect(w.document.activeElement.dataset.row).toBe(key);
    expect(w.document.activeElement.getAttribute("aria-expanded")).toBe("true");
    expect(q(".tl-more").textContent).toContain("Gained from");
    q(`[data-row="${key}"]`).click();
    expect(q(".tl-more")).toBeNull();
  });

  it("says why there is no polls view, offers a start that has one, and hides the picture until then", () => {
    const start = views.find((v) => v.main)!.period.start_date;
    if (league(start).polls) return;
    const { q, find } = mount(start, "#expected");
    expect(q('[data-panel="polls"] .tl-note').textContent).toMatch(/Only \d+%/);
    expect(find("save").hidden).toBe(true);
    q(".tl-offer").click();
    expect(q('[data-panel="polls"] table')).not.toBeNull();
    expect(find("save").hidden).toBe(false);
    expect(find("start-date").value).toBe(usable());
  });

  it("shows the new start in the date box when it moves the focus there, though the page is drawn a frame later", () => {
    const { w, find } = mount(usable());
    let frame = () => {};
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => { frame = f; return 1; });
    find("start-date").value = viewOf("since-may-2026").period.start_date;
    find("start-date").dispatchEvent(new w.Event("change", { bubbles: true }));
    frame();
    find("reset").click();
    frame();
    expect(w.document.activeElement).toBe(find("start-date"));
    expect(find("start-date").value).toBe(usable());
  });

  it("goes back to seats gained and lost from the page's own link to them", () => {
    const { w, q } = mount(usable(), "#expected");
    expect(q('[data-panel="net"]').hidden).toBe(true);
    w.history.replaceState(null, "", "#seats");
    w.dispatchEvent(new w.Event("hashchange"));
    expect(q('[data-panel="net"]').hidden).toBe(false);
    expect(q('[data-panel="polls"]').hidden).toBe(true);
  });

  it("recounts the table when the dates change", () => {
    const { w, find, q } = mount(usable());
    find("start-date").value = viewOf("since-may-2026").period.start_date;
    find("start-date").dispatchEvent(new w.Event("change", { bubbles: true }));
    expect(find("league-title").textContent).toBe("Council seats gained and lost since the May 2026 elections");
    expect(q('[data-panel="net"] table').outerHTML).toContain(renderLeague(series, league(viewOf("since-may-2026").period.start_date), "net", { live: true }).slice(0, 200));
  });
});
