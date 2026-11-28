import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  foldNationPoll,
  selectNationPolls,
  averageNationPolls,
  toModelKeys,
  deriveEnglandPolling,
  buildNationPolling,
  nationPollingFor,
} from "../src/lib/geNationSwing.js";
import { predictConstituencyGE } from "../src/lib/electionModel.js";
import { parseFieldwork } from "../scripts/extract-wikipedia-nation-polls.mjs";

// Separate national swings for Scotland and Wales (research, off by default).
// Specification: docs/ge-model-nations-spec-2026-11.md.

const sum = (o) => Object.values(o).reduce((s, v) => s + v, 0);

describe("foldNationPoll", () => {
  it("sums Brexit Party and UKIP into Reform UK and keeps absent parties absent", () => {
    const f = foldNationPoll({ Labour: 0.3, "Brexit Party": 0.1, UKIP: 0.02, Other: 0.05 });
    expect(Object.keys(f).sort()).toEqual(["Labour", "Reform UK"]);
    expect(f["Reform UK"]).toBeCloseTo(0.12, 10);
    expect(foldNationPoll({ SNP: 0.4 })).toEqual({ SNP: 0.4 });
  });
});

describe("selectNationPolls", () => {
  const polls = [
    { fieldwork_end: "2024-05-03", shares: {} },
    { fieldwork_end: "2024-04-29", shares: {} },
    { fieldwork_end: "2024-02-01", shares: {} },
    { fieldwork_end: "2024-01-31", shares: {} },
    { fieldwork_end: "2023-12-01", shares: {} },
  ];
  it("takes the 91 days ending on the cut-off and never anything after it", () => {
    const s = selectNationPolls(polls, { cutoff: "2024-05-01", minPolls: 2 });
    expect(s.window_from).toBe("2024-02-01");
    expect(s.polls.map((p) => p.fieldwork_end)).toEqual(["2024-04-29", "2024-02-01"]);
    expect(s.extended).toBe(false);
  });
  it("extends back to the minimum number of polls", () => {
    const s = selectNationPolls(polls, { cutoff: "2024-05-01", minPolls: 3 });
    expect(s.extended).toBe(true);
    expect(s.polls.map((p) => p.fieldwork_end)).toEqual(["2024-04-29", "2024-02-01", "2024-01-31"]);
  });
});

describe("averageNationPolls", () => {
  it("averages each party over the polls that print it; Other is the remainder", () => {
    const avg = averageNationPolls([
      { shares: { SNP: 0.4, Labour: 0.3, "Reform UK": 0.06 } },
      { shares: { SNP: 0.3, Labour: 0.3 } },
    ]);
    expect(avg.SNP).toBeCloseTo(0.35, 10);
    expect(avg["Reform UK"]).toBeCloseTo(0.06, 10);
    expect(avg.Other).toBeCloseTo(1 - 0.35 - 0.3 - 0.06, 10);
  });
});

describe("toModelKeys", () => {
  it("puts every party outside the model keys into Other", () => {
    const k = toModelKeys({ Labour: 0.5, "Democratic Unionist Party - D.U.P.": 0.1, Conservative: 0.4 });
    expect(k["Democratic Unionist Party - D.U.P."]).toBeUndefined();
    expect(k.Other).toBeCloseTo(0.1, 10);
    expect(sum(k)).toBeCloseTo(1, 10);
  });
});

describe("deriveEnglandPolling", () => {
  it("inverts the vote-weighted GB average", () => {
    const england = { Labour: 0.4, Conservative: 0.3, "Liberal Democrats": 0.1, "Reform UK": 0.15, "Green Party": 0.05 };
    const scotland = { Labour: 0.3, Conservative: 0.15, SNP: 0.4, "Liberal Democrats": 0.1, "Reform UK": 0.05 };
    const wales = { Labour: 0.4, Conservative: 0.2, "Plaid Cymru": 0.15, "Reform UK": 0.2, "Liberal Democrats": 0.05 };
    const w = { scotland: 0.09, wales: 0.05 };
    const gb = {};
    for (const p of new Set([...Object.keys(england), ...Object.keys(scotland), ...Object.keys(wales)])) {
      gb[p] = (1 - w.scotland - w.wales) * (england[p] || 0) + w.scotland * (scotland[p] || 0) + w.wales * (wales[p] || 0);
    }
    const got = deriveEnglandPolling({ gb, scotland, wales, weights: w });
    for (const [p, v] of Object.entries(england)) expect(got[p]).toBeCloseTo(v, 10);
    expect(got.SNP).toBe(0);
    expect(got["Plaid Cymru"]).toBe(0);
    expect(sum(got)).toBeCloseTo(1, 10);
  });
  it("floors negative values at zero and rescales", () => {
    const got = deriveEnglandPolling({ gb: { Labour: 0.5, Green: 0.01 }, scotland: { Green: 0.5 }, wales: {}, weights: { scotland: 0.1, wales: 0.05 } });
    expect(got.Green).toBe(0);
    expect(sum(got)).toBeCloseTo(1, 10);
  });
  it("rejects impossible weights", () => {
    expect(() => deriveEnglandPolling({ gb: {}, scotland: {}, wales: {}, weights: { scotland: 0.6, wales: 0.5 } })).toThrow();
  });
});

