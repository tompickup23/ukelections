/**
 * Council by-election seats won by party since a chosen date.
 *
 * tallyView() is the one function behind a tally page. The opening sentence,
 * the table, the share card, the description and both data files are made from
 * the single count it returns, so none can disagree with another. The counting
 * rule is in scripts/lib/byelection-tally.mjs and the record in data/tally/;
 * nothing is counted again here.
 *
 * A period that data/tally/periods.json does not mark complete is never shown:
 * tallyView() throws on it, and every link, card, sitemap entry and hub block
 * asks for the main tally through mainTally(), which is null until the record
 * from 4 July 2024 is complete.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  RECORD_EVENT_DATE, contestsInPeriod, dayAfter, parseBallotId, scopeExclusion, tallyPeriod,
} from "../../scripts/lib/byelection-tally.mjs";
import { canonParty } from "../../scripts/lib/local-byelection-model.mjs";
import type { OgEntry } from "./ogEntries";
import { loadLocalContests, prettyElectionDate } from "./byElections";
import { partyProse, tallySentence } from "./pageSummaries";
import { partyColour } from "./predictions";
import { buildDataset } from "./seo";
import { shortPartyLabel } from "./siteData";
import { SITE_URL } from "./site";

export const TALLY_PATH = "/by-elections/tally/";
/** Below this many contests the page draws no order between parties. */
export const MIN_CONTESTS = 30;
export const TALLY_SOURCE = "Democracy Club, and councils' own declarations where we have read them";
const LICENCE = "https://creativecommons.org/licenses/by/4.0/";

export interface Period {
  id: string; kind: "since" | "fixed"; label: string; start_date: string; end_date: string | null;
  counts_from: string; complete: boolean; incomplete_because: string[]; indexed: boolean; default: boolean;
  source: { publisher: string; title: string; url: string; accessed_at: string };
}
export interface TallyContest {
  ballot_paper_id: string; date: string; council_slug: string; council: string; ward_slug: string; ward: string;
  tier: string; nation: string; voting_system: string; seats: number;
  winners: Array<{ party: string; label: string }>; parties_standing: Array<{ party: string; label: string }>;
  provenance: string; source: string;
  winning_share?: number | null; margin?: number | null; left_out?: { seats: string | null; shares: string | null };
}
export interface TallyData {
  asAt: string; countsFrom: string; contests: TallyContest[]; periods: Period[]; holders: Holders;
}
/** What the scorecard says of the seat before: known only inside its window. */
export interface Holders { from: string | null; byBallot: Map<string, { previous: string; hold: boolean }>; unmatched: string[] }

export interface TallyRow {
  party: string;
  /** How the row reads in the table: "Independents (not a party)". */
  name: string;
  seats: number;
  contestsWon: number;
  contestsStood: number;
  /** Ballot labels counted in the row, where there is more than one. */
  labels: Array<{ label: string; seats: number; contests_stood: number }>;
  /** Null where the period starts before the record of previous holders. */
  gained: number | null; lost: number | null; net: number | null;
}
export interface TallyView {
  id: string; path: string; indexed: boolean; main: boolean; period: Period;
  asAt: string; from: string; to: string;
  title: string; description: string; h1: string; crumb: string; short: string;
  sentence: string;
  ranked: boolean; contests: number; seats: number; rows: TallyRow[];
  changes: { known: number; from: string } | null;
  /** By-elections on the starting day itself, which are left out. Null where the record does not hold that day. */
  onTheDay: number | null;
  list: TallyContest[];
  card: OgEntry;
  files: Array<{ href: string; label: string; name: string; csv: string }>;
}

/* ------------------------------------------------------------------ */
/* Words for each starting point                                       */
/* ------------------------------------------------------------------ */

