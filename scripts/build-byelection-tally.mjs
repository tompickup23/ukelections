#!/usr/bin/env node
// build-byelection-tally.mjs
//
// Writes the record behind "council by-elections won by party since a date":
//   data/tally/council-byelections.json   one row per by-election from 5 July 2024
//   data/tally/periods.json               the only list of presets
// The counting itself is in scripts/lib/byelection-tally.mjs. Shape and rules:
// data/tally/README.md.
//
//   node scripts/build-byelection-tally.mjs                    rebuild, same end date
//   node scripts/build-byelection-tally.mjs --as-at=2027-01-07 move the end date on
//   node scripts/build-byelection-tally.mjs --history=<file>   where the DC archive is
//   node scripts/build-byelection-tally.mjs --check            compare, write nothing
//
// Inputs, best first for any one ballot:
//   data/history/byelection-appends.json  results, then winner_only (tracked)
//   data/history/dc-historic-results.json the archive (gitignored)
//   data/contests/local-byelections       winners the two above do not hold yet
// A better evidence tier always wins, through mergeHistoryRows().
// The party defending each seat comes from three more tracked files:
//   data/contests/local-byelection-holder-records.json   council member lists, or two published sources
//   data/contests/local-byelection-holders.json   two sources for each member
//   data/results/local-byelections.json           the weekly scorecard
//
// The archive is not in a clone or in CI. Without it, rows that came from it are
// carried over from the committed file and everything else is rebuilt, so
// --check there proves the tracked inputs only. The run says which it did.

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mergeHistoryRows } from "./lib/election-history.mjs";
import {
  RECORD_EVENT_DATE,
  dayAfter,
  defendingParties,
  parseBallotId,
  periodCompleteness,
  scopeExclusion,
  tallyPeriod,
  tallyRow,
} from "./lib/byelection-tally.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const CONTESTS_FILE = "data/tally/council-byelections.json";
export const PERIODS_FILE = "data/tally/periods.json";
const REGISTER_FILE = "data/tally/ballot-register.json";
const SIDECAR_FILE = "data/history/byelection-appends.json";
const HISTORY_FILE = "data/history/dc-historic-results.json";
const HOLDERS_FILE = "data/contests/local-byelection-holders.json";
const HOLDER_RECORDS_FILE = "data/contests/local-byelection-holder-records.json";
const SCORECARD_FILE = "data/results/local-byelections.json";
const CONTEST_DIR = "data/contests/local-byelections";

// ---------------------------------------------------------------------------
// The presets. A label names an event and its date, never a person.
// ---------------------------------------------------------------------------
const READ = "2026-12-24";
const GENERAL_ELECTIONS = { publisher: "House of Commons Library", title: "UK Parliament election results, general elections", url: "https://electionresults.parliament.uk/general-elections", accessed_at: READ };
const MAKERFIELD = { publisher: "House of Commons Library", title: "UK Parliament election results, by-election for Makerfield on 18 June 2026", url: "https://electionresults.parliament.uk/elections/4555", accessed_at: READ };
const PRIME_MINISTER = { publisher: "GOV.UK", title: "Prime Minister role record, appointment start dates", url: "https://www.gov.uk/api/content/government/ministers/prime-minister", accessed_at: READ };
const MAY_ELECTIONS = { publisher: "legislation.gov.uk", title: "Representation of the People Act 1983, section 37 (the first Thursday in May)", url: "https://www.legislation.gov.uk/ukpga/1983/2/section/37", accessed_at: READ };
const MAY_2021 = { publisher: "legislation.gov.uk", title: "Coronavirus Act 2020, section 60 (polls due in 2020 held on 6 May 2021)", url: "https://www.legislation.gov.uk/ukpga/2020/7/section/60", accessed_at: READ };

const PERMISSION = "Democracy Club has not yet confirmed in writing which licence covers its full by-elections file.";
const since = (id, label, start_date, source, extra = {}) => ({ id, kind: "since", label, start_date, end_date: null, source, indexed: false, ...extra });
const fixed = (id, label, start_date, end_date, source, extra = {}) => ({ id, kind: "fixed", label, start_date, end_date, source, indexed: false, ...extra });

