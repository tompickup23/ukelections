/**
 * One May 2026 ward winner rate, wherever the site states it.
 *
 * The pages read the figure from three files. These tests fail if those files
 * disagree, or if a page types the figure by hand instead of reading it. After
 * a build, `npm run check:accuracy` reads the rendered pages as well.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { headlineProblems, headlineRecord } from "../scripts/check-accuracy-agreement.mjs";
import { namedShares } from "../scripts/run-may-2026-postaudit.mjs";
import { ACCURACY_OUT_OF_SAMPLE, ACCURACY_POLLING_DAY } from "../src/lib/accuracy-headline";
import { loadMay7Headline, loadMay7ScheduledCouncils, loadMayHeadline } from "../src/lib/siteData";

const read = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const record = headlineRecord(read("data/transparency/may-2026-like-for-like.json"));
const n = (value: number) => value.toLocaleString("en-GB");

describe("the May 2026 ward winner rate", () => {
  it("is the same in the scorecard, the forecast record, the same-party test and the headline file", () => {
    const { live } = read("data/transparency/model-record.json").tests[0];
    expect([live.called, live.of]).toEqual([record.live.correct, record.live.wards]);
    expect([live.locked.called, live.locked.of]).toEqual([record.locked.correct, record.locked.wards]);

    const skill = read("data/transparency/may-2026-skill.json");
    expect(skill.wards_scored).toBe(record.live.wards);
    expect(skill.all_wards.polling_day_forecast_called).toBe(record.live.correct);
    expect(skill.all_wards.locked_forecast_called).toBe(record.locked.correct);

    for (const [held, want] of [[ACCURACY_POLLING_DAY, record.live], [ACCURACY_OUT_OF_SAMPLE, record.locked]] as const) {
      expect([held.called, held.wards, held.winnerAccuracyPct.toFixed(1)]).toEqual([want.correct, want.wards, want.pct]);
    }
  });

  it("is never typed by hand in a page, component or library file", () => {
    const typed = [record.live, record.locked].flatMap((r) => [`${r.pct}%`, `${n(r.correct)} of`, `${r.correct} of`]);
    const found = readdirSync("src", { recursive: true })
      .map(String)
      .filter((file) => /\.(astro|ts|js|mjs)$/.test(file) && !file.endsWith("accuracy-headline.ts"))
      .flatMap((file) => {
        const text = readFileSync(path.join("src", file), "utf8");
        return typed.filter((figure) => text.includes(figure)).map((figure) => `${file}: ${figure}`);
      });
    expect(found).toEqual([]);
  });

  it("is caught when a built page states another rate, and when a page drops it", () => {
    const right = `named the leader in ${n(record.live.correct)} of ${n(record.live.wards)} (${record.live.pct}%) wards`;
    expect(headlineProblems("past-results/index.html", right, record)).toEqual([]);
    const wrong = right.replace(`${record.live.pct}%`, "55.5%");
    expect(headlineProblems("seats/burnley/index.html", wrong, record)).toHaveLength(1);
    expect(headlineProblems("past-results/index.html", "no figure here", record)).toHaveLength(2);
    expect(headlineProblems("changelog/index.html", wrong, record)).toEqual([]);
  });
});

describe("the May 2026 council totals", () => {
  const head = loadMay7Headline();

  it("count councils with scheduled elections, not those with only a by-election", () => {
    const slugs = loadMay7ScheduledCouncils().map((c) => c.council_slug);
    expect(slugs).toHaveLength(136);
    expect(slugs).not.toContain("west-northamptonshire");
    expect(slugs).toContain("redbridge");
    expect(head.reform_majorities).toBe(14);
  });

  it("do not give the May 2026 ward list as the size of the May 2024 back-test", () => {
    const { totals } = read("data/backtests/may-2024-summary.json");
    expect(loadMayHeadline().backtest_contests).toBe(totals.with_actual);
  });
});

describe("the ballot by ballot scoring", () => {
  it("gives a party one name, so a right call is not scored as a miss", () => {
    const local = (party_name: string) => ({ party_canonical: "Local", party_name });
    expect(namedShares({ "Workers Party": 0.4, Labour: 0.3 })).toEqual({ "Workers Party of Britain": 0.4, Labour: 0.3 });
    expect(namedShares({ Local: 0.5 }, [local("Local Alliance")])).toEqual({ "Local Alliance": 0.5 });
    expect(namedShares({ Local: 0.5 }, [local("One Group"), local("Another Group")])).toEqual({ Local: 0.5 });
    expect(namedShares({ Independent: 0.5 }, [])).toEqual({ Independent: 0.5 });
  });

  it("holds no miss where the two names are the same party", () => {
    const audit = read("data/transparency/may-2026-postaudit-2026-05-10.json");
    for (const version of ["prereg", "live"]) {
      const rows = audit[version].rows as Array<{ winner_match: boolean; predicted_winner: string; actual_winner: string }>;
      expect(rows.filter((r) => /^Workers Party$|^Local$/.test(r.actual_winner))).toEqual([]);
      expect(rows.filter((r) => r.winner_match).length / rows.length).toBe(audit[version].summary.winner_accuracy);
    }
  });
});
