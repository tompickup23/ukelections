import { describe, expect, it } from "vitest";
import {
  targetingInputs, targetingCentres, applyTargeting, baseWinner, logit, expit,
  TARGETING_BETA_GRID, TARGETING_PARTIES_CONCENTRATED,
} from "../src/lib/geTargeting.js";
import { predictConstituencyGE } from "../src/lib/electionModel.js";
import { slugFromPconName } from "../scripts/build-ge-local-strength-signal-2019.mjs";
import { leaderboardBasis } from "../scripts/run-ge-round-two.mjs";

// Round two, targeting on the logit scale (docs/ge-model-round-two-spec-2026-11.md, section 3).

describe("geTargeting", () => {
  const signal = { coverage: 0.8, shares: { "Liberal Democrats": 0.4, Conservative: 0.35, Labour: 0.1 }, stood: { "Liberal Democrats": 1, Conservative: 1, Labour: 0.5 } };
  const base = { Conservative: 0.5, "Liberal Democrats": 0.2, Labour: 0.2, "Green Party": 0.1 };

  it("grid runs -0.50 to 1.50 in steps of 0.05", () => {
    expect(TARGETING_BETA_GRID[0]).toBe(-0.5);
    expect(TARGETING_BETA_GRID.at(-1)).toBe(1.5);
    expect(TARGETING_BETA_GRID).toHaveLength(41);
    expect(TARGETING_BETA_GRID).toContain(0);
  });

  it("skips the base winner and parties that did not stand at either election", () => {
    expect(baseWinner(base)).toBe("Conservative");
    const inp = targetingInputs(signal, base);
    expect(inp.Conservative).toBeUndefined();
    expect(inp["Green Party"]).toBeUndefined(); // no council candidate
    expect(inp["Liberal Democrats"].c).toBeCloseTo(0.8);
    expect(inp["Liberal Democrats"].g).toBeCloseTo(logit(0.4) - logit(0.2));
    // Labour stood in half the area: L is its share where it stood.
    expect(inp.Labour.c).toBeCloseTo(0.4);
    expect(inp.Labour.g).toBeCloseTo(logit(0.2) - logit(0.2));
  });

  it("restricts to the arm's parties", () => {
    const inp = targetingInputs(signal, base, TARGETING_PARTIES_CONCENTRATED);
    expect(Object.keys(inp)).toEqual(["Liberal Democrats"]);
  });

  it("returns nothing without coverage", () => {
    expect(targetingInputs({ coverage: 0 }, base)).toEqual({});
    expect(targetingInputs(null, base)).toEqual({});
  });

  it("centres are c-weighted means", () => {
    const c = targetingCentres([{ X: { c: 1, g: 1 } }, { X: { c: 3, g: -1 } }]);
    expect(c.X).toBeCloseTo(-0.5);
  });

  it("moves a share on the logit scale and is pure", () => {
    const shares = { "Liberal Democrats": 0.2, Conservative: 0.5 };
    const inputs = { "Liberal Democrats": { c: 0.5, g: 1.2 } };
    const out = applyTargeting(shares, { inputs, centres: { "Liberal Democrats": 0.2 }, beta: 0.8 });
    expect(out.shares["Liberal Democrats"]).toBeCloseTo(expit(logit(0.2) + 0.8 * 0.5 * 1.0));
    expect(out.shares.Conservative).toBe(0.5);
    expect(shares["Liberal Democrats"]).toBe(0.2);
  });

  it("beta 0 or a party at zero share moves nothing", () => {
    const inputs = { "Liberal Democrats": { c: 0.5, g: 1.2 } };
    expect(applyTargeting({ "Liberal Democrats": 0.2 }, { inputs, centres: { "Liberal Democrats": 0 }, beta: 0 }).applied).toBeNull();
    expect(applyTargeting({ "Liberal Democrats": 0 }, { inputs, centres: { "Liberal Democrats": 0 }, beta: 1 }).applied).toBeNull();
  });

  it("is off in predictConstituencyGE unless opts.targeting is passed", () => {
    const constituency = { name: "T", ge2024: { results: [{ party: "Conservative", pct: 0.5 }, { party: "Liberal Democrats", pct: 0.3 }, { party: "Labour", pct: 0.2 }] } };
    const polling = { aggregate: { Conservative: 0.4, "Liberal Democrats": 0.2, Labour: 0.4 }, ge2024_baseline: { Conservative: 0.45, "Liberal Democrats": 0.15, Labour: 0.4 } };
    const a = predictConstituencyGE(constituency, polling, {}, { useSTM: true, applyTacticalVoting: false });
    const b = predictConstituencyGE(constituency, polling, {}, { useSTM: true, applyTacticalVoting: false, targeting: { inputs: { "Liberal Democrats": { c: 1, g: 1 } }, centres: { "Liberal Democrats": 0 }, beta: 1 } });
    expect(b.prediction["Liberal Democrats"].pct).toBeGreaterThan(a.prediction["Liberal Democrats"].pct);
    expect(b.methodology.some((m) => m.step === 2.36)).toBe(true);
    expect(a.methodology.some((m) => m.step === 2.36)).toBe(false);
  });
});

describe("2019 signal seat slugs", () => {
  it("follows the Democracy Club spelling", () => {
    expect(slugFromPconName("Ynys Môn")).toBe("ynys-mon");
    expect(slugFromPconName("Brighton, Kemptown")).toBe("brighton-kemptown");
    expect(slugFromPconName("Weston-super-Mare")).toBe("weston-super-mare");
    expect(slugFromPconName("Richmond (Yorks)")).toBe("richmond-yorks");
  });
});

describe("leaderboard basis (PR 229 rules)", () => {
  const row = (slug, country, predicted, actual_winner) => ({ slug, country, predicted, actual: {}, actual_winner });
  it("drops Northern Ireland and Chorley, counts ties wrong and pools Other", () => {
    const rows = [
      row("a", "england", { Labour: 0.4, Conservative: 0.3 }, "Labour"),
      row("b", "england", { Labour: 0.326, Conservative: 0.326 }, "Conservative"),
      row("c", "england", { Independent: 0.3, "Workers Party": 0.2, Labour: 0.4 }, "Independent"),
      row("d", "northern_ireland", { DUP: 0.5 }, "DUP"),
      row("chorley", "england", { "Speaker seeking re-election": 0.9 }, "Speaker seeking re-election"),
    ];
    const lb = leaderboardBasis(rows);
    expect(lb.seats).toBe(3);
    expect(lb.predicted_ties_counted_wrong).toBe(1);
    // seat c: Other 0.5 beats Labour 0.4, and the winner is outside the seven.
    expect(lb.correct).toBe(2);
  });
});
