import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { assessBaseline, missingLaterElection } from "../scripts/lib/local-byelection-model.mjs";
import { normalizePartyName } from "../src/lib/electionModel.js";

const leap = JSON.parse(readFileSync("data/history/leap-history.json", "utf8")).by_gss;
const dir = "data/contests/local-byelections/";
const contests = readdirSync(dir)
  .filter((f) => f.endsWith(".json") && !f.startsWith("_"))
  .map((f) => JSON.parse(readFileSync(dir + f, "utf8")));

describe("archive party names", () => {
  it("names every party as it stood on the ballot", () => {
    const seen = { UKIP: new Set(), Lib: new Set(), LD: new Set() };
    for (const rows of Object.values(leap)) {
      for (const r of rows) for (const c of r.candidates) {
        seen[c.party_dc]?.add(c.party);
        if (r.date < "2019") expect(c.party).not.toBe("Reform UK");
      }
    }
    expect([...seen.UKIP]).toEqual(["UKIP"]);
    expect([...seen.Lib]).toEqual(["Liberal Party"]);
    expect([...seen.LD]).toEqual(["Liberal Democrats"]);
  });

  it("still lets the engine treat UKIP as Reform UK's predecessor", () => {
    expect(normalizePartyName("UKIP")).toBe("Reform UK");
  });

  it("shows no Reform UK votes in a result from before 2019", () => {
    for (const d of contests) {
      const p = d.prior_result;
      if (!p || p.election_date >= "2019") continue;
      expect(p.shares["Reform UK"], d.slug).toBe(0);
      expect(p.candidates.some((c) => /reform uk/i.test(c.party_name)), d.slug).toBe(false);
    }
  });
});

describe("the last ordinary election in Scotland and Wales", () => {
  const swing = { n: 99 };
  const prior = { election_date: "2017-05-04", candidates: [{ votes: 1 }, { votes: 2 }] };

  it("knows a 2017 result is not the previous election", () => {
    expect(missingLaterElection("SCT", "2017-05-04", "2026-07-09")).toBe("2022-05-05");
    expect(missingLaterElection("WLS", "2022-05-05", "2026-07-09")).toBeNull();
    expect(missingLaterElection("ENG", "2017-05-04", "2026-07-09")).toBeNull();
    expect(missingLaterElection("SCT", "2017-05-04", "2021-03-18")).toBeNull();
  });

  it("says so in the reason for no forecast", () => {
    const a = assessBaseline({ prior, field: new Set(["Labour"]), swing, votingSystem: "FPTP", boundaryChanged: false, territory: "SCT", pollingDay: "2026-07-09" });
    expect(a.blockers.join(" ")).toContain("last had an ordinary election on 5 May 2022, and we do not hold that result");
  });

  it("never tells a reader that 2017 was the last ordinary contest there", () => {
    for (const d of contests) {
      if (!["SCT", "WLS"].includes(d.contest?.territory)) continue;
      expect((d.no_forecast_reason || []).join(" "), d.slug).not.toMatch(/last ordinary contest here was/);
    }
  });
});
