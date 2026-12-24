import { describe, expect, it } from "vitest";
import { loadTallyData } from "../src/lib/byElectionTally";
import {
  ABOLISHED_WITHOUT_PAGE, COUNTIES_WITHOUT_PAGE, MIN_COUNCIL_CONTESTS, councilRecord, councilContestRows, placeContest,
} from "../src/lib/councilByElections";
import { readFileSync } from "node:fs";
import { uncoveredCouncils } from "../src/lib/nextElections";

const data = loadTallyData();
const covered = new Map<string, string>();
for (const w of JSON.parse(readFileSync("data/identity/wards-may-2026.json", "utf8")).wards) if (w.tier === "local" || w.tier === "mayor") covered.set(w.council_slug, w.council_name);
const pages = new Map<string, string>([...covered, ...uncoveredCouncils(new Set(covered.keys())).map((r) => [r.slug, r.name] as [string, string])]);
const records = [...pages].map(([slug, name]) => ({ slug, name, record: councilRecord(slug, name, data) }));
const inScope = data.contests.filter((c) => c.date <= data.asAt);

describe("council pages and the by-election record", () => {
  it("puts every contest on exactly one council page, or in a listed remainder", () => {
    const shown = records.flatMap((r) => r.record?.contests.map((c) => c.ballot_paper_id) ?? []);
    const left = inScope.filter((c) => placeContest(c).remainder);
    expect(new Set(shown).size).toBe(shown.length);
    expect(shown.length + left.length).toBe(inScope.length);
    const all = new Set([...shown, ...left.map((c) => c.ballot_paper_id)]);
    expect(inScope.filter((c) => !all.has(c.ballot_paper_id)).map((c) => c.ballot_paper_id)).toEqual([]);
  });

  it("counts on each page what the record holds for that council", () => {
    const want = new Map<string, number>();
    for (const c of inScope) {
      const { page } = placeContest(c);
      if (page) want.set(page, (want.get(page) || 0) + 1);
    }
    for (const { slug, record } of records) expect([slug, record?.contests.length ?? 0]).toEqual([slug, want.get(slug) ?? 0]);
  });

  it("lists as left out only councils with contests and no page", () => {
    const slugs = new Set(inScope.map((c) => c.council_slug));
    for (const slug of [...ABOLISHED_WITHOUT_PAGE, ...COUNTIES_WITHOUT_PAGE]) {
      expect([slug, slugs.has(slug), pages.has(slug)]).toEqual([slug, true, false]);
    }
  });

  it("keeps the former county councils off the new councils' pages, and says so", () => {
    for (const [slug, before] of [["dorset", "2019-04-01"], ["buckinghamshire", "2020-04-01"]]) {
      const record = councilRecord(slug, pages.get(slug)!, data)!;
      expect(record.from >= before).toBe(true);
      expect(record.sentences.join(" ")).toContain("not counted here");
    }
  });

  it("writes sentences with no dashes and no name from a ballot label", () => {
    const smaller = new Set(data.contests.flatMap((c) => c.parties_standing).filter((p) => p.party === "Other").map((p) => p.label));
    for (const { slug, record } of records) {
      for (const s of record?.sentences ?? []) {
        expect([slug, /[\u2013\u2014]| - /.test(s)]).toEqual([slug, false]);
        // "Independent" is also how a label reads; the sentence says "independent candidates".
        expect([slug, [...smaller].filter((label) => label.includes(" ") && s.includes(label))]).toEqual([slug, []]);
      }
    }
  });

  it("gives a council with few contests no count by party", () => {
    for (const { slug, record } of records) {
      if (!record || record.contests.length >= MIN_COUNCIL_CONTESTS) continue;
      expect([slug, record.ranked, record.sentences.some((s) => s.startsWith("Seats won:"))]).toEqual([slug, false, false]);
    }
    expect(records.some((r) => r.record?.contests.length === 1)).toBe(true);
  });

  it("counts every party that stood, most seats first, adding up to the seats filled", () => {
    for (const { record } of records) {
      if (!record) continue;
      expect(record.parties.reduce((n, p) => n + p.seats, 0)).toBe(record.seats);
      expect(record.parties.map((p) => p.seats)).toEqual(record.parties.map((p) => p.seats).sort((a, b) => b - a));
    }
  });

  it("links a ward only where the council has a page for it", () => {
    const record = councilRecord("lancaster", "Lancaster", data)!;
    const rows = councilContestRows(record, "lancaster", new Set([record.contests[0].ward_slug]), new Map());
    expect(rows.length).toBe(record.contests.length);
    expect(rows[0].wardHref).toBe(`/seats/lancaster/${record.contests[0].ward_slug}/`);
    expect(rows.filter((r) => r.wardHref).every((r) => r.wardHref === rows[0].wardHref)).toBe(true);
  });
});