/** Labels name an event and a date, never a person. Titles are 60 characters or fewer. */
const COPY: Record<string, { title: string; ask: string; crumb: string; short: string }> = {
  "since-general-election-2024": {
    title: "Council by-election wins by party since July 2024",
    ask: "since the 2024 general election",
    crumb: "Wins by party", short: "General election, 4 July 2024",
  },
  "since-may-2025": {
    title: "Council by-elections since May 2025: wins by party",
    ask: "since the May 2025 elections",
    crumb: "Since May 2025", short: "May elections, 1 May 2025",
  },
  "since-may-2026": {
    title: "Council by-elections since May 2026: wins by party",
    ask: "since the May 2026 elections",
    crumb: "Since May 2026", short: "May elections, 7 May 2026",
  },
  "since-makerfield-june-2026": {
    title: "Council by-elections since 18 June 2026: wins by party",
    ask: "since the Makerfield by-election",
    crumb: "Since the Makerfield by-election", short: "Makerfield by-election, 18 June 2026",
  },
  "since-prime-minister-july-2026": {
    title: "Council by-elections since 20 July 2026: wins by party",
    ask: "since the change of prime minister in July 2026",
    crumb: "Since 20 July 2026", short: "Change of prime minister, 20 July 2026",
  },
  "prime-ministers-july-2024-to-july-2026": {
    title: "Council by-elections, July 2024 to July 2026, by party",
    ask: "between the changes of prime minister in July 2024 and July 2026",
    crumb: "July 2024 to July 2026", short: "Between changes of prime minister, 5 July 2024 to 20 July 2026",
  },
};

const ROW_NAMES: Record<string, string> = { Independent: "Independents (not a party)", Other: "Other parties and local groups" };
export const tallyPartyName = (party: string) => ROW_NAMES[party] ?? party;
export const TIERS: Array<{ key: string; name: string }> = [
  { key: "county_council", name: "County councils" },
  { key: "district_council", name: "District councils" },
  { key: "london_borough", name: "London boroughs" },
  { key: "metropolitan_borough", name: "Metropolitan boroughs" },
  { key: "unitary_authority", name: "Unitary councils in England" },
  { key: "scottish_council_area", name: "Scotland" },
  { key: "welsh_principal_area", name: "Wales" },
];
const TIER_NAMES = Object.fromEntries(TIERS.map((t) => [t.key, t.name]));
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const num = (n: number) => n.toLocaleString("en-GB");
export const count = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/* ------------------------------------------------------------------ */
/* Reading the record                                                  */
/* ------------------------------------------------------------------ */

const FILLER = new Set(["and", "the", "of", "with"]);
/** A ward name as a key: no accents, punctuation, seat count or small words. */
const wardKey = (name: string) => name
  .replace(/\(\d+ seats?\)/i, "").normalize("NFKD").replace(/[\u0300-\u036f'’.]/g, "").toLowerCase()
  .split(/[^a-z0-9]+/).filter((w) => w && !FILLER.has(w)).join(" ");
/** The scorecard's ward names that Democracy Club spells another way. */
const WARD_ALIASES: Record<string, string> = {
  "2026-06-25 george street harbour": "george st harbour",
  "2026-07-02 yscir honddu isaf llandew": "yscir honddu isaf llanddew",
  "2026-07-16 old catton sprowston west": "old catton",
};

/**
 * The previous holder of each seat, from the hand-checked weekly scorecard.
 * It carries names and no ballot ids, so a row is matched by polling day and
 * ward, and only where that names one contest. Late May polls are not
 * by-elections and are skipped.
 */
export function readHolders(scorecard: any, contests: TallyContest[]): Holders {
  const index = new Map<string, TallyContest[]>();
  for (const c of contests) {
    const key = `${c.date} ${wardKey(c.ward)}`;
    index.set(key, [...(index.get(key) || []), c]);
  }
  const byBallot: Holders["byBallot"] = new Map();
  const unmatched: string[] = [];
  for (const day of scorecard?.dates || []) {
    for (const row of day.contests) {
      if (row.late_ordinary_poll) continue;
      const key = wardKey(row.ward);
      const found = index.get(`${day.date} ${WARD_ALIASES[`${day.date} ${key}`] ?? key}`) || [];
      if (found.length !== 1) { unmatched.push(`${day.date} ${row.ward}, ${row.council}`); continue; }
      if (row.previous) byBallot.set(found[0].ballot_paper_id, { previous: canonParty(row.previous), hold: row.previous === row.winner });
    }
  }
  return { from: scorecard?.window?.from ?? null, byBallot, unmatched };
}

export function tallyData(contestsDoc: any, periodsDoc: any, scorecard: any): TallyData {
  return {
    asAt: contestsDoc.as_at,
    countsFrom: contestsDoc.counts_from,
    contests: contestsDoc.contests,
    periods: periodsDoc.periods,
    holders: readHolders(scorecard, contestsDoc.contests),
  };
}

let _data: TallyData | null = null;
export function loadTallyData(): TallyData {
  if (_data) return _data;
  const read = (file: string) => JSON.parse(readFileSync(path.join(process.cwd(), file), "utf8"));
  _data = tallyData(read("data/tally/council-byelections.json"), read("data/tally/periods.json"), read("data/results/local-byelections.json"));
  return _data;
}

/* ------------------------------------------------------------------ */
/* One period                                                          */
/* ------------------------------------------------------------------ */

/** Seats gained and lost by party, and how many contests have a known previous holder. */
function changesIn(list: TallyContest[], holders: Holders) {
  const gained = new Map<string, number>();
  const lost = new Map<string, number>();
  const add = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) || 0) + 1);
  let known = 0;
  for (const c of list) {
    const before = holders.byBallot.get(c.ballot_paper_id);
    // One vacancy, one previous holder. A contest for several seats is counted
    // only where the scorecard records it as a hold.
    if (!before || (c.seats > 1 && !before.hold)) continue;
    known += 1;
    if (before.hold) continue;
    add(gained, c.winners[0].party);
    add(lost, before.previous);
  }
  return { known, gained, lost };
}

