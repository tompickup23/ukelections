/**
 * The series behind the chart over time, made at build time from the record.
 * The counting and drawing are in tallyOverTime.ts, which the browser also runs.
 */
import { laneOf } from "../../scripts/lib/expected-seats.mjs";
import { LIVE_EVENT_DATE } from "../../scripts/lib/byelection-tally.mjs";
import { MIN_CONTESTS, MIN_SHARE_CONTESTS, loadTallyData, loadTallyViews, tallyPartyName, type TallyData, type TallyView } from "./byElectionTally";
import { MIN_COVERAGE, OWN_ROW_SEATS, chancesById } from "./expectedSeats";
import { partyProse } from "./pageSummaries";
import { partyColour } from "./predictions";
import { shortPartyLabel } from "./siteData";
import { OTHER, encodeChances, leagueContests, leagueOf, tableName, type Chances, type Lane, type LeagueSeries } from "./tallyLeague";
import { partyPagePath } from "./tallyParties";
import { MARK_GAP, countDays, dayNumber, encodeDays, stagger, type SeriesParty, type SeriesStart, type TallySeries } from "./tallyOverTime";

/**
 * Null where no open-ended count is complete. The series begins at the earliest
 * one that is, so every contest in it has a winner on record. A party page
 * gives `since` to begin where the record itself does.
 */
export function tallySeries(data: TallyData = loadTallyData(), views: TallyView[] = loadTallyViews(), since?: string): TallySeries | null {
  const open = views.filter((v) => !v.period.end_date).map((v) => v.period.start_date).sort();
  if (!open.length) return null;
  const first = since ?? open[0];
  const contests = data.contests.filter((c) => c.date > first && c.date <= data.asAt);
  const unknown = contests.find((c) => c.winners.length !== c.seats);
  if (unknown) throw new Error(`${unknown.ballot_paper_id} has no winner and is inside a count marked complete`);

  const keys = [...new Set(contests.flatMap((c) => [...c.parties_standing, ...c.winners, ...(c.defending?.seats ?? [])].map((p) => p.party)))].sort();
  const parties = keys.map((key): SeriesParty => ({
    key, name: tallyPartyName(key), short: key === "Independent" ? "Independents" : key === "Other" ? "Others" : shortPartyLabel(key), prose: partyProse(key),
    colour: partyColour(key), ...(key === "Independent" || key === "Other" ? { group: true as const } : {}),
  }));

  const usable = views.filter((v) => v.period.start_date >= first);
  const order = [...new Set(open)];
  const starts = usable.map((v): SeriesStart => ({
    id: v.id, label: v.short, start: v.period.start_date, end: v.period.end_date && v.period.end_date < data.asAt ? v.period.end_date : null, path: v.path,
    mark: v.period.end_date ? null : order.indexOf(v.period.start_date) + 1,
  }));
  const span = dayNumber(data.asAt) - dayNumber(first);
  const xs = order.filter((d) => d > first).map((d) => (100 * (dayNumber(d) - dayNumber(first))) / span);
  return {
    first, last: data.asAt, minContests: MIN_CONTESTS, minStood: MIN_SHARE_CONTESTS, parties, starts,
    markRows: Math.max(1, ...stagger(xs, MARK_GAP, 3).map((r) => r + 1)),
    days: encodeDays(contests, keys, first),
  };
}

/**
 * What the league table needs beside a series of the same contests: previous
 * holders' first day, names, pages, and each contest's chances from
 * data/transparency/expected-seats.json.
 */
export function leagueSeries(series: TallySeries, data: TallyData = loadTallyData(), views: TallyView[] = loadTallyViews(), chances = chancesById()): LeagueSeries {
  // The order decodeDays() gives them back in.
  const contests = data.contests.filter((c) => c.date > series.first && c.date <= series.last).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const lanes: Lane[] = [];
  const at = (key: string) => {
    const i = lanes.findIndex((l) => l.key === key);
    return i >= 0 ? i : lanes.push({ key, name: tableName(key), colour: partyColour(key) }) - 1;
  };
  at(OTHER);
  for (const c of contests) for (const party of Object.keys(chances.get(c.ballot_paper_id)?.chances ?? {})) at(party);
  /** Left out where a party's own name gives its lane, as it does for all but a few pooled names. */
  const lanesOf = (list: Array<{ party: string; label: string }>) => {
    const own = list.map((w) => at(laneOf(w)));
    return own.every((lane, i) => lane === Math.max(0, lanes.findIndex((l) => l.key === list[i].party))) ? [] : own;
  };
  const packed = contests.map((c): Chances | null => {
    const known = chances.get(c.ballot_paper_id);
    if (!known || c.winners.length !== c.seats) return null;
    return {
      chances: Object.entries(known.chances).map(([party, q]): [number, number] => [at(party), q]),
      won: lanesOf(c.winners), held: lanesOf(c.defending?.seats ?? []),
    };
  });
  const own = series.parties.map((p) => p.key);
  return {
    holdersFrom: data.holdersFrom, archiveTo: LIVE_EVENT_DATE,
    names: Object.fromEntries(own.filter((k) => tableName(k) !== k).map((k) => [k, tableName(k)])),
    pages: Object.fromEntries(own.flatMap((k) => (partyPagePath(k) ? [[k, partyPagePath(k)!]] : []))),
    asks: Object.fromEntries(views.filter((v) => !v.period.end_date).map((v) => [v.id, v.ask])),
    polls: chances.size ? { minCoverage: MIN_COVERAGE, ownRow: OWN_ROW_SEATS, lanes, contests: encodeChances(packed) } : null,
  };
}

let _series: TallySeries | null | undefined;
/** The series of the tally pages, with the league table's part. */
export function loadTallySeries(): TallySeries | null {
  if (_series !== undefined) return _series;
  const made = tallySeries();
  return (_series = made && { ...made, league: leagueSeries(made) });
}

let _polls: string | null | undefined;
/** The page of the longest running count that can be set against the polls, or null where none can. */
export function pollsPagePath(): string | null {
  if (_polls !== undefined) return _polls;
  const series = loadTallySeries();
  if (!series) return (_polls = null);
  const [days, contests] = [countDays(series), leagueContests(series)];
  const open = loadTallyViews().filter((v) => !v.period.end_date && v.period.start_date >= series.first).sort((a, b) => (a.from < b.from ? -1 : 1));
  return (_polls = open.find((v) => leagueOf(series, days, contests, v.period.start_date, series.last).polls)?.path ?? null);
}
