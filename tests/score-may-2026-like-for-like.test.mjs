import { describe, expect, it } from "vitest";
import {
  ACTUALS_PATH,
  POSTAUDIT_PATH,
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
  it("reproduces 1,477 of 2,897 (51.0%) for the forecast locked on 26 April", () => {
    const r = scorePublishedVersion(postaudit, actuals, "prereg", { shares: false });
    expect(r.vote_leader.wards).toBe(2897);
    expect(r.vote_leader.correct).toBe(1477);
    expect((100 * r.vote_leader.accuracy).toFixed(1)).toBe("51.0");
    expect(r.missing_actuals).toEqual([]);
  });

  it("reproduces 1,634 of 2,897 (56.4%) for the polling-day version", () => {
    const r = scorePublishedVersion(postaudit, actuals, "live", { shares: false });
    expect(r.vote_leader.wards).toBe(2897);
    expect(r.vote_leader.correct).toBe(1634);
    expect((100 * r.vote_leader.accuracy).toFixed(1)).toBe("56.4");
    expect(r.by_party["Reform UK"].predicted_wins).toBe(1251);
    expect(r.by_party["Reform UK"].actual_wins).toBe(976);
    expect(r.miss_matrix["Reform UK"]["Liberal Democrats"]).toBe(225);
  });

  it("reproduces the seat-leader basis (1,433 and 1,600 of 2,810)", () => {
    expect(scorePublishedVersion(postaudit, actuals, "prereg", { shares: false }).seat_leader.correct).toBe(1433);
    const live = scorePublishedVersion(postaudit, actuals, "live", { shares: false }).seat_leader;
    expect(live.wards).toBe(2810);
    expect(live.correct).toBe(1600);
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
