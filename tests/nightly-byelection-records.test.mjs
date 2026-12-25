import { afterEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { PERIODS_FILE, loadInputs } from "../scripts/build-byelection-tally.mjs";
import { nightlyTally, tallyProblems } from "../scripts/nightly-byelection-tally.mjs";
import { BAROMETER_FILE, barometerProblems, pollsAgainstProblems, refreshBarometer } from "../scripts/nightly-byelection-barometer.mjs";
import { tallyData, tallyViews } from "../src/lib/byElectionTally";

const read = (f) => JSON.parse(readFileSync(f, "utf8"));
const inputs = loadInputs();
const { committed } = inputs;
const periods = read(PERIODS_FILE);
const run = (over = {}) => nightlyTally({ ...inputs, ...over }, periods);
const find = (docs, id) => docs.contestsDoc.contests.find((c) => c.ballot_paper_id === id);

// Contests after anything the record can hold, so the tests outlive new results.
const contest = (ward, date, winner, extra = {}) => ({
  status: winner ? "concluded" : "polls_closed",
  contest: { ballot_paper_id: `local.leeds.${ward}.by.${date}`, council_name: "Leeds City Council", ward_name: ward, division_type: "MTW", territory: "ENG", voting_system: "FPTP", seats_contested: 1, polling_day: date },
  field: { candidates: ["Labour Party", "Reform UK", "Green Party"].map((party_name) => ({ party_name, votes: winner ? 100 : null, elected: winner ? party_name === winner : null })) },
  ...extra,
});
const settled = inputs.contestFiles.filter((d) => d.contest.polling_day <= committed.as_at);
const withFiles = (...files) => run({ contestFiles: [...settled, ...files] });
const sidecarRow = inputs.sidecar.find((r) => find({ contestsDoc: committed }, r.ballot_paper_id)?.provenance === "auto_ingested_dc" && r.candidates.length > 1);
const swapWinner = (row, review_status) => {
  const next = row.candidates.findIndex((c) => !c.elected && c.party_name !== row.candidates.find((w) => w.elected).party_name);
  return { ...row, review_status, candidates: row.candidates.map((c, i) => ({ ...c, elected: i === next })) };
};

describe("the nightly tally", () => {
  it("changes no contest when nothing new has arrived", () => {
    const night = run({ contestFiles: settled });
    expect(night.problems).toEqual([]);
    expect(night.contestsDoc.as_at).toBe(committed.as_at);
    expect(night.contestsDoc.contests).toEqual(committed.contests);
  });

  it("gives the same record with no archive, an old one and an empty one", () => {
    const none = run();
    const old = inputs.committed.contests.filter((c) => c.basis === "archive").slice(0, 5)
      .map((c) => ({ ballot_paper_id: c.ballot_paper_id, review_status: "hand_verified_declaration", candidates: [] }));
    for (const archive of [old, []]) expect(run({ archive })).toEqual(none);
    expect(none.contestsDoc.contests.filter((c) => c.basis === "archive")).toHaveLength(committed.contests.filter((c) => c.basis === "archive").length);
  });

  it("keeps a committed contest its inputs drop, lose the winner of or weaken", () => {
    const id = sidecarRow.ballot_paper_id;
    const others = inputs.sidecar.filter((r) => r !== sidecarRow);
    const noFile = settled.filter((d) => d.contest.ballot_paper_id !== id);
    const noWinner = { ...sidecarRow, candidates: sidecarRow.candidates.map((c) => ({ ...c, elected: null })) };
    for (const sidecar of [others, [...others, noWinner]]) {
      const night = run({ sidecar, contestFiles: noFile });
      expect(night.kept).toContain(id);
      expect(find(night, id)).toEqual(find({ contestsDoc: committed }, id));
      expect(night.problems).toEqual([]);
    }
    const hand = committed.contests.find((c) => c.provenance === "hand_verified_declaration" && c.basis === "sidecar");
    const weaker = inputs.sidecar.map((r) => (r.ballot_paper_id === hand.ballot_paper_id ? swapWinner(r, "auto_ingested_dc") : r));
    expect(find(run({ sidecar: weaker, contestFiles: settled }), hand.ballot_paper_id)).toEqual(hand);
  });

  it("lets only a hand-verified source change a winner", () => {
    const swap = (status) => run({ contestFiles: settled, sidecar: inputs.sidecar.map((r) => (r === sidecarRow ? swapWinner(r, status) : r)) });
    expect(swap("auto_ingested_dc").problems.join()).toMatch(/would change winner .* no hand-verified source/);
    for (const status of ["hand_verified_two_sources", "hand_verified_declaration"]) {
      const night = swap(status);
      expect(night.problems).toEqual([]);
      expect(find(night, sidecarRow.ballot_paper_id).winners).not.toEqual(find({ contestsDoc: committed }, sidecarRow.ballot_paper_id).winners);
    }
  });

  it("adds a new result and moves the end date to its polling day, not to today", () => {
    const night = withFiles(contest("a", "2090-01-05", "Reform UK"), contest("b", "2090-02-02", null, { status: "upcoming" }));
    expect(night.problems).toEqual([]);
    expect(night.contestsDoc.as_at).toBe("2090-01-05");
    expect(night.periodsDoc.as_at).toBe("2090-01-05");
    expect(night.contestsDoc.totals.contests).toBe(committed.totals.contests + 1);
    expect(night.waiting).toEqual([]);
  });

  it("stops before the first polling day still waiting for a winner, and names the contest", () => {
    const night = withFiles(contest("a", "2090-01-05", "Reform UK"), contest("b", "2090-01-12", null), contest("c", "2090-01-12", "Labour Party"), contest("d", "2090-01-19", "Labour Party"));
    expect(night.contestsDoc.as_at).toBe("2090-01-05");
    expect(night.waiting).toEqual(["local.leeds.b.by.2090-01-12"]);
    expect(night.problems).toEqual([]);
    expect(night.periodsDoc.periods.filter((p) => p.complete)).toHaveLength(periods.periods.filter((p) => p.complete).length);
  });

  it("gives the site a record it can build from", () => {
    const night = withFiles(contest("a", "2090-01-05", "Reform UK"));
    const views = tallyViews(tallyData(night.contestsDoc, night.periodsDoc, { contests: inputs.early.contests, reconciledFrom: inputs.early.reconciliation.reconciled_from }));
    expect(views[0]).toMatchObject({ main: true, asAt: "2090-01-05", contests: committed.totals.contests + 1 });
  });

  it("refuses a record that has lost a contest, a seat, a complete period or a day", () => {
    const was = { contestsDoc: committed, periodsDoc: periods };
    expect(tallyProblems(was, was)).toEqual([]);
    const [first, ...rest] = committed.contests;
    const but = (contestsDoc, periodsDoc = periods) => tallyProblems(was, { contestsDoc: { ...committed, ...contestsDoc }, periodsDoc }).join("\n");
    expect(but({ contests: rest })).toMatch(new RegExp(`since-general-election-2024 would fall from ${committed.contests.length} to ${rest.length} contests[\\s\\S]*${first.ballot_paper_id} would disappear`));
    expect(but({ contests: [...rest, { ...first, seats: 0 }] })).toMatch(/seats/);
    expect(but({ as_at: "2026-01-01" })).toMatch(/move back/);
    const open = periods.periods.map((p) => (p.default ? { ...p, complete: false, incomplete_because: ["x has no winner on record."] } : p));
    expect(but({}, { ...periods, periods: open })).toMatch(/stop being complete: x has no winner/);
    // A contest found late, before the end date, does exactly that.
    const late = withFiles(contest("late", "2026-12-01", null));
    expect(late.problems.join()).toMatch(/stop being complete: local\.leeds\.late/);
  });
});

describe("the contests to 4 July 2024 on a nightly run", () => {
  const { early } = inputs;
  const files = settled;

  it("leaves every earlier starting point as it was", () => {
    const night = run({ contestFiles: files });
    expect(night.problems).toEqual([]);
    expect(night.periodsDoc).toEqual(periods);
    expect(night.periodsDoc.periods.filter((p) => p.complete && p.start_date < "2024-07-04")).toHaveLength(15);
  });

  it("refuses to publish when that file has lost a contest, a seat, its reconciliation or its snapshots", () => {
    const [first, ...rest] = [...early.contests].reverse();
    const cases = [
      { ...early, contests: rest },
      { ...early, contests: [{ ...first, seats: first.seats + 1 }, ...rest] },
      { ...early, contests: [] },
      { ...early, reconciliation: null },
      { ...early, snapshots: { files: [] } },
    ];
    for (const broken of cases) expect(run({ contestFiles: files, early: broken }).problems.join()).toMatch(/since-may-2024 would stop being complete/);
  });

  it("refuses a new record whose earlier starts fall with it", () => {
    const was = { contestsDoc: committed, periodsDoc: periods };
    const now = { contestsDoc: { ...committed, contests: committed.contests.slice(1) }, periodsDoc: periods };
    expect(tallyProblems(was, now, early.contests).join()).toMatch(/since-may-2016 would fall from/);
  });
});

describe("the nightly barometer", () => {
  const doc = read(BAROMETER_FILE);
  const POLLS = "data/transparency/polls-against-byelections.json";
  const roots = [];
  afterEach(() => { for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true }); });
  const site = () => {
    const root = mkdtempSync(path.join(tmpdir(), "barometer-"));
    roots.push(root);
    mkdirSync(path.join(root, path.dirname(BAROMETER_FILE)), { recursive: true });
    const file = path.join(root, BAROMETER_FILE);
    writeFileSync(file, JSON.stringify(doc, null, 2));
    const night = (next) => refreshBarometer({ root, build: () => writeFileSync(file, JSON.stringify(next, null, 2)) });
    return { root, file, night, now: () => JSON.parse(readFileSync(file, "utf8")) };
  };
  const last = doc.months.at(-1);
  const grown = { ...doc, generated_at: "2090-01-05", contests_in_window: doc.contests_in_window + 1, months: [...doc.months.slice(0, -1), { ...last, contests: last.contests + 1 }] };
  // What an old archive does: contests go missing from the middle of the record.
  const shrunk = { ...grown, months: [{ ...doc.months[0], contests: doc.months[0].contests - 1 }, ...doc.months.slice(1)] };

  it("takes a fuller record, and keeps the committed bytes when only the run date differs", () => {
    const a = site();
    expect(a.night({ ...doc, generated_at: "2090-01-05" })).toEqual([]);
    expect(a.now()).toEqual(doc);
    expect(a.night(grown)).toEqual([]);
    expect(a.now()).toEqual(grown);
  });

  it("puts the committed file back when the record has shrunk or the builder fails", () => {
    const a = site();
    expect(a.night(shrunk).join()).toMatch(/would fall from/);
    expect(a.now()).toEqual(doc);
    const fails = refreshBarometer({ root: a.root, build: () => {
      writeFileSync(a.file, "{");
      writeFileSync(path.join(a.root, POLLS), "{}");
      throw new Error("no archive");
    } });
    expect(fails).toEqual(["no archive"]);
    expect(a.now()).toEqual(doc);
    expect(existsSync(path.join(a.root, POLLS))).toBe(false);
  });

  it("names a lost month, a lost line and an earlier last contest", () => {
    expect(barometerProblems(doc, doc)).toEqual([]);
    const worse = { ...doc, months: doc.months.slice(0, -1), parties_shown: doc.parties_shown.slice(1), latest_contest_date: "2026-01-01" };
    const said = barometerProblems(doc, worse).join("\n");
    expect(said).toMatch(/latest contest would move back/);
    expect(said).toContain(`${last.month} would fall`);
    expect(said).toContain(`${doc.parties_shown[0]} would lose its line`);
  });

  it("takes a comparison with the polls that has grown, and refuses one that has lost data", () => {
    const committed = read(POLLS);
    const edit = (change) => {
      const next = structuredClone(committed);
      change(next);
      return next;
    };
    const fuller = edit((d) => {
      d.generated_at = "2090-01-05";
      d.polls.count += 3;
      d.polls.last = "2090-01-04";
      d.by_elections.compared += 1;
      d.table[0].contests += 1;
    });
    const shorter = edit((d) => {
      d.polls.last = "2026-01-01";
      d.polls.count -= 1;
      d.by_elections.compared -= 1;
    });
    expect(pollsAgainstProblems(committed, committed)).toEqual([]);
    expect(pollsAgainstProblems(committed, fuller)).toEqual([]);
    const said = pollsAgainstProblems(committed, shorter).join("\n");
    expect(said).toMatch(/last poll would move back/);
    expect(said).toMatch(/polls read would fall/);
    expect(said).toMatch(/contests compared would fall/);

    const a = site();
    const file = path.join(a.root, POLLS);
    writeFileSync(file, JSON.stringify(committed, null, 2));
    const night = (polls) => refreshBarometer({ root: a.root, build: () => {
      writeFileSync(a.file, JSON.stringify(grown, null, 2));
      writeFileSync(file, JSON.stringify(polls, null, 2));
    } });
    const now = () => JSON.parse(readFileSync(file, "utf8"));
    expect(night(fuller)).toEqual([]);
    expect(now()).toEqual(fuller);
    writeFileSync(file, JSON.stringify(committed, null, 2));
    expect(night(shorter).join()).toMatch(/comparison with the polls: /);
    expect(now()).toEqual(committed);
    // The barometer itself is judged on its own.
    expect(a.now()).toEqual(grown);
  });
});
