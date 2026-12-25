import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import {
  contestsInPeriod, dayAfter, defendingParties, inPeriod, leaderOf, parseBallotId, partiesStanding, periodCompleteness,
  publicSource, scopeExclusion, seatChanges, tallyPeriod, tallyRow, winnersFromCandidates,
} from "../scripts/lib/byelection-tally.mjs";
import { CONTESTS_FILE, PERIODS_FILE, buildTally, loadInputs } from "../scripts/build-byelection-tally.mjs";
import { PARTIES, canonParty } from "../scripts/lib/local-byelection-model.mjs";
import { partyColour } from "../src/lib/predictions";
import { shortPartyLabel } from "../src/lib/siteData";

const read = (f) => JSON.parse(readFileSync(f, "utf8"));
const doc = read(CONTESTS_FILE);
const { periods } = read(PERIODS_FILE);
const { contests, as_at: asAt } = doc;
const register = read("data/tally/ballot-register.json").ballots;
const byId = new Map(contests.map((c) => [c.ballot_paper_id, c]));
const contestFiles = readdirSync("data/contests/local-byelections")
  .filter((f) => /-\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => read(`data/contests/local-byelections/${f}`));

const HUTTON = "local.redcar-and-cleveland.hutton.by.2026-12-10";

const REG = { council_name: "A", ward_name: "B", division_type: "DIW", territory: "ENG", voting_system: "FPTP", seats_contested: 1 };
const cand = (party_name, votes, elected) => ({ party_name, votes, elected });
const row = (over = {}) => tallyRow({
  id: "local.a.b.by.2025-01-02", register: REG, source: "https://example.org/", tier: "auto_ingested_dc", basis: "sidecar",
  candidates: [cand("Labour Party", 10, true), cand("Green Party", 5, false)], ...over,
});
const PERIOD = { id: "t", start_date: "2024-07-04", counts_from: "2024-07-05", end_date: null };

describe("the counting rule", () => {
  it("counts from the day after the date named, to the end of the last day", () => {
    expect(dayAfter("2024-02-28")).toBe("2024-02-29");
    expect(dayAfter("2026-12-31")).toBe("2027-01-01");
    const p = { counts_from: "2025-05-02", end_date: "2025-06-01" };
    expect(["2025-05-01", "2025-05-02", "2025-06-01", "2025-06-02"].map((d) => inPeriod(d, p, "2026-01-01"))).toEqual([false, true, true, false]);
    expect(inPeriod("2025-05-20", p, "2025-05-19")).toBe(false);
  });

  it("counts each seat in a contest for several seats, and the contest once", () => {
    const c = row({ register: { ...REG, seats_contested: 3 }, candidates: [cand("Reform UK", 9, true), cand("Reform UK", 8, true), cand("Labour Party", 7, true), cand("Labour and Co-operative Party", 6, false)] });
    const t = tallyPeriod([c], PERIOD, "2026-01-01");
    expect([t.contests, t.seats, t.seats_with_a_winner]).toEqual([1, 3, 3]);
    expect(t.parties.map((p) => [p.party, p.seats, p.contests_won, p.contests_stood])).toEqual([["Reform UK", 2, 1, 1], ["Labour", 1, 1, 1]]);
  });

  it("refuses a row whose winners do not fill its seats", () => {
    expect(() => row({ register: { ...REG, seats_contested: 2 } })).toThrow(/1 elected for 2 seats/);
  });

  it("gives a single transferable vote seat to the elected candidate's party and no share", () => {
    const c = row({ register: { ...REG, division_type: "UTW", territory: "SCT", voting_system: "STV" }, candidates: [cand("Scottish National Party (SNP)", null, true), cand("Labour Party", null, null)] });
    expect(c.winners).toEqual([{ party: "SNP", label: "Scottish National Party (SNP)" }]);
    expect(c.left_out.seats).toBeNull();
    expect(c.left_out.shares).toMatch(/transferable/);
    expect([c.nation, c.tier]).toEqual(["Scotland", "scottish_council_area"]);
  });

  it("names no leader on a tie, and shows the tied parties level", () => {
    const tie = tallyPeriod([row(), row({ id: "local.a.c.by.2025-01-09", candidates: [cand("Green Party", 9, true), cand("Labour Party", 1, false)] })], PERIOD, "2026-01-01");
    expect(tie).toMatchObject({ leader: null, tied: true, level: ["Green Party", "Labour"], top_seats: 1, seats: 2 });
    expect(tie.parties.map((p) => [p.rank, p.tied])).toEqual([[1, true], [1, true]]);
    expect(leaderOf([])).toMatchObject({ leader: null, tied: false, top_seats: 0 });
    expect(leaderOf([{ party: "Labour", seats: 2 }, { party: "SNP", seats: 1 }]).leader).toBe("Labour");
  });

  it("keeps a contest with no winner, and gives the reason", () => {
    const c = row({ candidates: [cand("Labour Party", null, null)] });
    expect(c).toMatchObject({ winners: [], provenance: "pending" });
    expect(c.left_out.seats).toBeTruthy();
    // Most votes is not a declaration.
    expect(winnersFromCandidates([cand("Labour Party", 10, null)])).toEqual([]);
    expect(partiesStanding([cand("Independent", 1), cand("Independent", 2)])).toHaveLength(1);
  });

  it("never publishes a sign-in link or a path on someone's computer", () => {
    for (const bad of ["https://candidates.democracyclub.org.uk/accounts/authenticate/?login_token=x", "file:///C:/a.pdf", "council", null]) {
      expect(publicSource(bad, HUTTON)).toBe(`https://candidates.democracyclub.org.uk/elections/${HUTTON}/`);
    }
    expect(publicSource("https://a.gov.uk/x https://a.gov.uk/x", HUTTON)).toBe("https://a.gov.uk/x");
  });
});

