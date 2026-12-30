/**
 * Council by-election seats won by party since a chosen date.
 *
 * tallyView() is the one function behind a tally page. The opening sentence,
 * the table, the share card and the description are made from the single count
 * it returns, so none can disagree with another. The counting
 * rule is in scripts/lib/byelection-tally.mjs and the record in data/tally/;
 * nothing is counted again here.
 *
 * A period that data/tally/periods.json does not mark complete is never shown:
 * tallyView() throws on it, and every link, card, sitemap entry and hub block
 * asks for the main tally through mainTally(), which is null until the record
 * from 4 July 2024 is complete. Contests before then come from a second file,
 * and only from the day data/tally/reconciliation.json says they agree from.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  LIVE_EVENT_DATE, RECORD_EVENT_DATE, contestsInPeriod, dayAfter, parseBallotId, scopeExclusion, seatChanges, tallyPeriod,
} from "../../scripts/lib/byelection-tally.mjs";
import type { OgEntry } from "./ogEntries";
import { loadLocalContests, prettyElectionDate } from "./byElections";
import { partyProse, tallySentence } from "./pageSummaries";
import { partyColour } from "./predictions";
import { hasRow, headingFor, inOrder, pictureName } from "./tallyLeague";

export const TALLY_PATH = "/by-elections/tally/";
/** Below this many contests the page draws no order between parties. */
export const MIN_CONTESTS = 30;
export const TALLY_SOURCE = "Democracy Club, and councils' own declarations where we have read them";
/** The credit for a count: contests to 4 July 2024 also rest on the archive project. */
export const tallySource = (from: string) => (from <= LIVE_EVENT_DATE
  ? "Democracy Club, the Local Elections Archive Project, and councils' own declarations where we have read them" : TALLY_SOURCE);
const cardSource = (from: string) => (from <= LIVE_EVENT_DATE ? "Source: Democracy Club, Local Elections Archive Project" : "Source: Democracy Club and council declarations");