export const PERIODS = [
  since("since-prime-minister-july-2026", "Since the change of prime minister, 20 July 2026", "2026-07-20", PRIME_MINISTER),
  since("since-makerfield-june-2026", "Since the Makerfield by-election, 18 June 2026", "2026-06-18", MAKERFIELD),
  since("since-may-2026", "Since the May 2026 elections, 7 May 2026", "2026-05-07", MAY_ELECTIONS, { indexed: true }),
  since("since-may-2025", "Since the May 2025 elections, 1 May 2025", "2025-05-01", MAY_ELECTIONS, { indexed: true }),
  since("since-general-election-2024", "Since the general election, 4 July 2024", "2024-07-04", GENERAL_ELECTIONS, { indexed: true, default: true }),
  since("since-may-2024", "Since the May 2024 elections, 2 May 2024", "2024-05-02", MAY_ELECTIONS, { waits_on: PERMISSION }),
  since("since-may-2023", "Since the May 2023 elections, 4 May 2023", "2023-05-04", MAY_ELECTIONS, { waits_on: PERMISSION }),
  since("since-prime-minister-october-2022", "Since the change of prime minister, 25 October 2022", "2022-10-25", PRIME_MINISTER, { waits_on: `${PERMISSION} One ward is also to be checked by hand.` }),
  since("since-prime-minister-september-2022", "Since the change of prime minister, 6 September 2022", "2022-09-06", PRIME_MINISTER, { waits_on: `${PERMISSION} One ward is also to be checked by hand.` }),
  since("since-may-2022", "Since the May 2022 elections, 5 May 2022", "2022-05-05", MAY_ELECTIONS, { waits_on: `${PERMISSION} Three wards are also to be checked by hand.` }),
  since("since-may-2021", "Since the May 2021 elections, 6 May 2021", "2021-05-06", MAY_2021, { waits_on: `${PERMISSION} Five wards are also to be checked by hand.` }),
  since("since-general-election-2019", "Since the general election, 12 December 2019", "2019-12-12", GENERAL_ELECTIONS, { waits_on: `${PERMISSION} Five wards are also to be checked by hand.` }),
  since("since-prime-minister-july-2019", "Since the change of prime minister, 24 July 2019", "2019-07-24", PRIME_MINISTER, { waits_on: `${PERMISSION} Five wards and one polling date are also to be checked by hand.` }),
  since("since-general-election-2017", "Since the general election, 8 June 2017", "2017-06-08", GENERAL_ELECTIONS, { waits_on: `${PERMISSION} Wards from June to August 2017 are also missing.` }),
  since("since-may-2017", "Since the May 2017 elections, 4 May 2017", "2017-05-04", MAY_ELECTIONS, { waits_on: "Contests in 2016 and 2017 need a second source." }),
  since("since-prime-minister-july-2016", "Since the change of prime minister, 13 July 2016", "2016-07-13", PRIME_MINISTER, { waits_on: "Contests in 2016 and 2017 need a second source." }),
  since("since-may-2016", "Since the May 2016 elections, 5 May 2016", "2016-05-05", MAY_ELECTIONS, { waits_on: "Contests in 2016 and 2017 need a second source." }),
  fixed("parliament-2024", "Parliament elected 4 July 2024, so far", "2024-07-04", null, GENERAL_ELECTIONS),
  fixed("prime-ministers-july-2024-to-july-2026", "Between the changes of prime minister, 5 July 2024 and 20 July 2026", "2024-07-05", "2026-07-20", PRIME_MINISTER),
  fixed("parliament-2019", "Parliament elected 12 December 2019, to 4 July 2024", "2019-12-12", "2024-07-04", GENERAL_ELECTIONS, { waits_on: `${PERMISSION} Five wards are also to be checked by hand.` }),
  fixed("prime-ministers-october-2022-to-july-2024", "Between the changes of prime minister, 25 October 2022 and 5 July 2024", "2022-10-25", "2024-07-05", PRIME_MINISTER, { waits_on: `${PERMISSION} One ward is also to be checked by hand.` }),
  fixed("prime-ministers-july-2019-to-september-2022", "Between the changes of prime minister, 24 July 2019 and 6 September 2022", "2019-07-24", "2022-09-06", PRIME_MINISTER, { waits_on: `${PERMISSION} Wards and one polling date are also to be checked by hand.` }),
];

// ---------------------------------------------------------------------------

