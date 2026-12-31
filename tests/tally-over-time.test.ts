import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  loadTallyData, loadTallyViews, seatFlows, tallyData, tallyPartyName, type TallyContest, type TallyData,
} from "../src/lib/byElectionTally";
import { prettyElectionDate } from "../src/lib/byElections";
import {
  MEASURES, countDays, countRange, dateTicks, dayNumber, decodeDays, encodeDays, isoOf, longDate, mayElections, readHash, renderParties, renderPlot, renderTable, scale, settle, slugOf,
  spread, stagger, viewOf, writeHash, type State, type TallySeries,
} from "../src/lib/tallyOverTime";
import { initTallyOverTime } from "../src/lib/tallyOverTimeClient";
import { tallySeries } from "../src/lib/tallyOverTimeData";
import { dayAfter, seatChanges, tallyPeriod } from "../scripts/lib/byelection-tally.mjs";

/** The chart's own count against the library behind every other tally figure. */
const data = loadTallyData();
const views = loadTallyViews();
const series = tallySeries(data, views)!;
const days = countDays(series);
const own = (start: string, end = series.last): State => ({ start, end, measure: "seats", hidden: [] });

/** A repeatable run of numbers from 0 to 1, so a failure can be run again. */
function random(seed: number) {
  let n = seed;
  return () => {
    n = (n * 1664525 + 1013904223) % 4294967296;
    return n / 4294967296;
  };
}

function agrees(source: TallyContest[], s: TallySeries, counted: ReturnType<typeof countDays>, start: string, end: string) {
  const list = source.filter((c) => c.date > start && c.date <= end);
  const wanted = tallyPeriod(source, { id: "t", counts_from: dayAfter(start), end_date: end }, s.last);
  const changes = seatChanges(list);
  const got = countRange(s, counted, start, end);
  const where = `${start} to ${end}`;
  expect([got.contests, got.seats, got.known], where).toEqual([wanted.contests, wanted.seats, changes.contests]);
  s.parties.forEach((p, i) => {
    const w = wanted.parties.find((r: any) => r.party === p.key);
    const c: any = changes.parties.find((r: any) => r.party === p.key);
    const g = got.parties[i];
    expect([g.seats, g.contestsWon, g.contestsStood], `${p.key}, ${where}`).toEqual([w?.seats ?? 0, w?.contests_won ?? 0, w?.contests_stood ?? 0]);
    expect([g.gained, g.lost, g.net], `${p.key}, ${where}`).toEqual([c?.gained ?? 0, c?.lost ?? 0, c?.net ?? 0]);
  });
}

function randomPairs(s: TallySeries, n: number, seed: number) {
  const next = random(seed);
  const [first, last] = [dayNumber(s.first), dayNumber(s.last)];
  return Array.from({ length: n }, () => {
    const [a, b] = [next(), next()].map((x) => first + Math.floor(x * (last - first + 1))).sort((x, y) => x - y);
    return [isoOf(a), isoOf(b)] as const;
  });
}

/** Today's record three times over: the same contests again, further back, with holders on record in patches. */
function longRecord(): { data: TallyData; series: TallySeries } {
  const doc = JSON.parse(readFileSync("data/tally/council-byelections.json", "utf8"));
  const length = dayNumber(doc.as_at) - dayNumber(doc.counts_from) + 1;
  const contests = [2, 1, 0].flatMap((back) => doc.contests.map((c: any, i: number) => {
    const date = isoOf(dayNumber(c.date) - back * length);
    // The copies further back keep holders in patches only, whatever the real record now holds.
    const defending = !back ? c.defending ?? null : (Math.floor(i / 40) % 3 === 0 ? { seats: c.winners.map((_: any, k: number) => c.parties_standing[(i + k) % c.parties_standing.length]), provenance: "test", sources: [] } : null);
    return { ...c, date, ballot_paper_id: `${c.ballot_paper_id}-${back}`, defending };
  }));
  const from = isoOf(dayNumber(doc.counts_from) - 2 * length);
  const long = tallyData({ ...doc, contests, counts_from: from }, { periods: [] });
  const starts = [isoOf(dayNumber(from) - 1), ...views.map((v) => v.period.start_date)];
  const made = starts.map((start, i) => ({ id: `s${i}`, short: `Start ${i}`, path: `/by-elections/tally/s${i}/`, period: { start_date: start, end_date: null } }));
  return { data: long, series: tallySeries(long, made as any)! };
}

