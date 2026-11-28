// Pure helpers for the council-results-to-Westminster-seat signal.
// See docs/ge-model-local-strength-method-2026-11.md for the method.
//
// Nothing here reads a file; the generator (scripts/build-ge-local-strength-signal.mjs)
// does the reading, so tests can drive these with fixtures.

import { canonicalParty } from "./wards-2027-lib.mjs";

/** The lanes the signal reports. Everything else is pooled in "Other". */
export const SIGNAL_PARTIES = ["Labour", "Conservative", "Liberal Democrats", "Green Party", "Reform UK", "Plaid Cymru"];
const LANE_SET = new Set(SIGNAL_PARTIES);

/** Map a council candidate's party label to a signal lane. */
export function signalLane(name, ecId) {
  const raw = String(name || "").trim();
  if (/^plaid cymru/i.test(raw) || ecId === "PP77") return "Plaid Cymru";
  const c = canonicalParty(raw, ecId);
  return LANE_SET.has(c) ? c : "Other";
}

/**
 * Full-slate lane shares for one contest: every candidate's votes summed by
 * lane over all votes cast for candidates (the definition in
 * research/ward-model-2026-11/README.md). `stood` lists lanes with a candidate.
 * Returns null when the contest has no votes.
 */
export function contestLaneShares(candidates) {
  const votes = {};
  const stood = new Set();
  let total = 0;
  for (const c of candidates || []) {
    const lane = signalLane(c.party_name ?? c.party, c.party_ec_id);
    stood.add(lane);
    const v = Number(c.votes);
    if (!Number.isFinite(v) || v < 0) continue;
    votes[lane] = (votes[lane] || 0) + v;
    total += v;
  }
  if (!total) return null;
  const shares = {};
  for (const [p, v] of Object.entries(votes)) shares[p] = v / total;
  return { shares, stood: [...stood], total_votes: total };
}

/** Lane shares from an already-computed party share map (the 2027 baselines file). */
export function laneSharesFromPartyShares(partyShares, totalVotes) {
  const shares = {};
  const stood = new Set();
  let sum = 0;
  for (const [party, v] of Object.entries(partyShares || {})) {
    const lane = signalLane(party);
    stood.add(lane);
    shares[lane] = (shares[lane] || 0) + (v || 0);
    sum += v || 0;
  }
  if (!sum) return null;
  for (const p of Object.keys(shares)) shares[p] /= sum;
  return { shares, stood: [...stood], total_votes: totalVotes ?? null };
}

/**
 * Assign each LSOA its most recent contest in the window.
 *
 * contests: [{ id, date, lsoas: string[], shares, stood }]
 * Returns Map<lsoa, { date, contests: [contest, ...] }>, where contests holds
 * every contest on that latest date covering the LSOA (a county division and a
 * district ward polled on the same day are both kept and averaged later).
 */
export function latestContestByLsoa(contests) {
  const out = new Map();
  for (const c of contests) {
    for (const l of c.lsoas) {
      const cur = out.get(l);
      if (!cur || c.date > cur.date) out.set(l, { date: c.date, contests: [c] });
      else if (c.date === cur.date) cur.contests.push(c);
    }
  }
  return out;
}

/** One LSOA's lane shares and stood flags: the plain mean over its latest-date contests. */
export function lsoaShares(entry) {
  const shares = {};
  const stood = {};
  const n = entry.contests.length;
  for (const c of entry.contests) {
    for (const [p, v] of Object.entries(c.shares)) shares[p] = (shares[p] || 0) + v / n;
    for (const p of c.stood) stood[p] = (stood[p] || 0) + 1 / n;
  }
  return { shares, stood };
}

/**
 * Aggregate to seats. Every LSOA counts once (LSOA counts stand in for
 * population, as in ge2024ForLadByLsoa).
 *
 * seatLsoas: Map<seatCode, string[]>  (all of the seat's LSOAs)
 * byLsoa: output of latestContestByLsoa
 * Returns { [seatCode]: { lsoas, covered_lsoas, coverage, by_year, shares, stood, contests } }
 * shares and stood are means over covered LSOAs only.
 */
export function aggregateSeats(seatLsoas, byLsoa) {
  const out = {};
  for (const [seat, lsoas] of seatLsoas) {
    const shares = {};
    const stood = {};
    const byYear = {};
    const contestIds = new Set();
    let covered = 0;
    for (const l of lsoas) {
      const e = byLsoa.get(l);
      if (!e) continue;
      covered += 1;
      const y = e.date.slice(0, 4);
      byYear[y] = (byYear[y] || 0) + 1;
      for (const c of e.contests) contestIds.add(c.id);
      const s = lsoaShares(e);
      for (const [p, v] of Object.entries(s.shares)) shares[p] = (shares[p] || 0) + v;
      for (const [p, v] of Object.entries(s.stood)) stood[p] = (stood[p] || 0) + v;
    }
    if (covered) {
      for (const p of Object.keys(shares)) shares[p] /= covered;
      for (const p of Object.keys(stood)) stood[p] /= covered;
    }
    out[seat] = {
      lsoas: lsoas.length,
      covered_lsoas: covered,
      coverage: lsoas.length ? covered / lsoas.length : 0,
      by_year: byYear,
      shares,
      stood,
      contests: contestIds.size,
    };
  }
  return out;
}

/**
 * Council-wide check: aggregate one council's contests by LSOA (each LSOA its
 * contest's shares, LSOAs equal weight) and by votes (sum of candidate votes),
 * so the two can be compared.
 */
export function councilTotals(contests) {
  const votes = {};
  let total = 0;
  for (const c of contests) {
    if (!c.total_votes) continue;
    for (const [p, v] of Object.entries(c.shares)) votes[p] = (votes[p] || 0) + v * c.total_votes;
    total += c.total_votes;
  }
  const byVotes = {};
  for (const [p, v] of Object.entries(votes)) byVotes[p] = v / total;
  const lsoaAcc = {};
  let n = 0;
  for (const c of contests) {
    for (const _ of c.lsoas) {
      n += 1;
      for (const [p, v] of Object.entries(c.shares)) lsoaAcc[p] = (lsoaAcc[p] || 0) + v;
    }
  }
  const byLsoa = {};
  for (const [p, v] of Object.entries(lsoaAcc)) byLsoa[p] = v / n;
  return { by_votes: byVotes, by_lsoa: byLsoa, total_votes: total, lsoas: n };
}
