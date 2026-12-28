import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyCorrection, applyCorrections } from "../scripts/lib/may-2026-corrections.mjs";

const read = (p) => JSON.parse(readFileSync(p, "utf8"));
const file = read("data/results/may-2026/council-corrections.json");
const { by_ballot: rows } = read("data/results/may-2026/local-and-mayor.merged.json");
const id = (s) => `local.${s}.2026-05-07`;
const votes = (s, name) => rows[id(s)].candidates.find((c) => c.name.toLowerCase().includes(name.toLowerCase()))?.votes;

describe("May 2026 results corrections", () => {
  it("is applied in full to the published results file", () => {
    const again = Object.fromEntries(Object.keys(file.corrections).map((k) => [k, rows[k]]));
    for (const [k, c] of Object.entries(file.corrections)) {
      expect(again[k].correction.what_was_wrong, k).toBe(c.what_was_wrong);
      if (c.candidates) expect(again[k].candidates, k).toEqual(c.candidates);
      for (const p of c.patches || []) {
        expect(again[k].candidates.some((x) => Object.entries({ ...p.find, ...p.set }).every(([f, v]) => x[f] === v)), `${k} ${JSON.stringify(p)}`).toBe(true);
      }
    }
  });

  it("marks as many candidates elected as there were seats, and the shares add up", () => {
    for (const k of Object.keys(file.corrections)) {
      const r = rows[k];
      if (!file.corrections[k].candidates) continue;
      expect(r.candidates.filter((c) => c.elected).length, k).toBe(r.winner_count);
      expect(Object.values(r.vote_shares).reduce((a, b) => a + b, 0), k).toBeCloseTo(1, 9);
    }
  });

  it("holds the declared counts that were wrong before", () => {
    expect(votes("east-sussex.bexhill-east", "Kenward")).toBe(1267);
    expect(votes("essex.dunmow", "Merifield")).toBe(829);
    expect(votes("hampshire.itchen-valley", "Biddle")).toBe(1807);
    expect(votes("wolverhampton.bushbury-north", "Lawrence")).toBe(1635);
  });

  it("has Labour holding Redbridge with 43 of 63 seats", () => {
    const c = read("data/results/may-2026/council-control.json").councils.find((x) => x.council_slug === "redbridge");
    expect(c.control.controlling_party).toBe("lab");
    expect(c.may7_wins.by_party).toMatchObject({ lab: 43, other: 9, con: 5, green: 5, ref: 1 });
  });

  // In a one-seat ward each paper carries one vote, so votes plus rejected papers
  // cannot exceed the papers issued. The wards named print figures that do not
  // add up on the council's own page, or are listed as unresolved.
  it("has no new one-seat ward with more votes than ballot papers", () => {
    const known = new Set([...file.unresolved.map((u) => u.ballot_paper_id), id("burnley.whittlefield-with-ightenhill"), id("east-sussex.newhaven-bishopstone"), id("exeter.st-davids")]);
    const over = Object.values(rows)
      .filter((r) => r.tier === "local" && r.winner_count === 1 && r.turnout_votes && !known.has(r.ballot_paper_id))
      .filter((r) => r.total_valid_votes + (r.spoilt_ballots || 0) > r.turnout_votes * 1.02)
      .map((r) => r.ballot_paper_id);
    expect(over).toEqual([]);
  });

  it("names a source or says what it was checked against, and cites no archive copy", () => {
    for (const [k, c] of Object.entries(file.corrections)) {
      expect(c.checked_against, k).toBeTruthy();
      if (c.provider === "council-result") expect(c.source, k).toMatch(/^https:\/\//);
      expect(String(c.source), k).not.toContain("web.archive.org");
    }
  });

  it("refuses a patch that does not match one candidate, and an unknown ward", () => {
    const row = { ballot_paper_id: "x", winner_count: 1, candidates: [{ name: "A", party_canonical: "P", votes: 1, elected: true }] };
    expect(() => applyCorrection(row, { patches: [{ find: { name: "B" }, set: { votes: 2 } }] }, "2026-12-27")).toThrow(/matches 0/);
    expect(() => applyCorrections({}, { corrected_on: "2026-12-27", corrections: { y: {} } })).toThrow(/not in the results/);
  });
});
