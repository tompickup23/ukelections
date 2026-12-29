/**
 * Applies data/results/may-2026/council-corrections.json to merged May 2026
 * result rows. A correction with `candidates` replaces the ward's candidate
 * list; one with `patches` changes only the candidates it names. Turnout
 * fields present on the correction (null included) replace the row's own.
 * Everything derived from the counts is worked out again here.
 *
 * It fails rather than guesses: a correction for a ward that is not in the
 * results, or a patch that does not match exactly one candidate, throws.
 */
const ROW_FIELDS = ["winner_count", "electorate", "turnout_votes", "turnout_pct", "spoilt_ballots"];

/** Vote shares, leading party and winners, on the ingest's own conventions. */
export function deriveFromCandidates(candidates, winnerCount) {
  const total = candidates.reduce((sum, c) => sum + (c.votes || 0), 0);
  const shares = {};
  if (total > 0) {
    for (const c of candidates) {
      shares[c.party_canonical] = (shares[c.party_canonical] || 0) + (c.votes || 0) / total;
    }
  }
  let winners = candidates.filter((c) => c.elected);
  if (!winners.length) {
    winners = [...candidates].sort((a, b) => (b.votes || 0) - (a.votes || 0)).slice(0, winnerCount || 1);
  }
  return {
    total_valid_votes: total,
    vote_shares: shares,
    winner_party_canonical: Object.entries(shares).sort((a, b) => b[1] - a[1])[0]?.[0] || null,
    winners: winners.map((c) => ({
      name: c.name,
      party_canonical: c.party_canonical,
      person_id: c.person_id ?? null,
      votes: c.votes,
    })),
  };
}

export function applyCorrection(row, correction, correctedOn) {
  let candidates = correction.candidates || row.candidates;
  for (const patch of correction.patches || []) {
    const matches = candidates.filter((c) => Object.entries(patch.find).every(([k, v]) => c[k] === v));
    if (matches.length !== 1) {
      throw new Error(`${row.ballot_paper_id}: patch ${JSON.stringify(patch.find)} matches ${matches.length} candidates, expected 1`);
    }
    candidates = candidates.map((c) => (c === matches[0] ? { ...c, ...patch.set } : c));
  }
  const next = { ...row };
  for (const key of ROW_FIELDS) if (key in correction) next[key] = correction[key];
  if (correction.candidates || correction.patches) {
    next.candidates = candidates;
    Object.assign(next, deriveFromCandidates(candidates, next.winner_count));
  }
  if (correction.provider) {
    next.source_provider = correction.provider;
    next.source = correction.source;
    next.ingested_at = `${correctedOn}T00:00:00.000Z`;
    for (const key of ["source_article", "ingest_method", "quality_caveat"]) delete next[key];
  }
  next.correction = { corrected_on: correctedOn, what_was_wrong: correction.what_was_wrong };
  return next;
}

/**
 * Adds the wards no other source holds, from data/results/may-2026/missing-results.json.
 * Mutates `merged`; returns the number of rows added. Throws if a ward already
 * has a row, so a source that catches up is compared rather than overwritten.
 */
export function addMissingResults(merged, file) {
  const entries = Object.entries(file.results);
  for (const [id, r] of entries) {
    if (merged[id]) throw new Error(`${id} is in missing-results.json but another source now holds it: compare the two, then remove it from that file`);
    merged[id] = {
      ballot_paper_id: id,
      election_date: "2026-05-07",
      tier: "local",
      council_slug: r.council_slug,
      ward_slug: r.ward_slug,
      is_by_election: false,
      winner_count: r.winner_count,
      electorate: null,
      turnout_votes: null,
      turnout_pct: null,
      spoilt_ballots: null,
      candidates: r.candidates,
      ...deriveFromCandidates(r.candidates, r.winner_count),
      source: r.source,
      ingested_at: `${file.added_on}T00:00:00.000Z`,
      source_provider: r.provider,
      added_on: file.added_on,
    };
  }
  return entries.length;
}

/** Mutates `merged` (ballot id to row); returns the number of rows corrected. */
export function applyCorrections(merged, file) {
  const entries = Object.entries(file.corrections);
  for (const [id, correction] of entries) {
    if (!merged[id]) throw new Error(`Correction for ${id}, which is not in the results`);
    merged[id] = applyCorrection(merged[id], correction, file.corrected_on);
  }
  return entries.length;
}
