import { afterAll, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  AFTER_JOIN_FILE, JOIN_DATE, LEDGER_FILE, MIN_POLLS, PARTIES_SHOWN, POLL_FILES, buildPollsAgainst, loadPolls, makeAverage, pollsAgainstSummary,
} from "../scripts/lib/polls-against-byelections.mjs";
import { writePollsAfterJoin } from "../scripts/lib/polls-after-join.mjs";
import { buildPeriodSummaries, SHOWN_LANES } from "../scripts/lib/byelection-barometer.mjs";

const read = (f) => JSON.parse(readFileSync(new URL(`../${f}`, import.meta.url), "utf8"));
const doc = read("data/transparency/polls-against-byelections.json");
const bar = read("data/transparency/byelection-barometer.json");
const periods = read("data/tally/periods.json").periods;
const fixture = read("tests/fixtures/polls-against-byelections-paper.json");
const corpus = fixture.contests.map(([date, prior_date, from, to]) => ({ date, prior_date, from, to }));
const polls = fixture.polls.map(([date, shares]) => ({ date, shares }));

const BANNED = /[–—]| - |\b(right|wrong|beat|beats|miss|missed|collapse|surge|slump|soar|plunge|boom)\b/i;

describe("reproduces the research paper, section 9.2", () => {
  const out = buildPollsAgainst(corpus, polls);
  const row = (party) => out.table.find((r) => r.party === party);
  const figures = (r) => [r.contests, r.by_election_mean, r.by_election_median, r.polls_mean, r.polls_median,
    r.difference_mean, r.difference_lower_quartile, r.difference_upper_quartile, r.months_compared, r.months_above_polls];

  it("matches the coverage", () => {
    expect(out.polls).toEqual({ count: 1641, first: "2020-01-10", last: "2026-11-06" });
    expect(out.by_elections.paired).toBe(449);
    expect(out.by_elections.left_out).toEqual({ after_last_poll: 34, too_few_polls_at_the_by_election: 21, too_few_polls_at_the_previous_election: 0 });
    expect(out.by_elections.compared).toBe(394);
    expect(out.by_elections.previous_election_years).toEqual({ 2021: 32, 2022: 80, 2023: 76, 2024: 137, 2025: 28, 2026: 41 });
  });

  it("matches every party's row", () => {
    expect(figures(row("Conservative"))).toEqual([368, -5.7, -4.9, -6.9, -5.6, 1.3, -4.7, 7.9, 19, 9]);
    expect(figures(row("Green Party"))).toEqual([233, -1.7, -2.1, 3.1, 3.8, -4.8, -9.5, -1.5, 16, 2]);
    expect(figures(row("Labour"))).toEqual([342, -11.5, -10.7, -14.7, -17.4, 3.2, -3.4, 9.8, 19, 16]);
    expect(figures(row("Liberal Democrats"))).toEqual([265, -0.6, -1.4, 2.2, 2.3, -2.8, -9.1, 2.3, 18, 5]);
    expect(figures(row("Reform UK"))).toEqual([93, 2.1, -2.1, 3.7, 0, -1.5, -5.6, 0.7, 8, 1]);
    expect(row("Plaid Cymru").blank_because).toBe("polls_do_not_all_report");
    expect(row("Restore Britain").blank_because).toBe("no_paired_contest");
    expect(row("SNP").blank_because).toBe("no_paired_contest");
  });

  it("matches the like for like figures of section 8.4", () => {
    const starts = ["2024-07-05", "2025-05-02"].map((counts_from) => ({ id: counts_from, counts_from, end_date: null, complete: true }));
    const [ge, may] = buildPeriodSummaries(corpus, starts);
    const three = (p, party) => [p.parties[party].contests, p.parties[party].median_points_change, p.parties[party].median_points_at_start];
    expect([ge.paired_contests, may.paired_contests]).toEqual([449, 291]);
    expect(three(may, "Reform UK")).toEqual([108, -3.9, -3.6]);
    expect(three(ge, "Reform UK")).toEqual([119, -2.8, -2.9]);
    expect(three(ge, "Conservative")).toEqual([421, -4.5, -7.1]);
    expect(three(ge, "Labour")).toEqual([390, -10.6, -11.2]);
    expect(three(ge, "Plaid Cymru")).toEqual([20, 0.1, -0.3]);
  });
});

