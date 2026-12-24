/**
 * The series behind the chart over time, made at build time from the record.
 * The counting and drawing are in tallyOverTime.ts, which the browser also runs.
 */
import { MIN_CONTESTS, MIN_SHARE_CONTESTS, loadTallyData, loadTallyViews, tallyPartyName, type TallyData, type TallyView } from "./byElectionTally";
import { partyProse } from "./pageSummaries";
import { partyColour } from "./predictions";
import { shortPartyLabel } from "./siteData";
import { MARK_GAP, dayNumber, encodeDays, stagger, type SeriesParty, type SeriesStart, type TallySeries } from "./tallyOverTime";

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
let _series: TallySeries | null | undefined;
export const loadTallySeries = () => (_series === undefined ? (_series = tallySeries()) : _series);
