import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { addNew } from "../scripts/build-expected-seats.mjs";
import { chances, movedShares, spread, usualRange } from "../scripts/lib/expected-seats.mjs";
import { loadTallyViews } from "../src/lib/byElectionTally";
import { calibration, contestChances } from "../src/lib/expectedSeats";

const doc = JSON.parse(readFileSync("data/transparency/expected-seats.json", "utf8"));
const views = loadTallyViews();
/** Chances given since the last fit, which its record does not hold. */
const later = doc.contests.slice(doc.fitted_on).reduce((n: number, c: any) => n + Object.keys(c.chances).length, 0);
const add = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const polls = (shares: Record<string, number>) => ({ shares });

describe("chances", () => {
  it("moves a party by its polls and starts a newcomer from its poll average", () => {
    const rows = movedShares({
      from: { Labour: 0.5, "Reform UK": 0, Independent: 0.3 }, to: { Labour: 0.4, "Reform UK": 0.4, Independent: 0.2, "Green Party": 0 },
      then: polls({ Labour: 0.4, "Reform UK": 0.1 }), now: polls({ Labour: 0.3, "Reform UK": 0.25 }),
    });
    expect(rows.map((r) => [r.party, Number(r.share.toFixed(3))])).toEqual([["Labour", 0.4], ["Reform UK", 0.25], ["Independent", 0.3]]);
  });

  it("add to one, keep the order of the shares and hold back a strong favourite", () => {
    const shares = [0.7, 0.2, 0.1].map((share, i) => ({ party: `p${i}`, share }));
    const [plain, held] = [chances(shares, [2.4, -3.5, 0]), chances(shares, [2.4, -3.5, 0.6])];
    for (const q of [plain, held]) { expect(add(q)).toBeCloseTo(1, 10); expect(q[0]).toBeGreaterThan(q[1]); expect(q[1]).toBeGreaterThan(q[2]); }
    expect(held[0]).toBeLessThan(plain[0]);
    expect(held[0]).toBeGreaterThan(0.7);
    expect(chances([{ party: "a", share: 0.5 }], [2.4, -3.5, 0.6])).toEqual([1]);
  });

  it("gives the exact spread of seats, with a three-seat contest counted as three", () => {
    const d = spread([{ chance: 0.5, seats: 1 }, { chance: 0.5, seats: 3 }]);
    expect(d).toEqual([0.25, 0.25, 0, 0.25, 0.25]);
    expect(usualRange(d)).toEqual([0, 4]);
  });
});

describe("the committed file", () => {
  it("holds chances that add to one, once per contest", () => {
    expect(new Set(doc.contests.map((c: any) => c.ballot_paper_id)).size).toBe(doc.contests.length);
    for (const c of doc.contests) {
      expect(add(Object.values(c.chances)), c.ballot_paper_id).toBeCloseTo(1, 2);
      expect(c.previous < c.date, c.ballot_paper_id).toBe(true);
    }
  });

  // The two faults this method was changed to remove, checked on the fit's own record.
  it("does not overrate favourites by more than chance allows", () => {
    for (const b of doc.calibration.filter((x: any) => x.from >= 0.6)) {
      expect(Math.abs(b.given - b.won), `${b.from}`).toBeLessThan(2 * Math.sqrt((b.given * (1 - b.given)) / b.chances));
    }
  });

  it("changes no contest already there when a new one arrives, and nothing when none does", () => {
    const fresh = { id: "local.x.y.by.2030-01-10", date: "2030-01-10", previous: "2027-05-06", won: [1, 0], shares: [{ party: "Labour", share: 0.4 }, { party: "Conservative", share: 0.3 }] };
    const old = { ...fresh, id: doc.contests[0].ballot_paper_id };
    expect(addNew(doc, [old])).toBeNull();
    const next = addNew(doc, [old, fresh]);
    expect(next.contests.slice(0, -1)).toEqual(doc.contests);
    expect(next.contests.at(-1).ballot_paper_id).toBe(fresh.id);
  });
});

describe("chances on a result page", () => {
  it("give one contest's chances with its winner marked, and nothing before a result", () => {
    const c = views.find((v) => v.main)!.list.find((x) => doc.contests.some((d: any) => d.ballot_paper_id === x.ballot_paper_id))!;
    const got = contestChances(c.ballot_paper_id, c.winners)!;
    expect(add(got.rows.map((r) => r.won))).toBe(c.seats);
    expect(contestChances(c.ballot_paper_id, [])).toBeNull();
    expect(contestChances("local.none", c.winners)).toBeNull();
  });
});

describe("the method note", () => {
  const page = readFileSync("src/components/ExpectedMethod.astro", "utf8");
  it("says the favourites were adjusted after seeing results, and that a gap can come from the method", () => {
    expect(page).toContain("after seeing the results");
    expect(page).toContain("can come from the choice of method alone");
  });
  it("gives the record of every size of chance, not only one that fits well", () => {
    expect(calibration()).toEqual(doc.calibration);
    expect(add(calibration()!.map((b) => b.chances))).toBe(add(doc.contests.map((c: any) => Object.keys(c.chances).length))  - later);
    expect(page).toContain("bands.map(");
  });
  it("goes with the chances on every result page that has them", () => {
    expect(readFileSync("src/components/ContestChances.astro", "utf8")).toContain("{ADJUSTED}");
  });
});
