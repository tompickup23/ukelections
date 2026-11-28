/**
 * /forecast-record/ and data/transparency/model-record.json.
 *
 * The file must equal what scripts/build-model-record.mjs writes from the
 * repo's own results files; every figure must name a source; a back-test must
 * never be styled or worded as a live record; and the page must still build
 * when no rival rows are held.
 */
import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { build, expectEqual, missingNumbers, OUT } from "../scripts/build-model-record.mjs";
import { forecastRecordSummary } from "../src/lib/pageSummaries";
import { cite, resolveLedgerSide, rivalCharts, stageCharts } from "../src/lib/forecastRecord";

const record = JSON.parse(readFileSync(OUT, "utf8"));
const DASHES = /—|–| - /;

function hasCommit(sha: string): boolean {
  try {
    execFileSync("git", ["cat-file", "-e", `${sha}^{commit}`], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

describe("model-record.json", () => {
  it("matches the builder's output exactly", () => {
    const fresh = build();
    delete (fresh as any).checks;
    expect(record).toEqual(JSON.parse(JSON.stringify(fresh)));
  });

  it("fails loudly when a figure disagrees with its source", () => {
    expect(() => expectEqual("C2 May 2026", 1764, 1765)).toThrow(/source says 1764, record holds 1765/);
    expect(missingNumbers("9,135 against 9,146", "C2 9,135 and L0 9,146")).toEqual([]);
    expect(missingNumbers("9,136 against 9,146", "C2 9,135 and L0 9,146")).toEqual(["9,136"]);
  });

  it("carries no build-clock timestamp", () => {
    const text = readFileSync(OUT, "utf8");
    expect(text).not.toMatch(/generated_at|built_at|\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
  });

  it("has no em dash, en dash or spaced hyphen anywhere a reader sees", () => {
    expect(DASHES.test(readFileSync(OUT, "utf8"))).toBe(false);
  });

  it("names a known source for every figure", () => {
    const known = (key: string | null) =>
      key == null ||
      (key.startsWith("research:") ? Boolean(record.research_figures[key.slice(9)]) : Boolean(record.sources[key]));
    for (const t of record.tests) {
      for (const side of [t.live, t.backtest]) {
        if (side.called != null || side.from_ledger) expect(side.source, `${t.id} ${side.label}`).toBeTruthy();
        expect(known(side.source), `${t.id} ${side.source}`).toBe(true);
      }
    }
    for (const st of record.stages) {
      expect(known(st.source), st.id).toBe(true);
      for (const c of st.cells) {
        expect(c.source, `${st.id} ${c.measure}`).toBeTruthy();
        expect(known(c.source), `${st.id} ${c.source}`).toBe(true);
      }
    }
    for (const m of record.rivals) for (const r of m.rows) expect(known(r.source), `${m.id} ${r.forecaster}`).toBe(true);
    expect(known(record.year_by_year.source)).toBe(true);
    for (const s of Object.values(record.sources) as any[]) {
      for (const field of ["publisher", "title", "location", "detail", "date"]) expect(s[field], `${s.title} ${field}`).toBeTruthy();
      if (s.publisher === "UK Elections" && !s.location.includes(".")) throw new Error(`${s.title}: location is not a file`);
      if (s.publisher === "UK Elections") expect(existsSync(s.location), s.location).toBe(true);
    }
  });

  it("links every study to its pull request and its results file", () => {
    for (const s of record.studies) {
      expect(["pass", "fail"]).toContain(s.verdict);
      expect(s.url).toMatch(/\/pull\/\d+$/);
      if (s.merged) expect(existsSync(s.source_file), s.source_file).toBe(true);
      else expect(s.commit, s.id).toMatch(/^[0-9a-f]{7,40}$/);
    }
    expect(record.studies.some((s: any) => s.verdict === "fail")).toBe(true);
  });

  it("names a branch, commit, file and field for every unmerged research figure", () => {
    for (const [key, r] of Object.entries(record.research_figures) as [string, any][]) {
      for (const field of ["branch", "commit", "file", "path", "pr", "url"]) expect(r[field], `${key} ${field}`).toBeTruthy();
      if (hasCommit(r.commit)) {
        const text = execFileSync("git", ["show", `${r.commit}:${r.file}`]).toString("utf8");
        const value = r.path.split(".").reduce((o: any, k: string) => o?.[k], JSON.parse(text));
        expect(value, key).toBe(r.value);
      }
    }
  });

  it("states each live and back-test figure against its source file on main", () => {
    const lfl = JSON.parse(readFileSync("data/transparency/may-2026-like-for-like.json", "utf8"));
    const wards = record.tests.find((t: any) => t.id === "council-wards");
    expect(wards.live.called).toBe(lfl.live.vote_leader.correct);
    expect(wards.live.of).toBe(lfl.live.vote_leader.wards);
    const rebuild = JSON.parse(readFileSync("research/ward-model-2026-11/results/rebuild_bridge_level_summary_corrected.json", "utf8"));
    expect(wards.backtest.called).toBe(rebuild.sets.scheduled_2026.arms.c2.leader_correct);
    const ge = record.tests.find((t: any) => t.id === "westminster");
    expect(ge.live.called).toBeNull();
    expect([ge.backtest.called, ge.backtest.of]).toEqual([503, 649]);
  });
});

describe("live and back-test never share a style", () => {
  it("keeps every back-test stage out of the live kind", () => {
    for (const st of record.stages) {
      if (st.kind !== "live") for (const c of st.cells) expect(c.kind ?? st.kind, `${st.id} ${c.measure}`).not.toBe("live");
    }
    const liveStages = record.stages.filter((s: any) => s.kind === "live");
    expect(liveStages.map((s: any) => s.id)).toEqual(["published-2026"]);
    for (const { rows } of stageCharts(record)) {
      for (const r of rows) if (r.kind === "live") expect(r.label).toBe("Published engine, 7 May 2026");
      for (const r of rows) if (r.kind !== "live") expect(r.word ?? "").not.toMatch(/\blive\b/);
    }
  });

  it("maps research rows in the rival charts to the back-test kind", () => {
    for (const { m, rows } of rivalCharts(record)) {
      m.rows.forEach((src: any, i: number) => {
        if (src.kind === "site_backtest") expect(rows[i].kind, `${m.id} ${src.forecaster}`).toBe("backtest");
        if (/research/i.test(src.forecaster)) expect(src.kind, `${m.id} ${src.forecaster}`).toBe("site_backtest");
      });
    }
  });

  it("labels the by-election back-test from the retrospective ledger only", () => {
    const by = record.tests.find((t: any) => t.id === "council-byelections");
    expect(by.live.from_ledger).toBe("live");
    expect(by.backtest.from_ledger).toBe("retrospective");
    const board = {
      live: [{ forecaster: "uk-elections", score: { called: 3, contests: 5 }, pending: 1 }],
      retrospective: [{ forecaster: "uk-elections-research-model", score: { called: 4, contests: 6 } }],
    };
    expect(resolveLedgerSide(by.live, board)).toMatchObject({ called: 3, of: 5 });
    expect(resolveLedgerSide(by.backtest, board)).toMatchObject({ called: 4, of: 6 });
    expect(resolveLedgerSide(by.backtest, { live: board.live, retrospective: [] })).toMatchObject({ called: null });
  });

  const html = "dist/forecast-record/index.html";
  it.skipIf(!existsSync(html))("renders no back-test element in the live style (built page)", () => {
    const page = readFileSync(html, "utf8");
    // Every back-test bar row carries the back-test class and word, never the live class.
    const rows = [...page.matchAll(/<li class="([^"]*)" data-kind="backtest"/g)];
    expect(rows.length).toBeGreaterThan(10);
    const boxes = [...page.matchAll(/<div class="test-backtest[^"]*" data-kind="backtest"/g)];
    expect(boxes.length).toBe(record.tests.length);
    for (const m of rows) {
      expect(m[1]).toContain("record-row--backtest");
      expect(m[1]).not.toContain("record-row--live");
    }
    // Back-test boxes on the cards never contain a StatCard.
    for (const m of page.matchAll(/<div class="test-backtest[^"]*" data-kind="backtest"[^>]*>([\s\S]*?)<\/div>/g)) {
      expect(m[1]).not.toContain("stat-card");
      expect(m[1]).toContain("Back-test");
    }
    expect(page).not.toMatch(/most accurate model|the most accurate/i);
  });
});

describe("the page with no rival rows", () => {
  it("renders no rival chart and still shapes every other section", () => {
    const empty = { ...record, rivals: record.rivals.map((m: any) => ({ ...m, rows: [] })) };
    expect(rivalCharts(empty)).toEqual([]);
    expect(stageCharts(empty).length).toBe(record.measures.length);
    expect(cite(empty, "yougov_2026").text).toBe("YouGov (2026)");
  });

  it("keeps the by-election and general election placeholders empty until a source is recorded", () => {
    const ids = rivalCharts(record).map((c) => c.m.id);
    for (const id of ["byelections", "general-elections"]) {
      const m = record.rivals.find((x: any) => x.id === id);
      expect(m).toBeTruthy();
      expect(ids.includes(id)).toBe(m.rows.length > 0);
    }
  });
});

describe("opening summary", () => {
  it("names live and back-test figures as such, names no one and claims nothing", () => {
    const tests = record.tests.map((t: any) =>
      t.id === "council-byelections" ? { ...t, live: { ...t.live, called: 27, of: 57 } } : t,
    );
    const text = forecastRecordSummary(tests).join(" ");
    expect(text).toContain("back-tests");
    expect(text).not.toContain("68.5");
    expect(text).toContain("1,623 of 2,897");
    expect(text).toContain("27 of 57");
    expect(DASHES.test(text)).toBe(false);
    expect(text).not.toMatch(/most accurate|best forecaster/i);
    expect(text).not.toMatch(/Pack|English|Pickup/);
  });
});

describe("May 2026 published forecast on other forecasters' measures", () => {
  it.skipIf(!hasCommit("5e85c84"))("matches the scorer's output", async () => {
    const { score } = await import("../scripts/score-may-2026-national-measures.mjs");
    const file = JSON.parse(readFileSync("data/transparency/may-2026-national-measures.json", "utf8"));
    expect(file).toEqual(JSON.parse(JSON.stringify(score())));
  });

  it("is the figure the record states", () => {
    const file = JSON.parse(readFileSync("data/transparency/may-2026-national-measures.json", "utf8"));
    const seats = record.rivals.find((m: any) => m.id === "seat-totals").rows.find((r: any) => r.kind === "site_live");
    expect(seats.value).toBe(file.seat_totals.rmse_five);
    expect(file.seat_totals.seats_scored).toBe(file.seat_totals.seats_in_results_file);
  });
});

describe("links to the page", () => {
  it("is linked from the homepage record line, the footer and the scoreboard, and is in the sitemap list", () => {
    expect(readFileSync("src/pages/index.astro", "utf8")).toContain('href="/forecast-record/"');
    expect(readFileSync("src/layouts/BaseLayout.astro", "utf8")).toContain('href="/forecast-record/"');
    expect(readFileSync("src/pages/by-elections/scoreboard.astro", "utf8")).toContain('href="/forecast-record/"');
    expect(readFileSync("src/lib/site.ts", "utf8")).toContain('"/forecast-record/",');
    expect(readFileSync("src/lib/ogEntries.ts", "utf8")).toContain('slug: "forecast-record"');
    expect(path.basename("src/pages/forecast-record.astro")).toBe("forecast-record.astro");
  });
});
