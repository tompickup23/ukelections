// byelection-tally.mjs
//
// Counts council by-election seats won by party since a chosen date. Pure
// functions only: no network, no filesystem, no clock.
//
// The counting rule
//   * A win is one seat filled at a poll. Three seats on one ballot are three
//     wins in one contest.
//   * "Since" a date means from the day after it. A fixed period runs to the
//     end of its last day.
//   * Principal councils in Great Britain, without the City of London. Parish,
//     mayoral, Westminster and devolved contests never enter.
//   * Under the single transferable vote the elected candidate's party wins the
//     seat. No share, majority or swing is given.
//   * A tie never names a leader.
//   * The party defending a seat is the one the member sat for when it fell
//     vacant, and only where a source names it. The ward's last election is
//     never used to fill a gap: see data/contests/local-byelection-holders.json.
//   * A contest whose winner is not known stays in the record without one and
//     makes every period that holds it incomplete.
//
// Party names come from canonParty() and are the keys shortPartyLabel() and
// partyColour() already take. There is no second party mapping here.

import { canonParty } from "./local-byelection-model.mjs";

/** The record starts the day after this. */
export const RECORD_EVENT_DATE = "2015-12-31";
/**
 * Contests after this day come from our own results files and are rebuilt every
 * night. Those up to it are over: scripts/build-tally-2016-2024.mjs wrote them
 * once, from dated downloads checked against each other.
 */
export const LIVE_EVENT_DATE = "2024-07-04";

export const NORTHERN_IRELAND_COUNCILS = new Set([
  "antrim-and-newtownabbey", "ards-and-north-down", "armagh-city-banbridge-and-craigavon", "belfast",
  "causeway-coast-and-glens", "derry-city-and-strabane", "fermanagh-and-omagh", "lisburn-and-castlereagh",
  "mid-and-east-antrim", "mid-ulster", "newry-mourne-and-down",
]);
export const CITY_OF_LONDON = new Set(["city-of-london", "city-of-london-alder"]);

const NATIONS = { ENG: "England", SCT: "Scotland", WLS: "Wales" };
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

