/**
 * Each party's chance in each council by-election, from
 * data/transparency/expected-seats.json (method: scripts/lib/expected-seats.mjs).
 * The league table on the tally pages adds them up: see tallyLeague.ts.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { laneOf } from "../../scripts/lib/expected-seats.mjs";

/** Expected seats are drawn only where this part of a period's contests has a chance. */
export const MIN_COVERAGE = 0.75;
/** A party with fewer seats than this, won and expected, joins the last row. */
export const OWN_ROW_SEATS = 1.5;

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
export const chancesById = () => (_byId ??= new Map((loadDoc()?.contests ?? []).map((c) => [c.ballot_paper_id, c])));

/** How parties given a 60% to 80% chance have done, or null where no chance is on file. */
export const favourites = () => loadDoc()?.calibration.find((b) => b.from === 0.6) ?? null;

export interface ContestChance { party: string; chance: number; won: number }
/** Chances for one by-election and who won, or null where there is none or no result yet. */
export function contestChances(id: string, winners: Array<{ party: string; label?: string }>): { rows: ContestChance[]; previous: string } | null {
  const c = chancesById().get(id);
  if (!c || !winners.length) return null;
  const lanes = winners.map((w) => laneOf({ party: w.party, label: w.label ?? w.party }));
  return { previous: c.previous, rows: Object.entries(c.chances).map(([party, chance]) => ({ party, chance, won: lanes.filter((l) => l === party).length })) };
}