describe("what may enter", () => {
  it("shuts out the City of London, Northern Ireland and every other kind of contest", () => {
    for (const id of [
      "local.city-of-london.bread-street.by.2025-03-20", "local.city-of-london-alder.bassishaw.by.2025-03-20",
      "local.belfast.castle.by.2025-03-20", "local.mid-ulster.torrent.by.2025-03-20",
      "parl.makerfield.by.2026-06-18", "mayor.x.by.2025-03-20", "sp.c.x.by.2025-06-05",
      "local.st-helens.st-helens-town-centre.2026-06-25", "local.tamworth.wilnecote.2026-06-25",
      "local.a.b.by.2015-12-31",
    ]) {
      expect(scopeExclusion(id), id).toBeTruthy();
      expect(() => row({ id }), id).toThrow();
    }
    expect(scopeExclusion("local.somewhere-new.x.by.2025-03-20", "NIR")).toMatch(/Northern Ireland/);
    expect(scopeExclusion("local.oxford.marston.by.2024-07-18", "ENG")).toBeNull();
  });

  it("holds nothing outside the rule in the committed record", () => {
    for (const c of contests) expect(scopeExclusion(c.ballot_paper_id), c.ballot_paper_id).toBeNull();
    expect(new Set(contests.map((c) => c.nation))).toEqual(new Set(["England", "Scotland", "Wales"]));
    expect(byId.size).toBe(contests.length);
  });
});

