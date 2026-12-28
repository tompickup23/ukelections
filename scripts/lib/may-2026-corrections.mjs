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

/** Mutates `merged` (ballot id to row); returns the number of rows corrected. */
export function applyCorrections(merged, file) {
  const entries = Object.entries(file.corrections);
  for (const [id, correction] of entries) {
    if (!merged[id]) throw new Error(`Correction for ${id}, which is not in the results`);
    merged[id] = applyCorrection(merged[id], correction, file.corrected_on);
  }
  return entries.length;
}
