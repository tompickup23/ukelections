import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { predictConstituencyGE } from "../src/lib/electionModel.js";
import { localStrengthInputs, localStrengthCentres, applyLocalStrength } from "../src/lib/geLocalStrength.js";
import {
  contestLaneShares, laneSharesFromPartyShares, latestContestByLsoa, aggregateSeats, signalLane,
} from "../scripts/lib/ge-local-strength-lib.mjs";

const read = (p) => JSON.parse(readFileSync(path.join(process.cwd(), p), "utf8"));

describe("council signal helpers", () => {
  it("counts the full slate and records who stood", () => {
    const s = contestLaneShares([
      { party_name: "Liberal Democrats", votes: 300 },
      { party_name: "Liberal Democrats", votes: 200 },
      { party_name: "Labour and Co-operative Party", votes: 250 },
      { party_name: "Some Residents Group", votes: 250 },
    ]);
    expect(s.shares["Liberal Democrats"]).toBeCloseTo(0.5);
    expect(s.shares.Labour).toBeCloseTo(0.25);
    expect(s.shares.Other).toBeCloseTo(0.25);
    expect(s.stood.sort()).toEqual(["Labour", "Liberal Democrats", "Other"]);
    expect(signalLane("Plaid Cymru - The Party of Wales")).toBe("Plaid Cymru");
    expect(signalLane("Reform UK")).toBe("Reform UK");
  });

  it("renormalises share maps from the baselines file", () => {
    const s = laneSharesFromPartyShares({ Labour: 0.5, Conservative: 0.3, "Ashfield Independents": 0.2 }, 1000);
    expect(s.shares.Other).toBeCloseTo(0.2);
    expect(s.total_votes).toBe(1000);
  });

  it("takes each LSOA's latest contest and averages same-day contests", () => {
    const contests = [
      { id: "a", date: "2021-05-06", lsoas: ["L1", "L2"], shares: { Conservative: 1 }, stood: ["Conservative"] },
      { id: "b", date: "2021-05-06", lsoas: ["L1"], shares: { Labour: 1 }, stood: ["Labour"] },
      { id: "c", date: "2023-05-04", lsoas: ["L2"], shares: { "Liberal Democrats": 1 }, stood: ["Liberal Democrats"] },
    ];
    const byLsoa = latestContestByLsoa(contests);
    expect(byLsoa.get("L1").contests.map((c) => c.id).sort()).toEqual(["a", "b"]);
    expect(byLsoa.get("L2").contests.map((c) => c.id)).toEqual(["c"]);
    const seats = aggregateSeats(new Map([["S", ["L1", "L2", "L3", "L4"]]]), byLsoa);
    expect(seats.S.coverage).toBe(0.5);
    expect(seats.S.shares.Conservative).toBeCloseTo(0.25);
    expect(seats.S.shares["Liberal Democrats"]).toBeCloseTo(0.5);
    expect(seats.S.stood.Labour).toBeCloseTo(0.25);
  });
});