/** Rows for any set of contests: most seats first, then alphabetical; alphabetical only below MIN_CONTESTS. */
function rowsFor(count: any, list: TallyContest[], holders: Holders | null) {
  const ranked = count.contests >= MIN_CONTESTS;
  const ch = holders ? changesIn(list, holders) : null;
  const rows: TallyRow[] = count.parties.map((r: any) => ({
    party: r.party,
    name: tallyPartyName(r.party),
    seats: r.seats,
    contestsWon: r.contests_won,
    contestsStood: r.contests_stood,
    labels: r.labels.length > 1 ? r.labels : [],
    gained: ch ? ch.gained.get(r.party) || 0 : null,
    lost: ch ? ch.lost.get(r.party) || 0 : null,
    net: ch ? (ch.gained.get(r.party) || 0) - (ch.lost.get(r.party) || 0) : null,
  }));
  // A party can lose a seat without standing for it.
  for (const party of ch ? ch.lost.keys() : []) {
    if (!rows.some((r) => r.party === party)) {
      rows.push({ party, name: tallyPartyName(party), seats: 0, contestsWon: 0, contestsStood: 0, labels: [], gained: 0, lost: ch!.lost.get(party)!, net: -ch!.lost.get(party)! });
    }
  }
  rows.sort((a, b) => (ranked ? b.seats - a.seats : 0) || byText(a.party, b.party));
  return { ranked, rows, known: ch?.known ?? 0 };
}

