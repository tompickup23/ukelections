/**
 * geLocalStrength.js: move a seat's forecast shares towards the pattern its
 * council election results show.
 *
 * Research step for the GE back-test, opt-in through
 * predictConstituencyGE(..., { localStrength }). Nothing calls it by default
 * and the live forecast does not use it.
 * Specification: docs/ge-model-local-strength-spec-2026-11.md.
 *
 * For party p in a seat:
 *   c_p    = coverage x stood_p          share of the seat where p's council vote was measured
 *   L_p    = shares_p / stood_p          council share where p stood
 *   D_p    = L_p - B_p                   B = the seat's base general election share
 *   Dbar_p = sum(c_p D_p) / sum(c_p)     over every seat, from signal and baselines only
 *   f_p   <- max(0, f_p + w c_p (D_p - Dbar_p))
 */

export const LOCAL_STRENGTH_WEIGHT = 0.5;
export const LOCAL_STRENGTH_PARTIES_ALL = ["Labour", "Conservative", "Liberal Democrats", "Green Party", "Reform UK", "Plaid Cymru"];
export const LOCAL_STRENGTH_PARTIES_CONCENTRATED = ["Liberal Democrats", "Green Party"];

/**
 * Per-party measured coverage and D for one seat.
 * signalSeat: a record from data/features/ge-local-strength-signal-2024.json `seats`
 * baseShares: { party: share } the seat's base result
 * Returns { party: { c, D } } for parties with c > 0.
 */
export function localStrengthInputs(signalSeat, baseShares, parties = LOCAL_STRENGTH_PARTIES_ALL) {
  const out = {};
  if (!signalSeat || !(signalSeat.coverage > 0)) return out;
  for (const p of parties) {
    const stood = signalSeat.stood?.[p] || 0;
    if (!(stood > 0)) continue;
    const c = signalSeat.coverage * stood;
    const L = (signalSeat.shares?.[p] || 0) / stood;
    out[p] = { c, D: L - (baseShares?.[p] || 0) };
  }
  return out;
}

/** c-weighted mean of D per party over a list of localStrengthInputs results. */
export function localStrengthCentres(inputsList) {
  const num = {};
  const den = {};
  for (const inputs of inputsList) {
    for (const [p, { c, D }] of Object.entries(inputs || {})) {
      num[p] = (num[p] || 0) + c * D;
      den[p] = (den[p] || 0) + c;
    }
  }
  const out = {};
  for (const p of Object.keys(num)) if (den[p] > 0) out[p] = num[p] / den[p];
  return out;
}

/**
 * Apply the step. Pure; never mutates its inputs.
 * opts: { inputs, centres, weight }
 * Returns { shares, applied } where applied lists each party's shift, or null when nothing moved.
 */
export function applyLocalStrength(shares, { inputs, centres, weight = LOCAL_STRENGTH_WEIGHT } = {}) {
  const next = { ...shares };
  const applied = {};
  for (const [p, { c, D }] of Object.entries(inputs || {})) {
    if (centres?.[p] == null) continue;
    const shift = weight * c * (D - centres[p]);
    if (!shift) continue;
    const before = next[p] || 0;
    next[p] = Math.max(0, before + shift);
    applied[p] = { c, D, centre: centres[p], shift: next[p] - before };
  }
  return { shares: next, applied: Object.keys(applied).length ? applied : null };
}