describe("buildNationPolling and nationPollingFor", () => {
  const np = buildNationPolling({
    gbNow: { Labour: 0.44, Conservative: 0.24, SNP: 0.03, "Plaid Cymru": 0.005, Other: 0.285 },
    scotlandPolls: [{ fieldwork_end: "2024-04-29", shares: { SNP: 0.33, Labour: 0.34 } }],
    walesPolls: [{ fieldwork_end: "2024-04-23", shares: { Labour: 0.4, "Plaid Cymru": 0.14 } }],
    cutoff: "2024-05-01",
    past: { england: { Labour: 0.34, Conservative: 0.47 }, scotland: { SNP: 0.45, Labour: 0.19 }, wales: { Labour: 0.41, "Plaid Cymru": 0.1 } },
    weights: { scotland: 0.09, wales: 0.05 },
    minPolls: 1,
  });
  it("returns each nation's own pair and nothing for Northern Ireland", () => {
    expect(nationPollingFor(np, "scotland").aggregate.SNP).toBeCloseTo(0.33, 10);
    expect(nationPollingFor(np, "scotland").ge2024_baseline.SNP).toBeCloseTo(0.45, 10);
    expect(nationPollingFor(np, "wales").aggregate["Plaid Cymru"]).toBeCloseTo(0.14, 10);
    expect(nationPollingFor(np, "england").aggregate.SNP).toBe(0);
    expect(nationPollingFor(np, "northern_ireland")).toBeNull();
  });
});

describe("predictConstituencyGE opts.nationPolling", () => {
  const constituency = { name: "Test", ge2024: { results: [{ party: "SNP", pct: 0.45 }, { party: "Labour", pct: 0.25 }, { party: "Conservative", pct: 0.2 }, { party: "Liberal Democrats", pct: 0.1 }] } };
  const gb = { aggregate: { Labour: 0.44, Conservative: 0.24, SNP: 0.03, "Liberal Democrats": 0.09 }, ge2024_baseline: { Labour: 0.32, Conservative: 0.44, SNP: 0.04, "Liberal Democrats": 0.12 } };
  const scot = { aggregate: { Labour: 0.34, Conservative: 0.15, SNP: 0.33, "Liberal Democrats": 0.08 }, ge2024_baseline: { Labour: 0.19, Conservative: 0.25, SNP: 0.45, "Liberal Democrats": 0.1 } };
  it("changes nothing when absent", () => {
    const a = predictConstituencyGE(constituency, gb, {}, { useSTM: true });
    const b = predictConstituencyGE(constituency, gb, {}, { useSTM: true, nationPolling: null });
    expect(b.prediction).toEqual(a.prediction);
  });
  it("is the same as passing the nation pair as the polling", () => {
    const a = predictConstituencyGE(constituency, scot, {}, { useSTM: true });
    const b = predictConstituencyGE(constituency, gb, {}, { useSTM: true, nationPolling: scot });
    expect(b.prediction).toEqual(a.prediction);
    expect(b.prediction).not.toEqual(predictConstituencyGE(constituency, gb, {}, { useSTM: true }).prediction);
  });
});

describe("extract-wikipedia-nation-polls parseFieldwork", () => {
  it("reads the date styles on both pages", () => {
    expect(parseFieldwork("28 Jun - 2 Jul 2024")).toEqual({ start: "2024-06-28", end: "2024-07-02" });
    expect(parseFieldwork("17-20 Apr 2023")).toEqual({ start: "2023-04-17", end: "2023-04-20" });
    expect(parseFieldwork("27 Mar 2023")).toEqual({ start: "2023-03-27", end: "2023-03-27" });
    expect(parseFieldwork("23-28 July 2019")).toEqual({ start: "2019-07-23", end: "2019-07-28" });
  });
});

describe("committed nation poll files", () => {
  const files = [
    "data/polling/nations/scotland-westminster-2023-11-01-to-2024-05-01.json",
    "data/polling/nations/wales-westminster-2023-11-01-to-2024-05-01.json",
    "data/polling/nations/scotland-westminster-2018-01-01-to-2019-10-09.json",
    "data/polling/nations/wales-westminster-2018-01-01-to-2019-10-09.json",
  ];
  for (const f of files) {
    it(`${f} names its source and holds nothing after its window`, () => {
      const d = JSON.parse(readFileSync(f, "utf8"));
      expect(d.source.revision_id).toBeGreaterThan(0);
      expect(d.source.url).toContain(`oldid=${d.source.revision_id}`);
      expect(d.polls.length).toBeGreaterThan(0);
      for (const p of d.polls) {
        expect(p.fieldwork_end <= d.window.fieldwork_end_to).toBe(true);
        expect(p.pollster).toBeTruthy();
        expect(p.pollster).not.toMatch(/Wayback/);
      }
    });
  }
});
