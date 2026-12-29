// Turns one raw 7 May 2026 declaration row into the shape the ward page
// renders. Kept out of the .astro file so the awkward parts (which
// candidates were elected, what the majority was, whether the row can be
// trusted at all) are unit-testable.
//
// The merged results file blends three providers and they do NOT agree on
// which fields they populate:
//
//   dc-api                   2,691 ballots. Full candidate rows, person_id
//                            and `elected` set.
//   wikipedia                  138 ballots. person_id always null, and 41
//                            rows carry no `elected` flag at all.
//   council-pdf-declaration     74 ballots. Authoritative, but some rows
//                            parsed party + votes only, leaving every
//                            candidate `name` null.
//
// So the elected set has to be derived defensively, and a handful of rows
// are short of candidates against the nomination papers, which would
// otherwise publish a fabricated vote share (three Birmingham wards render
// a single candidate on 100%). Those are flagged, not shown as shares.

export interface RawCandidate {
  person_id: number | null;
  name: string | null;
  party_name: string | null;
  party_canonical: string | null;
  votes: number | null;
  elected?: boolean;
}

export interface RawWardResult {
  ballot_paper_id: string;
  election_date: string;
  tier: string;
  council_slug: string | null;
  ward_slug: string | null;
  is_by_election: boolean;
  winner_count: number;
  electorate: number | null;
  turnout_votes: number | null;
  turnout_pct: number | null;
  spoilt_ballots: number | null;
  total_valid_votes: number | null;
  candidates: RawCandidate[];
  vote_shares: Record<string, number> | null;
  winner_party_canonical: string | null;
  winners: Array<{ name: string | null; party_canonical: string | null; person_id: number | null; votes: number | null }> | null;
  source: string | null;
  source_article?: string | null;
  source_provider?: string | null;
  quality_caveat?: string | null;
  ingested_at?: string | null;
  /** Set where data/results/may-2026/council-corrections.json changed the row. */
  correction?: { corrected_on: string; what_was_wrong: string } | null;
  /** Date this ward was first added, from data/results/may-2026/missing-results.json. */
  added_on?: string | null;
}

export interface ResultCandidate {
  name: string | null;
  party: string;
  votes: number;
  share: number | null;
  elected: boolean;
}

export interface SeatsByParty {
  party: string;
  seats: number;
}

export interface WardResultSummary {
  ballotPaperId: string;
  seats: number;
  isByElection: boolean;
  candidates: ResultCandidate[];
  elected: ResultCandidate[];
  seatsByParty: SeatsByParty[];
  /** True when more than one party took a seat in a multi-member ward. */
  split: boolean;
  turnoutPct: number | null;
  electorate: number | null;
  totalValidVotes: number | null;
  spoiltBallots: number | null;
  /** Last elected candidate's votes minus the best-placed loser. Null when it cannot be stated honestly. */
  majority: number | null;
  majorityOverParty: string | null;
  /** Fewer candidates recorded than were nominated, so shares are unsafe to publish. */
  incomplete: boolean;
  recordedCandidates: number;
  nominatedCandidates: number | null;
  provider: string | null;
  sourceUrl: string | null;
  sourceArticle: string | null;
  qualityCaveat: string | null;
  /** Dated note of what an earlier version of this row had wrong. */
  correction: { correctedOn: string; whatWasWrong: string } | null;
  /** Set where this page had no result until that date. */
  addedOn: string | null;
  /** When the row was captured into the results file: the edition the figures come from. */
  ingestedAt: string | null;
}

