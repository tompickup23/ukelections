import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { buildScoreboard, entryStatus, poolParty, validateLedger } from "../scripts/lib/byelection-scoreboard.mjs";
import {
  RESEARCH_B1_LIVE,
  RESEARCH_LIVE,
  addOutsideEntry,
  importResearchLive,
  liveForecasterFor,
  loadContests,
  loadLedger,
} from "../scripts/scoreboard-log.mjs";
import { scoreboardSummary } from "../src/lib/pageSummaries.ts";

// Arm B1 as a second live research forecaster (research/ward-model-2026-11/BYARM_LIVE_SPEC.md).
const ROOT = process.cwd();
const ledger = loadLedger();
const contests = loadContests();

const d = {
  slug: "toy-ward-2026-12-10",
  generated_at: "2026-12-11T03:50:00.000Z",
  status: "upcoming",
  contest: { ballot_paper_id: "local.toy.toy-ward-2026-12-10", polling_day: "2026-12-10", council_name: "Toy", ward_name: "Toy Ward", territory: "ENG" },
};
const ballot = d.contest.ballot_paper_id;
const empty = { forecasters: ledger.forecasters, entries: [] };
const record = (version, over = {}) => ({
  ballot_paper_id: ballot,
  polling_day: d.contest.polling_day,
  status: "forecast",
  captured_at: "2026-12-04T21:00:00Z",
  model_version: version,
  code_commit: "abc123",
  shares: { "Reform UK": 0.4, Labour: 0.35, Conservative: 0.25, Others: 0 },
  called_leader: "Reform UK",
  win_chance: { "Reform UK": 0.61, Labour: 0.3, Conservative: 0.09 },
  inputs: { polls: { file: "p.json", latest_poll_date: "2026-11-30" }, contest_files: { commit: "def456" } },
  ...over,
});
const doc = (r) => ({ records: { [r.ballot_paper_id]: r } });
const run = (l, r, now) => importResearchLive(l, doc(r), [d], { source: "live_b1.json", now: new Date(now) });
const B1 = "ward-model-2026-11/B1";
const C2 = "ward-model-2026-11/C2";

