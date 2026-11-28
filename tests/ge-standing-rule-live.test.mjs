import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { GE_MODEL_OPTIONS, baselineSharesFor } from "../scripts/run-ge-predictions.mjs";
import { partiesStoodByNation } from "../src/lib/geStandingParties.js";

// 29 Nov 2026 correction: the live Westminster forecast gives no share to a
// party in a nation where it stood no candidate at the 2024 election (the
// engine used to fill it in at half its national share: Reform UK on about 9%
// in Northern Ireland seats). A party that stood nowhere in 2024, such as
// Restore Britain, and the "Other" residual are outside the rule.
const readJson = (rel) => JSON.parse(readFileSync(path.join(process.cwd(), rel), "utf8"));
const pcons = readJson("data/identity/pcons-ge-next.json").pcons;
const forecast = readJson("data/predictions/ge-next/constituencies.json").predictions;
const assumptions = readJson("data/predictions/ge-next/assumptions.json");
const stood = partiesStoodByNation(pcons.map((p) => ({ country: p.country, baseline: baselineSharesFor(p) })));
const stoodAnywhere = new Set(stood.all);

describe("live forecast: no share for a party in a nation where it did not stand in 2024", () => {
  it("the run has the rule switched on and publishes it", () => {
    expect(GE_MODEL_OPTIONS.standingRule).toBe(true);
    expect(assumptions.parameters.parties_not_standing_in_nation_excluded).toBe(true);
  });

  it("every party with a share in a seat stood in that nation, or stood nowhere in 2024", () => {
    const breaches = [];
    let seats = 0;
    for (const [slug, rec] of Object.entries(forecast)) {
      if (!rec?.prediction) continue;
      seats += 1;
      const here = new Set(stood[String(rec.country).toLowerCase()] || []);
      for (const [party, v] of Object.entries(rec.prediction)) {
        if (!((v?.pct ?? 0) > 0)) continue;
        if (stoodAnywhere.has(party) && !here.has(party)) breaches.push(`${slug} (${rec.country}): ${party} ${v.pct}`);
      }
    }
    expect(seats).toBeGreaterThan(640);
    expect(breaches).toEqual([]);
  });

  it("the cases the correction was for are gone", () => {
    const ni = Object.values(forecast).filter((r) => r?.country === "northern_ireland" && r.prediction);
    expect(ni.length).toBe(18);
    for (const r of ni) for (const p of ["Labour", "Liberal Democrats", "Reform UK", "SNP", "Plaid Cymru"]) expect(r.prediction[p]?.pct ?? 0).toBe(0);
    const england = Object.values(forecast).filter((r) => r?.country === "england" && r.prediction);
    for (const r of england) for (const p of ["SNP", "Plaid Cymru"]) expect(r.prediction[p]?.pct ?? 0).toBe(0);
  });
});