describe("the method", () => {
  const poll = (date, shares) => ({ date, shares });

  it("has no figure for a window with fewer than three polls", () => {
    const two = [poll("2025-01-01", { Labour: 0.3 }), poll("2025-01-02", { Labour: 0.3 }), poll("2025-03-01", { Labour: 0.3 })];
    expect(makeAverage(two)("2025-01-10")).toBeNull();
  });

  it("counts a party in a window only when every poll gives it", () => {
    const rows = [poll("2024-06-01", {}), poll("2025-01-01", { Labour: 0.3, "Plaid Cymru": 0.01 }), poll("2025-01-02", { Labour: 0.3 }), poll("2025-01-03", { Labour: 0.3 })];
    const avg = makeAverage(rows)("2025-01-03");
    expect(avg.shares.Labour).toBeCloseTo(0.3);
    expect(avg.shares["Plaid Cymru"]).toBeUndefined();
  });

  const sources = ({ fixed = [], ledger = [], later = [] }) => (f) => ({
    polls: f === LEDGER_FILE ? ledger : f === AFTER_JOIN_FILE ? later : fixed,
  });
  const shares = { Labour: 0.2, "Reform UK": 0.25, "Plaid Cymru": 0 };
  const late = (fieldwork_end, extra = {}) => ({ fieldwork_end, pollster: "A", area: "GB", shares, ...extra });

  it("leaves out United Kingdom samples from every source", () => {
    const out = loadPolls(sources({
      fixed: [{ fieldwork_end: "2025-01-01", area: "UK", shares: {} }],
      ledger: [{ date: "2026-05-01", pollster: "A", area: "UK", shares }],
      later: [late("2026-12-01", { area: "UK" })],
    }));
    expect(out.polls).toEqual([]);
    expect(out.ukRows).toBe(5);
    expect(out.noAreaRows).toBe(0);
  });

  it("counts a poll only when its row says Great Britain", () => {
    const out = loadPolls(sources({
      ledger: [{ date: "2026-05-01", pollster: "A", area: null, shares }, { date: "2026-05-02", pollster: "A", area: "Wales", shares }],
      later: [late("2026-12-01", { area: undefined }), late("2026-12-02")],
    }));
    expect(out.polls.map((p) => p.date)).toEqual(["2026-12-02"]);
    expect([out.ukRows, out.noAreaRows]).toEqual([0, 3]);
  });

  it("reads the later file only after the join date and counts each poll once", () => {
    const out = loadPolls(sources({
      ledger: [{ date: "2026-11-05", pollster: "A", area: "GB", shares }],
      later: [
        late(JOIN_DATE),
        // The same poll, re-dated past the join on the source page. A blank and a 0 are the same share.
        late("2026-11-07", { shares: { Labour: 0.2, "Reform UK": 0.25 } }),
        late("2026-11-12"),
        late("2026-11-12"),
        late("2026-11-19"),
      ],
    }));
    expect(out.polls.map((p) => p.date)).toEqual(["2026-11-05", "2026-11-12", "2026-11-19"]);
  });

  it("mentions a mean and median that differ in sign", () => {
    expect(pollsAgainstSummary(buildPollsAgainst(corpus, polls))).toMatch(/Reform UK the mean by-election change was up 2\.1 points and the median down 2\.1/);
  });
});

