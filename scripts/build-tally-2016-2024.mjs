#!/usr/bin/env node
// build-tally-2016-2024.mjs
//
// Council by-elections in Great Britain from 1 January 2016 to 4 July 2024, one
// row a ballot, and the reconciliation that lets the tally show them.
//
//   node scripts/build-tally-2016-2024.mjs            rebuild
//   node scripts/build-tally-2016-2024.mjs --check    compare, write nothing
//   node scripts/build-tally-2016-2024.mjs --elections-centre=<csv>
//        also compare each winner with the Elections Centre file, which is not
//        in this repository, and write its counts and contest keys again
//
// Reads data/tally/2016-2024/: the cuts of the dated downloads and
// decisions.json, where every difference a person settled is written down with
// its sources. Writes
//   data/tally/council-byelections-2016-2024.json   the rows
//   data/tally/reconciliation.json                  each year against each source
// A difference that no rule and no decision explains stops the record there:
// `reconciled_from` is the start of the earliest year after which nothing is
// open, and data/tally/periods.json marks nothing before it complete. The years
// are over, so nothing runs this on a schedule. Rules: data/tally/README.md.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCsv } from "./import-tally-snapshots.mjs";
import { ballotParty, tallyRow } from "./lib/byelection-tally.mjs";
import { councilKey, pairContests } from "./lib/tally-reconcile.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = "data/tally/2016-2024";
export const EARLY_FILE = "data/tally/council-byelections-2016-2024.json";
export const RECONCILIATION_FILE = "data/tally/reconciliation.json";
const CENTRE_FILE = `${DIR}/elections-centre.json`;
const FROM = "2016-01-01";
const TO = "2024-07-04";
/** Last polling day in the Elections Centre file, which leaves out Scotland. */
const CENTRE_TO = "2020-03-19";
const YEARS = Array.from({ length: 9 }, (_, i) => String(2016 + i));