describe("local strength step", () => {
  const seatA = { coverage: 1, shares: { "Liberal Democrats": 0.4 }, stood: { "Liberal Democrats": 1 } };
  const seatB = { coverage: 0.5, shares: { "Liberal Democrats": 0.05 }, stood: { "Liberal Democrats": 0.5 } };

  it("uses the share where the party stood and coverage times stood", () => {
    const i = localStrengthInputs(seatB, { "Liberal Democrats": 0.1 });
    expect(i["Liberal Democrats"].c).toBeCloseTo(0.25);
    expect(i["Liberal Democrats"].D).toBeCloseTo(0.0);
    expect(localStrengthInputs({ coverage: 0, shares: {}, stood: {} }, {})).toEqual({});
  });

  it("centres so the coverage-weighted shifts sum to zero", () => {
    const ia = localStrengthInputs(seatA, { "Liberal Democrats": 0.2 });
    const ib = localStrengthInputs(seatB, { "Liberal Democrats": 0.1 });
    const centres = localStrengthCentres([ia, ib]);
    const sa = applyLocalStrength({ "Liberal Democrats": 0.2 }, { inputs: ia, centres, weight: 0.5 });
    const sb = applyLocalStrength({ "Liberal Democrats": 0.1 }, { inputs: ib, centres, weight: 0.5 });
    const shiftA = sa.applied["Liberal Democrats"].shift, shiftB = sb.applied["Liberal Democrats"].shift;
    expect(shiftA).toBeGreaterThan(0);
    expect(shiftB).toBeLessThan(0);
    expect(shiftA + shiftB).toBeCloseTo(0);
  });

  it("never takes a share below zero", () => {
    const r = applyLocalStrength({ Labour: 0.01 }, { inputs: { Labour: { c: 1, D: -0.5 } }, centres: { Labour: 0 }, weight: 0.5 });
    expect(r.shares.Labour).toBe(0);
  });

  it("leaves predictConstituencyGE unchanged without the option", () => {
    const constituency = { name: "Test", ge2024: { results: [{ party: "Conservative", pct: 0.5 }, { party: "Liberal Democrats", pct: 0.3 }, { party: "Labour", pct: 0.2 }] } };
    const polling = { aggregate: { Conservative: 0.3, Labour: 0.4, "Liberal Democrats": 0.12, "Reform UK": 0.15 }, ge2024_baseline: { Conservative: 0.44, Labour: 0.32, "Liberal Democrats": 0.12, "Reform UK": 0.02 } };
    const a = predictConstituencyGE(constituency, polling, {}, { useSTM: true });
    const b = predictConstituencyGE(constituency, polling, {}, { useSTM: true, localStrength: undefined });
    expect(b.prediction).toEqual(a.prediction);
    expect(a.methodology.some((m) => m.step === 2.35)).toBe(false);
    const c = predictConstituencyGE(constituency, polling, {}, { useSTM: true, localStrength: { inputs: { "Liberal Democrats": { c: 1, D: 0.2 } }, centres: { "Liberal Democrats": 0 }, weight: 0.5 } });
    expect(c.methodology.some((m) => m.step === 2.35)).toBe(true);
    expect(c.prediction["Liberal Democrats"].pct).toBeGreaterThan(a.prediction["Liberal Democrats"].pct);
  });
});

describe("committed signal file", () => {
  const sig = read("data/features/ge-local-strength-signal-2024.json");
  it("closes its window on the polling average's last fieldwork day", () => {
    expect(sig.snapshot.window).toEqual({ after: "2019-12-12", through: "2024-05-01" });
    for (const d of Object.keys(sig.contests.by_date)) expect(d > "2019-12-12" && d <= "2024-05-01").toBe(true);
  });
  it("covers England and Wales seats only, with coverage between 0 and 1", () => {
    const seats = Object.values(sig.seats);
    expect(seats.length).toBe(575);
    for (const s of seats) {
      expect(["england", "wales"]).toContain(s.country);
      expect(s.coverage).toBeGreaterThanOrEqual(0);
      expect(s.coverage).toBeLessThanOrEqual(1);
      expect(s.region).toBeTruthy();
    }
  });
  it("matches the published South Cambridgeshire 2022 Liberal Democrat share to within a point", () => {
    const c = sig.council_checks.find((x) => x.council === "south-cambridgeshire" && x.date === "2022-05-05");
    // Published summary: 52,851 Liberal Democrat votes (Wikipedia results table); feed 52,852.
    expect(c.by_votes["Liberal Democrats"]).toBeCloseTo(0.5206, 3);
  });
});

const RESULTS = "data/backtests/ge-2024-local-strength.json";
describe.runIf(existsSync(path.join(process.cwd(), RESULTS)))("committed back-test results", () => {
  const res = () => read(RESULTS);
  it("carries the current arm as the comparison", () => {
    expect(res().arms.C.score.correct).toBe(505);
    expect(res().arms.C.score.seats).toBe(649);
  });
  it("records a verdict for each arm consistent with its rules", () => {
    for (const name of ["L1", "L2"]) {
      const a = res().arms[name];
      expect(a.passes).toBe(Object.values(a.pass_rules).every((r) => r.pass));
    }
  });
});
