import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { tallyPeriod } from "../scripts/lib/byelection-tally.mjs";
import { OWN_ROW_CONTESTS, loadTallyData, loadTallyViews, mainTally } from "../src/lib/byElectionTally";
import { YEAR_INDEX_CONTESTS, isIndexedYear } from "../src/lib/byElections";
import {
  INDEX_FROM, PARTY_INDEX_PATH, getTallyPartyPaths, partyPagePath, smallerNames, tallyParties,
} from "../src/lib/tallyParties";
import { CONTINUING_COUNTIES, FORMER_COUNTIES, councilIdentity } from "../src/lib/councilByElections";
import { partySlug } from "../src/lib/partySlug";
import { LOADED_WORDS } from "./loaded-words.mjs";

const data = loadTallyData();
const parties = tallyParties();
const record = data.contests.filter((c) => c.date >= data.countsFrom && c.date <= data.asAt);
/** The tally table's own count for the whole record. */
const table = tallyPeriod(record, { id: "record", counts_from: data.countsFrom, end_date: data.asAt }, data.asAt);
const live = mainTally() !== null;

describe.skipIf(!live)("party pages of the by-election tally", () => {
  it("gives every party with enough contests a page, in alphabetical order, and no other", () => {
    const expected = table.parties
      .filter((r: any) => r.party !== "Independent" && r.party !== "Other" && r.contests_stood >= OWN_ROW_CONTESTS)
      .map((r: any) => r.party).sort();
    expect(parties.map((p) => p.key)).toEqual(expected.sort((a: string, b: string) => a.localeCompare(b, "en-GB")));
    expect(new Set(parties.map((p) => p.path)).size).toBe(parties.length);
    for (const p of parties) {
      expect(p.path).toBe(`${PARTY_INDEX_PATH}${partySlug(p.key)}/`);
      expect(partyPagePath(p.key)).toBe(p.path);
    }
    for (const key of ["Independent", "Other"]) expect(partyPagePath(key)).toBeNull();
    // No starting point can take an address in the party folder.
    expect(loadTallyViews().filter((v) => v.path.startsWith(PARTY_INDEX_PATH))).toEqual([]);
  });

  it("prints the figures of the tally table for the same range", () => {
    for (const p of parties) {
      const row = table.parties.find((r: any) => r.party === p.key)!;
      expect([p.seats, p.stood, p.contestsWon], p.key).toEqual([row.seats, row.contests_stood, row.contests_won]);
      expect(p.years.reduce((n, y) => n + y.seats, 0), p.key).toBe(row.seats);
      expect(p.years.reduce((n, y) => n + y.stood, 0), p.key).toBe(row.contests_stood);
      expect(p.councils.reduce((n, c) => n + c.seats, 0), p.key).toBe(row.seats);
      expect(p.nations.filter((r) => !r.sub).reduce((n, r) => n + r.seats, 0), p.key).toBe(row.seats);
      for (const start of p.starts) {
        const own = loadTallyViews().find((v) => v.path === start.path)!.rows.find((r) => r.party === p.key);
        expect([start.seats, start.stood], `${p.key} ${start.label}`).toEqual([own?.seats ?? 0, own?.contestsStood ?? 0]);
      }
      if (p.changes) {
        expect(p.changes.won - p.changes.defended, p.key).toBe(p.changes.net);
        expect(p.changes.gained - p.changes.lost, p.key).toBe(p.changes.net);
        expect(p.changes.held + p.changes.gained, p.key).toBe(p.changes.won);
      }
    }
  });

  it("lists each council once, and a former county council apart from the council that took its name", () => {
    for (const p of parties) {
      const names = p.councils.map((c) => c.name);
      expect(new Set(names).size, p.key).toBe(names.length);
      expect(names, p.key).not.toContain("Shepway");
    }
    const early = record.filter((c) => c.council_slug === "dorset" && c.date < "2019-04-01");
    expect(councilIdentity(early[0]).key).not.toBe(councilIdentity({ ...early[0], date: "2024-01-01" }).key);
  });

  it("files no contest as a county council's once the council is a single one", () => {
    const from: Record<string, string> = { ...FORMER_COUNTIES, ...CONTINUING_COUNTIES };
    const wrong = record.filter((c) => from[c.council_slug] && (c.tier === "county_council") !== (c.date < from[c.council_slug]));
    expect(wrong.map((c) => c.ballot_paper_id)).toEqual([]);
  });

  it("dates a party's description by the years it stood", () => {
    for (const p of parties) {
      const [a, b] = [p.first.slice(0, 4), p.last.slice(0, 4)];
      expect(p.description, p.key).toContain(a === b ? `, ${a}:` : `, ${a} to ${b}:`);
    }
  });

  it("indexes every party on the same rule, whatever else is indexed", () => {
    const since = (key: string) => record.filter((c) => c.date >= INDEX_FROM && c.parties_standing.some((x) => x.party === key)).length;
    for (const p of parties) expect(p.indexed, p.key).toBe(since(p.key) >= OWN_ROW_CONTESTS);
    expect(getTallyPartyPaths()).toEqual([PARTY_INDEX_PATH, ...parties.filter((p) => p.indexed).map((p) => p.path)]);
  });

  it("holds a new year page back until it lists enough contests", () => {
    const days = (year: string, n: number) => Array.from({ length: n }, () => `${year}-01-07`);
    expect(isIndexedYear("2027", days("2027", 1))).toBe(false);
    expect(isIndexedYear("2027", days("2027", YEAR_INDEX_CONTESTS))).toBe(true);
    expect(isIndexedYear("2023", days("2023", 100))).toBe(false);
    for (const y of ["2024", "2025", "2026"]) expect(isIndexedYear(y), y).toBe(true);
  });

  it("writes plain text with no dash, no person's name and no loaded word", () => {
    const holders = JSON.parse(readFileSync("data/contests/local-byelection-holder-records.json", "utf8"));
    const members = [...new Set([...JSON.stringify(holders).matchAll(/"member":"([^"]+ [^"]+)"/g)].map((m) => m[1]))];
    expect(members.length).toBeGreaterThan(100);
    const leaders = /Starmer|Sunak|Burnham|Farage|Badenoch|Davey|Polanski|Denyer|Ramsay|Sturgeon|Swinney|Yousaf|ap Iorwerth|Rupert Lowe|Galloway|Corbyn/;
    for (const p of parties) {
      const copy = [p.title, p.description, p.h1, p.sentence, p.changes?.coverage, p.card.eyebrow, p.card.headline, p.card.subline].filter(Boolean).join(" ");
      expect(copy, p.key).not.toMatch(/[\u2013\u2014]| - /);
      expect(copy, p.key).not.toMatch(LOADED_WORDS);
      expect(copy, p.key).not.toMatch(leaders);
      for (const name of members) expect(copy.includes(name), `${p.key}: a member's name`).toBe(false);
      expect(p.title.length, p.title).toBeLessThanOrEqual(60);
      expect(p.description.length, p.description).toBeLessThanOrEqual(155);
    }
    for (const key of ["title", "description", "sentence"] as const) expect(new Set(parties.map((p) => p[key])).size, key).toBe(parties.length);
  });

  it("names every other ballot name once in the list, and none that has a page", () => {
    const { others, independents } = smallerNames();
    const names = [...others, ...independents].map((r) => r.label);
    expect(new Set(names).size).toBe(names.length);
    for (const r of others) expect(r.stood, r.label).toBeLessThan(OWN_ROW_CONTESTS);
    for (const p of parties) for (const label of p.labels) expect(names, label).not.toContain(label);
  });
});
