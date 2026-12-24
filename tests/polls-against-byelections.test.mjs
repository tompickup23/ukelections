import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  MIN_POLLS, PARTIES_SHOWN, buildPollsAgainst, loadPolls, makeAverage, pollsAgainstSummary,
} from "../scripts/lib/polls-against-byelections.mjs";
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

  it("leaves out United Kingdom samples", () => {
    const files = loadPolls((f) => ({ polls: f.endsWith("timeseries.json") ? [] : [{ fieldwork_end: "2025-01-01", area: "UK", shares: {} }] }));
    expect(files.polls).toEqual([]);
    expect(files.ukRows).toBe(3);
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
  it("covers each distinct complete starting point, every party in each", () => {
    const complete = periods.filter((p) => p.complete);
    const distinct = new Set(complete.map((p) => `${p.counts_from}|${p.end_date ?? ""}`));
    expect(bar.periods).toHaveLength(distinct.size);
    for (const p of bar.periods) {
      expect(complete.map((x) => x.id)).toContain(p.id);
      expect(Object.keys(p.parties)).toEqual(SHOWN_LANES);
      for (const c of Object.values(p.parties)) expect(c.contests >= bar.min_contests).toBe(c.median_points_at_start !== null);
    }
  });
});
