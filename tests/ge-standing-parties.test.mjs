import { describe, expect, it } from "vitest";
import { partiesStoodByNation, excludedPartiesFor, dropExcludedParties } from "../src/lib/geStandingParties.js";
import { predictConstituencyGE } from "../src/lib/electionModel.js";
import { canonParty } from "../scripts/run-ge-backtest.mjs";

// Round two, measurement faults (docs/ge-model-round-two-spec-2026-11.md, section 1).

describe("Scottish Green canonicalisation in the back-test", () => {
  it("folds Scottish Green Party into Green Party, as the live script does", () => {
    expect(canonParty("Scottish Green Party")).toBe("Green Party");
    expect(canonParty("Green Party")).toBe("Green Party");
    expect(canonParty("Alliance For Green Socialism")).toBe("Alliance For Green Socialism");
  });
});

describe("partiesStoodByNation and excludedPartiesFor", () => {
  const seats = [
    { country: "england", baseline: { Labour: 0.5, Conservative: 0.3, "Green Party": 0.2 } },
    { country: "scotland", baseline: { SNP: 0.4, Labour: 0.4, Conservative: 0.2 } },
    { country: "northern_ireland", baseline: { "Democratic Unionist Party - D.U.P.": 0.5, "Green Party": 0.1, "Sinn Féin": 0.4 } },
    { country: "wales", baseline: { Labour: 0.5, "Plaid Cymru": 0.5, SNP: 0 } },
  ];
  const stood = partiesStoodByNation(seats);

  it("reads who stood from the results, ignoring zero shares", () => {
    expect(stood.wales).toEqual(["Labour", "Plaid Cymru"]);
    expect(stood.all).toContain("SNP");
  });

  it("excludes a party that stood elsewhere but not in this nation", () => {
    expect(excludedPartiesFor(stood, "northern_ireland")).toEqual(expect.arrayContaining(["Labour", "Conservative", "SNP", "Plaid Cymru"]));
    expect(excludedPartiesFor(stood, "northern_ireland")).not.toContain("Green Party");
    expect(excludedPartiesFor(stood, "england")).toEqual(expect.arrayContaining(["SNP", "Plaid Cymru"]));
    expect(excludedPartiesFor(stood, "england")).not.toContain("Labour");
  });

  it("never excludes a party that stood nowhere (a new party) or the Other residual", () => {
    for (const n of ["england", "scotland", "wales", "northern_ireland"]) {
      expect(excludedPartiesFor(stood, n)).not.toContain("Restore Britain");
      expect(excludedPartiesFor(stood, n)).not.toContain("Other");
    }
  });

  it("ignores an Other label in a (notional) base result", () => {
    const t = partiesStoodByNation([{ country: "england", baseline: { Labour: 0.9, Other: 0.1 } }, { country: "northern_ireland", baseline: { DUP: 1 } }]);
    expect(t.all).not.toContain("Other");
    expect(excludedPartiesFor(t, "northern_ireland")).toEqual(["Labour"]);
  });

  it("returns nothing for an unknown nation", () => {
    expect(excludedPartiesFor(stood, "atlantis")).toEqual([]);
  });

  it("dropExcludedParties is pure", () => {
    const s = { Labour: 0.2, DUP: 0.8 };
    expect(dropExcludedParties(s, ["Labour"])).toEqual({ DUP: 0.8 });
    expect(s).toEqual({ Labour: 0.2, DUP: 0.8 });
    expect(dropExcludedParties(s, [])).toBe(s);
  });
});

describe("predictConstituencyGE with opts.excludeParties", () => {
  const constituency = { name: "Belfast Test", ge2024: { results: [{ party: "DUP", pct: 0.5 }, { party: "Sinn Féin", pct: 0.4 }, { party: "Alliance", pct: 0.1 }] } };
  const polling = { aggregate: { Labour: 0.44, Conservative: 0.24, "Reform UK": 0.12, Other: 0.2 }, ge2024_baseline: { Labour: 0.32, Conservative: 0.44, "Reform UK": 0.02, Other: 0.22 } };

  it("off by default: Labour is filled in at half its national share", () => {
    const r = predictConstituencyGE(constituency, polling, {}, { useSTM: true });
    expect(r.prediction.Labour.pct).toBeGreaterThan(0.1);
  });

  it("with the flag, the excluded parties get no share and the rest sum to one", () => {
    const r = predictConstituencyGE(constituency, polling, {}, { useSTM: true, excludeParties: ["Labour", "Conservative", "Reform UK"] });
    expect(r.prediction.Labour).toBeUndefined();
    expect(r.prediction.Conservative).toBeUndefined();
    expect(r.prediction["Reform UK"]).toBeUndefined();
    const sum = Object.values(r.prediction).reduce((s, v) => s + v.pct, 0);
    expect(sum).toBeCloseTo(1, 2);
    expect(r.winner).toBe("DUP");
    expect(r.methodology.some((m) => m.step === 2.1)).toBe(true);
  });
});

describe("notional 2019 SDLP label in the back-test", () => {
  it("reads the notional file's 'Labour' row with party_dc SDLP as the SDLP", async () => {
    const { candidatePartyName } = await import("../scripts/run-ge-backtest.mjs");
    expect(candidatePartyName({ party: "Labour", party_dc: "Social Democratic & Labour Party" })).toBe("SDLP (Social Democratic & Labour Party)");
    expect(candidatePartyName({ party: "Labour", party_dc: "Labour" })).toBe("Labour");
    expect(candidatePartyName({ party_name: "Labour Party" })).toBe("Labour Party");
  });
});
