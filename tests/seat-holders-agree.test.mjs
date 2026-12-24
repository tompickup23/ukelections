import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { ballotParty, defendingParties } from "../scripts/lib/byelection-tally.mjs";
import { HAND_HOLDERS_FILE, HOLDER_RECORDS_FILE, pageHolder, seatOutcome, settledHolder, winnerLabel } from "../scripts/lib/seat-holders.mjs";
import { benchmarkHolder } from "../scripts/lib/seats-defended.mjs";

// The site prints who held a seat in four places: the tally, the weekly
// scorecard, the contest page and the scoreboard's "defending party holds"
// benchmark. Until 24 December 2026 they read different files, and twelve
// contests gave the party the member was last elected for in one place and the
// party at the vacancy in another. These tests compare all four.

const read = (file) => JSON.parse(readFileSync(path.join(process.cwd(), file), "utf8"));
const tally = read("data/tally/council-byelections.json");
const scorecard = read("data/results/local-byelections.json");
const records = read(HOLDER_RECORDS_FILE).contests;
const holders = read(HAND_HOLDERS_FILE).holders;
const seatsDefended = read("data/seats/seats-defended.json").by_elections;
const DIR = "data/contests/local-byelections";
const pages = readdirSync(path.join(process.cwd(), DIR)).filter((f) => f.endsWith(".json") && !f.startsWith("_")).map((f) => read(path.join(DIR, f)));
const inTally = new Map(tally.contests.map((c) => [c.ballot_paper_id, c]));

const key = (names) => names.map((n) => ballotParty(n).party).sort().join(" + ");
const tallied = (c) => c.defending.seats.map((p) => p.party).sort().join(" + ");

describe("one answer to who held the seat", () => {
  it("gives the same party on the contest page as in the tally", () => {
    const wrong = [];
    let compared = 0;
    for (const d of pages) {
      const c = inTally.get(d.contest.ballot_paper_id);
      if (!c) continue;
      const h = d.previous_holder;
      if (Boolean(c.defending) !== Boolean(h?.established)) { wrong.push(`${c.ballot_paper_id}: one names a party and the other does not`); continue; }
      if (!c.defending) continue;
      compared += 1;
      const page = key(h.seats ?? Array(c.seats).fill(h.party));
      if (page !== tallied(c)) wrong.push(`${c.ballot_paper_id}: page ${page}, tally ${tallied(c)}`);
    }
    expect(wrong, "run node scripts/sync-contest-holders.mjs").toEqual([]);
    expect(compared).toBeGreaterThan(170);
  });

  it("calls a hold or a gain on the contest page from that party", () => {
    for (const d of pages) {
      if (!d.result?.declared || (d.contest.seats_contested ?? 1) > 1) continue;
      expect(d.result.outcome, d.slug).toBe(seatOutcome(d.result.winner_party, winnerLabel(d), d.previous_holder));
    }
  });

  it("gives the same party in the weekly scorecard as in the tally", () => {
    // A round added to the scorecard waits for the tally to reach its date.
    const counted = { ...scorecard, dates: scorecard.dates.filter((d) => d.date <= tally.as_at) };
    const { byBallot, unmatched, conflicts } = defendingParties(tally.contests, { scorecard: counted, holders: {}, records: {} });
    expect(unmatched).toEqual([]);
    expect(conflicts).toEqual([]);
    const wrong = [];
    for (const [id, roundup] of byBallot) {
      const c = inTally.get(id);
      const row = roundup.seats.map((p) => p.party).sort().join(" + ");
      if (!c.defending) wrong.push(`${id}: the scorecard says ${row} and the tally says it is not established`);
      else if (row !== tallied(c)) wrong.push(`${id}: scorecard ${row}, tally ${tallied(c)}`);
    }
    expect(wrong).toEqual([]);
    expect(byBallot.size).toBeGreaterThan(140);
  });

  it("gives the scoreboard benchmark the same party as the tally", () => {
    for (const [id, c] of inTally) {
      const rec = seatsDefended[id];
      if (!rec) continue;
      if (!c.defending) { expect(rec.confidence, id).toBe("unresolved"); continue; }
      expect(key(rec.holders), id).toBe(tallied(c));
      if (c.seats === 1) expect(benchmarkHolder(rec), id).toBe(rec.holders[0]);
    }
  });

  it("keeps the two holder files in agreement", () => {
    for (const [id, h] of Object.entries(holders)) {
      if (!records[id]?.seats) continue;
      expect(key([h.party]), id).toBe(key([records[id].seats[0].party]));
    }
  });

  it("states every correction and keeps the earlier reading", () => {
    for (const day of scorecard.dates) for (const row of day.contests) {
      if (!row.previous_corrected) continue;
      expect(row.previous_corrected.from, row.ward).not.toBe(row.previous);
      expect(row.note, row.ward).toContain(`This row gave ${row.previous_corrected.from} as the previous party until`);
      expect(existsSync(row.previous_corrected.record)).toBe(true);
    }
  });
});

describe("how a holder is settled", () => {
  const sources = [{ kind: "published", label: "A", url: "https://a.example/", accessed_at: "2026-12-24" }];
  const record = { seats: [{ party: "Independent", member: "A Member", elected_as: "Labour Party" }], provenance: "council_record", sources };

  it("uses the record over the older file and names nobody", () => {
    const h = pageHolder("x", { records: { x: record }, holders: { x: { party: "Labour", member: "A Member" } } });
    expect(h).toMatchObject({ established: true, party: "Independent", elected_as: "Labour", evidence: "council_record" });
    expect(JSON.stringify(h)).not.toContain("A Member");
  });

  it("says nothing where named sources differ, whatever the older file says", () => {
    const files = { records: { x: { seats: null, sources_differ: true, not_established: "They differ." } }, holders: { x: { party: "Labour" } } };
    expect(settledHolder("x", files)).toMatchObject({ seats: null, sources_differ: true });
    expect(pageHolder("x", files)).toMatchObject({ established: false });
    expect(seatOutcome("Labour", "Labour Party", pageHolder("x", files))).toBeNull();
  });

  it("keeps two small parties apart and claims no hold for a local group among independents", () => {
    expect(seatOutcome("Other", "Residents for Uttlesford", { established: true, party: "Together for Bury" })).toBe("Residents for Uttlesford gain from Together for Bury");
    expect(seatOutcome("Independent", "Independent", { established: true, party: "Independent" })).toBe("Independent hold");
    expect(seatOutcome("Independent", "Boston Independent", { established: true, party: "Independent" })).toBeNull();
  });
});