describe("the chart counts as the tables do", () => {
  it("for every named starting point: contests, seats, each party's figures and the sentence", () => {
    expect(series.starts.map((s) => s.id).sort()).toEqual(views.map((v) => v.id).sort());
    for (const v of views) {
      const view = viewOf(series, days, own(v.period.start_date, v.to));
      expect([view.range.contests, view.range.seats], v.id).toEqual([v.contests, v.seats]);
      expect(view.ranked).toBe(v.ranked);
      expect(view.sentence).toBe(v.sentence);
      const stood = v.rows.filter((r) => r.contestsStood);
      expect(view.rows.filter((r) => r.count.contestsStood).map((r) => [r.party.name, r.count.seats, r.count.contestsWon, r.count.contestsStood]), v.id)
        .toEqual(stood.map((r) => [r.name, r.seats, r.contestsWon, r.contestsStood]));
      // A period that ended before holders were on record has no changes of hands.
      const flows = seatFlows(v, data);
      expect(view.range.known).toBe(flows?.contests ?? 0);
      for (const row of flows?.rows ?? []) {
        const g = view.rows.find((r) => r.party.key === row.party)!.count;
        expect([g.gained, g.lost, g.net], `${v.id} ${row.party}`).toEqual([row.gained, row.lost, row.net]);
      }
    }
  });

  it("for 400 random pairs of dates", () => {
    for (const [start, end] of randomPairs(series, 400, 7)) agrees(data.contests, series, days, start, end);
  });

  it("and draws each line to the running total of the record, day by day", () => {
    for (const v of views) {
      const lines = viewOf(series, days, own(v.period.start_date, v.to)).lines;
      const list = [...v.list].sort((a, b) => a.date.localeCompare(b.date));
      for (const r of v.rows.filter((x) => x.seats > 0)) {
        const points = lines.find((l) => l.row.party.key === r.party)!.segments.flat();
        const drawn = new Map(points.map(([day, total]) => [day, total]));
        let total = 0;
        list.forEach((c, i) => {
          const won = c.winners.filter((w) => w.party === r.party).length;
          total += won;
          if (won && list[i + 1]?.date !== c.date) expect(drawn.get(dayNumber(c.date)), `${v.id} ${r.party} ${c.date}`).toBe(total);
        });
        expect(points.at(-1)).toEqual([dayNumber(v.to), r.seats]);
      }
    }
  });

  it("on a record three times as long, with holders known in patches", () => {
    const long = longRecord();
    const counted = countDays(long.series);
    expect(counted.reduce((n, d) => n + d.contests, 0)).toBe(long.data.contests.length);
    expect(long.data.contests.length).toBe(3 * JSON.parse(readFileSync("data/tally/council-byelections.json", "utf8")).contests.length);
    for (const [start, end] of randomPairs(long.series, 200, 11)) agrees(long.data.contests, long.series, counted, start, end);
    const view = viewOf(long.series, counted, { start: long.series.first, end: long.series.last, measure: "net", hidden: [] });
    expect(view.gaps.length).toBeGreaterThan(2);
    // Nothing is drawn inside a stretch with no known holder.
    for (const line of view.lines) {
      for (const seg of line.segments) {
        for (const [a, b] of view.gaps) expect(seg[0][0] >= b || seg.at(-1)![0] <= a, `${line.row.party.key} ${isoOf(a)}`).toBe(true);
      }
    }
    // The series stays small enough to sit in the page.
    expect(long.series.days.length).toBeLessThan(40_000);
  });

  it("keeps every contest through the compact form", () => {
    const back = decodeDays(series).flatMap((d) => d.contests);
    expect(back).toHaveLength(data.contests.filter((c) => c.date > series.first).length);
    const two = [{ date: "2026-01-08", seats: 1, winners: [{ party: "Other", label: "B" }], parties_standing: [{ party: "Other", label: "A" }, { party: "Other", label: "B" }], defending: { seats: [{ party: "Other", label: "A" }] } }];
    const made = { ...series, first: "2026-01-01", parties: [{ key: "Other" }] as any, days: encodeDays(two, ["Other"], "2026-01-01") };
    const [day] = countDays(made);
    // One local group took the seat from another: a change of hands, though both are filed under Other.
    expect(day.parties[0]).toMatchObject({ gained: 1, lost: 1, net: 0 });
  });
});