/** Read the tracked inputs, and the archive when there is one. */
export function loadInputs({ root = ROOT, history = null } = {}) {
  const read = (file) => JSON.parse(readFileSync(path.resolve(root, file), "utf8"));
  const dir = path.join(root, CONTEST_DIR);
  const sidecar = read(SIDECAR_FILE);
  return {
    register: read(REGISTER_FILE).ballots,
    sidecar: sidecar.results || [],
    winnerOnly: sidecar.winner_only || [],
    contestFiles: readdirSync(dir).filter((f) => /-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().map((f) => read(path.join(CONTEST_DIR, f))),
    holders: read(HOLDERS_FILE).holders || {},
    holderRecords: read(HOLDER_RECORDS_FILE),
    scorecard: read(SCORECARD_FILE),
    archive: history ? read(history).results || [] : null,
    committed: existsSync(path.join(root, CONTESTS_FILE)) ? read(CONTESTS_FILE) : null,
  };
}

/** The names and seats a contest file carries, in the register's shape. */
function registerFromContest({ contest: c }) {
  return {
    council_name: c.council_name, ward_name: c.ward_name, ward_gss: c.ward_gss ?? null, division_type: c.division_type,
    territory: c.territory, voting_system: c.voting_system, seats_contested: c.seats_contested ?? 1,
  };
}

/** Everything both files hold, from inputs already read. */
export function buildTally({ register, sidecar, winnerOnly, contestFiles, holders, holderRecords, scorecard, archive, committed }, asAt) {
  const wanted = (id) => !scopeExclusion(id, register[id]?.territory) && parseBallotId(id).date <= asAt;
  const files = new Map(contestFiles.filter((d) => d.status !== "cancelled").map((d) => [d.contest.ballot_paper_id, d]));

  // Which list a merged row came from. The winner only rows go first, so a
  // row with votes replaces one without at the same evidence tier.
  const basisOf = new Map();
  const tag = (rows, basis) => (rows || []).filter((r) => wanted(r.ballot_paper_id)).map((r) => (basisOf.set(r, basis), r));
  const merged = mergeHistoryRows(tag(archive, "archive"), tag(winnerOnly, "sidecar_winner_only"), tag(sidecar, "sidecar"));

  const rows = new Map();
  for (const r of merged) {
    const id = r.ballot_paper_id;
    rows.set(id, tallyRow({
      id,
      register: register[id] || (files.has(id) ? registerFromContest(files.get(id)) : null),
      candidates: r.candidates,
      source: r.source,
      tier: r.review_status || "auto_ingested_dc",
      basis: basisOf.get(r),
    }));
  }
  const carried = (committed?.contests || []).filter((c) => c.basis === "archive" && !rows.has(c.ballot_paper_id));
  if (archive && carried.length) {
    throw new Error(`the archive no longer holds: ${carried.map((c) => c.ballot_paper_id).join(", ")}`);
  }
  for (const c of carried) if (c.date <= asAt) rows.set(c.ballot_paper_id, c);

  for (const [id, d] of files) {
    if (rows.has(id) || !wanted(id)) continue;
    rows.set(id, tallyRow({
      id,
      register: register[id] || registerFromContest(d),
      // A contest file can lose its candidates after polling day. Who stood is
      // then the nominations in the register, which name no winner.
      candidates: d.field.candidates.some((c) => c.elected === true)
        ? d.field.candidates
        : (register[id]?.parties_nominated || []).map((party_name) => ({ party_name })).concat(d.field.candidates),
      source: d.declaration?.source || d.result?.source,
      tier: d.declaration?.review_status || d.result?.review_status || "auto_ingested_dc",
      basis: "contest_file",
    }));
  }

  const undefended = [...rows.values()].sort((a, b) => (a.date + a.ballot_paper_id < b.date + b.ballot_paper_id ? -1 : 1));
  const holdersFrom = [scorecard.window.from, holderRecords.covers_from].sort()[0];
  // Rows after the end date have no contest here to match, so only earlier ones are checked.
  const { byBallot: defending, unmatched, conflicts } = defendingParties(undefended, {
    holders, records: holderRecords.contests, scorecard: { ...scorecard, dates: scorecard.dates.filter((d) => d.date <= asAt) },
  });
  const contests = undefended.map(({ defending: _old, left_out, ...c }) => ({
    ...c,
    defending: defending.get(c.ballot_paper_id) ?? null,
    left_out: {
      seats: left_out.seats,
      shares: left_out.shares,
      changes: defending.has(c.ballot_paper_id) ? null
        : c.date < holdersFrom ? "Polled before our record of previous holders begins."
          : "Which party the member sat for when the seat fell vacant is not established.",
    },
  }));
  const known = new Set([
    ...Object.keys(register), ...files.keys(), ...winnerOnly.map((r) => r.ballot_paper_id),
    ...sidecar.map((r) => r.ballot_paper_id), ...(archive || []).map((r) => r.ballot_paper_id).filter((id) => parseBallotId(id)),
  ]);
  const pending = contests.filter((c) => !c.winners.length);

  return {
    // For the run's log and the tests. A contest named here has no defending party in the files.
    holderProblems: [
      ...unmatched.map((row) => `the scorecard names a contest the tally does not hold: ${row}`),
      ...conflicts.map((id) => `the records of who held the seat disagree: ${id}`),
    ],
    contestsDoc: {
      _about: "Council by-elections in Great Britain from 5 July 2024, one row per ballot. Written by scripts/build-byelection-tally.mjs; do not edit. Fields and rules: data/tally/README.md.",
      credit: "Contest and result data: Democracy Club. Results marked hand_verified_declaration were read from the council's own declaration.",
      counts_from: dayAfter(RECORD_EVENT_DATE),
      as_at: asAt,
      holders_from: holdersFrom,
      left_out_by_rule: [
        "City of London, whose polls are almost all fought without parties.",
        "Northern Ireland, where council vacancies are filled by co-option.",
        "Parish, town, mayoral, police commissioner, Westminster and devolved contests.",
        "Ordinary May polls held late, such as St Helens Town Centre and Wilnecote on 25 June 2026.",
        "Cancelled polls.",
      ],
      totals: {
        contests: contests.length,
        seats: contests.reduce((n, c) => n + c.seats, 0),
        seats_with_a_winner: contests.reduce((n, c) => n + c.winners.length, 0),
        contests_with_defending_party: contests.filter((c) => c.defending).length,
      },
      pending: pending.map((c) => c.ballot_paper_id),
      contests,
    },
    periodsDoc: {
      _about: "The one list of starting points for the by-election tally. Written by scripts/build-byelection-tally.mjs; do not edit. Counting begins on counts_from, the day after start_date. A period that is not complete must not be shown.",
      as_at: asAt,
      periods: PERIODS.map(({ waits_on, ...p }) => {
        const period = { ...p, default: p.default === true, counts_from: dayAfter(p.start_date) };
        const { complete, reasons } = periodCompleteness({ ...period, waits_on }, contests, known, asAt);
        return { ...period, complete, incomplete_because: reasons };
      }),
    },
  };
}

function main() {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")).map(([k, v]) => [k, v ?? true]));
  const local = path.join(ROOT, HISTORY_FILE);
  const history = typeof args.history === "string" ? path.resolve(args.history) : existsSync(local) ? local : null;
  const inputs = loadInputs({ history });
  const asAt = args["as-at"] || inputs.committed?.as_at;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asAt || "")) throw new Error("give --as-at=YYYY-MM-DD for the first run");
  if (!history && !inputs.committed) throw new Error("the first run needs --history");
  console.log(history ? "Archive read: every row rebuilt." : "No archive here: its rows are carried over from the committed file.");

  const { contestsDoc, periodsDoc, holderProblems } = buildTally(inputs, asAt);
  for (const problem of holderProblems) console.warn(`! ${problem}`);
  console.log(`Defending party on record for ${contestsDoc.totals.contests_with_defending_party} of ${contestsDoc.totals.contests} contests.`);
  const outputs = [
    [CONTESTS_FILE, `${JSON.stringify(contestsDoc, null, 1)}\n`],
    [PERIODS_FILE, `${JSON.stringify(periodsDoc, null, 2)}\n`],
  ];
  for (const p of periodsDoc.periods.filter((x) => x.start_date >= RECORD_EVENT_DATE)) {
    const t = tallyPeriod(contestsDoc.contests, p, asAt);
    const count = t.parties.filter((r) => r.seats).map((r) => `${r.party} ${r.seats}${r.tied ? " (level)" : ""}`).join(", ");
    console.log(`${p.complete ? "complete  " : "INCOMPLETE"} ${p.label}: ${t.contests} contests, ${t.seats_with_a_winner} of ${t.seats} seats. ${count}`);
  }
  if (args.check) {
    const stale = outputs.filter(([f, text]) => !existsSync(path.join(ROOT, f)) || readFileSync(path.join(ROOT, f), "utf8") !== text);
    for (const [f] of stale) console.error(`${f} differs from a fresh run`);
    if (stale.length) process.exitCode = 1;
    else console.log("Both files match a fresh run.");
    return;
  }
  for (const [f, text] of outputs) writeFileSync(path.join(ROOT, f), text);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
