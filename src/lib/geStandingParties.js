/**
 * geStandingParties.js: which parties the Westminster seat model may give a
 * share to in each nation.
 *
 * The model fills in any polled party that is absent from a seat's last
 * result at half its national share (predictConstituencyGE, step 2). That is
 * how Labour came to about 17% in Northern Ireland seats in the 2024
 * back-test, where it does not stand, and how the SNP is given a share in
 * English seats.
 *
 * The rule here is read from the data, not from a hand list: a party that
 * stood somewhere in the United Kingdom at the last election, but in none of
 * a nation's seats, is given no share in that nation. A party that stood
 * nowhere at the last election (a new party, such as Restore Britain) and
 * the polling's "Other" residual are outside the rule and keep the model's
 * existing treatment.
 *
 * Off by default: predictConstituencyGE only applies it when the caller
 * passes opts.excludeParties. Specification:
 * docs/ge-model-round-two-spec-2026-11.md, section 1.
 *
 * Pure functions, no file access.
 */

/**
 * Parties with a candidate in each nation at the last election.
 * seats: [{ country, baseline: { party: share } }], one per seat, with the
 * party names already canonicalised the way the caller's model input is.
 * Returns { nation: string[] } (sorted), plus "all" for the union.
 */
export function partiesStoodByNation(seats) {
  const by = {};
  const all = new Set();
  for (const s of seats || []) {
    const nation = String(s.country || "").toLowerCase();
    if (!nation) continue;
    const set = (by[nation] ||= new Set());
    for (const [p, v] of Object.entries(s.baseline || {})) {
      // "Other" is the polling residual, never a party: outside the rule
      // even where a notional result carries an "Other" label.
      if (!(v > 0) || p === "Other") continue;
      set.add(p);
      all.add(p);
    }
  }
  const out = Object.fromEntries(Object.entries(by).map(([k, v]) => [k, [...v].sort()]));
  out.all = [...all].sort();
  return out;
}

/**
 * The parties to exclude in one nation: stood somewhere, but not in this
 * nation. Returns [] for a nation the table does not know.
 */
export function excludedPartiesFor(stoodByNation, country) {
  const nation = String(country || "").toLowerCase();
  const here = stoodByNation?.[nation];
  if (!here) return [];
  const set = new Set(here);
  return (stoodByNation.all || []).filter((p) => !set.has(p));
}

/** Remove the excluded parties from a share map. Pure. */
export function dropExcludedParties(shares, excluded) {
  if (!excluded?.length) return shares;
  const drop = new Set(excluded);
  const out = {};
  for (const [p, v] of Object.entries(shares || {})) if (!drop.has(p)) out[p] = v;
  return out;
}