/** Ward and party names come from outside, so text a spreadsheet would run as a formula is quoted off. Numbers are left alone. */
export const csvCell = (value: unknown) => {
  const raw = String(value ?? "");
  const text = typeof value === "string" && /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const csvText = (rows: unknown[][]) => `${rows.map((r) => r.map(csvCell).join(",")).join("\n")}\n`;

export const tallyPath = (period: Period) => (period.default ? TALLY_PATH : `${TALLY_PATH}${period.id}/`);

/** Whether a period may have a page. The record supports nothing before 4 July 2024. */
export const canShow = (period: Period) => period.complete === true && period.start_date >= RECORD_EVENT_DATE;

export function tallyView(period: Period, data: TallyData = loadTallyData()): TallyView {
  if (!canShow(period)) {
    throw new Error(`${period.id} is not complete and cannot be shown: ${(period.incomplete_because || []).join(" ")}`);
  }
  const copy = COPY[period.id];
  if (!copy) throw new Error(`${period.id} has no title or heading in src/lib/byElectionTally.ts`);
  const c = tallyPeriod(data.contests, period, data.asAt);
  if (c.contests_without_a_winner.length || c.seats !== c.seats_with_a_winner) {
    throw new Error(`${period.id} is marked complete and has contests with no winner: ${c.contests_without_a_winner.join(", ")}`);
  }
  const list = (contestsInPeriod(data.contests, period, data.asAt) as TallyContest[])
    .sort((a, b) => byText(b.date, a.date) || byText(a.council, b.council) || byText(a.ward, b.ward));
  const holdersFrom = data.holders.from;
  const hasChanges = Boolean(holdersFrom && period.counts_from >= holdersFrom);
  const { ranked, rows, known } = rowsFor(c, list, hasChanges ? data.holders : null);

  const fixed = Boolean(period.end_date);
  const start = prettyElectionDate(period.start_date);
  const from = prettyElectionDate(c.counts_from);
  const to = prettyElectionDate(c.counts_to);
  const span = fixed ? `From ${from} to ${to}` : `After ${start}`;
  const totals = `${count(c.contests, "contest")}, ${count(c.seats, "seat")}`;
  const where = tallyPath(period);

  const description = period.default
    ? `Seats won by every party at council by-elections since ${start}: ${totals}. Change the start date and download the data.`
    : fixed
      ? `Council by-elections held from ${from} to ${to}: ${totals}. Seats won and contests fought by every party.`
      : hasChanges
        ? `Council by-elections held after ${start}: ${totals}. Seats won, contests fought, gains and losses for every party.`
        : `Council by-elections held after ${start}: ${totals}. Seats won and contests fought by every party, with each result.`;

  const won = rows.filter((r) => r.seats > 0);
  const card: OgEntry = {
    slug: where.replace(/^\/|\/$/g, ""),
    eyebrow: fixed ? "Council by-elections" : `Council by-elections since ${start}`,
    headline: `${count(c.contests, "contest")} held, ${count(c.seats, "seat")} filled`,
    // Every party with a win, by count. No accent or chip in a party's colour.
    shares: won.map((r) => ({
      party: r.party,
      partyLabel: r.party === "Independent" ? "Independents" : r.party === "Other" ? "Others" : shortPartyLabel(r.party),
      pct: r.seats / c.seats,
      colour: partyColour(r.party),
      valueLabel: `${r.seats} won`,
      subLabel: `stood in ${r.contestsStood}`,
    })),
    sharesCaption: `Seats won, ${from} to ${to}`,
    accentColour: "#e3d9c3",
    footerNote: "Source: Democracy Club and council declarations",
  };

  const tableCsv = csvText([
    ["party", "seats_won", "contests_won", "contests_stood_in", ...(hasChanges ? ["seats_gained", "seats_lost", "net_change"] : []), "counted_from", "counted_to"],
    ...rows.map((r) => [r.name, r.seats, r.contestsWon, r.contestsStood, ...(hasChanges ? [r.gained, r.lost, r.net] : []), c.counts_from, c.counts_to]),
  ]);
  const contestCsv = csvText([
    ["ballot_paper_id", "polling_day", "council", "ward", "nation", "council_type", "voting_system", "seats", "winning_party", "winner_ballot_label", "parties_standing", "source"],
    ...list.map((d) => [
      d.ballot_paper_id, d.date, d.council, d.ward, d.nation, TIER_NAMES[d.tier] ?? d.tier, d.voting_system, d.seats,
      d.winners.map((w) => tallyPartyName(w.party)).join("; "), d.winners.map((w) => w.label).join("; "),
      d.parties_standing.map((p) => p.label).join("; "), d.source,
    ]),
  ]);

  return {
    id: period.id, path: where, indexed: period.indexed, main: period.default, period,
    asAt: data.asAt, from: c.counts_from, to: c.counts_to,
    title: copy.title, description, h1: `Who has won the most council by-elections ${copy.ask}?`, crumb: copy.crumb, short: copy.short,
    sentence: tallySentence({ span, contests: c.contests, seats: c.seats, rows, ranked }),
    ranked, contests: c.contests, seats: c.seats, rows,
    changes: hasChanges ? { known, from: holdersFrom! } : null,
    onTheDay: period.start_date >= data.countsFrom ? data.contests.filter((d) => d.date === period.start_date).length : null,
    list, card,
    files: [
      { href: `/data/tally/${period.id}.csv`, name: `${period.id}.csv`, label: "The table (CSV)", csv: tableCsv },
      { href: `/data/tally/${period.id}-contests.csv`, name: `${period.id}-contests.csv`, label: "Every contest (CSV)", csv: contestCsv },
    ],
  };
}

/** Every period that has a page, the main tally first, then latest start first. */
export function tallyViews(data: TallyData = loadTallyData()): TallyView[] {
  const fallback = data.periods.find((p) => p.default);
  return data.periods
    // The Parliament elected in 2024 "so far" is the main tally under another name.
    .filter((p) => canShow(p) && !(fallback && p !== fallback && p.counts_from === fallback.counts_from && !p.end_date))
    .map((p) => tallyView(p, data))
    .sort((a, b) => Number(b.main) - Number(a.main) || Number(Boolean(a.period.end_date)) - Number(Boolean(b.period.end_date)) || byText(b.period.start_date, a.period.start_date));
}
let _views: TallyView[] | null = null;
export const loadTallyViews = () => (_views ??= tallyViews());
/** The count since the general election, or null while the record is incomplete. */
export const mainTally = () => loadTallyViews().find((v) => v.main) ?? null;

/* ------------------------------------------------------------------ */
/* The two charts under the main table                                 */
/* ------------------------------------------------------------------ */

export const WINNING_SHARE_CARD = `${TALLY_PATH}winning-share`;
const listAnd = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]);
const pct = (x: number) => `${x.toFixed(1)}%`;
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** A chart of a period that starts before the record would show years we do not hold. */
function insideRecord(view: TallyView) {
  if (view.period.start_date < RECORD_EVENT_DATE) {
    throw new Error(`${view.id} starts before the record does, so it has no chart`);
  }
}