export interface Period {
  id: string; kind: "since" | "fixed"; label: string; start_date: string; end_date: string | null;
  counts_from: string; complete: boolean; incomplete_because: string[]; indexed: boolean; default: boolean;
  source: { publisher: string; title: string; url: string; accessed_at: string };
}
export interface PartyLabel { party: string; label: string }
export interface TallyContest {
  ballot_paper_id: string; date: string; council_slug: string; council: string; ward_slug: string; ward: string;
  tier: string; nation: string; voting_system: string; seats: number;
  winners: PartyLabel[]; parties_standing: Array<PartyLabel & { votes?: number | null }>;
  provenance: string; source: string;
  votes?: number | null; winning_share?: number | null; margin?: number | null;
  /** The party each seat's member sat for when it fell vacant, or null where no source names it. */
  defending?: { seats: PartyLabel[]; provenance: string; sources: string[] } | null;
  left_out?: { seats: string | null; shares: string | null; changes: string | null };
}
export interface TallyData {
  asAt: string; countsFrom: string; contests: TallyContest[]; periods: Period[];
  /** First day of the record of previous holders. */
  holdersFrom: string | null;
}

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
  /** "since the May 2026 elections": how the start reads in a sentence or heading. */
  ask: string;
  sentence: string;
  ranked: boolean; contests: number; seats: number; rows: TallyRow[];
  changes: { known: number; from: string } | null;
  /** By-elections on the starting day itself, which are left out. Null where the record does not hold that day. */
  onTheDay: number | null;
  list: TallyContest[];
  card: OgEntry;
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
  "since-may-2024": {
    title: "Council by-elections since May 2024: wins by party",
    ask: "since the May 2024 elections",
    crumb: "Since May 2024", short: "May elections, 2 May 2024",
  },
  "since-may-2023": {
    title: "Council by-elections since May 2023: wins by party",
    ask: "since the May 2023 elections",
    crumb: "Since May 2023", short: "May elections, 4 May 2023",
  },
  "since-prime-minister-october-2022": {
    title: "Council by-elections since 25 October 2022: wins by party",
    ask: "since the change of prime minister in October 2022",
    crumb: "Since 25 October 2022", short: "Change of prime minister, 25 October 2022",
  },
  "since-prime-minister-september-2022": {
    title: "Council by-elections since 6 September 2022: wins by party",
    ask: "since the change of prime minister in September 2022",
    crumb: "Since 6 September 2022", short: "Change of prime minister, 6 September 2022",
  },
  "since-may-2022": {
    title: "Council by-elections since May 2022: wins by party",
    ask: "since the May 2022 elections",
    crumb: "Since May 2022", short: "May elections, 5 May 2022",
  },
  "since-may-2021": {
    title: "Council by-elections since May 2021: wins by party",
    ask: "since the May 2021 elections",
    crumb: "Since May 2021", short: "May elections, 6 May 2021",
  },
  "since-general-election-2019": {
    title: "Council by-elections since December 2019: wins by party",
    ask: "since the 2019 general election",
    crumb: "Since the 2019 general election", short: "General election, 12 December 2019",
  },
  "since-prime-minister-july-2019": {
    title: "Council by-elections since 24 July 2019: wins by party",
    ask: "since the change of prime minister in July 2019",
    crumb: "Since 24 July 2019", short: "Change of prime minister, 24 July 2019",
  },
  "since-general-election-2017": {
    title: "Council by-elections since June 2017: wins by party",
    ask: "since the 2017 general election",
    crumb: "Since the 2017 general election", short: "General election, 8 June 2017",
  },
  "since-may-2017": {
    title: "Council by-elections since May 2017: wins by party",
    ask: "since the May 2017 elections",
    crumb: "Since May 2017", short: "May elections, 4 May 2017",
  },
  "since-prime-minister-july-2016": {
    title: "Council by-elections since 13 July 2016: wins by party",
    ask: "since the change of prime minister in July 2016",
    crumb: "Since 13 July 2016", short: "Change of prime minister, 13 July 2016",
  },
  "since-may-2016": {
    title: "Council by-elections since May 2016: wins by party",
    ask: "since the May 2016 elections",
    crumb: "Since May 2016", short: "May elections, 5 May 2016",
  },
  "parliament-2019": {
    title: "Council by-elections in the 2019 to 2024 Parliament",
    ask: "in the Parliament elected in 2019",
    crumb: "Parliament of 2019 to 2024", short: "Parliament elected in 2019, to 4 July 2024",
  },
  "prime-ministers-october-2022-to-july-2024": {
    title: "Council by-elections, October 2022 to July 2024, by party",
    ask: "between the changes of prime minister in October 2022 and July 2024",
    crumb: "October 2022 to July 2024", short: "Between changes of prime minister, 25 October 2022 to 5 July 2024",
  },
  "prime-ministers-july-2019-to-september-2022": {
    title: "Council by-elections, July 2019 to September 2022",
    ask: "between the changes of prime minister in July 2019 and September 2022",
    crumb: "July 2019 to September 2022", short: "Between changes of prime minister, 24 July 2019 to 6 September 2022",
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

/** A party with this many contests in the whole record has a row of its own, won or not. */
export const OWN_ROW_CONTESTS = 20;
/**
 * The counting library names the larger parties and files the rest as "Other".
 * Any ballot name there that stood in OWN_ROW_CONTESTS or more contests is
 * counted under its own name instead, on every page alike, so whether a party
 * is shown by name rests on how often it stood and not on our choice.
 */
export function nameSmallerParties(contests: TallyContest[]): TallyContest[] {
  const stood = new Map<string, number>();
  for (const c of contests) {
    for (const label of new Set(c.parties_standing.filter((p) => p.party === "Other").map((p) => p.label))) stood.set(label, (stood.get(label) || 0) + 1);
  }
  const own = <P extends PartyLabel>(p: P): P => (p.party === "Other" && (stood.get(p.label) || 0) >= OWN_ROW_CONTESTS ? { ...p, party: p.label } : p);
  return contests.map((c) => ({ ...c, parties_standing: c.parties_standing.map(own), winners: c.winners.map(own),
    ...(c.defending ? { defending: { ...c.defending, seats: c.defending.seats.map(own) } } : {}) }));
}

/** `early` is the contests to 4 July 2024 and `reconciledFrom` the day they are agreed from; nothing before it is used. */
export function tallyData(contestsDoc: any, periodsDoc: any, early: { contests: TallyContest[]; reconciledFrom: string | null } | null = null): TallyData {
  const from = early?.reconciledFrom ?? null;
  return {
    asAt: contestsDoc.as_at,
    countsFrom: from ?? contestsDoc.counts_from,
    contests: nameSmallerParties([...(from ? early!.contests.filter((c) => c.date >= from) : []), ...contestsDoc.contests]),
    periods: periodsDoc.periods,
    holdersFrom: contestsDoc.holders_from ?? null,
  };
}

let _data: TallyData | null = null;
export function loadTallyData(): TallyData {
  if (_data) return _data;
  const read = (file: string) => JSON.parse(readFileSync(path.join(process.cwd(), file), "utf8"));
  _data = tallyData(read("data/tally/council-byelections.json"), read("data/tally/periods.json"), {
    contests: read("data/tally/council-byelections-2016-2024.json").contests,
    reconciledFrom: read("data/tally/reconciliation.json").reconciled_from,
  });
  return _data;
}

/* ------------------------------------------------------------------ */
/* One period                                                          */
/* ------------------------------------------------------------------ */

/** Rows for any set of contests: most seats first, then alphabetical; alphabetical only below MIN_CONTESTS. */
function rowsFor(count: any, list: TallyContest[], withChanges: boolean) {
  const ranked = count.contests >= MIN_CONTESTS;
  const ch = withChanges ? seatChanges(list) : null;
  const change = new Map<string, any>((ch?.parties ?? []).map((r: any) => [r.party, r]));
  const rows: TallyRow[] = count.parties.map((r: any) => ({
    party: r.party,
    name: tallyPartyName(r.party),
    seats: r.seats,
    contestsWon: r.contests_won,
    contestsStood: r.contests_stood,
    labels: r.labels.length > 1 ? r.labels : [],
    gained: ch ? change.get(r.party)?.gained ?? 0 : null,
    lost: ch ? change.get(r.party)?.lost ?? 0 : null,
    net: ch ? change.get(r.party)?.net ?? 0 : null,
  }));
  // A party can lose a seat without standing for it.
  for (const { party, lost, net } of change.values()) {
    if (!rows.some((r) => r.party === party)) {
      rows.push({ party, name: tallyPartyName(party), seats: 0, contestsWon: 0, contestsStood: 0, labels: [], gained: 0, lost, net });
    }
  }
  rows.sort((a, b) => (ranked ? b.seats - a.seats : 0) || byText(a.party, b.party));
  return { ranked, rows, known: ch?.contests ?? 0 };
}

export const tallyPath = (period: Period) => (period.default ? TALLY_PATH : `${TALLY_PATH}${period.id}/`);

/** Whether a period may have a page. The record holds nothing before 1 January 2016. */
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
  const { holdersFrom } = data;
  const hasChanges = Boolean(holdersFrom && period.counts_from >= holdersFrom);
  const { ranked, rows, known } = rowsFor(c, list, hasChanges);

  const fixed = Boolean(period.end_date);
  const start = prettyElectionDate(period.start_date);
  const from = prettyElectionDate(c.counts_from);
  const to = prettyElectionDate(c.counts_to);
  const span = fixed ? `From ${from} to ${to}` : `After ${start}`;
  const totals = `${count(c.contests, "contest")}, ${count(c.seats, "seat")}`;
  const where = tallyPath(period);

  const description = period.default
    ? `Seats won by every party at council by-elections since ${start}: ${totals}. Change the start date and see every contest.`
    : fixed
      ? `Council by-elections held from ${from} to ${to}: ${totals}. Seats won and contests fought by every party.`
      : hasChanges
        ? `Council by-elections held after ${start}: ${totals}. Seats won, contests fought, gains and losses for every party.`
        : `Council by-elections held after ${start}: ${totals}. Seats won and contests fought by every party, with each result.`;

  const card: OgEntry = {
    slug: where.replace(/^\/|\/$/g, ""),
    eyebrow: "",
    headline: headingFor("net", hasChanges, fixed ? `${from} to ${to}` : copy.ask),
    subline: `${count(c.contests, "council by-election")}, ${from} to ${to}. ${hasChanges ? "The figure is seats gained less seats lost." : "The figure is seats won."}`,
    // The rows and the order of the table on the page.
    league: inOrder(rows.map((r) => ({ key: r.party, stood: r.contestsStood, won: r.seats, gained: r.gained, lost: r.lost, net: r.net })).filter((r) => hasRow(r, c.contests)), hasChanges ? known >= MIN_CONTESTS : ranked)
      .map((r) => ({ name: pictureName(r.key), colour: partyColour(r.key), won: r.won, gained: r.gained, lost: r.lost, net: r.net })),
    accentColour: "#e3d9c3",
    footerNote: cardSource(c.counts_from),
  };

  return {
    id: period.id, path: where, indexed: period.indexed, main: period.default, period,
    asAt: data.asAt, from: c.counts_from, to: c.counts_to,
    title: copy.title, description, h1: `Who ${fixed ? "won" : "has won"} the most council by-elections ${copy.ask}?`, crumb: copy.crumb, short: copy.short, ask: copy.ask,
    sentence: tallySentence({ span, contests: c.contests, seats: c.seats, rows, ranked }),
    ranked, contests: c.contests, seats: c.seats, rows,
    changes: hasChanges ? { known, from: holdersFrom! } : null,
    onTheDay: period.start_date >= data.countsFrom ? data.contests.filter((d) => d.date === period.start_date).length : null,
    list, card,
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
  leftOut: string; summary: string;
}

/** The reason scripts/build-tally-2016-2024.mjs gives when two sources disagree on the votes. */
export const COUNTS_DIFFER = "Our two sources give different counts, so no votes or share are given.";
/** The contests with no vote shares, by reason, in one sentence. */
function leftOutOfShares(view: TallyView): string {
  const out = view.list.filter((c) => typeof c.winning_share !== "number");
  const stv = out.filter((c) => c.voting_system === "STV");
  const several = out.filter((c) => c.voting_system !== "STV" && c.seats > 1);
  // Each contest is given one reason, or the last line would come out short.
  const disputed = out.filter((c) => c.voting_system !== "STV" && c.seats === 1 && c.left_out?.shares === COUNTS_DIFFER);
  const other = out.length - stv.length - several.length - disputed.length;
  const reasons = [
    stv.length && `${count(stv.length, "contest")} under the single transferable vote${stv.every((c) => c.nation === "Scotland") ? " (all in Scotland)" : ""}`,
    several.length && `${count(several.length, "contest")} for several seats`,
    disputed.length && `${count(disputed.length, "contest")} where our two sources give different counts`,
    other && `${count(other, "contest")} without a count for every candidate or with only one candidate`,
  ].filter(Boolean) as string[];
  return reasons.length ? `Left out: ${listAnd(reasons)}.` : "No contest is left out.";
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

  const counted = years.reduce((n, y) => n + y.contests, 0);
  const leftOut = leftOutOfShares(view);

  const last = years.at(-1)!;
  const first = years[0];
  const said = (y: ShareYear) => `${y.year}${y.note ? ` ${y.note}` : ""}`;
  const summary = `The winner of a council by-election took ${pct(last.share)} of the vote on average in ${said(last)}, from ${count(last.contests, "contest")}.`
    + (years.length > 1 ? ` In ${said(first)} the average was ${pct(first.share)}, from ${count(first.contests, "contest")}.` : "");

  return {
    years, counted, polled: view.contests, leftOut, summary,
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
  elections: string[]; summary: string;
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

  return {
    from: view.from, to: view.to, top, series, elections, summary,
  };
}

/* ------------------------------------------------------------------ */
/* Votes cast by party                                                 */
/* ------------------------------------------------------------------ */

/** Below this many contests a party's average share is left blank. */
export const MIN_SHARE_CONTESTS = 20;

export interface VotesRow {
  party: string; name: string;
  /** Null where no contest the party stood in has a full count: never nought. */
  votes: number | null;
  /** Contests with a full count that the party stood in, and all it stood in. */
  counted: number; stood: number;
  /** Mean of the party's share in those contests, in points. Null below MIN_SHARE_CONTESTS. */
  share: number | null;
}
export interface VotesCast { rows: VotesRow[]; votes: number; counted: number; ranked: boolean; leftOut: string; summary: string }

/**
 * Votes for each party in contests for one seat with a count for every
 * candidate, and its mean share of the vote where it stood. The same contests
 * as the winning share chart. A party's candidates in one contest are added.
 */
export function votesCast(view: TallyView): VotesCast | null {
  const list = view.list.filter((c) => typeof c.winning_share === "number");
  if (!list.length) return null;
  const parties = new Map<string, { votes: number; shares: number[] }>();
  for (const c of list) {
    const here = new Map<string, number>();
    for (const p of c.parties_standing) here.set(p.party, (here.get(p.party) || 0) + p.votes!);
    if ([...here.values()].reduce((a, b) => a + b, 0) !== c.votes) throw new Error(`${c.ballot_paper_id}: party votes do not add up to the votes cast`);
    for (const [party, votes] of here) {
      const row = parties.get(party) ?? { votes: 0, shares: [] };
      row.votes += votes;
      row.shares.push((100 * votes) / c.votes!);
      parties.set(party, row);
    }
  }
  const ranked = list.length >= MIN_CONTESTS;
  const rows: VotesRow[] = view.rows.map((r) => {
    const p = parties.get(r.party);
    return {
      party: r.party, name: r.name, votes: p?.votes ?? null, counted: p?.shares.length ?? 0, stood: r.contestsStood,
      share: p && p.shares.length >= MIN_SHARE_CONTESTS ? mean(p.shares) : null,
    };
  }).sort((a, b) => (ranked ? (b.votes ?? -1) - (a.votes ?? -1) : 0) || byText(a.party, b.party));
  const votes = list.reduce((n, c) => n + c.votes!, 0);
  return {
    rows, votes, counted: list.length, ranked, leftOut: leftOutOfShares(view),
    summary: `${num(votes)} votes were cast for candidates in the ${count(list.length, "contest")} we hold a full count for, of ${num(view.contests)} in this period.`,
  };
}

/* ------------------------------------------------------------------ */
/* Seats changing hands                                                */
/* ------------------------------------------------------------------ */

export interface ChangeRow { party: string; name: string; defended: number; won: number; held: number; gained: number; lost: number; net: number }
export interface SeatFlows {
  /** Contests and seats whose defending party is on record, and all contests in the period. */
  contests: number; seats: number; of: number;
  from: string; to: string;
  held: number; changed: number;
  /** Seats that changed hands where two parties lost and two gained in one contest, so `flows` cannot pair them. */
  unpaired: number;
  rows: ChangeRow[];
  flows: Array<{ from: string; to: string; seats: number; fromName: string; toName: string }>;
  /** Contests polled since the record of holders began whose holder is not established. */
  open: TallyContest[];
  /** Contests polled before that record began. */
  before: number;
  coverage: string; summary: string;
}

/** Who took seats from whom, over the contests in the period whose defending party a source names. */
export function seatFlows(view: TallyView, data: TallyData = loadTallyData()): SeatFlows | null {
  const { holdersFrom } = data;
  if (!holdersFrom) return null;
  const c = seatChanges(view.list);
  if (!c.contests) return null;
  const open = view.list.filter((x) => !x.defending && x.date >= holdersFrom);
  const before = view.list.filter((x) => !x.defending && x.date < holdersFrom).length;
  const flows = c.flows.map((f: any) => ({ ...f, fromName: tallyPartyName(f.from), toName: tallyPartyName(f.to) }));

  const span = `${prettyElectionDate(view.from > holdersFrom ? view.from : holdersFrom)} to ${prettyElectionDate(view.to)}`;
  const coverage = `We know which party was defending in ${num(c.contests)} of the ${count(view.contests, "contest")} in this period.`
    + (before ? ` Our record of previous holders begins on ${prettyElectionDate(holdersFrom)}, so the ${count(before, "contest")} before that ${before === 1 ? "is" : "are"} not counted here.` : "");
  let summary = `From ${span}, ${num(c.changed)} of ${count(c.seats, "seat")} changed hands and ${num(c.held)} ${c.held === 1 ? "was" : "were"} held.`;
  // Independents and pooled groups are not a party, and few contests support no order.
  const said = flows.filter((f: any) => ![f.from, f.to].some((p) => p === "Independent" || p === "Other"));
  if (c.contests >= MIN_CONTESTS && said.length) {
    const top = said.filter((f: any) => f.seats === said[0].seats);
    const phrase = top.map((f: any) => `from ${partyProse(f.from)} to ${partyProse(f.to)}`);
    summary += ` The most frequent change between two parties was ${listAnd(phrase)}: ${count(said[0].seats, "seat")}${top.length > 1 ? " each" : ""}.`;
  }
  return {
    contests: c.contests, seats: c.seats, of: view.contests, from: view.from > holdersFrom ? view.from : holdersFrom, to: view.to,
    held: c.held, changed: c.changed, unpaired: c.unpaired,
    rows: c.parties.map((r: any) => ({ ...r, name: tallyPartyName(r.party) })),
    flows, open, before, coverage, summary,
  };
}

/* ------------------------------------------------------------------ */
/* The list of contests                                                */
/* ------------------------------------------------------------------ */

/** A page lists every contest up to this many; above it, the latest ones and links to the year pages. */
export const LIST_WHOLE = 150;
export const LIST_LATEST = 100;

/** The contests a tally page lists, newest first, never splitting a polling day, and the years that hold the rest. */
export function listedContests(view: TallyView): { shown: TallyContest[]; years: Array<{ year: string; contests: number }> } {
  if (view.list.length <= LIST_WHOLE) return { shown: view.list, years: [] };
  const cut = view.list[LIST_LATEST - 1].date;
  const shown = view.list.filter((c) => c.date >= cut);
  const years = new Map<string, number>();
  for (const c of view.list) years.set(c.date.slice(0, 4), (years.get(c.date.slice(0, 4)) || 0) + 1);
  return { shown, years: [...years].map(([year, contests]) => ({ year, contests })) };
}

/** "Held" or "gained from Labour", or null where the party defending is not on record or some seats were held and some changed hands. */
export function seatOutcome(c: TallyContest): string | null {
  if (!c.defending || !c.winners.length) return null;
  const { changed, held } = seatChanges([c]);
  if (!changed) return held === 1 ? "held" : `all ${held} held`;
  if (held) return null;
  const seats = c.defending.seats;
  const names = seats.map((s) => {
    if (s.party === "Independent") return seats.filter((x) => x.party === "Independent").length === 1 ? "an independent" : "independents";
    return s.party === "Other" ? s.label : partyProse(s.party);
  });
  return `gained from ${listAnd([...new Set(names)])}`;
}

/** Every contest the record holds in one year, newest first, for the year pages. */
export const contestsInYear = (year: string, data: TallyData = loadTallyData()) => data.contests
  .filter((c) => c.date.startsWith(year))
  .sort((a, b) => byText(b.date, a.date) || byText(a.council, b.council) || byText(a.ward, b.ward));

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
  // One pass back from the last polling day, adding each day's seats: the same
  // counts as tallyPeriod() from every day, which a test checks, without a
  // full recount for each of some nine hundred days.
  const byDay = new Map<string, TallyContest[]>();
  for (const c of data.contests) if (c.date <= data.asAt) byDay.set(c.date, [...(byDay.get(c.date) || []), c]);
  const days = [...byDay.keys()].sort();
  const seats = new Map<string, number>();
  const counts = new Map<string, { contests: number; parties: string[] }>();
  let contests = 0;
  for (const day of [...days].reverse()) {
    for (const c of byDay.get(day)!) {
      contests += 1;
      for (const w of c.winners) seats.set(w.party, (seats.get(w.party) || 0) + 1);
    }
    const top = Math.max(0, ...seats.values());
    counts.set(day, { contests, parties: top ? [...seats].filter(([, n]) => n === top).map(([party]) => party).sort(byText) : [] });
  }
  const ranges: LeaderRange[] = [];
  let from = data.countsFrom;
  for (const day of days) {
    const { contests: left, parties } = counts.get(day)!;
    if (left < MIN_CONTESTS) return { ranges, stops: from };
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
  const { ranked, rows } = rowsFor(c, contestsInPeriod(data.contests, period, data.asAt) as TallyContest[], false);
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

/** Contest page address for each ballot that has one. */
export function contestPages(): Map<string, string> {
  const dir = path.join(process.cwd(), "data/contests/local-byelections");
  if (!existsSync(dir)) return new Map();
  return new Map(loadLocalContests().filter((d: any) => d.contest?.ballot_paper_id && d.slug)
    .map((d: any) => [d.contest.ballot_paper_id as string, `/by-elections/local/${d.slug}/`]));
}
