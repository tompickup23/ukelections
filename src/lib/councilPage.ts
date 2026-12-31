// Title, snippet and ward-table rows for the council pages (/seats/<council>/),
// kept out of CouncilDetail.astro so the rules can be tested.

import type { WardResultSummary } from "./may7WardResult";
import { TITLE_LIMIT } from "./seo";

/** "Burnley council", but "Watford Borough Council" as it stands, not "Watford Borough Council council". */
export function councilPhrase(councilName: string): string {
  return / council$/i.test(councilName) ? councilName : `${councilName} council`;
}

/**
 * "[Council] election results 2026 and next election" (quality reset,
 * register T13). The "next election" half is promised only where the date is
 * verified; an unverified council gets the results half alone, as PR 141 made
 * the snippet do.
 */
export function councilTitle(councilName: string, nextKnown: boolean, forecast2027 = false, byElectionOnly = false): string {
  // A council with a locked May 2027 forecast leads with it: that is the
  // question people search for between now and polling day.
  // The longest form that fits in a search result; a council that held only a
  // by-election in May 2026 is not said to have 2026 results.
  if (nextKnown && forecast2027) {
    const forms = byElectionOnly
      ? [`${councilPhrase(councilName)} election 2027: ward by ward forecast`, `${councilPhrase(councilName)} election 2027 forecast`]
      : [`${councilPhrase(councilName)} election 2027: forecast and 2026 results`, `${councilName} election 2027: forecast and 2026 results`];
    forms.push(`${councilName} election 2027 forecast`);
    return forms.find((form) => form.length <= TITLE_LIMIT) ?? forms[forms.length - 1];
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
  /** True only where the page shows the locked May 2027 forecast. */
  forecast2027?: boolean;
  /** True where the council's only May 2026 contest was a by-election. */
  byElectionOnly?: boolean;
}): string {
  if (input.forecast2027 && input.nextLabel) {
    const area = input.areaNoun ?? "ward";
    const lead = `${input.councilName} votes on ${input.nextLabel}. See our locked forecast of each party's vote share, ${area} by ${area}`;
    for (const candidate of [...(input.byElectionOnly ? [] : [`${lead}, and the 7 May 2026 results.`]), `${lead}.`]) {
      if (candidate.length < 160) return candidate;
    }
  }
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
