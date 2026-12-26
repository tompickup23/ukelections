/**
 * Expected seats beside seats won. The chances come from
 * data/transparency/expected-seats.json (method: scripts/lib/expected-seats.mjs)
 * and the results from the tally, so the two are joined here and nowhere else.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { laneOf, spread, usualRange } from "../../scripts/lib/expected-seats.mjs";
import { MIN_CONTESTS, loadTallyViews, tallyPartyName, type TallyContest, type TallyView } from "./byElectionTally";
import { prettyElectionDate } from "./byElections";
import { partyProse } from "./pageSummaries";

/** The chart is drawn only where this part of a period's contests has a chance. */
export const MIN_COVERAGE = 0.75;
/** A party with fewer seats than this, won and expected, joins the last row. */
export const OWN_ROW_SEATS = 1.5;

export interface ExpectedRow {
  party: string; name: string; won: number; expected: number; difference: number;
  low: number; high: number; verdict: "usual" | "low" | "high";
}
export interface ExpectedSeats {
  from: string; to: string; contests: number; seats: number; leftOut: number;
  rows: ExpectedRow[]; sentence: string; favourites: { given: number; won: number; chances: number };
}
interface Doc {
  calibration: Array<{ from: number; to: number; chances: number; given: number; won: number }>;
  contests: Array<{ ballot_paper_id: string; date: string; previous: string; chances: Record<string, number> }>;
}

let _doc: Doc | null | undefined;
function loadDoc(): Doc | null {
  if (_doc !== undefined) return _doc;
  const file = path.join(process.cwd(), "data/transparency/expected-seats.json");
  _doc = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  return _doc!;
}
let _byId: Map<string, Doc["contests"][number]> | null = null;
const byId = () => (_byId ??= new Map((loadDoc()?.contests ?? []).map((c) => [c.ballot_paper_id, c])));

const OTHERS = "Other";
const listAnd = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]);

/** Expected and actual seats for any contests, or null where too few have a chance. */
export function expectedSeats(list: TallyContest[], doc: Doc | null = loadDoc()): ExpectedSeats | null {
  if (!doc) return null;
  const known = doc === _doc ? byId() : new Map(doc.contests.map((c) => [c.ballot_paper_id, c]));
  const used = list.filter((c) => known.has(c.ballot_paper_id) && c.winners.length === c.seats);
  if (used.length < MIN_CONTESTS || used.length < MIN_COVERAGE * list.length) return null;

  const total = new Map<string, { won: number; expected: number }>();
  const add = (party: string, won: number, expected: number) => {
    const t = total.get(party) ?? { won: 0, expected: 0 };
    total.set(party, { won: t.won + won, expected: t.expected + expected });
  };
  for (const c of used) {
    for (const [party, q] of Object.entries(known.get(c.ballot_paper_id)!.chances)) add(party, 0, q * c.seats);
    for (const w of c.winners) add(laneOf(w), 1, 0);
  }
  const own = new Set([...total].filter(([p, t]) => p !== OTHERS && Math.max(t.won, t.expected) >= OWN_ROW_SEATS).map(([p]) => p));
  const rowOf = (party: string) => (own.has(party) ? party : OTHERS);
  const rows: ExpectedRow[] = [...own, OTHERS].map((party) => {
    const parts = [...total].filter(([p]) => rowOf(p) === party);
    const won = parts.reduce((n, [, t]) => n + t.won, 0);
    const expected = parts.reduce((n, [, t]) => n + t.expected, 0);
    const [low, high] = usualRange(spread(used.map((c) => ({
      seats: c.seats,
      chance: Math.min(1, Object.entries(known.get(c.ballot_paper_id)!.chances).filter(([p]) => rowOf(p) === party).reduce((n, [, q]) => n + q, 0)),
    }))));
    // One decimal, taken once, so the printed difference is the printed figures' difference.
    const shown = Math.round(expected * 10) / 10;
    return {
      party, name: party === OTHERS ? "All others" : tallyPartyName(party), won, expected: shown, difference: Math.round((won - shown) * 10) / 10, low, high,
      verdict: won < low ? "low" as const : won > high ? "high" as const : "usual" as const,
    };
  }).filter((r) => r.won || r.expected);
  const last = (r: ExpectedRow) => (r.party === OTHERS ? 1 : 0);
  rows.sort((a, b) => last(a) - last(b) || b.won - a.won || a.party.localeCompare(b.party));

  const said = (r: ExpectedRow) => `${r.party === OTHERS ? "all others together" : partyProse(r.party)} (${r.won} won, ${r.expected.toFixed(1)} expected)`;
  const [high, low] = [rows.filter((r) => r.verdict === "high"), rows.filter((r) => r.verdict === "low")];
  const sentence = high.length + low.length === 0
    ? "Every party has won about as many seats as the polls pointed to. The gaps are small enough to be luck."
    : `${[
      high.length ? `Won more seats than the polls pointed to: ${listAnd(high.map(said))}.` : "",
      low.length ? `Won fewer seats than the polls pointed to: ${listAnd(low.map(said))}.` : "",
    ].filter(Boolean).join(" ")} The other gaps are small enough to be luck.`;
  const band = doc.calibration.find((b) => b.from === 0.6)!;
  const dates = used.map((c) => c.date).sort();
  return {
    from: dates[0], to: dates.at(-1)!, contests: used.length, seats: used.reduce((n, c) => n + c.seats, 0), leftOut: list.length - used.length,
    rows, sentence, favourites: { given: band.given, won: band.won, chances: band.chances },
  };
}

/**
 * The chart for a tally page. The main page counts from July 2024, when too few
 * wards have a usable previous result, so it shows the longest running count
 * that is covered well enough and names its start.
 */
export function expectedFor(view: TallyView): (ExpectedSeats & { since: string }) | null {
  const pick = view.main
    ? loadTallyViews().filter((v) => !v.period.end_date).sort((a, b) => a.from.localeCompare(b.from)).find((v) => expectedSeats(v.list))
    : view;
  const found = pick && expectedSeats(pick.list);
  return found ? { ...found, since: prettyElectionDate(pick!.period.start_date) } : null;
}

export interface ContestChance { party: string; chance: number; won: number }
/** Chances for one by-election and who won, or null where there is none or no result yet. */
export function contestChances(id: string, winners: Array<{ party: string; label?: string }>): { rows: ContestChance[]; previous: string } | null {
  const c = byId().get(id);
  if (!c || !winners.length) return null;
  const lanes = winners.map((w) => laneOf({ party: w.party, label: w.label ?? w.party }));
  return { previous: c.previous, rows: Object.entries(c.chances).map(([party, chance]) => ({ party, chance, won: lanes.filter((l) => l === party).length })) };
}