describe("what the chart says", () => {
  const parties = [["Aye", "Aye Party"], ["Bee", "Bee Party"], ["Independent", "independent candidates"]].map(([key, prose]) => ({
    key, name: key, short: key, prose, colour: "#000000", ...(key === "Independent" ? { group: true as const } : {}),
  }));
  /** One contest a week, all three standing; `won` and `held` name parties. */
  const made = (won: string[], held: Array<string | null> = []) => {
    const contests = won.map((w, i) => ({
      date: isoOf(dayNumber("2025-01-02") + 7 * i), seats: 1, winners: [{ party: w, label: w }], parties_standing: parties.map((p) => ({ party: p.key, label: p.key })),
      defending: held[i] ? { seats: [{ party: held[i]!, label: held[i]! }] } : null,
    }));
    const s: TallySeries = { ...series, first: "2025-01-01", last: contests.at(-1)!.date, parties, starts: [], markRows: 1, days: encodeDays(contests, parties.map((p) => p.key), "2025-01-01") };
    return { s, d: countDays(s) };
  };
  const all = (s: TallySeries, measure: string): State => ({ start: s.first, end: s.last, measure, hidden: [] });

  it("names no leader in a tie, for any measure", () => {
    const won = Array.from({ length: 40 }, (_, i) => (i % 2 ? "Aye" : "Bee"));
    const { s, d } = made(won, Array(40).fill("Independent"));
    for (const m of MEASURES) {
      const { sentence } = viewOf(s, d, all(s, m.id));
      expect(sentence, m.id).toMatch(/Aye Party and Bee Party are level on/);
      expect(sentence, m.id).not.toMatch(/independent candidates/);
    }
  });

  it("names no party below the minimum number of contests, and lists them by name", () => {
    const { s, d } = made(Array(series.minContests - 1).fill("Bee"), Array(series.minContests - 1).fill("Aye"));
    for (const m of MEASURES) {
      const view = viewOf(s, d, all(s, m.id));
      expect(view.ranked).toBe(false);
      expect(view.sentence).toMatch(/too few to compare parties/);
      expect(view.sentence).not.toMatch(/Aye|Bee/);
      expect(view.rows.map((r) => r.party.key)).toEqual(["Aye", "Bee", "Independent"]);
    }
  });

  it("rests net seats on the contests with a known holder alone, and says how many", () => {
    const won = Array(60).fill("Bee");
    const { s, d } = made(won, won.map((_, i) => (i >= 20 && i < 55 ? "Aye" : null)));
    const view = viewOf(s, d, all(s, "net"));
    expect(view.sentence).toContain("in 35 of 60 council by-elections");
    expect(view.sentence).toContain("the largest net gain by a party was 35 seats (Bee Party) and the largest net loss by a party was 35 seats (Aye Party)");
    expect(view.gaps).toHaveLength(2);
    expect(view.lines.every((l) => l.segments.length === 1)).toBe(true);
    const none = viewOf(s, d, { ...all(s, "net"), end: "2025-03-01" });
    expect(none.sentence).toContain("in none of 9 council by-elections, so no net change is shown");
    expect(none.lines).toEqual([]);
  });

  it("gives no share to a party that stood in too few contests, and starts its line at the minimum", () => {
    const { s, d } = made(Array(40).fill("Bee"));
    const view = viewOf(s, d, all(s, "rate"));
    expect(view.lines.find((l) => l.row.party.key === "Aye")!.segments[0][0][0]).toBe(dayNumber("2025-01-02") + 7 * (s.minStood - 1));
    const few = viewOf(s, d, { ...all(s, "rate"), end: "2025-03-01" });
    expect(few.rows.every((r) => r.value === null)).toBe(true);
  });

  it("uses no dash as punctuation in anything a reader sees, and names the days in the page's own way", () => {
    for (const m of MEASURES) {
      for (const [start, end] of [[series.first, series.last], ...randomPairs(series, 20, 3)]) {
        const view = viewOf(series, days, { start, end, measure: m.id, hidden: [] });
        const text = [view.sentence, view.coverage, renderPlot(series, view), renderParties(view, true), renderTable(series, days, view)].join(" ").replace(/<[^>]*>/g, " ");
        expect(text).not.toMatch(/[\u2013\u2014]|\s-\s|NaN|undefined|Infinity/);
      }
    }
    expect(longDate("2026-05-07")).toBe(prettyElectionDate("2026-05-07"));
    expect(series.parties.map((p) => p.name)).toEqual(series.parties.map((p) => tallyPartyName(p.key)));
  });

  it("shows every party that stood, and takes a line away only when asked", () => {
    const view = viewOf(series, days, own(series.first));
    expect(view.lines).toHaveLength(series.parties.length);
    const less = viewOf(series, days, { ...own(series.first), hidden: [slugOf(series.parties[0])] });
    expect(less.lines).toHaveLength(series.parties.length - 1);
    expect(less.rows).toHaveLength(view.rows.length);
    expect(less.sentence).toBe(view.sentence);
  });
});