describe("the committed record", () => {
  it("holds exactly the ballots Every Election lists, with the same seats", () => {
    const listed = Object.keys(register);
    expect(listed).toHaveLength(771);
    for (const id of listed) expect(byId.get(id)?.seats, id).toBe(register[id].seats_contested);
    expect(contests.filter((c) => c.date <= "2026-12-23")).toHaveLength(771);
  });

  // Research document of 23 December 2026, section 3.2.
  const LANES = ["Conservative", "Green Party", "Independent", "Labour", "Liberal Democrats", "Plaid Cymru", "Reform UK", "Restore Britain", "SNP", "Other"];
  it.each([
    ["since-general-election-2024", 771, 785, [146, 58, 36, 140, 186, 20, 172, 0, 20, 7]],
    ["parliament-2024", 771, 785, [146, 58, 36, 140, 186, 20, 172, 0, 20, 7]],
    ["since-may-2025", 442, 449, [73, 40, 18, 54, 105, 16, 129, 0, 9, 5]],
    ["since-may-2026", 188, 190, [38, 18, 7, 37, 33, 11, 40, 0, 5, 1]],
    ["since-makerfield-june-2026", 168, 170, [32, 15, 7, 36, 29, 8, 37, 0, 5, 1]],
    ["since-prime-minister-july-2026", 111, 113, [24, 8, 2, 28, 19, 3, 25, 0, 3, 1]],
    ["prime-ministers-july-2024-to-july-2026", 660, 672, [122, 50, 34, 112, 167, 17, 147, 0, 17, 6]],
  ])("reproduces the research totals for %s", (id, nContests, nSeats, expected) => {
    const period = periods.find((p) => p.id === id);
    const t = tallyPeriod(contests, period, "2026-12-23");
    expect(period.complete).toBe(true);
    expect(t.contests_without_a_winner).toEqual([]);
    expect(t.seats_with_a_winner).toBe(nSeats);
    expect([t.contests, t.seats]).toEqual([nContests, nSeats]);
    const seats = Object.fromEntries(t.parties.map((p) => [p.party, p.seats]));
    expect(LANES.map((l) => seats[l] ?? 0)).toEqual(expected);
  });

  it("reproduces won of contested since 4 July 2024", () => {
    const t = tallyPeriod(contests, periods.find((p) => p.default), "2026-12-23");
    const stood = Object.fromEntries(t.parties.map((p) => [p.party, p.contests_stood]));
    expect(stood).toEqual({ Conservative: 756, "Green Party": 613, Independent: 284, Labour: 693, "Liberal Democrats": 664, "Plaid Cymru": 55, "Reform UK": 649, "Restore Britain": 44, SNP: 65, Other: 163 });
  });

  it("matches the 168 contest files after 18 June 2026, ballot by ballot and winner by winner", () => {
    const inside = (d) => d > "2026-06-18" && d <= "2026-12-23";
    const files = contestFiles.filter((d) => inside(d.contest.polling_day));
    const rows = contests.filter((c) => inside(c.date));
    expect(files).toHaveLength(168);
    expect(rows.map((c) => c.ballot_paper_id).sort()).toEqual(files.map((d) => d.contest.ballot_paper_id).sort());
    for (const d of files) {
      const c = byId.get(d.contest.ballot_paper_id);
      const party = d.result?.winner_party ?? d.declaration?.winner_party;
      if (c.winners.length && party) expect(c.winners.map((w) => w.party), c.ballot_paper_id).toContain(party);
      if (c.winners.length) expect(party, c.ballot_paper_id).toBeTruthy();
    }
  });

  it("agrees with the tracked sidecar on every winner it gives", () => {
    const { results, winner_only: winnerOnly } = read("data/history/byelection-appends.json");
    let seen = 0;
    for (const r of [...results, ...winnerOnly]) {
      const c = byId.get(r.ballot_paper_id);
      if (!c?.winners.length || c.basis === "archive") continue;
      seen += 1;
      expect(c.winners, r.ballot_paper_id).toEqual(winnersFromCandidates(r.candidates));
    }
    expect(seen).toBeGreaterThan(250);
  });

  it("keeps rows without votes out of the list the forecasts read", () => {
    const { results, winner_only: winnerOnly } = read("data/history/byelection-appends.json");
    expect(winnerOnly).toHaveLength(67);
    const ids = new Set(results.map((r) => r.ballot_paper_id));
    for (const r of winnerOnly) {
      expect(ids.has(r.ballot_paper_id)).toBe(false);
      expect(r.voting_system).toBe("STV");
      expect(r.candidates.filter((c) => c.elected === true)).toHaveLength(r.seats_contested);
      expect(r.candidates.every((c) => c.votes === null)).toBe(true);
    }
  });

  it("uses only party names the site already colours and labels, and names no person", () => {
    const grey = partyColour("no such party");
    for (const party of new Set(contests.flatMap((c) => c.parties_standing.map((p) => p.party)))) {
      expect(PARTIES).toContain(party);
      expect(shortPartyLabel(party)).toBeTruthy();
      if (party !== "Other") expect(partyColour(party), party).not.toBe(grey);
    }
    for (const c of contests) {
      for (const w of c.winners) expect(Object.keys(w)).toEqual(["party", "label"]);
      expect(c.source).toMatch(/^https?:\/\/\S+$/);
      expect(c.source).not.toMatch(/login_token|\/accounts\//);
    }
  });
});

describe("the presets", () => {
  it("gives every preset a label with its date, a source and the day counting begins", () => {
    for (const p of periods) {
      const spoken = new Date(`${p.start_date}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
      expect(p.label, p.id).toContain(spoken);
      expect(p.counts_from).toBe(dayAfter(p.start_date));
      expect(p.source.url).toMatch(/^https:/);
      expect(p.source.accessed_at).toMatch(/^\d{4}-\d\d-\d\d$/);
      expect([typeof p.complete, typeof p.indexed]).toEqual(["boolean", "boolean"]);
      expect(p.complete, p.id).toBe(p.incomplete_because.length === 0);
    }
    expect(new Set(periods.map((p) => p.id)).size).toBe(periods.length);
    expect(periods.filter((p) => p.default).map((p) => p.start_date)).toEqual(["2024-07-04"]);
  });

  // `complete` is recomputed from the files, never trusted.
  const { early } = loadInputs();
  const all = [...early.contests, ...contests];
  const check = (period, rows, known, evidence = early) => periodCompleteness(period, rows, known, asAt, evidence);
  const sidecar = read("data/history/byelection-appends.json");
  const known = new Set([
    ...Object.keys(register), ...contestFiles.map((d) => d.contest.ballot_paper_id),
    ...sidecar.results.map((r) => r.ballot_paper_id), ...sidecar.winner_only.map((r) => r.ballot_paper_id),
  ]);
  it("marks a period complete only when it has every ballot and every winner", () => {
    for (const p of periods.filter((x) => x.complete)) expect(check(p, all, known).reasons, p.id).toEqual([]);
    expect(periods.some((p) => p.complete)).toBe(true);
  });
  it("turns a complete period incomplete when a ballot or a winner goes missing", () => {
    const p = periods.find((x) => x.complete);
    const [first] = contestsInPeriod(contests, p, asAt);
    expect(check(p, contests.filter((c) => c !== first), known).reasons.join()).toMatch(/not in the tally/);
    expect(check(p, contests.map((c) => (c === first ? { ...c, winners: [] } : c)), known).reasons.join()).toMatch(/no winner/);
  });

  it("names a defending party only from a source that names the member's party", () => {
    const scorecard = read("data/results/local-byelections.json");
    const { holders } = read("data/contests/local-byelection-holders.json");
    const { contestsDoc, holderProblems } = buildTally(loadInputs(), asAt);
    // Every scorecard row meets one contest, and the two records never differ.
    expect(holderProblems).toEqual([]);
    const rows = scorecard.dates.filter((d) => d.date <= asAt).flatMap((d) => d.contests).filter((c) => !c.late_ordinary_poll && c.previous);
    const known = contestsDoc.contests.filter((c) => c.defending);
    const { contests: records } = read("data/contests/local-byelection-holder-records.json");
    const differ = Object.values(records).filter((r) => r.sources_differ).length;
    expect(known.length).toBeGreaterThanOrEqual(rows.length - differ);
    expect(contestsDoc.totals.contests_with_defending_party).toBe(known.length);
    for (const c of contestsDoc.contests) {
      expect(Boolean(c.defending), c.ballot_paper_id).toBe(c.left_out.changes === null);
      if (!c.defending) continue;
      expect(c.date >= contestsDoc.holders_from, c.ballot_paper_id).toBe(true);
      expect(c.defending.seats, c.ballot_paper_id).toHaveLength(c.seats);
      expect(["council_record", "two_published_sources", "hand_verified_two_sources", "published_roundup"]).toContain(c.defending.provenance);
      expect(c.defending.sources.length, c.ballot_paper_id).toBeGreaterThan(0);
      for (const p of c.defending.seats) expect(Object.keys(p)).toEqual(["party", "label"]);
      if (holders[c.ballot_paper_id] && !records[c.ballot_paper_id]) expect(c.defending.seats[0].party).toBe(canonParty(holders[c.ballot_paper_id].party));
    }
  });

  it("holds a source, a tier and a cached page for every entry in the holder records", () => {
    const { contests: records, covers_from } = read("data/contests/local-byelection-holder-records.json");
    const { contestsDoc } = buildTally(loadInputs(), asAt);
    const byId = new Map(contestsDoc.contests.map((c) => [c.ballot_paper_id, c]));
    const cached = new Set(read("data/contests/local-byelection-holder-sources.json").pages.map((p) => p.url));
    const PARTISAN = /(^|\.)(aldc\.org|libdemvoice\.org|conservativehome\.com|labourlist\.org|binlabour\.com|libdems?\.[a-z.]+|greenparty\.org\.uk|labour\.org\.uk|conservatives\.com|reformparty\.uk)$/;
    // Written by a serving councillor for one party, so it may support an entry and never carry one alone.
    const AFFILIATED = /(^|\.)localcouncils\.co\.uk$/;
    const site = (s) => new URL(s.url).hostname;
    for (const [id, r] of Object.entries(records)) {
      const c = byId.get(id);
      expect(c, id).toBeTruthy();
      expect(c.date >= covers_from, id).toBe(true);
      if (!r.seats) {
        expect(r.not_established.length, id).toBeGreaterThan(20);
        expect(r.tried.length, id).toBeGreaterThan(0);
        if (r.sources_differ) expect(c.defending, id).toBeNull();
        continue;
      }
      expect(r.seats, id).toHaveLength(c.seats);
      expect(c.defending, id).toMatchObject({ provenance: r.provenance });
      expect(["council_record", "two_published_sources"], id).toContain(r.provenance);
      const neutral = r.sources.filter((s) => !PARTISAN.test(site(s)));
      expect(neutral.filter((s) => !AFFILIATED.test(site(s))).length, `${id} rests on party-affiliated sources only`).toBeGreaterThan(0);
      if (r.provenance === "council_record") expect(r.sources.some((s) => s.kind.startsWith("council")), id).toBe(true);
      else expect(new Set(neutral.map(site)).size, id).toBeGreaterThanOrEqual(2);
      for (const s of r.sources) {
        expect(s.accessed_at, id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
        expect(cached.has(s.url), s.url).toBe(true);
      }
    }
    // The former member is for checking the record and never reaches the tally.
    expect(contestsDoc.contests.some((c) => JSON.stringify(c.defending ?? {}).includes('"member"'))).toBe(false);
  });

  it("records how the independent archive reads each seat, and never uses it as a source", () => {
    const { contests: records } = read("data/contests/local-byelection-holder-records.json");
    let checked = 0;
    for (const [id, r] of Object.entries(records)) {
      expect((r.sources ?? []).some((s) => s.url.includes("andrewteale.me.uk")), id).toBe(false);
      const check = r.archive_check;
      if (!check) continue;
      checked += 1;
      expect(check.url, id).toMatch(/^https:\/\/www\.andrewteale\.me\.uk\/leap\/by\/\d{4}-\d{2}-\d{2}\/$/);
      expect(["same", "last_elected", "differs"], id).toContain(check.reads);
      if (check.reads === "last_elected") expect(r.seats.some((s) => s.elected_as), id).toBe(true);
      if (check.reads === "differs") expect(r.note?.length, id).toBeGreaterThan(20);
    }
    expect(checked).toBeGreaterThan(700);
  });

  it("counts a council's list only from the 183 days before the vacancy", () => {
    const { contests: records } = read("data/contests/local-byelection-holder-records.json");
    for (const [id, r] of Object.entries(records)) {
      if (r.provenance !== "council_record") continue;
      const first = r.seats.map((s) => s.vacancy_logged).filter(Boolean).sort()[0];
      const dates = r.sources.filter((s) => s.kind === "council_archived").map((s) => s.page_date);
      if (!first || !dates.length) continue;
      const age = Math.min(...dates.map((d) => (Date.parse(first) - Date.parse(d)) / 864e5));
      expect(age, `${id} ${dates}`).toBeLessThanOrEqual(183);
    }
  });

  it("gives a net change equal to seats won less seats defended", () => {
    const known = buildTally(loadInputs(), asAt).contestsDoc.contests.filter((c) => c.defending);
    const count = (list, party) => list.filter((p) => p.party === party).length;
    for (const r of seatChanges(known).parties) {
      const won = count(known.flatMap((c) => c.winners), r.party);
      const defended = count(known.flatMap((c) => c.defending.seats), r.party);
      expect(r, r.party).toMatchObject({ won, defended, net: won - defended });
      expect(r.gained - r.lost, r.party).toBe(won - defended);
    }
  });

  it("leaves a seat out, and says so, when the two records of its holder differ or miss a seat", () => {
    const c = { ballot_paper_id: "local.a.b.by.2026-07-02", date: "2026-07-02", ward: "Bee", seats: 1, winners: [{ party: "Labour", label: "Labour Party" }] };
    const card = (previous) => ({ dates: [{ date: c.date, sources: [{ url: "https://example.org/" }], contests: [{ ward: "Bee", council: "A", winner: "Labour", previous }] }] });
    const run = (contest, previous, party) => defendingParties([contest], { scorecard: card(previous), holders: party ? { [c.ballot_paper_id]: { party, sources: [] } } : {} });
    expect(run(c, "Conservative", "Green Party")).toMatchObject({ conflicts: [c.ballot_paper_id] });
    expect(run(c, "Conservative", "Green Party").byBallot.size).toBe(0);
    expect(run(c, "Conservative").byBallot.get(c.ballot_paper_id).seats).toEqual([{ party: "Conservative", label: "Conservative" }]);
    expect(run({ ...c, seats: 3 }, "Labour").byBallot.size).toBe(0);
    expect(run({ ...c, seats: 3 }, "Labour x3").byBallot.get(c.ballot_paper_id).seats).toHaveLength(3);
    // A record settles a difference only when it names it; sources that differ leave the seat out.
    const withRecord = (record) => defendingParties([c], { scorecard: card("Conservative"), holders: {}, records: { [c.ballot_paper_id]: record } });
    const record = { seats: [{ party: "Independent" }], provenance: "council_record", sources: [{ url: "https://example.org/list" }] };
    expect(withRecord(record)).toMatchObject({ conflicts: [c.ballot_paper_id] });
    expect(withRecord({ ...record, disagrees_with: [{ party: "Conservative" }] }).byBallot.get(c.ballot_paper_id)).toMatchObject({ seats: [{ party: "Independent" }], provenance: "council_record" });
    expect(withRecord({ seats: null, sources_differ: true }).byBallot.size).toBe(0);
    expect(run({ ...c, ward: "Sea" }, "Labour").unmatched).toEqual(["2026-07-02 Bee, A"]);
  });

  it("rebuilds from the tracked inputs without losing a ballot", () => {
    const built = buildTally(loadInputs(), asAt).contestsDoc.contests;
    expect(built.map((c) => c.ballot_paper_id)).toEqual(contests.map((c) => c.ballot_paper_id));
    // A winner read since the last build may appear; one may never change here.
    for (const [i, c] of contests.entries()) if (c.winners.length) expect(built[i].winners, c.ballot_paper_id).toEqual(c.winners);
  });
});

it("marks the two late May polls on the scorecard as ordinary polls", () => {
  const late = read("data/results/local-byelections.json").dates.flatMap((d) => d.contests).filter((c) => c.late_ordinary_poll);
  expect(late.map((c) => c.council).sort()).toEqual(["St Helens", "Tamworth"]);
  for (const c of late) expect(c.late_ordinary_poll.sources.length).toBeGreaterThan(0);
  expect(parseBallotId("local.tamworth.wilnecote.2026-06-25")).toBeNull();
});