const CITY = /city of london/i;
const outsideScope = (id) => /^local\.(city-of-london|city-of-london-alder|mid-and-east-antrim)\./.test(id);
const slugOf = (name) => name.normalize("NFKD").replace(/[\u0300-\u036f'\u2019.]/g, "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const leapKey = (c) => `${c.date} ${c.council}: ${c.ward}`;
const elected = (list) => list.filter((c) => c.elected === true);
const text = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sorted = (xs) => [...xs].sort(text);
const total = (list) => list.reduce((n, c) => n + c.votes, 0);
const counted = (list) => list.length > 0 && list.every((c) => Number.isFinite(c.votes));

/** The Elections Centre's seven winners: local parties and independents are one. */
const centreClass = (party) => ({ Conservative: "CON", Labour: "LAB", "Liberal Democrats": "LD", "Green Party": "GREEN", "Plaid Cymru": "PC" }[party.party]
  ?? (party.label === "UK Independence Party (UKIP)" ? "UKIP" : "OTHER"));
const centreWinner = (code) => (/;/.test(code) ? "SPLIT" : ["CON", "LAB", "LD", "GREEN", "UKIP", "PC"].includes(code) ? code : "OTHER");
const oneClass = (winners) => { const s = new Set(winners.map(centreClass)); return s.size === 1 ? [...s][0] : "SPLIT"; };

/** The Elections Centre file cut to what a check needs: counts, and a key for each contest. */
export function cutElectionsCentre(csv) {
  const rows = parseCsv(csv).filter((r) => r.YRMODAB.slice(-4) >= "2016").map((r) => {
    const [d, m, y] = r.YRMODAB.split("/");
    return { date: `${y}-${m}-${d}`, council: (r.Type.trim() === "SC" ? r.County : r.Name).trim(), ward: r.Ward.replace(/\s+/g, " ").trim(), winner: centreWinner(r.Pty_winB.trim()), seats: Number(r.VacsB) };
  });
  const years = {};
  for (const r of rows) {
    const y = (years[r.date.slice(0, 4)] ??= { contests: 0, seats: 0, won_by: {} });
    y.contests += 1; y.seats += r.seats; y.won_by[r.winner] = (y.won_by[r.winner] || 0) + 1;
  }
  return { rows, years };
}

export function build({ dc, leap, councils, decisions, centre, centreRows = null }) {
  const open = []; // differences nothing explains
  const differences = [];
  const note = (kind, contest, date, extra) => differences.push({ year: date.slice(0, 4), kind, contest, ...extra });
  const unexplained = (date, contest, what) => open.push({ year: date.slice(0, 4), contest, what });
  const used = new Set();
  const decision = (list, key) => { const d = decisions[list][key]; if (d) used.add(`${list} ${key}`); return d; };

  const byName = new Map(Object.entries(councils).map(([slug, c]) => [councilKey(c.name), slug]));
  for (const [name, slug] of Object.entries(decisions.council_names)) byName.set(councilKey(name), slug);
  const slugFor = (name) => byName.get(councilKey(name)) ?? (() => { throw new Error(`no council on record for "${name}"`); })();

  // ---- what each source holds, less what the rule leaves out ----
  const polledDc = [];
  for (const b of dc) {
    const date = b.id.slice(-10);
    if (outsideScope(b.id) || date < FROM || date > TO) continue;
    if (b.cancelled) { if (decision("no_poll", b.id)) continue; if (b.candidates.length === 1) unexplained(date, b.id, "Democracy Club marks it cancelled with one candidate"); continue; }
    polledDc.push({ key: b.id, date, council_slug: b.id.split(".")[1], ward: b.ward, b });
  }
  const polledLeap = leap.filter((c) => !CITY.test(c.council) && c.ward !== "Elected Mayor")
    .map((c) => ({ key: leapKey(c), date: c.date, council_slug: slugFor(c.council), ward: c.ward, c }));

  const same = Object.fromEntries(Object.entries(decisions.same_contest).map(([k, d]) => [k, d.ballot]));
  const paired = pairContests(polledDc, polledLeap, { same });
  const contests = [];
  for (const p of paired.pairs) {
    const d = p.likeness === null ? decision("same_contest", p.right.key) : null;
    if (p.likeness !== null && p.likeness < 0.8) unexplained(p.left.date, p.left.key, `paired with "${p.right.ward}" by a name that is not close`);
    if (d) note(p.left.date === p.right.date ? "name" : "date", p.left.key, p.left.date, { democracy_club: `${p.left.date} ${p.left.ward}`, archive_project: `${p.right.date} ${p.right.ward}`, used: `${p.left.date} ${p.left.ward}`, why: d.why, sources: d.sources ?? [] });
    contests.push({ id: p.left.key, date: p.left.date, council_slug: p.left.council_slug, ward: p.left.ward, dc: p.left.b, leap: p.right.c });
  }
  for (const l of paired.leftOnly) contests.push({ id: l.key, date: l.date, council_slug: l.council_slug, ward: l.ward, dc: l.b, leap: null });
  for (const r of paired.rightOnly) {
    const date = decisions.archive_dates[r.key]?.date ?? r.date;
    contests.push({ id: `local.${r.council_slug}.${slugOf(r.ward)}.by.${date}`, date, council_slug: r.council_slug, ward: r.ward, dc: null, leap: r.c, key: r.key });
    if (date !== r.date) {
      const d = decision("archive_dates", r.key);
      note("date", r.key, date, { archive_project: r.date, used: date, why: d.why, sources: d.sources ?? [] });
    }
  }
  const seen = new Set();
  for (const c of contests) { if (seen.has(c.id)) throw new Error(`${c.id} would be counted twice`); seen.add(c.id); }

  // ---- contests the rule leaves out, then the Elections Centre ----
  const kept = [];
  for (const c of contests.sort((a, b) => text(a.date + a.id, b.date + b.id))) {
    const no = decision("no_poll", c.id) ?? decision("ordinary_poll", c.id) ?? decision("void_poll", c.id);
    if (!no) { kept.push(c); continue; }
    if (decisions.no_poll[c.id] && (c.dc ?? c.leap).candidates.length > 1) throw new Error(`${c.id} had more than one candidate, so there was a poll`);
    note(decisions.no_poll[c.id] ? "left_out_no_poll" : decisions.void_poll[c.id] ? "left_out_void_poll" : "left_out_ordinary_poll", c.id, c.date, {
      held_by: [c.dc && "Democracy Club", c.leap && "Local Elections Archive Project"].filter(Boolean), why: no.why, sources: no.sources ?? [],
    });
  }
  const inCentre = (c) => c.date <= CENTRE_TO && councils[c.council_slug].territory !== "SCT";
  const centreSame = Object.fromEntries(Object.entries(decisions.elections_centre_same).map(([k, d]) => [k, d.ballot]));
  const centreList = centre.contests.map((key, i) => {
    const [, date, council, ward] = /^(\S+) (.*?): (.*)$/.exec(key);
    return { key, date, council_slug: slugFor(council), ward, row: centreRows?.[i] };
  });
  const against = pairContests(contests.filter(inCentre).map((c) => ({ ...c, key: c.id })), centreList, { same: centreSame, least: 0.6 });
  const isKept = new Set(kept.map((c) => c.id));
  const third = new Map(against.pairs.filter((p) => isKept.has(p.left.id)).map((p) => [p.left.id, p.right]));
  const centreOut = against.pairs.filter((p) => !isKept.has(p.left.id)).map((p) => p.left.date.slice(0, 4));
  for (const p of against.pairs.filter((x) => x.likeness === null)) {
    const d = decision("elections_centre_same", p.right.key);
    note(p.left.date === p.right.date ? "name" : "date", p.left.id, p.left.date, { elections_centre: `${p.right.date} ${p.right.ward}`, used: `${p.left.date} ${p.left.ward}`, why: d.why, sources: d.sources ?? [] });
  }
  for (const e of against.rightOnly) {
    const d = decision("elections_centre_only", e.key);
    if (d) note("left_out_ordinary_poll", e.key, e.date, { held_by: ["Elections Centre"], why: d.why, sources: d.sources ?? [] });
    else unexplained(e.date, e.key, "only the Elections Centre holds it");
  }
  for (const c of against.leftOnly.filter((x) => isKept.has(x.id))) {
    const d = decision("not_in_elections_centre", c.id);
    if (d) note("not_in_elections_centre", c.id, c.date, { why: d.why, sources: d.sources ?? [] });
    else unexplained(c.date, c.id, "the Elections Centre does not hold it");
  }

  // ---- one row for each contest ----
  const labels = decisions.archive_codes;
  const fromLeap = (list) => list.map((c) => ({ party_name: labels[c.party] ?? c.party, votes: c.votes, elected: c.elected }));
  const rowParty = (name) => ballotParty(name).party;
  const rows = [];
  for (const c of kept) {
    const fix = decision("corrections", c.id);
    const council = councils[c.council_slug];
    const stv = council.territory === "SCT";
    const inLeap = c.leap ? fromLeap(c.leap.candidates) : null;
    // The Brexit Party was renamed Reform UK, so Democracy Club prints the new name on old ballots.
    let candidates = (c.dc?.candidates ?? []).map((x) => ({ party_name: x.party === "Reform UK" && c.date < "2021-01-04" ? "The Brexit Party" : x.party, votes: x.votes, elected: x.elected }));
    if (!c.dc) candidates = inLeap.map((x) => ({ ...x }));

    // Who stood and what they polled.
    let differ = null;
    if (c.dc && inLeap) {
      const list = (xs) => xs.map((x) => x.votes).sort((a, b) => a - b).join();
      if (candidates.length !== inLeap.length) {
        note("candidates", c.id, c.date, { democracy_club: candidates.length, archive_project: inLeap.length, used: candidates.length, why: "Democracy Club's list of candidates is used. The seat is not affected." });
      }
      if (!counted(candidates) && counted(inLeap)) {
        candidates = inLeap.map((x) => ({ ...x }));
        note("votes_from_archive", c.id, c.date, { why: "Democracy Club holds no full count, so the candidates and votes are the archive project's." });
      } else if (!stv && counted(candidates) && counted(inLeap) && list(candidates) !== list(inLeap)) {
        differ = "Our two sources give different counts, so no votes or share are given.";
        note("votes", c.id, c.date, { democracy_club: total(candidates), archive_project: total(inLeap), used: null, why: "The two files give different counts for this contest. The winner is the same in both; its votes are left out of every share and total." });
      }
    }

    // How many seats, and who won them.
    const seatsSaid = { democracy_club: c.dc?.seats ?? null, archive_project: c.leap?.seats ?? null };
    const seats = fix?.seats ?? c.dc?.seats ?? c.leap.seats;
    if (c.dc && c.leap && c.dc.seats !== c.leap.seats) {
      if (fix?.seats) note("seats", c.id, c.date, { ...seatsSaid, used: seats, why: fix.why, sources: fix.sources });
      else unexplained(c.date, c.id, `Democracy Club has ${c.dc.seats} seats and the archive project ${c.leap.seats}`);
    }
    const said = (xs) => sorted(elected(xs).map((x) => rowParty(x.party_name)));
    const a = c.dc ? said(c.dc.candidates.map((x) => ({ party_name: x.party, elected: x.elected }))) : null;
    const b = inLeap ? said(inLeap) : null;
    if (fix?.winners) {
      const left = [...fix.winners];
      for (const x of candidates) x.elected = false;
      for (const x of [...candidates].sort((p, q) => (q.votes ?? 0) - (p.votes ?? 0))) {
        const at = left.indexOf(rowParty(x.party_name));
        if (at >= 0) { x.elected = true; left.splice(at, 1); }
      }
      if (left.length) throw new Error(`${c.id}: nobody stood for ${left.join(", ")}`);
      note("winner", c.id, c.date, { democracy_club: a?.join(", ") || "none marked", archive_project: b?.join(", ") ?? null, used: fix.winners.join(", "), why: fix.why, sources: fix.sources });
    } else if (a && b && a.join() !== b.join()) unexplained(c.date, c.id, `Democracy Club has ${a.join(", ") || "no winner"} and the archive project ${b.join(", ")}`);

    // A second source for every contest.
    const e = third.get(c.id);
    const alone = decision("second_source", c.id);
    if ([c.dc, c.leap, e].filter(Boolean).length < 2) {
      if (alone) note("one_file_only", c.id, c.date, { held_by: [c.dc ? "Democracy Club" : "Local Elections Archive Project"], why: alone.why, sources: alone.sources });
      else unexplained(c.date, c.id, `only ${c.dc ? "Democracy Club" : "the archive project"} holds it`);
    }

    const row = tallyRow({
      id: c.id,
      register: {
        council_name: council.name, ward_name: c.ward, ward_gss: null, territory: council.territory,
        division_type: council.unitary_from && c.date < council.unitary_from ? "CED" : council.division_type,
        voting_system: stv ? "STV" : "FPTP", seats_contested: seats,
      },
      candidates: differ ? candidates.map((x) => ({ ...x, votes: null })) : candidates,
      source: c.dc ? null : `https://www.andrewteale.me.uk/leap/by/${c.leap.date}/`,
      tier: fix?.provenance ?? alone?.provenance ?? "two_records_agree",
      basis: c.dc ? "democracy_club_file" : "archive_project",
    });
    if (differ) row.left_out.shares = differ;
    if (row.winners.length !== seats) unexplained(c.date, c.id, "no winner on record");
    if (e?.row) {
      if (oneClass(row.winners) !== e.row.winner) unexplained(c.date, c.id, `the Elections Centre has ${e.row.winner}`);
      if (e.row.seats !== seats) unexplained(c.date, c.id, `the Elections Centre has ${e.row.seats} seats`);
    }
    rows.push({ ...row, defending: null, left_out: { ...row.left_out, changes: "Polled before our record of previous holders begins." } });
  }

  // Every decision must still decide something.
  for (const list of ["same_contest", "archive_dates", "no_poll", "ordinary_poll", "void_poll", "corrections", "second_source", "elections_centre_same", "elections_centre_only", "not_in_elections_centre"]) {
    for (const key of Object.keys(decisions[list])) if (!used.has(`${list} ${key}`)) throw new Error(`decisions.json ${list}: "${key}" matches nothing`);
  }

  // ---- the years ----
  const held = new Map(contests.map((c) => [c.id, c]));
  const isIn = (y) => (x) => x.date.startsWith(y);
  const years = YEARS.map((year) => {
    const mine = rows.filter(isIn(year));
    const kinds = {};
    for (const d of differences.filter((x) => x.year === year)) kinds[d.kind] = (kinds[d.kind] || 0) + 1;
    const wonBy = {};
    for (const r of mine) for (const w of r.winners) { const p = w.party; wonBy[p] = (wonBy[p] || 0) + 1; }
    const checked = mine.filter((r) => third.has(r.ballot_paper_id));
    const centreWon = {};
    for (const r of checked) { const k = oneClass(r.winners); centreWon[k] = (centreWon[k] || 0) + 1; }
    const theirs = centre.years[year];
    const line = {
      year,
      contests: mine.length,
      seats: mine.reduce((n, r) => n + r.seats, 0),
      seats_by_party: Object.fromEntries(Object.entries(wonBy).sort((p, q) => q[1] - p[1] || text(p[0], q[0]))),
      democracy_club: { listed: polledDc.filter(isIn(year)).length, matched: mine.filter((r) => held.get(r.ballot_paper_id).dc).length },
      archive_project: { listed: polledLeap.filter(isIn(year)).length, matched: mine.filter((r) => held.get(r.ballot_paper_id).leap).length },
      elections_centre: theirs ? { listed: theirs.contests, matched: checked.length, won_by_theirs: theirs.won_by, won_by_ours: centreWon } : null,
      in_both_files: mine.filter((r) => held.get(r.ballot_paper_id).dc && held.get(r.ballot_paper_id).leap).length,
      differences: kinds,
    };
    if (theirs) {
      const extra = differences.filter((d) => d.year === year && d.held_by?.[0] === "Elections Centre").length + centreOut.filter((y) => y === year).length;
      if (checked.length + extra !== theirs.contests) open.push({ year, contest: null, what: `the Elections Centre has ${theirs.contests} contests and we match ${checked.length} and explain ${extra}` });
    }
    line.unexplained = open.filter((o) => o.year === year);
    return line;
  });
  const lastOpen = years.findLastIndex((y) => y.unexplained.length);
  return { rows, years, differences, open, reconciled_from: lastOpen < 0 ? FROM : lastOpen + 1 < YEARS.length ? `${YEARS[lastOpen + 1]}-01-01` : null };
}

/** The files as text: one row a line, so a change to one contest is a change to one line. */
export function documents(built) {
  const sum = (f) => built.rows.reduce((n, r) => n + f(r), 0);
  const lines = (o, key) => `${JSON.stringify({ ...o, [key]: null }, null, 1).replace(new RegExp(`"${key}": null\\n\\}$`), "")}"${key}": [\n${o[key].map((r) => `  ${JSON.stringify(r)}`).join(",\n")}\n ]\n}\n`;
  return {
    early: lines({
      _about: "Council by-elections in Great Britain from 1 January 2016 to 4 July 2024, one row a ballot. Written by scripts/build-tally-2016-2024.mjs; do not edit. Fields and rules: data/tally/README.md.",
      credit: "Contest and result data: Democracy Club, and the Local Elections Archive Project compiled by Andrew Teale. This file adapts both and carries the archive project's licence, Creative Commons Attribution ShareAlike 3.0 Unported.",
      counts_from: FROM, counts_to: TO,
      totals: { contests: built.rows.length, seats: sum((r) => r.seats), seats_with_a_winner: sum((r) => r.winners.length) },
      contests: built.rows,
    }, "contests"),
    reconciliation: lines({
      _about: "The tally from 1 January 2016 to 4 July 2024 against each source, year by year, with every difference and what was done about it. Written by scripts/build-tally-2016-2024.mjs; do not edit. A starting point is complete only on or after reconciled_from.",
      from: FROM, to: TO, reconciled_from: built.reconciled_from,
      sources: "data/tally/2016-2024/sources.json",
      years: built.years,
      differences: built.differences.sort((a, b) => text(a.year + a.kind + a.contest, b.year + b.kind + b.contest)),
    }, "differences"),
  };
}

export function loadEarlyInputs(root = ROOT) {
  const read = (f) => JSON.parse(readFileSync(path.join(root, f), "utf8"));
  return {
    dc: read(`${DIR}/democracy-club.json`).ballots, leap: read(`${DIR}/leap.json`).contests, councils: read(`${DIR}/councils.json`).councils,
    decisions: read(`${DIR}/decisions.json`), centre: existsSync(path.join(root, CENTRE_FILE)) ? read(CENTRE_FILE) : null,
  };
}

function main() {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, "").split("=")).map(([k, v]) => [k, v ?? true]));
  const inputs = loadEarlyInputs();
  const outputs = [];
  if (args["elections-centre"]) {
    const { rows, years } = cutElectionsCentre(readFileSync(args["elections-centre"], "latin1"));
    inputs.centre = { years, contests: rows.map((r) => `${r.date} ${r.council}: ${r.ward}`) };
    inputs.centreRows = rows;
    outputs.push([CENTRE_FILE, `${JSON.stringify({
      _about: "What a check needs from the Elections Centre's by-elections file: contests, seats and winners counted by year, and a key for each contest. England and Wales, 1 January 2016 to 19 March 2020. OTHER is independents and local parties. No licence was found for the file, so its rows are not kept here and nothing in the tally is taken from it.",
      ...inputs.centre,
    }, null, 1)}\n`]);
  }
  const built = build(inputs);
  const docs = documents(built);
  outputs.push([EARLY_FILE, docs.early], [RECONCILIATION_FILE, docs.reconciliation]);
  for (const y of built.years) {
    const e = y.elections_centre;
    console.log(`${y.year}: ${y.contests} contests, ${y.seats} seats | DC ${y.democracy_club.matched}/${y.democracy_club.listed} | archive ${y.archive_project.matched}/${y.archive_project.listed} | EC ${e ? `${e.matched}/${e.listed}` : "none"} | ${y.unexplained.length} open | ${JSON.stringify(y.differences)}`);
    if (e && !args.quiet) console.log(`      EC ${JSON.stringify(e.won_by_theirs)} ours ${JSON.stringify(e.won_by_ours)}`);
  }
  for (const o of built.open) console.warn(`! ${o.year} ${o.contest}: ${o.what}`);
  console.log(`${built.rows.length} contests. Reconciled from ${built.reconciled_from}.`);
  if (args.check) {
    const stale = outputs.filter(([f, t]) => !existsSync(path.join(ROOT, f)) || readFileSync(path.join(ROOT, f), "utf8") !== t);
    for (const [f] of stale) console.error(`${f} differs from a fresh run`);
    if (stale.length) process.exitCode = 1;
    return;
  }
  for (const [f, t] of outputs) writeFileSync(path.join(ROOT, f), t);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) main();