describe("drawing helpers", () => {
  it("finds the ordinary May elections our periods name, and none in 2020", () => {
    const periods = JSON.parse(readFileSync("data/tally/periods.json", "utf8")).periods.filter((p: any) => p.id.startsWith("since-may-")).map((p: any) => p.start_date);
    const found = mayElections("2016-01-01", series.last);
    for (const d of periods) expect(found).toContain(d);
    expect(found.some((d) => d.startsWith("2020"))).toBe(false);
  });

  it("scales in round steps that hold nought and the figures", () => {
    expect(scale(0, 186, true).ticks).toEqual([0, 50, 100, 150, 200]);
    expect(scale(0, 0, true)).toMatchObject({ low: 0, high: 1 });
    expect(scale(-37, 52, true).ticks).toContain(0);
    for (const t of scale(0, 3, true).ticks) expect(Number.isInteger(t)).toBe(true);
  });

  it("keeps labels and marks apart, and inside the chart", () => {
    const ys = spread([99, 100, 100, 100, 50, 98], 5.6);
    const sorted = [...ys].sort((a, b) => a - b);
    sorted.forEach((y, i) => { if (i) expect(y - sorted[i - 1]).toBeGreaterThanOrEqual(5.59); });
    expect(Math.max(...ys)).toBeLessThanOrEqual(100);
    expect(Math.min(...spread(Array(30).fill(0), 5.6))).toBeCloseTo(0, 6);
    expect(stagger([10, 12, 14, 30], 7)).toEqual([0, 1, 2, 0]);
  });

  it("labels a few days along the foot for any range", () => {
    for (const [a, b] of [["2016-05-05", "2026-12-23"], ["2024-07-04", "2026-12-23"], ["2026-07-20", "2026-12-23"], ["2026-12-20", "2026-12-23"]]) {
      const n = dateTicks(a, b).length;
      expect(n).toBeGreaterThan(1);
      expect(n).toBeLessThanOrEqual(6);
    }
  });
});

describe("the shared address", () => {
  it("opens the same view again, for any state", () => {
    const slugs = series.parties.map(slugOf);
    expect(new Set(slugs).size).toBe(slugs.length);
    randomPairs(series, 50, 5).forEach(([start, end], i) => {
      const state = settle(series, { start, end, measure: MEASURES[i % MEASURES.length].id, hidden: slugs.filter((_, k) => (i >> k) % 2) });
      expect(readHash(series, `#${writeHash(state)}`, own(series.first))).toEqual(state);
    });
  });
  it("survives a bad address, and leaves the page's own anchors alone", () => {
    const home = own(series.first);
    expect(readHash(series, "#votes", home)).toBeNull();
    expect(readHash(series, "#from=nonsense&to=2026-99-99&show=<b>&hide=x", home)).toEqual(home);
    expect(readHash(series, "#from=1999-01-01&to=2099-01-01", home)).toEqual(home);
    expect(readHash(series, "#from=2026-06-01&to=2026-01-01", home)).toMatchObject({ start: "2025-12-31", end: "2026-01-01" });
  });
});

