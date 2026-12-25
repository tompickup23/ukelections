// The "next general election" page keeps one table per year, newest first.
// Reading only the first would drop every 2026 row the day a 2027 table opens.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "..");
let dir;
let series;
let latest;

beforeAll(() => {
  // The script writes beside itself, so it runs from a throwaway copy.
  dir = mkdtempSync(path.join(tmpdir(), "uke-refresh-"));
  cpSync(path.join(ROOT, "scripts/refresh-polling.mjs"), path.join(dir, "scripts/refresh-polling.mjs"));
  cpSync(path.join(ROOT, "scripts/lib"), path.join(dir, "scripts/lib"), { recursive: true });
  // polls-after-join.mjs, which the refresh imports, reads this extractor.
  cpSync(path.join(ROOT, "scripts/extract-wikipedia-polls.mjs"), path.join(dir, "scripts/extract-wikipedia-polls.mjs"));
  cpSync(path.join(ROOT, "package.json"), path.join(dir, "package.json"));
  mkdirSync(path.join(dir, "data/polling"), { recursive: true });
  const run = spawnSync(process.execPath, [
    "--import", pathToFileURL(path.join(ROOT, "tests/helpers/refresh-polling-offline.mjs")).href,
    path.join(dir, "scripts/refresh-polling.mjs"),
  ], {
    encoding: "utf8",
    env: {
      ...process.env,
      UKE_TEST_NOW: "2027-01-05T12:00:00Z",
      UKE_TEST_WIKITEXT: path.join(ROOT, "tests/fixtures/westminster-polls-two-years.wikitext"),
    },
  });
  expect(run.status, run.stderr).toBe(0);
  series = JSON.parse(readFileSync(path.join(dir, "data/polling/timeseries.json"), "utf8"));
  latest = JSON.parse(readFileSync(path.join(dir, "data/polling/latest.json"), "utf8"));
}, 30000);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("refresh-polling with one table per year", () => {
  it("reads every year table and no sub-national table", () => {
    // Delta has a United Kingdom sample, so it is left out.
    expect(series.polls.map((p) => p.pollster)).toEqual(["Epsilon", "Gamma", "Beta", "Alpha"]);
  });

  it("averages the 14 days across the year boundary", () => {
    expect(latest.sources.uk_westminster.polls_used).toBe(3);
    expect(latest.sources.uk_westminster.fieldwork_window).toEqual({ earliest: "2026-12-30", latest: "2027-01-04" });
  });

  it("reads a table with no Restore Britain column without taking Lead as Others", () => {
    const poll = series.polls.find((p) => p.pollster === "Epsilon");
    expect(poll.shares.Other).toBeCloseTo(0.03, 10);
    expect(poll.shares["Reform UK"]).toBeCloseTo(0.29, 10);
    expect(poll).not.toHaveProperty("restore_britain_reported");
  });
});