describe("arm B1 in the scoreboard ledger", () => {
  it("is a research forecaster whose description says it missed a back-test rule and that only its live record counts", () => {
    const f = ledger.forecasters[RESEARCH_B1_LIVE];
    expect(f).toMatchObject({ kind: "forecaster", research: true, export: "data/scoreboard/research-ward-model-b1-live.json" });
    expect(f.description).toMatch(/^Research, not this site's published forecast\./);
    expect(f.description).toContain("missed one of its three pre-set rules");
    expect(f.description).toContain("only its live record counts");
    expect(f.description).not.toMatch(/[–—]| - /);
    expect(validateLedger(ledger)).toEqual([]);
  });

  it("routes a record by its model version: B1 to its own forecaster, C2 and unversioned records to the C2 live arm", () => {
    expect(liveForecasterFor({ model_version: B1 })).toBe(RESEARCH_B1_LIVE);
    expect(liveForecasterFor({ model_version: C2 })).toBe(RESEARCH_LIVE);
    expect(liveForecasterFor({})).toBe(RESEARCH_LIVE);
  });

  it("imports a B1 record under B1, naming its runner, and passes the ledger rules", () => {
    const res = run(empty, record(B1), "2026-12-05T10:00:00Z");
    expect(res.added).toEqual([ballot]);
    const e = res.ledger.entries[0];
    expect(e).toMatchObject({ forecaster: RESEARCH_B1_LIVE, status: "live", called_leader: "Reform UK", win_chance: 0.61, capture_method: "research_live" });
    expect(e.research.model_version).toBe(B1);
    expect(e.note).toContain("byarm_live_forecast.py");
    expect(validateLedger(res.ledger)).toEqual([]);
  });

  it("keeps B1 and C2 live entries for the same contest apart: neither import touches the other's entry", () => {
    const c2 = run(empty, record(C2, { called_leader: "Labour", shares: { Labour: 0.5, "Reform UK": 0.5 } }), "2026-12-05T10:00:00Z").ledger;
    const both = run(c2, record(B1), "2026-12-05T11:00:00Z");
    expect(both.added).toEqual([ballot]);
    expect(both.ledger.entries.map((e) => e.forecaster).sort()).toEqual([RESEARCH_B1_LIVE, RESEARCH_LIVE].sort());
    expect(both.ledger.entries.find((e) => e.forecaster === RESEARCH_LIVE)).toEqual(c2.entries[0]);
    // A later C2 capture replaces only the C2 entry.
    const later = run(both.ledger, record(C2, { captured_at: "2026-12-09T20:00:00Z" }), "2026-12-09T21:00:00Z");
    expect(later.replaced).toEqual([ballot]);
    expect(later.ledger.entries.find((e) => e.forecaster === RESEARCH_B1_LIVE)).toEqual(both.ledger.entries.find((e) => e.forecaster === RESEARCH_B1_LIVE));
  });

  it("freezes a B1 entry once polls open, as the C2 arm's", () => {
    const first = run(empty, record(B1), "2026-12-05T10:00:00Z").ledger;
    const changed = run(first, record(B1, { captured_at: "2026-12-10T06:30:00Z", called_leader: "Labour" }), "2026-12-10T07:00:00Z");
    expect(changed.refused).toEqual([{ ballot, reason: "polls have opened; the entry is frozen" }]);
    expect(changed.ledger.entries).toEqual(first.entries);
    expect(run(first, record(B1), "2026-12-11T10:00:00Z").unchanged).toEqual([ballot]);
    const late = run(empty, record(B1, { captured_at: "2026-12-10T07:00:00Z" }), "2026-12-11T10:00:00Z");
    expect(late.ledger.entries[0].status).toBe("retrospective");
  });

  it("is refused by --add", () => {
    expect(() => addOutsideEntry(empty, { forecaster: RESEARCH_B1_LIVE, contest: d.slug, party: "Labour", captured_at: "2026-12-09", source: "x" }, [d])).toThrow();
  });

  it("holds exactly the forecast records of the committed B1 file, with their own capture times", () => {
    const file = ledger.forecasters[RESEARCH_B1_LIVE].export;
    expect(existsSync(path.join(ROOT, file))).toBe(true);
    const live = JSON.parse(readFileSync(path.join(ROOT, file), "utf8"));
    expect(live.model_version).toBe(B1);
    const forecasts = Object.values(live.records).filter((r) => r.status === "forecast");
    const mine = ledger.entries.filter((e) => e.forecaster === RESEARCH_B1_LIVE);
    expect(mine.map((e) => e.ballot_paper_id).sort()).toEqual(forecasts.map((r) => r.ballot_paper_id).sort());
    for (const e of mine) {
      const r = live.records[e.ballot_paper_id];
      expect(r.model_version).toBe(B1);
      expect(e.captured_at).toBe(r.captured_at);
      expect(e.called_leader).toBe(poolParty(r.called_leader));
      expect(e.status).toBe(entryStatus(r.captured_at, r.polling_day));
    }
    // No B1 record reached the C2 live arm.
    const c2Ballots = new Set(ledger.entries.filter((e) => e.forecaster === RESEARCH_LIVE && e.research?.model_version === B1).map((e) => e.ballot_paper_id));
    expect(c2Ballots.size).toBe(0);
  });

  it("is named in the summary as research", () => {
    const board = buildScoreboard(ledger, contests);
    const block = board.live.find((b) => b.forecaster === RESEARCH_B1_LIVE);
    expect(block.research).toBe(true);
    const text = scoreboardSummary(board).join(" ");
    expect(text).toContain(`${block.name}, a research model and not this site's published forecast,`);
    expect(text).not.toMatch(/[–—]| - /);
  });
});