describe("the controls", () => {
  let open: any = null;
  afterEach(() => {
    open?.close();
    vi.unstubAllGlobals();
  });

  /** The parts of TallyOverTime.astro that the script needs, on the committed record. */
  function mount(hash = "") {
    // The main page opens on its own period, which is no longer the start of the record.
    const home = own(views.find((v) => v.main)!.period.start_date);
    const view = viewOf(series, days, home);
    const part = (name: string, tag = "div", rest = "") => `<${tag} data-tot="${name}" ${rest}></${tag}>`;
    const input = (name: string, type: string) => `<input data-tot="${name}" type="${type}">`;
    const dom = new JSDOM(`<figure class="tot" data-start="${home.start}" data-end="${home.end}" data-home="/by-elections/tally/">
      <nav class="tally-presets">${series.starts.map((s) => `<a href="${s.path}">${s.label}</a>`).join("")}</nav>
      ${MEASURES.map((m) => `<input type="radio" name="tot-measure" value="${m.id}">`).join("")}
      <div data-tot="plot">${renderPlot(series, view)}</div>${part("summary", "p")}${part("title", "p")}${part("caption", "span")}
      ${input("start-range", "range")}${input("end-range", "range")}${input("start-date", "date")}${input("end-date", "date")}${input("manual", "text")}
      ${part("track")}${part("copied")}${part("parties", "ul")}${part("moved", "p")}<span><a data-tot="page" href="/"></a></span>
      ${["known", "reset", "copy", "all", "none"].map((n) => part(n, "button")).join("")}${part("table")}
      <script type="application/json" data-tot="series">${JSON.stringify(series)}</script></figure>`, { url: `https://ukelections.co.uk/by-elections/tally/${hash}` });
    const w = (open = dom.window as any);
    w.HTMLElement.prototype.scrollIntoView = () => {};
    for (const key of ["location", "history", "document"]) vi.stubGlobal(key, w[key]);
    vi.stubGlobal("window", w);
    vi.stubGlobal("requestAnimationFrame", (f: () => void) => { f(); return 1; });
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const root = w.document.querySelector("figure");
    const before = root.querySelector('[data-tot="plot"]').innerHTML;
    initTallyOverTime(root);
    const find = (name: string) => root.querySelector(`[data-tot="${name}"]`);
    const fire = (el: any, type: string) => el.dispatchEvent(new w.Event(type, { bubbles: true, cancelable: true }));
    return { w, root, find, fire, before };
  }

  it("first draws exactly what the build drew", () => {
    const { find, before } = mount();
    expect(find("plot").innerHTML).toBe(before);
    expect(find("summary").textContent).toBe(views.find((v) => v.main)!.sentence);
  });

  it("recounts when a handle moves or a start is chosen, and never lets the handles cross", () => {
    const { find, fire, root } = mount();
    const slider = find("start-range");
    slider.value = String(dayNumber("2025-05-01"));
    fire(slider, "input");
    expect(find("summary").textContent).toBe(views.find((v) => v.id === "since-may-2025")!.sentence);
    expect(slider.getAttribute("aria-valuetext")).toBe("after 1 May 2025");
    slider.value = String(dayNumber(series.last));
    fire(slider, "input");
    expect(Number(slider.value)).toBe(dayNumber(series.last) - 1);
    const link = [...root.querySelectorAll(".tally-presets a")].find((a: any) => a.href.endsWith("/since-may-2026/")) as any;
    link.click();
    expect(find("summary").textContent).toBe(views.find((v) => v.id === "since-may-2026")!.sentence);
    expect(link.getAttribute("aria-current")).toBe("true");
  });

  it("writes the view to the address once the reader stops, and clears it on reset", () => {
    const { find, fire, w } = mount();
    vi.useFakeTimers();
    w.setTimeout = setTimeout;
    vi.stubGlobal("clearTimeout", clearTimeout);
    find("end-date").value = "2025-12-31";
    fire(find("end-date"), "change");
    expect(w.location.hash).toBe("");
    vi.advanceTimersByTime(400);
    expect(w.location.hash).toBe(`#from=${views.find((v) => v.main)!.period.start_date}&to=2025-12-31&show=seats`);
    find("reset").click();
    vi.advanceTimersByTime(400);
    expect(w.location.hash).toBe("");
    vi.useRealTimers();
  });

  it("switches a party off without moving the focus, and changes the measure", () => {
    const { find, root, fire, w } = mount();
    const button = root.querySelector('[data-party="labour"]');
    button.focus();
    button.click();
    expect(w.document.activeElement).toBe(button);
    expect(button.getAttribute("aria-pressed")).toBe("false");
    expect(find("plot").innerHTML).not.toContain("tot-labour");
    const net = root.querySelector('input[value="net"]');
    net.checked = true;
    fire(net, "change");
    expect(find("title").textContent).toBe(MEASURES[1].title);
    expect(find("caption").textContent).toMatch(/previous holder a published source names/);
  });

  it("opens a shared address, and copies one on the main tally page", async () => {
    const { find } = mount("#from=2025-05-01&to=2026-05-07&show=rate&hide=snp");
    expect(find("start-date").value).toBe("2025-05-01");
    expect(find("title").textContent).toBe(MEASURES[2].title);
    const copy = vi.fn();
    vi.stubGlobal("navigator", { clipboard: { writeText: copy } });
    find("copy").click();
    await Promise.resolve();
    expect(copy).toHaveBeenCalledWith("https://ukelections.co.uk/by-elections/tally/#from=2025-05-01&to=2026-05-07&show=rate&hide=snp");
  });
});