describe("committed file", () => {
  it("never rests on a window with fewer than three polls", () => {
    expect(doc.min_polls).toBe(MIN_POLLS);
    expect(doc.by_elections.fewest_polls_in_a_window_used).toBeGreaterThanOrEqual(MIN_POLLS);
  });

  it("shows every party, alphabetically, with a figure or a reason", () => {
    expect(doc.table.map((r) => r.party)).toEqual(PARTIES_SHOWN);
    for (const r of doc.table) expect(r.blank_because === null).toBe(r.by_election_median !== null);
    for (const m of doc.months) {
      expect(Object.keys(m.parties)).toEqual(PARTIES_SHOWN);
      for (const c of Object.values(m.parties)) expect(c.contests >= doc.min_contests).toBe(c.by_election_median !== null);
    }
  });

  it("holds changes and counts, never a share level", () => {
    const allowed = /^(party|month|contests|blank_because|by_election_(mean|median)|polls_(mean|median)|difference_(mean|lower_quartile|upper_quartile)|months_(compared|above_polls))$/;
    const keys = [...doc.table.flatMap(Object.keys), ...doc.months.flatMap((m) => Object.values(m.parties).flatMap(Object.keys))];
    expect(keys.filter((k) => !allowed.test(k))).toEqual([]);
  });

  it("writes a summary that judges nobody and uses no dashes", () => {
    const s = pollsAgainstSummary(doc);
    expect(s).not.toMatch(BANNED);
    for (const r of doc.table.filter((x) => x.blank_because === null)) expect(s).toContain(`(${r.contests} contests)`);
  });

  it("keeps the judging words out of the block's copy", () => {
    const source = readFileSync(new URL("../src/components/PollsAgainstResults.astro", import.meta.url), "utf8");
    // "M.right" is a chart margin, and " - " in the markup is arithmetic.
    const markup = source.split("\n---\n")[1].split("<style>")[0].replaceAll("M.right", "");
    expect(markup).not.toMatch(/[–—]|\b(right|wrong|beat|beats|miss|missed|collapse|surge|slump|soar|plunge|boom)\b/i);
  });
});

describe("period figures on the barometer", () => {
  it("covers each distinct complete starting point in its window, every party in each", () => {
    const complete = periods.filter((p) => p.complete && p.counts_from >= bar.window_from);
    const distinct = new Set(complete.map((p) => `${p.counts_from}|${p.end_date ?? ""}`));
    expect(bar.periods).toHaveLength(distinct.size);
    for (const p of bar.periods) {
      expect(complete.map((x) => x.id)).toContain(p.id);
      expect(Object.keys(p.parties)).toEqual(SHOWN_LANES);
      for (const c of Object.values(p.parties)) expect(c.contests >= bar.min_contests).toBe(c.median_points_at_start !== null);
    }
  });
});

