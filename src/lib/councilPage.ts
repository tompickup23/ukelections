// Title, snippet and ward-table rows for the council pages (/seats/<council>/),
// kept out of CouncilDetail.astro so the rules can be tested.

import type { WardResultSummary } from "./may7WardResult";
import { TITLE_LIMIT } from "./seo";
import { controllingPartyName, partySlugToName } from "./siteData";

/**
 * Control after the 7 May 2026 results, or null where the seats still
 * outstanding could change it. Newham once published "Green Party largest
 * party" off 5 of its 66 seats; the control record decides, and leaves both
 * party fields null when they could.
 */
export function controlAfterMay2026(row: any): string | null {
  const control = row?.control;
  if (control?.status === "undetermined") return null;
  if (control?.controlling_party) return `${controllingPartyName(control)} majority`;
  if (control?.plurality_party) return `No overall control. ${partySlugToName(control.plurality_party)} largest party`;
  return "No overall control";
}

/** "Burnley council", but "Watford Borough Council" as it stands, not "Watford Borough Council council". */
export function councilPhrase(councilName: string): string {
  return / council$/i.test(councilName) ? councilName : `${councilName} council`;
}

/**
 * This page answers for results and history. A council voting on 6 May 2027
 * has its own page for that election (src/lib/council2027.ts), so the title
 * here makes no claim on "election 2027". For the rest, "[Council] election
 * results 2026 and next election" stands (quality reset, register T13), the
 * second half only where the date is verified.
 */
export function councilTitle(councilName: string, nextKnown: boolean, { votes2027 = false, byElectionOnly = false } = {}): string {
  if (byElectionOnly) {
    const full = `${councilPhrase(councilName)}: by-election results and history`;
    return full.length <= TITLE_LIMIT ? full : `${councilName}: by-election results`;
  }
  if (votes2027) {
    const full = `${councilPhrase(councilName)} election results 2026 and history`;
    return full.length <= TITLE_LIMIT ? full : `${councilName} election results 2026`;
  }
  return nextKnown
    ? `${councilName} election results 2026 and next election`
    : `${councilName} election results 2026`;
}

/** Under 160 characters: the next-election clause goes first, then the seat count. */
export function councilDescription(input: {
  councilName: string;
  controlHeadline: string;
  seatsUp: number;
  nextLabel: string | null;
  /** "ward", or "division" on a county council (councilAreaNoun). */
  areaNoun?: string;
}): string {
  const base = `${input.councilName}, 7 May 2026: ${input.controlHeadline}.`;
  const seats = ` ${input.seatsUp} seats contested, with each ${input.areaNoun ?? "ward"}'s result.`;
  const next = input.nextLabel ? ` Next: ${input.nextLabel}.` : "";
  for (const candidate of [base + seats + next, base + seats, base]) {
    if (candidate.length < 160) return candidate;
  }
  return base.slice(0, 159);
}

export interface WardTableRow {
  wonBy: string | null;
  /** Votes of the last candidate elected (the only candidate in a one-seat ward). */
  votes: number | null;
  /** That candidate's share; null where the field is incomplete and shares are withheld. */
  share: number | null;
  turnoutPct: number | null;
}

/**
 * The figures one row of the council page's ward table shows, from the same
 * summary the ward page renders. In a multi-member ward the last candidate
 * elected is the one whose votes decided the final seat.
 */
export function wardTableRow(result: WardResultSummary | null, seatsWon: (r: WardResultSummary) => string): WardTableRow {
  if (!result || result.elected.length === 0) return { wonBy: null, votes: null, share: null, turnoutPct: result?.turnoutPct ?? null };
  const last = [...result.elected].sort((a, b) => a.votes - b.votes)[0];
  return {
    wonBy: seatsWon(result),
    votes: last.votes,
    share: result.incomplete ? null : last.share,
    turnoutPct: result.turnoutPct,
  };
}
