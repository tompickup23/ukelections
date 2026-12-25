import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { EARLY_FILE, RECONCILIATION_FILE, build, documents, loadEarlyInputs } from "../scripts/build-tally-2016-2024.mjs";
import { ballotParty, earlierProblems, parseBallotId, scopeExclusion, tallyPeriod } from "../scripts/lib/byelection-tally.mjs";
import { councilKey, pairContests, wardLikeness } from "../scripts/lib/tally-reconcile.mjs";
import { parseLeapDay } from "../scripts/import-tally-snapshots.mjs";
import { canonParty } from "../scripts/lib/local-byelection-model.mjs";

const read = (f) => JSON.parse(readFileSync(f, "utf8"));
const inputs = loadEarlyInputs();
const early = read(EARLY_FILE);
const reconciliation = read(RECONCILIATION_FILE);
const snapshots = read("data/tally/2016-2024/sources.json");
const live = read("data/tally/council-byelections.json").contests;
const { periods } = read("data/tally/periods.json");
const all = [...early.contests, ...live];
const text = (f) => readFileSync(f, "utf8");

describe("the record from 1 January 2016 to 4 July 2024", () => {
  const built = build(inputs);

  it("is what a fresh run writes, with nothing left unexplained", () => {
    const docs = documents(built);
    expect(docs.early === text(EARLY_FILE)).toBe(true);
    expect(docs.reconciliation === text(RECONCILIATION_FILE)).toBe(true);
    expect(built.open).toEqual([]);
    expect(reconciliation.reconciled_from).toBe("2016-01-01");
  });

  it("rests on dated, hashed downloads and makes no request itself", () => {
    for (const f of snapshots.files) {
      expect(f.url, f.title).toMatch(/^https:\/\//);
      expect(f.accessed_at, f.title).toMatch(/^2026-12-24T/);
      expect(f.sha256, f.title).toMatch(/^[0-9a-f]{64}$/);
    }
    expect(snapshots.files.filter((f) => f.publisher === "Democracy Club")).toHaveLength(1);
    const scripts = ["build-tally-2016-2024.mjs", "import-tally-snapshots.mjs", "build-byelection-tally.mjs", "nightly-byelection-tally.mjs", "lib/tally-reconcile.mjs"];
    for (const s of scripts) expect(text(`scripts/${s}`), s).not.toMatch(/\bfetch\(|https?\.get|curl/);
  });

  it("feeds the tally only: no other script reads it", () => {
    const mine = new Set(["build-tally-2016-2024.mjs", "import-tally-snapshots.mjs", "build-byelection-tally.mjs"]);
    for (const f of readdirSync("scripts").filter((x) => /\.(mjs|py)$/.test(x) && !mine.has(x))) expect(text(`scripts/${f}`), f).not.toMatch(/tally\/2016-2024|council-byelections-2016-2024/);
  });

  it("holds each contest once, inside the rule, with a party for every seat and no person named", () => {
    const place = new Set();
    for (const c of all) {
      const id = parseBallotId(c.ballot_paper_id);
      expect(scopeExclusion(c.ballot_paper_id), c.ballot_paper_id).toBeNull();
      expect(id.date).toBe(c.date);
      expect(c.winners, c.ballot_paper_id).toHaveLength(c.seats);
      for (const w of c.winners) expect(Object.keys(w)).toEqual(["party", "label"]);
      const key = `${c.date} ${councilKey(c.council)} ${c.ward.toLowerCase().replace(/[^a-z]/g, "")}`;
      expect(place.has(key), key).toBe(false);
      place.add(key);
    }
    expect(new Set(early.contests.map((c) => c.date <= "2024-07-04" && c.date >= "2016-01-01"))).toEqual(new Set([true]));
    expect(Math.min(...live.map((c) => Date.parse(c.date)))).toBeGreaterThan(Date.parse("2024-07-04"));
  });

  it("does not count twice where both files cover 2017", () => {
    const y = reconciliation.years.find((x) => x.year === "2017");
    const rows = early.contests.filter((c) => c.date.startsWith("2017"));
    const both = y.in_both_files;
    expect(y.democracy_club.matched + y.archive_project.matched - both).toBe(rows.length);
    expect(both).toBeGreaterThan(200);
  });

  it("accounts for every contest each source lists, year by year", () => {
    for (const y of reconciliation.years) {
      const out = (publisher) => reconciliation.differences.filter((d) => d.year === y.year && /^left_out/.test(d.kind) && d.held_by.includes(publisher)).length;
      expect(y.archive_project.matched + out("Local Elections Archive Project"), y.year).toBe(y.archive_project.listed);
      // Two polls Democracy Club marks as cancelled are not among those it lists as held.
      expect(y.democracy_club.matched + out("Democracy Club"), y.year).toBeGreaterThanOrEqual(y.democracy_club.listed);
      const seats = Object.values(y.seats_by_party).reduce((a, b) => a + b, 0);
      expect(seats, y.year).toBe(y.seats);
      expect(early.contests.filter((c) => c.date.startsWith(y.year)).length, y.year).toBe(y.contests);
      expect(y.unexplained, y.year).toEqual([]);
    }
    expect(reconciliation.years.filter((y) => y.elections_centre).map((y) => y.year)).toEqual(["2016", "2017", "2018", "2019", "2020"]);
  });

  it("gives a reason for every difference, and sources where a person settled it", () => {
    const automatic = new Set(["votes", "votes_from_archive", "candidates"]);
    for (const d of reconciliation.differences) {
      expect(d.why, `${d.kind} ${d.contest}`).toMatch(/\w.{20,}/);
      expect(d.why).not.toMatch(/TODO|[\u2013\u2014]| - /);
      if (["winner", "seats", "one_file_only", "left_out_ordinary_poll", "left_out_void_poll"].includes(d.kind)) expect(d.sources.length, `${d.kind} ${d.contest}`).toBeGreaterThan(0);
      for (const s of d.sources ?? []) expect([s.publisher, s.title, s.url, s.accessed_at].every(Boolean), d.contest).toBe(true);
      if (automatic.has(d.kind)) expect(all.find((c) => c.ballot_paper_id === d.contest)).toBeTruthy();
    }
  });

  it("gives no votes where the two files count them differently", () => {
    const ids = reconciliation.differences.filter((d) => d.kind === "votes").map((d) => d.contest);
    expect(ids).toContain("local.vale-of-white-horse.sutton-courtenay.by.2024-06-20");
    for (const c of early.contests.filter((x) => ids.includes(x.ballot_paper_id))) {
      expect([c.votes, c.winning_share, c.margin]).toEqual([null, null, null]);
      expect(c.parties_standing.every((p) => p.votes === null)).toBe(true);
      expect(c.left_out.shares).toMatch(/different counts/);
    }
  });

  it("stops the record at a year with an unexplained difference", () => {
    const lost = { ...inputs, leap: inputs.leap.filter((c) => !(c.date === "2019-12-12" && c.ward === "Vange") && c.ward !== "Botcherby") };
    expect(build(lost).reconciled_from).toBe("2017-01-01");
    const dc = inputs.dc.map((b) => (b.id === "local.vale-of-white-horse.sutton-courtenay.by.2024-06-20" ? { ...b, candidates: b.candidates.map((c) => ({ ...c, elected: false })) } : b));
    expect(build({ ...inputs, dc }).reconciled_from).toBeNull();
  });
});

describe("the party row for each ballot name", () => {
  it("puts the Brexit Party in Reform UK's row under its own name, and keeps UKIP apart", () => {
    expect(ballotParty("The Brexit Party")).toEqual({ party: "Reform UK", label: "The Brexit Party" });
    expect(ballotParty("Reform UK").party).toBe("Reform UK");
    expect(ballotParty("UK Independence Party (UKIP)").party).toBe("Other");
    // The forecasts read canonParty(), which this does not change.
    expect(canonParty("The Brexit Party")).toBe("Other");
    const brexit = early.contests.filter((c) => c.parties_standing.some((p) => p.label === "The Brexit Party"));
    expect(brexit).toHaveLength(6);
    expect(brexit.every((c) => c.date < "2021-01-04")).toBe(true);
    expect(early.contests.some((c) => c.date < "2021-01-04" && c.parties_standing.some((p) => p.label === "Reform UK"))).toBe(false);
  });

  it("never puts two registered parties that stood against each other in one named row", () => {
    const JOINT = new Set(["PP53", "joint-party:53-119"]); // Labour, and Labour and Co-operative: one joint candidacy
    for (const b of inputs.dc) {
      const rows = new Map();
      for (const c of b.candidates) {
        const { party } = ballotParty(c.party);
        if (party === "Other" || party === "Independent") continue;
        rows.set(party, (rows.get(party) ?? new Set()).add(JOINT.has(c.register) ? "PP53" : c.register));
      }
      for (const [party, registers] of rows) expect(registers.size, `${b.id} ${party}`).toBe(1);
    }
  });

  it("gives one row to each registration, whatever year it stood in", () => {
    const rows = new Map();
    for (const b of inputs.dc) for (const c of b.candidates) rows.set(c.register, (rows.get(c.register) ?? new Set()).add(ballotParty(c.party).party));
    for (const [register, parties] of rows) expect([...parties], register).toHaveLength(1);
  });

  it("names every party the README lists, and no code of the archive's is left bare but the two it says", () => {
    const readme = text("data/tally/README.md");
    for (const label of ["The Brexit Party", "Labour and Co-operative Party", "Scottish Green Party", "UK Independence Party (UKIP)"]) expect(readme).toContain(label);
    const labels = new Set(early.contests.flatMap((c) => c.parties_standing.map((p) => p.label)));
    const codes = new Set(inputs.leap.flatMap((c) => c.candidates.map((x) => x.party)));
    expect([...labels].filter((l) => codes.has(l) && !inputs.dc.some((b) => b.candidates.some((c) => c.party === l))).sort()).toEqual(["BPP", "Republic"]);
  });
});

describe("matching contests between sources", () => {
  const c = (key, date, council_slug, ward) => ({ key, date, council_slug, ward });

  it("needs the same council and day, and pairs the closest names first", () => {
    const left = [c("a", "2017-05-04", "x", "St Mary's"), c("b", "2017-05-04", "x", "St Mary's North"), c("d", "2017-05-11", "x", "Hill")];
    const right = [c("1", "2017-05-04", "x", "Saint Marys North"), c("2", "2017-05-04", "x", "St. Mary's"), c("3", "2017-05-12", "x", "Hill"), c("4", "2017-05-11", "y", "Hill")];
    const { pairs, leftOnly, rightOnly } = pairContests(left, right);
    expect(pairs.map((p) => p.left.key + p.right.key).sort()).toEqual(["a2", "b1"]);
    expect([leftOnly.map((x) => x.key), rightOnly.map((x) => x.key)]).toEqual([["d"], ["3", "4"]]);
    expect(pairContests(left, right, { same: { 3: "d" } }).leftOnly).toEqual([]);
    expect(wardLikeness("Eye, Thorney & Newborough", "Eye Thorney and Newborough")).toBe(1);
  });

  it("reads a polling day page without taking a candidate's name", () => {
    const [first] = inputs.leap;
    expect(Object.keys(first.candidates[0])).toEqual(["party", "votes", "elected"]);
    expect(parseLeapDay("<p>no contests</p>", "2017-05-04")).toEqual([]);
  });
});

describe("the starting points before 4 July 2024", () => {
  const seats = (t) => Object.fromEntries(t.parties.filter((p) => p.seats).map((p) => [p.party, p.seats]));
  const until = "2026-12-23";
  const PINNED = [
    ["since-may-2024", 848, 863, {"Liberal Democrats": 193, "Labour": 185, "Reform UK": 173, "Conservative": 165, "Green Party": 61, "Independent": 39, "Plaid Cymru": 20, "SNP": 20, "Other": 7}],
    ["since-may-2023", 1069, 1086, {"Labour": 256, "Liberal Democrats": 255, "Conservative": 211, "Reform UK": 173, "Green Party": 80, "Independent": 57, "Plaid Cymru": 22, "SNP": 20, "Other": 12}],
    ["since-prime-minister-october-2022", 1177, 1197, {"Labour": 300, "Liberal Democrats": 275, "Conservative": 239, "Reform UK": 173, "Green Party": 86, "Independent": 67, "Plaid Cymru": 24, "SNP": 21, "Other": 12}],
    ["since-prime-minister-september-2022", 1213, 1234, {"Labour": 312, "Liberal Democrats": 280, "Conservative": 250, "Reform UK": 173, "Green Party": 89, "Independent": 70, "Plaid Cymru": 27, "SNP": 21, "Other": 12}],
    ["since-may-2022", 1270, 1291, {"Labour": 337, "Liberal Democrats": 289, "Conservative": 261, "Reform UK": 173, "Green Party": 92, "Independent": 78, "Plaid Cymru": 27, "SNP": 21, "Other": 13}],
    ["since-may-2021", 1521, 1547, {"Labour": 400, "Conservative": 350, "Liberal Democrats": 349, "Reform UK": 173, "Green Party": 110, "Independent": 93, "Plaid Cymru": 29, "SNP": 24, "Other": 19}],
    ["since-general-election-2019", 1839, 1870, {"Conservative": 530, "Labour": 477, "Liberal Democrats": 374, "Reform UK": 173, "Green Party": 116, "Independent": 114, "Plaid Cymru": 34, "SNP": 31, "Other": 21}],
    ["since-prime-minister-july-2019", 1953, 1985, {"Conservative": 583, "Labour": 502, "Liberal Democrats": 395, "Reform UK": 173, "Independent": 121, "Green Party": 117, "SNP": 37, "Plaid Cymru": 35, "Other": 22}],
    ["since-general-election-2017", 2399, 2433, {"Conservative": 747, "Labour": 650, "Liberal Democrats": 470, "Reform UK": 173, "Independent": 156, "Green Party": 122, "SNP": 44, "Plaid Cymru": 40, "Other": 31}],
    ["since-may-2017", 2437, 2472, {"Conservative": 762, "Labour": 670, "Liberal Democrats": 472, "Reform UK": 173, "Independent": 158, "Green Party": 122, "SNP": 44, "Plaid Cymru": 40, "Other": 31}],
    ["since-prime-minister-july-2016", 2753, 2791, {"Conservative": 906, "Labour": 745, "Liberal Democrats": 530, "Reform UK": 173, "Independent": 172, "Green Party": 126, "SNP": 49, "Other": 45, "Plaid Cymru": 45}],
    ["since-may-2016", 2777, 2815, {"Conservative": 912, "Labour": 751, "Liberal Democrats": 534, "Independent": 177, "Reform UK": 173, "Green Party": 127, "SNP": 49, "Other": 47, "Plaid Cymru": 45}],
    ["parliament-2019", 1068, 1085, {"Conservative": 384, "Labour": 337, "Liberal Democrats": 188, "Independent": 78, "Green Party": 58, "Other": 14, "Plaid Cymru": 14, "SNP": 11, "Reform UK": 1}],
    ["prime-ministers-october-2022-to-july-2024", 406, 412, {"Labour": 160, "Conservative": 93, "Liberal Democrats": 89, "Independent": 31, "Green Party": 28, "Other": 5, "Plaid Cymru": 4, "Reform UK": 1, "SNP": 1}],
    ["prime-ministers-july-2019-to-september-2022", 740, 751, {"Conservative": 333, "Labour": 190, "Liberal Democrats": 115, "Independent": 51, "Green Party": 28, "SNP": 16, "Other": 10, "Plaid Cymru": 8}],
  ];

  it.each(PINNED)("counts %s", (id, contests, filled, expected) => {
    const period = periods.find((p) => p.id === id);
    expect(period.complete, id).toBe(true);
    const t = tallyPeriod(all, period, until);
    expect([t.contests, t.seats, t.seats_with_a_winner]).toEqual([contests, filled, filled]);
    expect(seats(t)).toEqual(expected);
  });

  it("opens every one, and offers none of them to search engines", () => {
    const older = periods.filter((p) => p.start_date < "2024-07-04");
    expect(older).toHaveLength(15);
    for (const p of older) expect([p.complete, p.indexed], p.id).toEqual([true, false]);
  });

  it("is complete only with both snapshots and a reconciliation that matches the rows", () => {
    const evidence = { snapshots, reconciliation };
    for (const period of periods.filter((p) => p.counts_from <= "2024-07-04")) {
      expect(earlierProblems(period, all, evidence), period.id).toEqual([]);
      expect(earlierProblems(period, all, null).join(), period.id).toMatch(/No dated download from Democracy Club.*No dated download from Local Elections Archive Project.*not been reconciled/);
      const without = (publisher) => ({ ...evidence, snapshots: { files: snapshots.files.filter((f) => f.publisher !== publisher) } });
      expect(earlierProblems(period, all, without("Local Elections Archive Project")), period.id).toHaveLength(1);
      expect(earlierProblems(period, early.contests.slice(0, -1), evidence).join(), period.id).toMatch(/2024 holds/);
      const later = { ...reconciliation, reconciled_from: "2024-07-01" };
      expect(earlierProblems(period, all, { ...evidence, reconciliation: later }).join(), period.id).toMatch(/reconciled only from 2024-07-01/);
      const open = { ...reconciliation, years: reconciliation.years.map((y) => (y.year === "2024" ? { ...y, unexplained: [{}] } : y)) };
      expect(earlierProblems(period, all, { ...evidence, reconciliation: open }).join(), period.id).toMatch(/nobody has explained/);
    }
  });
});