describe("figures to the join date", () => {
  // Built from the paired contests of 24 December 2026 and polls to 6 November
  // 2026. "main" is the file as merged in pull request 262, which counted 13
  // United Kingdom samples; "gb" is the same with them left out. "now" also
  // leaves out 11 Wales and London polls (corrected 31 December 2026).
  const main = read("tests/fixtures/polls-against-byelections-at-2026-11-06.json");
  const gb = read("tests/fixtures/polls-against-byelections-at-2026-11-06-gb.json");
  const now = read("tests/fixtures/polls-against-byelections-at-2026-11-06-gb-only.json");
  const regional = read(POLL_FILES[1]).polls.filter((p) => p.area === null).map((p) => ({ ...p, date: p.fieldwork_end }));
  const moves = read("tests/fixtures/polls-against-byelections-uk-moves.json");
  const held = read("tests/fixtures/polls-against-byelections-contests.json")
    .contests.map(([date, prior_date, from, to]) => ({ date, prior_date, from, to }));
  const real = loadPolls(read).polls;
  const toJoin = real.filter((p) => p.date <= JOIN_DATE);
  const bytes = (x) => JSON.stringify(x, null, 2);

  it("rebuilds the corrected figures byte for byte from polls to that date", () => {
    expect(bytes(buildPollsAgainst(held, toJoin))).toBe(bytes(now));
  });

  it("does not move an earlier figure when the later polls are read too", () => {
    const out = buildPollsAgainst(held.filter((c) => c.date <= JOIN_DATE), real);
    expect(bytes(out.table)).toBe(bytes(now.table));
    const { paired, left_out, ...rest } = out.by_elections;
    for (const [key, value] of Object.entries(rest)) expect(value, key).toEqual(now.by_elections[key]);
    for (const month of now.months) {
      expect(bytes(out.months.find((m) => m.month === month.month))).toBe(bytes(month));
    }
  });

  it("leaves out exactly the 11 recorded Wales and London polls", () => {
    const record = read("data/polling/polls-against/regional-samples-left-out.json").polls;
    expect(record).toHaveLength(11);
    expect(record.map((p) => [p.pollster, p.fieldwork_end_in_extract])).toEqual(regional.map((p) => [p.pollster, p.date]));
    expect(record.every((p) => ["Wales", "London"].includes(p.area))).toBe(true);
    const before = [...toJoin, ...regional].sort((a, b) => a.date.localeCompare(b.date));
    expect(bytes(buildPollsAgainst(held, before))).toBe(bytes(gb));
  });

  it("differs from main only by the 13 recorded United Kingdom samples", () => {
    const record = read("data/polling/polls-against/uk-samples-left-out.json").polls;
    const marked = read(LEDGER_FILE).polls.filter((p) => p.area === "UK");
    expect(record).toHaveLength(13);
    expect(record.map((p) => [p.pollster, p.fieldwork_end])).toEqual(marked.map((p) => [p.pollster, p.date]));
    const asMain = [...toJoin, ...regional, ...marked].sort((a, b) => a.date.localeCompare(b.date));
    const out = buildPollsAgainst(held, asMain);
    for (const key of Object.keys(out)) expect(bytes(out[key]), key).toBe(bytes(main[key]));
  });

  it("moves exactly these figures from main", () => {
    const found = [];
    const compare = (scope, party, was, now) => {
      for (const key of Object.keys(was)) if (was[key] !== now[key]) found.push([scope, party, key, was[key], now[key]]);
    };
    for (const row of main.table) compare("all contests", row.party, row, gb.table.find((r) => r.party === row.party));
    for (const m of main.months) {
      for (const [party, was] of Object.entries(m.parties)) compare(m.month, party, was, gb.months.find((x) => x.month === m.month).parties[party]);
    }
    expect(found).toEqual(moves);
    expect(gb.by_elections).toEqual(main.by_elections);
    expect(gb.polls.count).toBe(main.polls.count - 13);
  });
});

describe("the polls refresh after the join date", () => {
  const root = mkdtempSync(path.join(tmpdir(), "polls-after-join-"));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const table = (rows) => [
    "=== 2027 ===", '{| class="wikitable"',
    "! Dates conducted", "! Pollster", "! Client", '! style="x"| Area', "! Sample size",
    "! [[Labour Party (UK)|Lab]]", "! [[Reform UK|Ref]]",
    ...rows.flatMap(([day, month, year, area]) => ["|-", `| {{opdrts|${day}|${day}|${month}|${year}}}`, "| A", "| B", `| ${area}`, "| 1,000", "| 20%", "| 25%"]),
    "|}",
  ].join("\n");
  const write = (rows) => writePollsAfterJoin({ root, wikitext: table(rows), page: "p", today: "2027-02-01", sha256: "x" });
  const held = () => JSON.parse(readFileSync(path.join(root, AFTER_JOIN_FILE), "utf8")).polls.map((p) => [p.fieldwork_end, p.area]);

  it("records each poll's area and keeps the held file when the page gives less", () => {
    write([[5, "Jan", 2027, "GB"], [6, "Jan", 2027, "UK"]]);
    expect(held()).toEqual([["2027-01-05", "GB"], ["2027-01-06", "UK"]]);
    expect(() => write([[5, "Jan", 2027, "GB"]])).toThrow(/move back/);
    expect(() => write([])).toThrow(/no polls/);
    // A page that stops giving areas would let United Kingdom samples through.
    expect(() => writePollsAfterJoin({ root, wikitext: table([[9, "Jan", 2027, "GB"]]).replace('! style="x"| Area\n', "").replace("| GB\n", ""), page: "p", today: "2027-02-01", sha256: "x" })).toThrow(/no sample area/);
    expect(held()).toHaveLength(2);
  });
});
