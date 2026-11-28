/**
 * geTargeting.js: move a challenger's forecast share in a seat by how far its
 * council results there ran above or below its last general election share,
 * on the logit scale.
 *
 * Research step for the Westminster back-tests, opt-in through
 * predictConstituencyGE(..., { targeting }). Nothing calls it by default and
 * the live forecast does not use it. Specification:
 * docs/ge-model-round-two-spec-2026-11.md, section 3.
 *
 * Why the logit scale: the additive version (src/lib/geLocalStrength.js,
 * PR 231) failed because the council-minus-general gap scales with a party's
 * level, so it cut the Conservatives hardest in their safest seats. A ratio
 * does not.
 *
 * For a party p in a seat, where p did not win the seat at the last election
 * and stood there at it:
 *   c_p     = coverage x stood_p           share of the seat where p's council vote was measured
 *   L_p     = council share where p stood  (signal shares_p / stood_p)
 *   B_p     = p's share at the last general election in the seat
 *   g_p     = logit(clamp(L_p)) - logit(clamp(B_p))
 *   gbar_p  = sum(c_p g_p) / sum(c_p) over every eligible seat of the election
 *   f_p    <- expit(logit(f_p) + beta * c_p * (g_p - gbar_p))
 * clamp keeps a share inside [0.005, 0.995] before the logit. The centre
 * gbar_p is computed from the signal and the base results only, never from
 * outcomes, and keeps the step from moving a party's national level, which
 * the polls set. Other parties are not touched here; the model's final
 * normalisation absorbs the change.
 */

export const TARGETING_PARTIES_CONCENTRATED = ["Liberal Democrats", "Green Party"];
export const TARGETING_PARTIES_ALL = ["Labour", "Conservative", "Liberal Democrats", "Green Party", "Reform UK", "Plaid Cymru"];
export const TARGETING_CLAMP = 0.005;
/** The fixed grid a coefficient is fitted on: -0.50 to 1.50 in steps of 0.05. */
export const TARGETING_BETA_GRID = Array.from({ length: 41 }, (_, i) => Math.round((-0.5 + i * 0.05) * 100) / 100);

const clamp = (x) => Math.min(1 - TARGETING_CLAMP, Math.max(TARGETING_CLAMP, x));
export const logit = (x) => Math.log(x / (1 - x));
export const expit = (z) => 1 / (1 + Math.exp(-z));

/** The party with the largest share in a share map (the last election's winner). */
export function baseWinner(baseShares) {
  let best = null;
  for (const [p, v] of Object.entries(baseShares || {})) if (best == null || v > baseShares[best]) best = p;
  return best;
}

/**
 * Per-party coverage and logit gap for one seat.
 * signalSeat: { coverage, shares, stood } (a seat record of a council signal file)
 * baseShares: { party: share } at the last general election in the seat
 * Returns { party: { c, g } } for eligible parties with c > 0.
 */
export function targetingInputs(signalSeat, baseShares, parties = TARGETING_PARTIES_ALL) {
  const out = {};
  if (!signalSeat || !(signalSeat.coverage > 0)) return out;
  const winner = baseWinner(baseShares);
  for (const p of parties) {
    if (p === winner) continue;
    const B = baseShares?.[p] || 0;
    if (!(B > 0)) continue; // did not stand at the last general election here
    const stood = signalSeat.stood?.[p] || 0;
    if (!(stood > 0)) continue;
    const L = (signalSeat.shares?.[p] || 0) / stood;
    out[p] = { c: signalSeat.coverage * Math.min(1, stood), g: logit(clamp(L)) - logit(clamp(B)) };
  }
  return out;
}

/** c-weighted mean of g per party over a list of targetingInputs results. */
export function targetingCentres(inputsList) {
  const num = {};
  const den = {};
  for (const inputs of inputsList) {
    for (const [p, { c, g }] of Object.entries(inputs || {})) {
      num[p] = (num[p] || 0) + c * g;
      den[p] = (den[p] || 0) + c;
    }
  }
  const out = {};
  for (const p of Object.keys(num)) if (den[p] > 0) out[p] = num[p] / den[p];
  return out;
}

/**
 * Apply the step. Pure; never mutates its inputs.
 * opts: { inputs, centres, beta }
 * Returns { shares, applied }, applied null when nothing moved.
 */
export function applyTargeting(shares, { inputs, centres, beta = 0 } = {}) {
  const next = { ...shares };
  const applied = {};
  if (!beta) return { shares: next, applied: null };
  for (const [p, { c, g }] of Object.entries(inputs || {})) {
    if (centres?.[p] == null) continue;
    const f = next[p] || 0;
    if (!(f > 0)) continue;
    const z = beta * c * (g - centres[p]);
    if (!z) continue;
    const after = expit(logit(Math.min(1 - 1e-6, Math.max(1e-6, f))) + z);
    next[p] = after;
    applied[p] = { c, g, centre: centres[p], z, shift: after - f };
  }
  return { shares: next, applied: Object.keys(applied).length ? applied : null };
}
