import { describe, expect, it } from "vitest";
import {
  ACTUALS_PATH,
  POSTAUDIT_PATH,
  localRows,
  poolParty,
  pooledShares,
  readJson,
  scorePublishedVersion,
  topParty,
} from "../scripts/score-may-2026-like-for-like.mjs";

// Shares come from git history, which CI's shallow checkout lacks, so the
// reproduction runs on the post-audit rows alone.
const postaudit = readJson(POSTAUDIT_PATH);
const actuals = readJson(ACTUALS_PATH).by_ballot;

describe("May 2026 like-for-like score", () => {
  it("reproduces 1,495 of 2,945 (50.8%) for the forecast locked on 26 April", () => {
    const r = scorePublishedVersion(postaudit, actuals, "prereg", { shares: false });
    expect(r.vote_leader.wards).toBe(2945);
    expect(r.vote_leader.correct).toBe(1495);
    expect((100 * r.vote_leader.accuracy).toFixed(1)).toBe("50.8");
    expect(r.missing_actuals).toEqual([]);
  });

  it("reproduces 1,665 of 2,945 (56.5%) for the polling-day version", () => {
    const r = scorePublishedVersion(postaudit, actuals, "live", { shares: false });
    expect(r.vote_leader.wards).toBe(2945);
    expect(r.vote_leader.correct).toBe(1665);
    expect((100 * r.vote_leader.accuracy).toFixed(1)).toBe("56.5");
    expect(r.by_party["Reform UK"].predicted_wins).toBe(1240);
    expect(r.by_party["Reform UK"].actual_wins).toBe(979);
    expect(r.miss_matrix["Reform UK"]["Liberal Democrats"]).toBe(221);
  });

  it("scores every ward that voted, and the 20 by-elections apart", () => {
    const voted = readJson("data/identity/wards-may-2026.json").wards
      .filter((w) => w.tier === "local" && !w.cancelled && !w.ballot_paper_id.includes(".by."))
      .map((w) => w.ballot_paper_id).sort();
    for (const v of ["prereg", "live"]) expect(localRows(postaudit, v).map((r) => r.ballot_paper_id).sort()).toEqual(voted);
    expect(voted.length).toBe(2945);
    expect(scorePublishedVersion(postaudit, actuals, "prereg", { shares: false }).same_day_byelections).toMatchObject({ wards: 20, correct: 12 });
    expect(scorePublishedVersion(postaudit, actuals, "live", { shares: false }).same_day_byelections).toMatchObject({ wards: 20, correct: 9 });
  });

  it("reproduces the seat-leader basis (1,450 and 1,629 of 2,849)", () => {
    expect(scorePublishedVersion(postaudit, actuals, "prereg", { shares: false }).seat_leader.correct).toBe(1450);
    const live = scorePublishedVersion(postaudit, actuals, "live", { shares: false }).seat_leader;
    expect(live.wards).toBe(2849);
    expect(live.correct).toBe(1629);
  });

  // The label came from one Wikipedia table. The council lists these candidates
  // as Labour Party, and the results file has followed it since 27 December 2026.
  it("holds no Labour Co-operative label, and still pools one when asked", () => {
    expect(poolParty("Labour Co-operative")).toBe("Others");
    expect(poolParty("Labour Co-operative", { normaliseCoop: true })).toBe("Labour");
    const labelled = Object.values(actuals).filter((r) => r.candidates.some((c) => c.party_canonical === "Labour Co-operative"));
    expect(labelled).toEqual([]);
    expect(topParty(pooledShares(actuals["local.waltham-forest.upper-walthamstow.2026-05-07"].vote_shares))).toBe("Labour");
  });
});
