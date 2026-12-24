// The Great Britain series takes Great Britain samples only. A United Kingdom
// row must not get in, and a Great Britain row written another way, or one of
// the odd rows the parser once lost, must not fall out.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sampleArea } from "../scripts/lib/poll-sample-area.mjs";
import { normaliseRoadTo326Poll } from "../scripts/lib/polling-reconciliation.mjs";
import { extractPolls } from "../scripts/extract-wikipedia-polls.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

const SHARES = ["25%", "20%", "25%", "11%", "11%", "3%", "1%", "2%", "2%"];
const row = (date, pollster, area, shares = SHARES) =>
  ["|-", `|${date}`, `|${pollster}`, "|N/A", `|${area}`, "|2,000", ...shares.map((s) => `|${s}`), "|0"].join("\n");
const days = (d) => `{{opdrts|${d}|${d}|Dec|2026}}`;
const party = (code) => `! class="unsortable"|[[X|${code}]]`;

const WIKITEXT = [
  "=== 2026 ===",
  '{| class="wikitable sortable"',
  ...["Date(s)", "Pollster", "Client", "Area", "Sample"].map((name) => `! rowspan="2"|${name}`),
  ...["Lab", "Con", "Ref", "LD", "Grn", "SNP", "PC", "RB"].map(party),
  "! Others", "! Lead",
  row(days(22), "UkOne", "UK"),
  row(days(21), "UkTwo", "United Kingdom"),
  row(days(20), "UkThree", "{{abbr|U.K.|United Kingdom}}"),
  row(days(19), "Plain", "GB"),
  row(days(18), "Spelled", "[[Great Britain]]"),
  row(days(17), "Dotted", "G.B."),
  row(days(16), "Unstated", "{{tba}}"),
  row("{{opdrts|10|12|Sept|2026}}", "Sept", "GB"),
  row('data-sort-value="2026-09-11" | 8 Aug \u2013 11 Sep', "TextDated (MRP)", "GB"),
  row(days(15), "Blanks", "GB", ["25%", "20%", "25%", "11%", "11%", "{{sdash}}", "{{sdash}}", "{{sdash}}", "8%"]),
  row(days(14), "OneLine", "GB", ["25%", "20%", "25%", "11%", "11%", "3%||1%||2%", "2%"]),
  "|}",
  "",
].join("\n");

let dir;
const read = (file) => JSON.parse(readFileSync(path.join(dir, "data/polling", file), "utf8"));

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "uke-area-"));
  for (const file of ["scripts/refresh-polling.mjs", "scripts/lib", "scripts/extract-wikipedia-polls.mjs", "package.json"]) {
    cpSync(path.join(ROOT, file), path.join(dir, file), { recursive: true });
  }
  mkdirSync(path.join(dir, "data/polling"), { recursive: true });
  writeFileSync(path.join(dir, "page.wikitext"), WIKITEXT);
  const run = spawnSync(process.execPath, [
    "--import", pathToFileURL(path.join(ROOT, "tests/helpers/refresh-polling-offline.mjs")).href,
    path.join(dir, "scripts/refresh-polling.mjs"),
  ], {
    encoding: "utf8",
    env: { ...process.env, UKE_TEST_NOW: "2026-12-24T12:00:00Z", UKE_TEST_WIKITEXT: path.join(dir, "page.wikitext") },
  });
  expect(run.status, run.stderr).toBe(0);
}, 30000);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("sample area rule", () => {
  it.each(["GB", "G.B.", "Great Britain", "great britain", "GB only", "Great&nbsp;Britain"])("reads %s as Great Britain", (text) => {
    expect(sampleArea(text)).toBe("GB");
  });
  it.each(["UK", "U.K.", "United Kingdom", "UK (GB and NI)"])("reads %s as United Kingdom", (text) => {
    expect(sampleArea(text)).toBe("UK");
  });
  it.each(["", "NI", "Scotland", undefined])("reads %s as neither", (text) => {
    expect(sampleArea(text)).toBeNull();
  });
});

describe("refresh-polling keeps the series to Great Britain", () => {
  it("lets in no United Kingdom row and loses no Great Britain row", () => {
    const names = read("timeseries.json").polls.map((p) => p.pollster).sort();
    expect(names).toEqual(["Blanks", "Dotted", "OneLine", "Plain", "Sept", "Spelled", "TextDated (MRP)"]);
  });

  it("applies the same rule to the average and the current records", () => {
    expect(read("latest.json").sources.uk_westminster.polls_used).toBe(5);
    expect(read("current-polls.json").records.map((r) => r.pollster).sort()).toEqual(["Blanks", "Dotted", "OneLine", "Plain", "Spelled"]);
  });

  it("records every row it leaves out, with the area as stated", () => {
    expect(read("left-out-of-gb-series.json").rows.map((r) => [r.pollster, r.area_as_stated, r.reason])).toEqual([
      ["UkOne", "UK", "United Kingdom sample"],
      ["UkTwo", "United Kingdom", "United Kingdom sample"],
      ["UkThree", "{{abbr|U.K.|United Kingdom}}", "United Kingdom sample"],
      ["Unstated", "{{tba}}", "sample area not stated"],
    ]);
  });
});

describe("the other readers of a sample area", () => {
  it("keeps an unusually spelled Great Britain row in the barometer's extract", () => {
    const polls = extractPolls(WIKITEXT, { from: "2026-12-17", to: "2026-12-18" });
    expect(polls.map((p) => [p.pollster, p.area])).toEqual([["Dotted", "GB"], ["Spelled", "GB"]]);
  });

  it("refuses a United Kingdom record from the source-linked archive", () => {
    const record = { area: "UK", fieldwork_end: "2026-12-20", publication_date: "2026-12-21", pollster: "A", source_url: "https://example.org", shares: { lab: 30, con: 22, ref: 22, ld: 10, green: 10, snp: 3, pc: 1, other: 2 } };
    expect(normaliseRoadTo326Poll(record)).toBeNull();
    expect(normaliseRoadTo326Poll({ ...record, area: "G.B." })).not.toBeNull();
  });
});
