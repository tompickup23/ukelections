import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  ElectionInputError, LOCAL_ELECTIONS, ballotsFromWardList, electionYear,
  loadElectionHistory, loadElectionIdentity, resolveLocalElection,
} from "../scripts/lib/local-election-config.mjs";
import { calibrationApplies } from "../src/lib/partyBiasCalibration.js";
import { confidenceApplies } from "../src/lib/confidenceCalibration.js";
import { predictWard } from "../src/lib/electionModel.js";
import { applyDefectionBonus } from "../src/lib/independentEntrenchment.js";

const ROOT = process.cwd();
const json = (rel) => JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));
const may2026 = LOCAL_ELECTIONS["may-2026"];
const may2027 = LOCAL_ELECTIONS["may-2027"];

describe("choosing the election", () => {
  it("defaults to May 2026, with the date and paths the runner used to hardcode", () => {
    const election = resolveLocalElection([]);
    expect(election).toMatchObject({
      id: "may-2026",
      date: "2026-05-07",
      modelVersion: "ukelections.local.v0.2.0-may2026-lcc2025",
      identity: "data/identity/wards-may-2026.json",
      history: "data/history/dc-historic-results.json",
      rosterDir: "data/candidates/may-2026",
      candidateOverrides: "data/overrides/candidate-bonuses.json",
      outputs: {
        predictions: "data/predictions/may-2026/local-and-mayor.json",
        summary: "data/predictions/may-2026/summary.json",
      },
    });
    expect(electionYear(election)).toBe(2026);
    expect(resolveLocalElection(["--election=may-2026"])).toBe(election);
  });

  it("refuses an election it does not know, and a flag with no value", () => {
    for (const argv of [["--election=may-2028"], ["--election="], ["--election", "may-2027"], ["--election=toString"]]) {
      expect(() => resolveLocalElection(argv)).toThrow(ElectionInputError);
    }
    expect(() => resolveLocalElection(["--election=may-2026", "--election=may-2027"])).toThrow(/more than once/);
  });

  it("points 2027 at the 2027 ward list and at nothing from May 2026", () => {
    const election = resolveLocalElection(["--election=may-2027"]);
    expect(election.date).toBe("2027-05-06");
    expect(electionYear(election)).toBe(2027);
    expect(election.identity).toBe("data/identity/wards-2027.json");
    expect(election.rosterDir).toBeNull();
    expect(JSON.stringify(election)).not.toMatch(/2026/);
  });

  it("keeps every 2027 output in the gitignored cache", () => {
    for (const out of Object.values(may2027.outputs)) expect(out).toMatch(/^\.cache\//);
    expect(readFileSync(path.join(ROOT, ".gitignore"), "utf8").split("\n")).toContain(".cache/");
  });
});

describe("the ward list", () => {
  it("passes the May 2026 identity file through untouched", () => {
    expect(loadElectionIdentity(ROOT, may2026)).toEqual(json(may2026.identity));
  });

  it("gives 2027 one dated ballot for each verified ward whose seats up are known", () => {
    const { wards } = loadElectionIdentity(ROOT, may2027);
    const source = json(may2027.identity).wards.filter((w) => w.block === "verified" && w.seats_up > 0);
    expect(wards.length).toBeGreaterThan(3000);
    expect(wards.length).toBe(source.length);
    expect(new Set(wards.map((w) => w.ballot_paper_id)).size).toBe(wards.length);
    for (const w of wards) {
      expect(w.ballot_paper_id.endsWith(".2027-05-06")).toBe(true);
      expect(w.election_group_id).toBe(`local.${w.council_slug}.2027-05-06`);
      expect(w.parties_standing).toEqual([]);
    }
  });

  it("leaves out unverified councils and wards with seats up unknown", () => {
    const ward = { council_slug: "a", ward_name: "W", gss_code: null };
    const { wards } = ballotsFromWardList({
      councils: [{ slug: "a", name: "A Council" }],
      wards: [
        { ...ward, ward_slug: "kept", block: "verified", seats_up: 2 },
        { ...ward, ward_slug: "unknown", block: "verified", seats_up: null },
        { ...ward, ward_slug: "unverified", block: "unverified", seats_up: 1 },
      ],
    }, may2027);
    expect(wards.map((w) => [w.ward_slug, w.winner_count, w.council_name])).toEqual([["kept", 2, "A Council"]]);
  });

  it("refuses a ward list for a different polling day", () => {
    const wrong = { ...may2027, identity: may2026.identity };
    expect(() => loadElectionIdentity(ROOT, wrong)).toThrow(/is for 2026-05-07, not 2027-05-06/);
  });
});

describe("the calibration guard, on the wards the engine loads", () => {
  const guards = [
    ["party bias", "data/calibration/party-bias.json", calibrationApplies],
    ["confidence", "data/calibration/confidence.json", confidenceApplies],
  ];
  for (const [name, file, applies] of guards) {
    it(`${name}: refuses every ward of the election it was fitted on, and only that one`, () => {
      const calibration = json(file);
      expect(calibration.fitted_on_date).toBe(may2026.date);
      const fittedOn = loadElectionIdentity(ROOT, may2026).wards;
      expect(fittedOn.some((w) => applies(calibration, w.election_group_id))).toBe(false);
      const next = loadElectionIdentity(ROOT, may2027).wards;
      expect(next.every((w) => applies(calibration, w.election_group_id))).toBe(true);
      // Refitted on 2027, the same guard must refuse 2027.
      const refit = { ...calibration, fitted_on: "local.2027-05-06", fitted_on_date: may2027.date, do_not_apply_to: ["local.2027-05-06"] };
      expect(next.some((w) => applies(refit, w.election_group_id))).toBe(false);
    });
  }
});

describe("year arithmetic", () => {
  const ward = {
    history: [{
      date: "2017-05-04", year: 2017, type: "borough", turnout_votes: 1000,
      candidates: [{ name: "A", party: "Labour", votes: 600, pct: 0.6 }, { name: "B", party: "Conservative", votes: 400, pct: 0.4 }],
    }],
    current_holders: [],
  };
  const staleYears = (assumptions) => predictWard(
    ward, assumptions, { Labour: 0.3, Conservative: 0.2 }, { Labour: 0.34, Conservative: 0.24 },
    null, null, { Labour: 0.4, Conservative: 0.3 },
  ).methodology.find((m) => m.step === 1.5)?.data.stalenessYears;

  it("ages a baseline to the election year, not to the day the engine runs", () => {
    expect(staleYears({ electionYear: 2026 })).toBe(9);
    expect(staleYears({ electionYear: 2027 })).toBe(10);
  });

  it("keeps today's year for callers that do not name an election", () => {
    expect(staleYears({})).toBe(new Date().getFullYear() - 2017);
  });

  it("names the right ballot when a defection signal is skipped", () => {
    const signal = { defected: true, recipient: "Independent", drop_pp: 0.3 };
    const skipped = (...year) => applyDefectionBonus({ Labour: { pct: 1 } }, signal, new Set(["Labour"]), ...year).applied.skipped;
    expect(skipped()).toBe("recipient not on 2026 ballot");
    expect(skipped(2027)).toBe("recipient not on 2027 ballot");
  });
});

describe("missing inputs", () => {
  let dir;
  beforeAll(() => { dir = mkdtempSync(path.join(tmpdir(), "uke-election-")); });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it("names the first missing file", () => {
    expect(() => loadElectionIdentity(dir, may2027)).toThrow(/missing input, ward list \(data\/identity\/wards-2027\.json\)/);
    expect(() => loadElectionHistory(dir, may2027)).toThrow(/missing input, ward history \(data\/history\/dc-historic-results-2027\.json\)/);
  });

  it("refuses a history file the engine would misread as no history", () => {
    const write = (doc) => writeFileSync(path.join(dir, may2027.history), JSON.stringify(doc));
    mkdirSync(path.join(dir, "data/history"), { recursive: true });
    const ge = { tier: "parl", election_date: "2024-07-04" };
    const county = { tier: "local", election_date: "2025-05-01" };
    const indexes = { by_ballot: { a: ge }, by_ward_slug: { "local::a::b": ["a"] } };
    write({ results: [ge, county] });
    expect(() => loadElectionHistory(dir, may2027)).toThrow(/lacks the by_ballot and by_ward_slug indexes/);
    write({ results: [county], ...indexes });
    expect(() => loadElectionHistory(dir, may2027)).toThrow(/lacks the July 2024 general election/);
    write({ results: [ge], ...indexes });
    expect(() => loadElectionHistory(dir, may2027)).toThrow(/lacks the May 2025 council results/);
    write({ results: [ge, county], ...indexes });
    expect(loadElectionHistory(dir, may2027).results).toHaveLength(2);
  });

  it("stops the runner with one plain line and no stack trace", () => {
    const run = spawnSync(process.execPath, ["scripts/run-bulk-predictions.mjs", "--election=may-2028"], { cwd: ROOT, encoding: "utf8" });
    expect(run.status).toBe(1);
    expect(run.stderr.trim()).toBe('Unknown election "may-2028". Use --election=<id> with one of: may-2026, may-2027.');
  });
});
