// seat-holders.mjs
//
// The one place that says which party held a council seat when it fell vacant.
// The contest pages, the scoreboard's "defending party holds" benchmark and the
// scripts that write results all ask settledHolder(), so none of them can give
// a different answer from the by-election tally. Pure functions, no filesystem.
//
// Two tracked files answer, best first:
//   data/contests/local-byelection-holder-records.json   every contest since 5 July 2024
//   data/contests/local-byelection-holders.json          contests the first does not hold yet
// Where both hold a contest they must agree; tests/seat-holders-agree.test.mjs
// fails if they do not, and the first one is used.

import { ballotParty } from "./byelection-tally.mjs";

export const HOLDER_RECORDS_FILE = "data/contests/local-byelection-holder-records.json";
export const HAND_HOLDERS_FILE = "data/contests/local-byelection-holders.json";

const NOT_ESTABLISHED = "We have not established which party held this seat. Local by-elections are usually reported as a gain or a hold, and we will not say which until the previous holder is verified: in a ward that returns several councillors the last ordinary result does not tell you.";
const SOURCES_DIFFER = "Published sources disagree about which party held this seat when it fell vacant, and we have found no council record that settles it. We do not say whether the result was a gain or a hold.";

/** The name a reader sees: a small party keeps its own name, never "Other". */
const shown = (label) => {
  const { party } = ballotParty(label);
  return party === "Other" ? label : party;
};
const sorted = (list) => [...list].sort().join("|");

/**
 * What is settled about one contest, or null where neither file holds it.
 *   { seats: null, sources_differ, why }                    not established
 *   { seats: [party], elected_as: [party|null], tier, sources, note, hand }
 * `hand` is the entry in the second file where it gives the same party. No
 * member is named: the names in the first file are for checking only.
 */
export function settledHolder(id, { records = {}, holders = {} }) {
  const record = records[id];
  const hand = holders[id]?.party ? holders[id] : null;
  if (record && !record.seats) return { seats: null, sources_differ: record.sources_differ === true, why: record.not_established };
  if (record) {
    const seats = record.seats.map((s) => shown(s.party));
    const agrees = hand && sorted(seats) === sorted(seats.map(() => shown(hand.party)));
    return {
      seats,
      elected_as: record.seats.map((s) => (s.elected_as ? shown(s.elected_as) : null)),
      tier: record.provenance,
      sources: record.sources.map(({ label, url, accessed_at }) => ({ label, url, accessed_at })),
      note: null,
      hand: agrees ? hand : null,
    };
  }
  if (!hand) return null;
  return { seats: [shown(hand.party)], elected_as: [hand.elected_as ? shown(hand.elected_as) : null], tier: "hand_verified_two_sources", sources: hand.sources || [], note: hand.note || null, hand };
}

/** `previous_holder` as a contest file carries it. */
export function pageHolder(id, files) {
  const s = settledHolder(id, files);
  if (!s?.seats) return { established: false, note: s?.sources_differ ? SOURCES_DIFFER : NOT_ESTABLISHED };
  if (s.hand) return { ...s.hand, established: true };
  const same = new Set(s.seats).size === 1;
  return {
    party: same ? s.seats[0] : null,
    ...(s.seats.length > 1 ? { seats: s.seats } : {}),
    ...(s.seats.length === 1 && s.elected_as[0] && s.elected_as[0] !== s.seats[0] ? { elected_as: s.elected_as[0] } : {}),
    evidence: s.tier,
    sources: s.sources,
    established: true,
  };
}

/** The winner's ballot label in a contest file: older files hold it only on the candidate. */
export const winnerLabel = (doc) => doc.result?.winner_party_name
  ?? doc.field?.candidates?.find((c) => c.elected)?.party_name ?? null;

/**
 * "Labour hold" or "Reform UK gain from Labour" for a contest for one seat, or
 * null. `winnerParty` is the site's party key and `winnerName` the ballot label,
 * which tells two parties under "Other" apart.
 */
export function seatOutcome(winnerParty, winnerName, holder) {
  if (!winnerParty || !holder?.established || !holder.party || holder.seats) return null;
  // "Independent" also holds local groups with the word in their name. Where the
  // winner stood for one, the label does not say whether it held the seat.
  if (winnerParty === "Independent" && shown(holder.party) === "Independent" && winnerName && !/^independent$/i.test(winnerName.trim())) return null;
  const winner = winnerParty === "Other" ? winnerName : winnerParty;
  return winner === shown(holder.party) ? `${winner} hold` : `${winner} gain from ${shown(holder.party)}`;
}