export interface ShareYear {
  year: number;
  /** "2026 so far", "2024 from 5 July". */
  label: string;
  note: string | null;
  contests: number; polled: number; share: number; margin: number;
}
export interface WinningShare {
  years: ShareYear[]; counted: number; polled: number;
  leftOut: string; summary: string; file: TallyView["files"][number];
}

/** The mean share of the winner, by calendar year. A year with nothing to count is absent, never filled. */
export function winningShare(view: TallyView): WinningShare | null {
  insideRecord(view);
  const byYear = new Map<number, TallyContest[]>();
  for (const c of view.list) {
    const year = Number(c.date.slice(0, 4));
    byYear.set(year, [...(byYear.get(year) || []), c]);
  }
  const years: ShareYear[] = [];
  for (const [year, list] of [...byYear].sort((a, b) => a[0] - b[0])) {
    const counted = list.filter((c) => typeof c.winning_share === "number");
    if (!counted.length) continue;
    const starts = view.from > `${year}-01-01`;
    const unfinished = view.to < `${year}-12-31`;
    const note = [starts && `from ${prettyElectionDate(view.from).replace(/ \d{4}$/, "")}`, unfinished && "so far"].filter(Boolean).join(", ") || null;
    years.push({
      year, note, label: note ? `${year} ${note}` : String(year),
      contests: counted.length, polled: list.length,
      share: mean(counted.map((c) => c.winning_share!)), margin: mean(counted.map((c) => c.margin!)),
    });
  }
  if (!years.length) return null;

  const stv = view.list.filter((c) => c.voting_system === "STV");
  const several = view.list.filter((c) => c.voting_system !== "STV" && c.seats > 1 && typeof c.winning_share !== "number");
  const counted = years.reduce((n, y) => n + y.contests, 0);
  const other = view.contests - counted - stv.length - several.length;
  const reasons = [
    stv.length && `${count(stv.length, "contest")} under the single transferable vote${stv.every((c) => c.nation === "Scotland") ? " (all in Scotland)" : ""}`,
    several.length && `${count(several.length, "contest")} for several seats`,
    other && `${count(other, "contest")} without a count for every candidate or with only one candidate`,
  ].filter(Boolean) as string[];
  const leftOut = reasons.length ? `Left out: ${listAnd(reasons)}.` : "No contest is left out.";

  const last = years.at(-1)!;
  const first = years[0];
  const said = (y: ShareYear) => `${y.year}${y.note ? ` ${y.note}` : ""}`;
  const summary = `The winner of a council by-election took ${pct(last.share)} of the vote on average in ${said(last)}, from ${count(last.contests, "contest")}.`
    + (years.length > 1 ? ` In ${said(first)} the average was ${pct(first.share)}, from ${count(first.contests, "contest")}.` : "");

  const csv = csvText([
    ["year", "coverage", "contests_counted", "contests_polled", "mean_winning_share_percent", "mean_margin_points", "counted_from", "counted_to"],
    ...years.map((y) => [y.year, y.note ?? "whole year", y.contests, y.polled, y.share.toFixed(1), y.margin.toFixed(1), view.from, view.to]),
  ]);
  return {
    years, counted, polled: view.contests, leftOut, summary,
    file: { href: `/data/tally/${view.id}-winning-share.csv`, name: `${view.id}-winning-share.csv`, label: "The winning share by year (CSV)", csv },
  };
}