export function dayAfter(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Parts of a council by-election ballot id, or null for any other contest. */
export function parseBallotId(id) {
  const m = /^local\.([^.]+)\.([^.]+)\.by\.(\d{4}-\d{2}-\d{2})$/.exec(id || "");
  return m ? { council_slug: m[1], ward_slug: m[2], date: m[3] } : null;
}

/** Why a ballot is outside the count, or null when it is inside. */
export function scopeExclusion(id, territory = null) {
  const parts = parseBallotId(id);
  if (!parts) return "Not a principal council by-election.";
  if (CITY_OF_LONDON.has(parts.council_slug)) return "City of London: almost all its polls are fought without parties.";
  if (NORTHERN_IRELAND_COUNCILS.has(parts.council_slug) || territory === "NIR") {
    return "Northern Ireland: council vacancies there are filled by co-option.";
  }
  if (parts.date <= RECORD_EVENT_DATE) return "Polled before 1 January 2016, where the record starts.";
  return null;
}

export function nationOf(territory) {
  const nation = NATIONS[territory];
  if (!nation) throw new Error(`no Great Britain nation for territory ${territory}`);
  return nation;
}

/** Council type from Democracy Club's division type and the nation. */
export function councilTier(divisionType, territory) {
  if (divisionType === "CED") return "county_council";
  if (divisionType === "DIW") return "district_council";
  if (divisionType === "LBW") return "london_borough";
  if (divisionType === "MTW") return "metropolitan_borough";
  if (divisionType === "UTW" || divisionType === "UTE") {
    return { ENG: "unitary_authority", WLS: "welsh_principal_area", SCT: "scottish_council_area" }[territory];
  }
  throw new Error(`no council type for division type ${divisionType}`);
}

/**
 * The row a ballot label counts in. canonParty() decides, with one addition: the
 * Brexit Party changed its name to Reform UK on 4 January 2021 and is the same
 * registered party (PP7931), so it shares that row under the name it stood on.
 * The rule and the list are in data/tally/README.md.
 */
export function ballotParty(name) {
  const label = String(name || "").trim();
  return { party: label === "The Brexit Party" ? "Reform UK" : canonParty(name), label };
}
const partyAndLabel = (c) => ballotParty(c.party_name);

/**
 * An address fit to publish. Some archive sources are typed notes, paths on a
 * volunteer's own computer or Democracy Club sign-in links that carry a login
 * token. Those are replaced by the public ballot page.
 */
export function publicSource(source, id) {
  const first = String(source || "").trim().split(/\s+/)[0];
  const usable = /^https?:\/\/[^/]+/.test(first) && !/login_token|\/accounts\//i.test(first);
  return usable ? first : `https://candidates.democracyclub.org.uk/elections/${id}/`;
}

/** One entry for each elected candidate, by party and by ballot label. Unnamed. */
export function winnersFromCandidates(candidates) {
  return (candidates || [])
    .filter((c) => c.elected === true)
    .map(partyAndLabel)
    .sort((a, b) => byText(a.party, b.party) || byText(a.label, b.label));
}

/**
 * Every party label on the ballot paper, once each, with the votes cast for its
 * candidates. `votes` is null where a count is not held for every candidate,
 * and under the single transferable vote, where only first preferences exist.
 */
export function partiesStanding(candidates, votingSystem = null) {
  const list = candidates || [];
  const counted = votingSystem !== "STV" && list.length > 0 && list.every((c) => Number.isFinite(c.votes));
  const seen = new Map();
  for (const c of list) {
    const row = partyAndLabel(c);
    seen.set(row.label, { ...row, votes: counted ? (seen.get(row.label)?.votes ?? 0) + c.votes : null });
  }
  return [...seen.values()].sort((a, b) => byText(a.party, b.party) || byText(a.label, b.label));
}

/**
 * The winner's share of the votes and the margin over second place, in points.
 * Only a contest for one seat, not under the single transferable vote, with a
 * count for every candidate and at least two candidates has them. `reason` says
 * why a contest has none.
 */
export function voteFigures(candidates, { seats, votingSystem }) {
  const none = (reason) => ({ votes: null, winning_share: null, margin: null, reason });
  if (votingSystem === "STV") return none("Single transferable vote: the winner is reached by transfers, so no share is given.");
  const list = candidates || [];
  const total = list.reduce((n, c) => n + (Number.isFinite(c.votes) ? c.votes : 0), 0);
  if (!list.length || !list.every((c) => Number.isFinite(c.votes)) || total <= 0) return none("No count for every candidate is held.");
  if (seats > 1) return { votes: total, winning_share: null, margin: null, reason: "Several seats: each voter has more than one vote, so shares do not compare." };
  if (list.length < 2) return { votes: total, winning_share: null, margin: null, reason: "One candidate only, so there was no contest of shares." };
  const winner = list.find((c) => c.elected === true);
  if (!winner) return { votes: total, winning_share: null, margin: null, reason: "No winner is on record." };
  const second = Math.max(...list.filter((c) => c !== winner).map((c) => c.votes));
  const points = (votes) => Math.round((1e6 * votes) / total) / 1e4;
  return { votes: total, winning_share: points(winner.votes), margin: points(winner.votes - second), reason: null };
}

/**
 * One row of data/tally/council-byelections.json.
 * `register` supplies names, council type, nation, voting system and seats.
 */
export function tallyRow({ id, register, candidates, source, tier, basis }) {
  const excluded = scopeExclusion(id, register?.territory);
  if (excluded) throw new Error(`${id} cannot enter the tally: ${excluded}`);
  if (!register) throw new Error(`${id} has no names, council type or seats on record`);
  const parts = parseBallotId(id);
  const seats = register.seats_contested;
  if (!Number.isInteger(seats) || seats < 1) throw new Error(`${id} has no number of seats`);
  const winners = winnersFromCandidates(candidates);
  if (winners.length && winners.length !== seats) {
    throw new Error(`${id} has ${winners.length} elected for ${seats} seats`);
  }
  const figures = voteFigures(candidates, { seats, votingSystem: register.voting_system });
  return {
    ballot_paper_id: id,
    date: parts.date,
    council_slug: parts.council_slug,
    council: register.council_name,
    ward_slug: parts.ward_slug,
    ward: register.ward_name,
    ward_gss: register.ward_gss ?? null,
    tier: councilTier(register.division_type, register.territory),
    nation: nationOf(register.territory),
    voting_system: register.voting_system,
    seats,
    winners,
    votes: figures.votes,
    winning_share: figures.winning_share,
    margin: figures.margin,
    parties_standing: partiesStanding(candidates, register.voting_system),
    provenance: winners.length ? tier : "pending",
    basis,
    source: publicSource(source, id),
    left_out: {
      seats: winners.length ? null : "No winner has been read from a source we can publish, so no seat is counted.",
      shares: figures.reason,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Who was defending the seat                                          */
/* ------------------------------------------------------------------ */

const FILLER = new Set(["and", "the", "of", "with"]);
/** A ward name as a key: no accents, punctuation, seat count or small words. */
const wardKey = (name) => String(name)
  .replace(/\(\d+ seats?\)/i, "").normalize("NFKD").replace(/[\u0300-\u036f'’.]/g, "").toLowerCase()
  .split(/[^a-z0-9]+/).filter((w) => w && !FILLER.has(w)).join(" ");
/** The scorecard's ward names that Democracy Club spells another way. */
const WARD_ALIASES = {
  "2026-06-25 george street harbour": "george st harbour",
  "2026-07-02 yscir honddu isaf llandew": "yscir honddu isaf llanddew",
  "2026-07-16 old catton sprowston west": "old catton",
};
/** "Reform UK x3" is three seats; a plain name is one. */
const parsePrevious = (text) => {
  const m = /^(.*?)\s*x\s*(\d+)$/i.exec(String(text).trim());
  return m ? Array(Number(m[2])).fill(m[1].trim()) : [String(text).trim()];
};
const webAddresses = (sources) => [...new Set((sources || []).map((s) => s?.url).filter((u) => /^https?:\/\//.test(u || "")))];

/** Parties in a list that are the same for counting: a named small group is only itself. */
export const partyKey = (p) => (p.party === "Other" ? `Other: ${p.label}` : p.party);

/**
 * The party defending each seat, from the three records that name it, best first:
 *   1. data/contests/local-byelection-holder-records.json, one party for each
 *      seat, from the council's own member list or two published sources
 *   2. data/contests/local-byelection-holders.json, two sources for each member
 *   3. data/results/local-byelections.json, the weekly scorecard's "previous"
 * Single-source entries (data/seats/hand-recorded.json) and holders worked out
 * from the ward's last result (data/seats/seats-defended.json, tier "derived")
 * are not used: data/seats/README.md keeps both off pages that call a gain.
 *
 * The scorecard carries names and no ballot ids, so a row is matched by polling
 * day and ward, and only where that names one contest. Returns `byBallot`;
 * `unmatched`, the scorecard rows that match no contest; and `conflicts`, the
 * contests where the records differ, which are left out until settled. An entry
 * in the first record settles a difference only by naming it in `disagrees_with`.
 */
export function defendingParties(contests, { scorecard, holders, records = {} }) {
  const index = new Map();
  for (const c of contests) {
    const key = `${c.date} ${wardKey(c.ward)}`;
    index.set(key, [...(index.get(key) || []), c]);
  }
  const byBallot = new Map();
  const unmatched = [];
  const conflicts = [];
  for (const day of scorecard?.dates || []) {
    for (const row of day.contests) {
      if (row.late_ordinary_poll) continue;
      const key = wardKey(row.ward);
      const found = index.get(`${day.date} ${WARD_ALIASES[`${day.date} ${key}`] ?? key}`) || [];
      if (found.length !== 1) { unmatched.push(`${day.date} ${row.ward}, ${row.council}`); continue; }
      const [c] = found;
      const names = row.previous ? parsePrevious(row.previous) : [];
      // One name for a contest of several seats does not say who held the others.
      if (names.length !== c.seats) continue;
      // The scorecard and the ballot paper can spell a local group two ways.
      const held = c.seats === 1 && row.previous === row.winner && c.winners.length === 1;
      byBallot.set(c.ballot_paper_id, {
        seats: held ? [{ ...c.winners[0] }] : names.map((party_name) => partyAndLabel({ party_name })),
        provenance: "published_roundup",
        sources: webAddresses(day.sources).slice(0, 2),
      });
    }
  }
  for (const c of contests) {
    const hand = holders?.[c.ballot_paper_id];
    if (!hand?.party) continue;
    const seats = Array.from({ length: c.seats }, () => partyAndLabel({ party_name: hand.party }));
    const roundup = byBallot.get(c.ballot_paper_id);
    if (roundup && roundup.seats.map((p) => p.party).sort().join() !== seats.map((p) => p.party).sort().join()) {
      conflicts.push(c.ballot_paper_id);
      byBallot.delete(c.ballot_paper_id);
      continue;
    }
    byBallot.set(c.ballot_paper_id, { seats: roundup?.seats ?? seats, provenance: "hand_verified_two_sources", sources: webAddresses(hand.sources).slice(0, 2) });
  }
  const partiesOf = (seats) => seats.map((p) => p.party).sort().join();
  for (const c of contests) {
    const record = records[c.ballot_paper_id];
    // Named sources that differ outrank an older single reading: nothing is shown.
    if (record?.sources_differ) byBallot.delete(c.ballot_paper_id);
    if (record?.seats?.length !== c.seats) continue;
    const seats = record.seats.map((s) => partyAndLabel({ party_name: s.party }));
    const other = byBallot.get(c.ballot_paper_id);
    const clash = conflicts.indexOf(c.ballot_paper_id);
    if ((other && partiesOf(other.seats) !== partiesOf(seats)) || clash >= 0) {
      if (!record.disagrees_with?.length) {
        if (clash < 0) conflicts.push(c.ballot_paper_id);
        byBallot.delete(c.ballot_paper_id);
        continue;
      }
      if (clash >= 0) conflicts.splice(clash, 1);
    }
    byBallot.set(c.ballot_paper_id, { seats, provenance: record.provenance, sources: webAddresses(record.sources) });
  }
  return { byBallot, unmatched, conflicts };
}

/**
 * Seats held, gained and lost by party, over the contests whose defending party
 * is on record. A seat a party both defended and won in a contest is held; what
 * is left on each side changed hands. Net change is seats won less seats
 * defended. `flows` says who took seats from whom, most seats first.
 */
export function seatChanges(contests) {
  const known = contests.filter((c) => c.defending && c.winners.length === c.seats);
  const parties = new Map();
  const row = (party) => {
    if (!parties.has(party)) parties.set(party, { party, defended: 0, won: 0, held: 0, gained: 0, lost: 0, net: 0 });
    return parties.get(party);
  };
  const flows = new Map();
  let unpaired = 0;
  for (const c of known) {
    const lost = [...c.defending.seats];
    const gained = [];
    for (const p of c.defending.seats) row(p.party).defended += 1;
    for (const w of c.winners) {
      row(w.party).won += 1;
      const at = lost.findIndex((p) => partyKey(p) === partyKey(w));
      if (at < 0) { gained.push(w); continue; }
      lost.splice(at, 1);
      row(w.party).held += 1;
    }
    for (const p of lost) row(p.party).lost += 1;
    for (const w of gained) row(w.party).gained += 1;
    // With two parties losing and two gaining in one contest, no source says who took which seat.
    if (new Set(lost.map(partyKey)).size > 1 && new Set(gained.map(partyKey)).size > 1) { unpaired += lost.length; continue; }
    lost.forEach((from, i) => {
      const key = `${from.party}>${gained[i].party}`;
      flows.set(key, { from: from.party, to: gained[i].party, seats: (flows.get(key)?.seats ?? 0) + 1 });
    });
  }
  for (const r of parties.values()) r.net = r.won - r.defended;
  const rows = [...parties.values()].sort((a, b) => byText(a.party, b.party));
  return {
    contests: known.length,
    seats: known.reduce((n, c) => n + c.seats, 0),
    held: rows.reduce((n, r) => n + r.held, 0),
    changed: rows.reduce((n, r) => n + r.gained, 0),
    unpaired,
    parties: rows,
    flows: [...flows.values()].sort((a, b) => b.seats - a.seats || byText(a.from, b.from) || byText(a.to, b.to)),
  };
}

/** Polled inside the period: after its start date, to its end or the record's date. */
export function inPeriod(date, period, asAt) {
  const end = period.end_date && period.end_date < asAt ? period.end_date : asAt;
  return date >= period.counts_from && date <= end;
}

export function contestsInPeriod(contests, period, asAt) {
  return contests.filter((c) => inPeriod(c.date, period, asAt));
}

/**
 * Who is ahead. `leader` is null when parties are level or nobody has a seat;
 * `level` then names every party sharing the top number, in alphabetical order.
 */
export function leaderOf(parties) {
  const top = Math.max(0, ...parties.map((p) => p.seats));
  if (top === 0) return { leader: null, tied: false, level: [], top_seats: 0 };
  const level = parties.filter((p) => p.seats === top).map((p) => p.party).sort(byText);
  return level.length === 1
    ? { leader: level[0], tied: false, level: [], top_seats: top }
    : { leader: null, tied: true, level, top_seats: top };
}

/**
 * The count for one period. Every party that stood has a row, most seats
 * first and then alphabetical; parties level on seats share a rank.
 */
export function tallyPeriod(contests, period, asAt) {
  const inside = contestsInPeriod(contests, period, asAt);
  const parties = new Map();
  const get = (party) => {
    if (!parties.has(party)) parties.set(party, { party, seats: 0, contests_won: 0, contests_stood: 0, labels: new Map() });
    return parties.get(party);
  };
  const label = (row, name) => {
    if (!row.labels.has(name)) row.labels.set(name, { label: name, seats: 0, contests_stood: 0 });
    return row.labels.get(name);
  };
  for (const c of inside) {
    for (const party of new Set(c.parties_standing.map((p) => p.party))) get(party).contests_stood += 1;
    for (const p of c.parties_standing) label(get(p.party), p.label).contests_stood += 1;
    for (const party of new Set(c.winners.map((w) => w.party))) get(party).contests_won += 1;
    for (const w of c.winners) {
      get(w.party).seats += 1;
      label(get(w.party), w.label).seats += 1;
    }
  }
  const rows = [...parties.values()]
    .sort((a, b) => b.seats - a.seats || byText(a.party, b.party))
    .map((r) => ({ ...r, labels: [...r.labels.values()].sort((a, b) => b.seats - a.seats || byText(a.label, b.label)) }));
  for (const r of rows) {
    r.rank = 1 + rows.filter((o) => o.seats > r.seats).length;
    r.tied = r.seats > 0 && rows.some((o) => o !== r && o.seats === r.seats);
  }
  return {
    period_id: period.id,
    counts_from: period.counts_from,
    counts_to: period.end_date && period.end_date < asAt ? period.end_date : asAt,
    contests: inside.length,
    seats: inside.reduce((n, c) => n + c.seats, 0),
    seats_with_a_winner: inside.reduce((n, c) => n + c.winners.length, 0),
    contests_without_a_winner: inside.filter((c) => !c.winners.length).map((c) => c.ballot_paper_id),
    parties: rows,
    ...leaderOf(rows),
  };
}

/**
 * Every reason the record up to 4 July 2024 cannot carry a period that starts
 * there: no dated downloads, no reconciliation, a year still open, or rows that
 * are not the ones reconciled. `earlier` is {snapshots, reconciliation}.
 */
export function earlierProblems(period, contests, earlier) {
  const { snapshots, reconciliation } = earlier ?? {};
  const taken = (snapshots?.files || []).filter((f) => f.url && f.accessed_at && /^[0-9a-f]{64}$/.test(f.sha256 || ""));
  const reasons = ["Democracy Club", "Local Elections Archive Project"]
    .filter((publisher) => !taken.some((f) => f.publisher === publisher))
    .map((publisher) => `No dated download from ${publisher} is on record.`);
  if (!reconciliation) return [...reasons, "The contests to 4 July 2024 have not been reconciled."];
  if (!reconciliation.reconciled_from || period.counts_from < reconciliation.reconciled_from) {
    reasons.push(`The sources are reconciled only from ${reconciliation.reconciled_from ?? "5 July 2024"}.`);
  }
  for (const y of reconciliation.years.filter((x) => x.year >= period.counts_from.slice(0, 4))) {
    if (y.unexplained.length) reasons.push(`${y.year} has ${y.unexplained.length} differences nobody has explained.`);
    const held = contests.filter((c) => c.date.startsWith(y.year) && c.date <= LIVE_EVENT_DATE);
    const seats = held.reduce((n, c) => n + c.seats, 0);
    if (held.length !== y.contests || seats !== y.seats) {
      reasons.push(`${y.year} holds ${held.length} contests and ${seats} seats; ${y.contests} and ${y.seats} were reconciled.`);
    }
  }
  return reasons;
}

/**
 * Whether a period may be shown, and every reason it may not.
 * `knownBallots` is every in-scope ballot after 4 July 2024 any of our inputs
 * holds; `earlier` is the evidence for the contests up to that day.
 */
export function periodCompleteness(period, contests, knownBallots, asAt, earlier = null) {
  const reasons = period.counts_from <= LIVE_EVENT_DATE ? earlierProblems(period, contests, earlier) : [];
  const held = new Set(contests.map((c) => c.ballot_paper_id));
  for (const id of [...knownBallots].sort()) {
    const parts = parseBallotId(id);
    if (parts && parts.date > LIVE_EVENT_DATE && !scopeExclusion(id) && inPeriod(parts.date, period, asAt) && !held.has(id)) {
      reasons.push(`${id} is in our record and not in the tally.`);
    }
  }
  for (const c of contestsInPeriod(contests, period, asAt)) {
    if (c.winners.length !== c.seats) reasons.push(`${c.ballot_paper_id} has no winner on record.`);
  }
  return { complete: reasons.length === 0, reasons };
}