function normaliseName(s: string | null | undefined): string {
  return (s || "").replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Works out which candidates took a seat, in the order of preference:
 *
 *   1. explicit `elected` flags, when any row carries one
 *   2. the `winners` list matched on person_id
 *   3. the `winners` list matched on normalised name (skipping null names,
 *      which would otherwise all collapse to the same empty string and mark
 *      every candidate elected)
 *   4. top N by votes
 *
 * Only accepts a match from steps 2 and 3 when it returns exactly the
 * expected number of winners, otherwise it falls through.
 */
export function deriveElected(row: RawWardResult): RawCandidate[] {
  const candidates = row.candidates || [];
  const seats = row.winner_count || 1;

  const flagged = candidates.filter((c) => c.elected);
  if (flagged.length > 0) return flagged;

  const winners = row.winners || [];

  const winnerIds = new Set(winners.map((w) => w.person_id).filter((id): id is number => id != null));
  if (winnerIds.size > 0) {
    const byId = candidates.filter((c) => c.person_id != null && winnerIds.has(c.person_id));
    if (byId.length === seats) return byId;
  }

  const winnerNames = new Set(winners.map((w) => normaliseName(w.name)).filter((n) => n.length > 0));
  if (winnerNames.size > 0) {
    const byName = candidates.filter((c) => winnerNames.has(normaliseName(c.name)));
    if (byName.length === seats) return byName;
  }

  return [...candidates].sort((a, b) => (b.votes || 0) - (a.votes || 0)).slice(0, seats);
}

/**
 * Majority is the last elected candidate's votes minus the best-placed
 * candidate who missed out. Returns null when the row cannot support the
 * claim: no losing candidate at all, an incomplete candidate list, or an
 * elected set that sits below a non-elected candidate (two Wikipedia rows
 * do this, and a "majority" there would be a negative number presented as
 * a win).
 */
export function deriveMajority(
  elected: RawCandidate[],
  losers: RawCandidate[],
  incomplete: boolean
): { majority: number | null; overParty: string | null } {
  if (incomplete || elected.length === 0 || losers.length === 0) {
    return { majority: null, overParty: null };
  }
  const lastElected = Math.min(...elected.map((c) => c.votes || 0));
  const runnerUp = [...losers].sort((a, b) => (b.votes || 0) - (a.votes || 0))[0];
  const majority = lastElected - (runnerUp.votes || 0);
  if (majority < 0) return { majority: null, overParty: null };
  return { majority, overParty: runnerUp.party_canonical || null };
}

/**
 * Normalises one declaration row for rendering.
 *
 * `nominatedCandidates` is the count from the identity/nominations table
 * (`IdentityWard.candidate_count`). Pass it whenever it is known: it is the
 * only way to catch a provider that recorded a partial field, which is what
 * turns a two-candidate scrape of a twelve-candidate ward into a bogus
 * 100% vote share.
 */
export function summariseWardResult(
  row: RawWardResult | null | undefined,
  nominatedCandidates: number | null = null
): WardResultSummary | null {
  if (!row) return null;

  const raw = row.candidates || [];
  const recordedCandidates = raw.length;
  if (recordedCandidates === 0) return null;

  const incomplete = nominatedCandidates != null && recordedCandidates < nominatedCandidates;

  const electedRaw = deriveElected(row);
  const electedSet = new Set(electedRaw);
  const losersRaw = raw.filter((c) => !electedSet.has(c));

  const totalVotes = raw.reduce((sum, c) => sum + (c.votes || 0), 0);

  const toCandidate = (c: RawCandidate): ResultCandidate => ({
    name: c.name,
    party: c.party_canonical || c.party_name || "Unknown",
    votes: c.votes || 0,
    // Suppressed on an incomplete field: the denominator is wrong, so the
    // percentage would be an invented number.
    share: incomplete || totalVotes <= 0 ? null : (c.votes || 0) / totalVotes,
    elected: electedSet.has(c),
  });

  const candidates = [...raw].sort((a, b) => (b.votes || 0) - (a.votes || 0)).map(toCandidate);
  const elected = candidates.filter((c) => c.elected);

  const seatCounts = new Map<string, number>();
  for (const c of elected) seatCounts.set(c.party, (seatCounts.get(c.party) || 0) + 1);
  const seatsByParty = [...seatCounts.entries()]
    .map(([party, seats]) => ({ party, seats }))
    .sort((a, b) => b.seats - a.seats || a.party.localeCompare(b.party));

  const { majority, overParty } = deriveMajority(electedRaw, losersRaw, incomplete);

  return {
    ballotPaperId: row.ballot_paper_id,
    seats: row.winner_count || 1,
    isByElection: !!row.is_by_election,
    candidates,
    elected,
    seatsByParty,
    split: seatsByParty.length > 1,
    turnoutPct: row.turnout_pct ?? null,
    electorate: row.electorate ?? null,
    totalValidVotes: row.total_valid_votes ?? null,
    spoiltBallots: row.spoilt_ballots ?? null,
    majority,
    majorityOverParty: overParty,
    incomplete,
    recordedCandidates,
    nominatedCandidates,
    provider: row.source_provider || null,
    sourceUrl: row.source || null,
    sourceArticle: row.source_article || null,
    qualityCaveat: row.quality_caveat || null,
    correction: row.correction ? { correctedOn: row.correction.corrected_on, whatWasWrong: row.correction.what_was_wrong } : null,
    addedOn: row.added_on || null,
    ingestedAt: row.ingested_at || null,
  };
}

/**
 * Where a ward's 7 May 2026 figures come from, worded once so the ward page
 * and the council page's ward table cannot describe the same row differently.
 * `short` fits a table cell; `long` is the ward page caption.
 */
export function resultSourceLabel(summary: Pick<WardResultSummary, "provider" | "sourceUrl" | "sourceArticle" | "ingestedAt">): {
  short: string;
  long: string;
  href: string | null;
  captured: string | null;
} {
  const labels: Record<string, [string, string]> = {
    "council-pdf-declaration": ["Council declaration", "Source: the returning officer's declaration of result."],
    "democracy-club-archive": ["Democracy Club", "Source: Democracy Club's results database. Every count matches the Wikipedia article on this council's election. We could not open the council's own page to check it there."],
    "council-result": ["Council result", "Source: the council's own published result."],
    wikipedia: ["Wikipedia (provisional)", "Source: a community-maintained Wikipedia mirror, not the council's own declaration. Treat it as provisional."],
    "dc-api": ["Democracy Club", "Source: Democracy Club's results database."],
    "dc-history": ["Democracy Club archive", "Source: Democracy Club's results archive. This declaration has not yet been added to our scored 7 May 2026 results, so the forecast is not graded against it here."],
  };
  const [short, long] = labels[summary.provider || ""] || ["Source not recorded", "Source: not recorded for this row."];
  const href = [summary.sourceUrl, summary.sourceArticle].find((v) => typeof v === "string" && /^https?:\/\/\S+$/.test(v.trim()))?.trim() || null;
  const captured = summary.ingestedAt
    ? new Date(summary.ingestedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/London" })
    : null;
  return { short, long, href, captured };
}

/**
 * One-line summary of who took the seats, plural-aware and safe for the
 * 251 multi-member wards that split between parties. Deliberately avoids
 * "X won the ward" phrasing, which is wrong wherever the seats split.
 */
export function seatsWonLabel(
  summary: WardResultSummary,
  shortLabel: (party: string) => string
): string {
  if (summary.seatsByParty.length === 0) return "No seats recorded";
  if (summary.seats === 1) return shortLabel(summary.seatsByParty[0].party);
  return summary.seatsByParty.map((s) => `${s.seats} ${shortLabel(s.party)}`).join(", ");
}

/**
 * Ballot labels to the party names the May 2026 results file uses. Mirrors
 * canonParty() in scripts/ingest-may-2026-results.mjs, so a declaration read
 * from the history archive labels its parties exactly as the scored results do.
 */
export function canonicalResultParty(p: string | null | undefined): string {
  if (!p) return "Unknown";
  const s = String(p).trim();
  if (/^Labour Party$/i.test(s)) return "Labour";
  if (/^Labour and Co-?operative Party$/i.test(s)) return "Labour";
  if (/^Conservative and Unionist Party$/i.test(s)) return "Conservative";
  if (/^Conservative$/i.test(s)) return "Conservative";
  if (/^Liberal Democrats?$/i.test(s)) return "Liberal Democrats";
  if (/^Reform UK$/i.test(s)) return "Reform UK";
  if (/^Green Party$/i.test(s)) return "Green Party";
  if (/^Plaid Cymru/i.test(s)) return "Plaid Cymru";
  if (/^Scottish National/i.test(s)) return "SNP";
  if (/^Independent/i.test(s)) return "Independent";
  if (/^Local/i.test(s)) return "Local";
  return s;
}

/**
 * A 7 May 2026 declaration that reached the contest-history archive but not
 * the scored May 2026 results file, in the shape summariseWardResult() reads.
 *
 * Without this a ward page could say "No declared result for 7 May 2026" in
 * one section and list that same declaration under "Recent contests" in the
 * next (Edgbaston, Birmingham, SEO audit 2 Nov 2026). The page now renders the
 * declaration it holds, labelled with its source, and does not grade the
 * forecast against it because the post-audit never scored it.
 *
 * Returns null unless the history row is the same ballot and carries votes.
 */
export function historyRowAsWardResult(
  row: any,
  ballotPaperId: string,
  winnerCount: number | null
): RawWardResult | null {
  if (!row || row.ballot_paper_id !== ballotPaperId) return null;
  const candidates: RawCandidate[] = (row.candidates || [])
    .filter((c: any) => typeof c?.votes === "number")
    .map((c: any) => ({
      person_id: c.person_id ?? null,
      name: c.name ?? null,
      party_name: c.party_name ?? null,
      party_canonical: canonicalResultParty(c.party_name),
      votes: c.votes,
      ...(typeof c.elected === "boolean" ? { elected: c.elected } : {}),
    }));
  if (candidates.length === 0) return null;
  return {
    ballot_paper_id: row.ballot_paper_id,
    election_date: row.election_date,
    tier: row.tier,
    council_slug: row.council_slug ?? null,
    ward_slug: row.ward_slug ?? null,
    is_by_election: !!row.is_by_election,
    winner_count: winnerCount || 1,
    electorate: row.electorate ?? null,
    turnout_votes: row.turnout_votes ?? null,
    turnout_pct: row.turnout_pct ?? null,
    spoilt_ballots: row.spoilt_ballots ?? null,
    // Summed candidate votes are not valid votes in a multi-member ward,
    // where each voter casts several, so no total is claimed.
    total_valid_votes: null,
    candidates,
    vote_shares: null,
    winner_party_canonical: null,
    winners: null,
    source: row.source ?? null,
    source_provider: "dc-history",
  };
}