export function winningShareCard(chart: WinningShare, view: TallyView): OgEntry {
  return {
    slug: WINNING_SHARE_CARD.replace(/^\//, ""),
    eyebrow: "Council by-elections in Great Britain",
    headline: "The winner's average share of the vote",
    points: chart.years.map((y) => ({ label: y.label, value: y.share, valueLabel: pct(y.share), subLabel: count(y.contests, "contest") })),
    subline: `Contests for one seat with a full count, ${prettyElectionDate(view.from)} to ${prettyElectionDate(view.to)}`,
    accentColour: "#e3d9c3",
    footerNote: "Source: Democracy Club and council declarations",
  };
}

export interface RunningSeries {
  party: string; name: string; total: number;
  /** One step for each day the party won: the day and its total from then. */
  steps: Array<{ date: string; total: number }>;
}
export interface RunningTotal {
  from: string; to: string; top: number; series: RunningSeries[];
  elections: string[]; summary: string; file: TallyView["files"][number];
}

/** Seats won by each party as the period goes on. Every party in the table with a seat, in the table's order. */
export function runningTotals(view: TallyView, data: TallyData = loadTallyData()): RunningTotal | null {
  insideRecord(view);
  const byDate = [...view.list].sort((a, b) => byText(a.date, b.date));
  const series: RunningSeries[] = view.rows.filter((r) => r.seats > 0).map((r) => {
    const steps: RunningSeries["steps"] = [];
    let total = 0;
    for (const c of byDate) {
      const won = c.winners.filter((w) => w.party === r.party).length;
      if (!won) continue;
      total += won;
      if (steps.at(-1)?.date === c.date) steps.at(-1)!.total = total;
      else steps.push({ date: c.date, total });
    }
    return { party: r.party, name: r.name, total, steps };
  });
  if (!series.length) return null;

  const max = Math.max(...series.map((s) => s.total));
  const unit = max > 100 ? 50 : 10;
  const top = Math.ceil(max / unit) * unit;
  const elections = data.periods
    .filter((p) => p.id.startsWith("since-may-") && p.start_date >= view.from && p.start_date <= view.to)
    .map((p) => p.start_date).sort();

  // Independents and pooled groups are not a party, so the sentence does not rank them.
  const parties = series.filter((s) => s.party !== "Independent" && s.party !== "Other").sort((a, b) => b.total - a.total || byText(a.party, b.party));
  const span = `From ${prettyElectionDate(view.from)} to ${prettyElectionDate(view.to)}`;
  const at = (total: number) => parties.filter((s) => s.total === total).map((s) => partyProse(s.party));
  let ending = "";
  if (parties.length && view.ranked) {
    const first = at(parties[0].total);
    const next = parties.find((s) => s.total < parties[0].total);
    const then = next ? at(next.total) : [];
    ending = first.length > 1
      ? ` The highest party lines end level: ${listAnd(first)}, on ${num(parties[0].total)} seats each.`
      : ` The highest party line ends on ${num(parties[0].total)} seats, for ${first[0]}`
        + (next ? `, followed by ${listAnd(then)} on ${num(next.total)}${then.length > 1 ? " each" : ""}.` : ".");
  }
  const summary = `${span}, each line adds up the council by-election seats won by one party or group.${ending}`;

  const csv = csvText([
    ["polling_day", "party", "seats_won_to_date"],
    ...series.flatMap((s) => s.steps.map((p) => [p.date, s.name, p.total])),
  ]);
  return {
    from: view.from, to: view.to, top, series, elections, summary,
    file: { href: `/data/tally/${view.id}-running-total.csv`, name: `${view.id}-running-total.csv`, label: "The running total (CSV)", csv },
  };
}

/** The charts' own files. Only the main tally carries the charts. */
export function chartFiles(view: TallyView): TallyView["files"] {
  if (!view.main) return [];
  return [winningShare(view)?.file, runningTotals(view)?.file].filter(Boolean) as TallyView["files"];
}

/* ------------------------------------------------------------------ */
/* It depends when you start                                           */
/* ------------------------------------------------------------------ */

export interface LeaderRange { from: string; to: string; parties: string[]; days: number }

/**
 * Who has most seats, for every day the count could start on. A start between
 * two polling days gives the same count as the next polling day, so one count
 * for each polling day covers them all. Stops where fewer than MIN_CONTESTS
 * contests are left. A range with two or more parties is a tie.
 */
export function leaderRanges(data: TallyData = loadTallyData()): { ranges: LeaderRange[]; stops: string | null } {
  const days = [...new Set(data.contests.map((c) => c.date))].sort();
  const ranges: LeaderRange[] = [];
  let from = data.countsFrom;
  for (const day of days) {
    const c = tallyPeriod(data.contests, { id: "start", counts_from: day, end_date: null }, data.asAt);
    if (c.contests < MIN_CONTESTS) return { ranges, stops: from };
    const parties: string[] = c.leader ? [c.leader] : c.level;
    const last = ranges.at(-1);
    if (last && last.parties.join() === parties.join()) last.to = day;
    else ranges.push({ from, to: day, parties, days: 0 });
    from = dayAfter(day);
  }
  return { ranges, stops: null };
}
/** The same ranges with their length in days, for the strip's widths. */
export function leaderStrip(data: TallyData = loadTallyData()) {
  const { ranges, stops } = leaderRanges(data);
  const day = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;
  return { stops, ranges: ranges.map((r) => ({ ...r, days: day(r.to) - day(r.from) + 1 })) };
}

/* ------------------------------------------------------------------ */
/* Pieces for other pages                                              */
/* ------------------------------------------------------------------ */

/** Seats won and contests stood in by nation and council type, on the page's own party order. */
export function byCouncilType(view: TallyView) {
  const columns = TIERS.map((tier) => {
    const list = view.list.filter((c) => c.tier === tier.key);
    const c = tallyPeriod(list, { id: tier.key, counts_from: view.from, end_date: view.to }, view.to);
    return { ...tier, contests: c.contests, seats: c.seats, parties: new Map<string, any>(c.parties.map((r: any) => [r.party, r])) };
  }).filter((t) => t.contests > 0);
  return {
    columns,
    rows: view.rows.map((r) => ({
      party: r.party, name: r.name,
      cells: columns.map((t) => ({ seats: t.parties.get(r.party)?.seats ?? 0, stood: t.parties.get(r.party)?.contests_stood ?? 0 })),
    })),
  };
}

/** One calendar year's count, for the year pages. Null unless the whole record is complete and holds the year from its first day. */
export function yearTally(year: string, data: TallyData = loadTallyData()) {
  const whole = data.periods.find((p) => p.default);
  const first = `${year}-01-01`;
  if (!whole || !canShow(whole) || first < data.countsFrom || first > data.asAt) return null;
  const period = { id: `year-${year}`, counts_from: first, end_date: `${year}-12-31` };
  const c = tallyPeriod(data.contests, period, data.asAt);
  if (!c.contests) return null;
  const { ranked, rows } = rowsFor(c, contestsInPeriod(data.contests, period, data.asAt), null);
  const to = prettyElectionDate(c.counts_to);
  return {
    contests: c.contests as number, seats: c.seats as number, rows, ranked, to: c.counts_to as string,
    sentence: tallySentence({ span: `From 1 January ${year} to ${to}`, contests: c.contests, seats: c.seats, rows, ranked }),
  };
}

/**
 * What one or more polling days added to the count since the general election:
 * the contests and seats, then the running total of each party that won, always
 * beside the contests it stood in. Null for a day the record does not hold.
 */
export function daysInTally(from: string, to: string, data: TallyData = loadTallyData()): string[] | null {
  const whole = data.periods.find((p) => p.default);
  if (!whole || !canShow(whole)) return null;
  const list = data.contests.filter((c) => c.date >= from && c.date <= to && c.date >= whole.counts_from);
  if (!list.length || to > data.asAt) return null;
  const c = tallyPeriod(data.contests, whole, to);
  const won = new Set(list.flatMap((d) => d.winners.map((w) => w.party)));
  const seats = list.reduce((n, d) => n + d.seats, 0);
  const totals = c.parties.filter((r: any) => won.has(r.party))
    .map((r: any) => `${tallyPartyName(r.party)} ${count(r.seats, "seat")} from ${count(r.contests_stood, "contest")}`);
  const since = prettyElectionDate(whole.start_date);
  return [
    `${list.length === 1 ? "This contest" : `These ${list.length} contests`} filled ${count(seats, "seat")}, which took the count since the general election of ${since} to ${count(c.seats, "seat")} at ${count(c.contests, "council by-election")}.`,
    `Running total for each party that won: ${totals.join("; ")}.`,
  ];
}

/** By-elections in our contest files that polled after the count's last day, so readers know what is not in yet. */
export function pollsSince(asAt: string, today = new Date().toISOString().slice(0, 10), contests: any[] = loadLocalContests()): number {
  return contests.filter((d) => {
    const id = d?.contest?.ballot_paper_id;
    const date = parseBallotId(id)?.date;
    return date && !scopeExclusion(id, d.contest.territory) && d.status !== "cancelled" && date > asAt && date < today;
  }).length;
}

/**
 * The same group of links for seat, council and contest pages. It holds no
 * figure, so a new result does not re-date every page that carries it. Given a
 * contest's ballot id, only the counts that hold that contest.
 */
export function tallyLinkGroup(ballotId: string | null = null) {
  const views = loadTallyViews().filter((v) => v.indexed && (!ballotId || v.list.some((c) => c.ballot_paper_id === ballotId)));
  const words: Record<string, string> = {
    "since-general-election-2024": "Council by-election wins by party since July 2024",
    "since-may-2025": "Seats won by party since the May 2025 elections",
    "since-may-2026": "Seats won by party since the May 2026 elections",
  };
  // Nothing hangs off a missing main tally.
  const links = mainTally() ? views.map((v) => ({ href: v.path, label: words[v.id] ?? v.title })) : [];
  return {
    heading: ballotId ? "How this result changes the tally" : "Council by-elections as a whole",
    links,
    caption: ballotId ? "This result is counted in each of these." : "Great Britain, every party that stood.",
    standing: true,
  };
}

/** Sitemap paths: pages marked indexed whose period is complete, and none until the main tally is. */
export const getTallyPaths = () => (mainTally() ? loadTallyViews().filter((v) => v.indexed).map((v) => v.path) : []);

/** Both files for every page, in the shape the downloads page lists. */
export function tallyDownloads() {
  return loadTallyViews().flatMap((v) => [...v.files, ...chartFiles(v)].map((f) => ({
    path: `tally/${f.name}`,
    href: f.href,
    label: `Council by-elections, ${v.short}: ${f.label.replace(" (CSV)", "").toLowerCase()}`,
    format: "text/csv",
    date: v.asAt,
    dateBasis: "Last polling day covered",
    licence: LICENCE,
    source: {
      publisher: "UK Elections", document: "Council by-election tally", edition: `Results to ${prettyElectionDate(v.to)}`,
      section: "whole file", upstream: `${TALLY_SOURCE}. Each contest row gives its own source.`,
    },
  })));
}

export function tallyDataset(view: TallyView) {
  return buildDataset({
    name: "Council by-elections in Great Britain won by party since July 2024",
    description: `${count(view.contests, "council by-election")} held from ${prettyElectionDate(view.from)} to ${prettyElectionDate(view.to)}: seats won, contests won and contests stood in for every party, and one row for each contest with its source.`,
    url: `${SITE_URL}${view.path}`,
    dateModified: view.asAt,
    temporalCoverage: `${view.from}/${view.to}`,
    spatialCoverage: "Great Britain",
    variableMeasured: ["Seats won", "Contests won", "Contests stood in"],
    keywords: ["council by-elections", "by-election results", "seats won by party"],
    distributions: view.files.map((f) => ({
      "@type": "DataDownload", name: f.label, contentUrl: `${SITE_URL}${f.href}`, encodingFormat: "text/csv", license: LICENCE,
    })),
  });
}

/** Contest page address for each ballot that has one. */
export function contestPages(): Map<string, string> {
  const dir = path.join(process.cwd(), "data/contests/local-byelections");
  if (!existsSync(dir)) return new Map();
  return new Map(loadLocalContests().filter((d: any) => d.contest?.ballot_paper_id && d.slug)
    .map((d: any) => [d.contest.ballot_paper_id as string, `/by-elections/local/${d.slug}/`]));
}
