/**
 * The mechanical half of docs/comparison-publication-rules.md. Each block names
 * the rule it checks. The rest of the rules need a person.
 */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BASIS_WORD, homeEligible, homeRecord, loadModelRecord, rivalCharts } from "../src/lib/forecastRecord";
import { ACCURACY_HEADLINE, ACCURACY_OUT_OF_SAMPLE, ACCURACY_POLLING_DAY } from "../src/lib/accuracy-headline";

const record = loadModelRecord();
const rivalRows = (record.rivals || []).flatMap((m: any) => (m.rows || []).map((r: any) => ({ m, r })));
const others = rivalRows.filter(({ r }: any) => r.kind === "rival");

describe("R2, R4, R5: every other forecaster's figure is labelled and sourced", () => {
  it("has rows to check", () => {
    expect(others.length).toBeGreaterThan(10);
  });

  const cases: [string, any][] = others.map(({ m, r }: any) => [`${m.id}: ${r.forecaster}`, r]);
  it.each(cases)("%s", (_name, r) => {
    expect(Object.keys(BASIS_WORD)).toContain(r.basis);
    if (r.basis === "competitor_assessment") expect(r.assessed_by).toBeTruthy();
    const s = record.sources?.[r.source];
    expect(s, `source ${r.source}`).toBeTruthy();
    for (const f of ["publisher", "title", "date", "url", "accessed"]) expect(s[f], `${r.source}.${f}`).toBeTruthy();
    expect(r.display).toBeTruthy();
    expect(String(r.display)).not.toMatch(/~|about|approx/i);
    expect(r.coverage).toBeTruthy();
  });

  it("every site row says whether it is the published forecast or a back-test", () => {
    for (const { r } of rivalRows as any[]) expect(["rival", "site_live", "site_backtest"]).toContain(r.kind);
  });

  it("no rival row renders without its basis words", () => {
    for (const { rows } of rivalCharts(record)) {
      for (const row of rows.filter((x) => x.kind === "rival")) expect(row.word).toMatch(/^other forecaster, /);
    }
  });
});

describe("R11: figures from hosts that bar AI agents stay marked as carried", () => {
  const barred = Object.entries(record.sources).filter(([, s]: any) => s.robots_bars_ai).map(([k]) => k);

  it("knows the two barred hosts", () => {
    expect(barred.sort()).toEqual(["pollcheck_postmortem", "week_in_polls_2026"]);
  });

  it("every row from a barred host carries its carried date", () => {
    for (const { r } of others as any[]) if (barred.includes(r.source)) expect(r.carried).toBeTruthy();
  });

  it("no carried or barred row, and no competitor's figure about another, can reach the homepage", () => {
    for (const { r } of others as any[]) {
      if (r.carried || barred.includes(r.source) || r.basis === "competitor_assessment") expect(homeEligible(record, r)).toBe(false);
    }
  });
});

describe("R1, R3, R6: the homepage block", () => {
  const tests = homeRecord(record);

  it("shows the published record first for every test", () => {
    for (const t of tests) expect(t.record[0].kind).toBe("live");
  });

  it("labels every back-test as one", () => {
    for (const t of tests) for (const row of t.record.filter((x) => x.kind === "backtest")) expect(row.word).toMatch(/back-test/);
  });

  it("has one comparison for wards, by-elections and Westminster", () => {
    for (const id of ["council-wards", "council-byelections", "westminster"]) {
      expect(tests.find((t) => t.id === id)?.comparison, id).toBeTruthy();
    }
  });

  it("says the figures are not on the same basis unless every row is comparable", () => {
    for (const t of tests) {
      if (!t.comparison) continue;
      const picked = record.rivals.flatMap((m: any) => m.rows).filter((r: any) => r.home === t.id && r.kind === "rival");
      expect(t.comparison.sameBasis).toBe(picked.every((r: any) => r.comparable_with_uke === true));
    }
  });
});

describe("R14: the nav headline reads from the forecast record", () => {
  it("matches the council-wards test", () => {
    const w = record.tests.find((t: any) => t.id === "council-wards").live;
    expect(ACCURACY_OUT_OF_SAMPLE.called).toBe(w.locked.called);
    expect(ACCURACY_POLLING_DAY.called).toBe(w.called);
    expect(ACCURACY_HEADLINE).toContain(((100 * w.locked.called) / w.locked.of).toFixed(1));
    expect(ACCURACY_HEADLINE).toContain(((100 * w.called) / w.of).toFixed(1));
  });
});

// R7: no superlatives about our own forecasts. A line that disclaims one ("no claim") is allowed.
const BANNED = [
  /most accurate/i,
  /more accurate than/i,
  /best forecast/i,
  /best[- ]performing/i,
  /number one/i,
  /\bno\. ?1\b/i,
  /unrivalled/i,
  /unbeatable/i,
  /world[- ]class/i,
  /industry[- ]leading/i,
  /\bwe beat\b/i,
  /\boutperform(s|ed)? (every|all|the) (other )?forecast/i,
];
const allowed = (line: string) => /no claim|make[s]? none|makes no claim/i.test(line);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(astro|ts|js|mjs)$/.test(name)) out.push(p);
  }
  return out;
}

describe("R7: no superlatives", () => {
  const files = [...walk("src"), "scripts/build-model-record.mjs", "scripts/build-accuracy-headline.mjs"];

  it.each(files.map((f) => [f]))("%s", (f) => {
    const hits = readFileSync(f, "utf8")
      .split("\n")
      .filter((line) => !allowed(line) && BANNED.some((re) => re.test(line)));
    expect(hits).toEqual([]);
  });

  const built = ["dist/index.html", "dist/forecast-record/index.html"].filter((f) => existsSync(f));
  it.skipIf(built.length === 0).each(built.map((f) => [f]))("rendered %s", (f) => {
    const text = readFileSync(f, "utf8").replace(/<[^>]+>/g, " ");
    const sentences = text.split(/(?<=[.!?])\s+/).filter((x) => !allowed(x));
    for (const re of BANNED) expect(sentences.filter((x) => re.test(x))).toEqual([]);
  });

  it.skipIf(!existsSync("dist/index.html"))("the built homepage says the figures are not on the same basis", () => {
    expect(readFileSync("dist/index.html", "utf8")).toContain("These figures are not on the same basis.");
  });
});
