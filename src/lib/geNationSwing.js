/**
 * geNationSwing.js: separate national swings for Scotland, Wales and England
 * in the Westminster seat model.
 *
 * The model moves each seat by the change between a "past" national result
 * and "now" national polling (predictConstituencyGE, Strong Transition Model).
 * By default every Great Britain seat gets the Great Britain change. This
 * module builds, per nation:
 *   - Scotland and Wales: past = that nation's own result at the base
 *     election; now = the mean of that nation's own Westminster polls.
 *   - England: past = England's result at the base election; now = the Great
 *     Britain poll average with Scotland and Wales taken out by their shares
 *     of Great Britain valid votes at the base election:
 *       E[p] = (GB[p] - wS * S[p] - wW * W[p]) / (1 - wS - wW)
 *     floored at 0, SNP and Plaid Cymru set to 0, then rescaled to sum to 1.
 *   - Northern Ireland: no Great Britain poll covers it, so it is left on
 *     whatever the caller already passes (nationPollingFor returns null).
 *
 * The result is passed to predictConstituencyGE as opts.nationPolling; with
 * that option absent the model is unchanged. Specification and pass rules:
 * docs/ge-model-nations-spec-2026-11.md.
 *
 * Pure functions, no file access.
 */

/** Party keys the model's national polling uses. Everything else is "Other". */
export const NATION_PARTY_KEYS = ["Conservative", "Labour", "Liberal Democrats", "Reform UK", "Green Party", "SNP", "Plaid Cymru"];

/**
 * Fold one poll's printed shares to the model's keys. Brexit Party and UKIP
 * are summed into "Reform UK" (the back-test's canonicalisation does the
 * same to results). Parties a poll does not print are absent, not zero.
 */
export function foldNationPoll(shares) {
  const out = {};
  for (const p of NATION_PARTY_KEYS) {
    if (p === "Reform UK") continue;
    if (shares[p] != null) out[p] = shares[p];
  }
  if (shares["Reform UK"] != null || shares["Brexit Party"] != null || shares.UKIP != null) {
    out["Reform UK"] = (shares["Reform UK"] || 0) + (shares["Brexit Party"] || 0) + (shares.UKIP || 0);
  }
  return out;
}

const DAY = 86400000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);

/**
 * Choose the polls for a nation average: every poll whose fieldwork ended in
 * the windowDays days ending on the cut-off (inclusive), and if that gives
 * fewer than minPolls, the next most recent polls before the window until
 * there are minPolls. Polls after the cut-off are never used.
 */
export function selectNationPolls(polls, { cutoff, windowDays = 91, minPolls = 3 }) {
  const eligible = polls.filter((p) => p.fieldwork_end && p.fieldwork_end <= cutoff)
    .sort((a, b) => (a.fieldwork_end < b.fieldwork_end ? 1 : a.fieldwork_end > b.fieldwork_end ? -1 : 0));
  const from = iso(Date.parse(cutoff) - (windowDays - 1) * DAY);
  const inWindow = eligible.filter((p) => p.fieldwork_end >= from);
  if (inWindow.length >= minPolls) return { polls: inWindow, window_from: from, extended: false };
  return { polls: eligible.slice(0, minPolls), window_from: from, extended: true };
}

/**
 * Unweighted mean of polls: each named party over the polls that print it;
 * "Other" is 1 minus the named parties.
 */
export function averageNationPolls(polls) {
  if (!polls.length) return null;
  const sum = {};
  const n = {};
  for (const p of polls) {
    for (const [k, v] of Object.entries(foldNationPoll(p.shares || {}))) {
      sum[k] = (sum[k] || 0) + v;
      n[k] = (n[k] || 0) + 1;
    }
  }
  const out = {};
  for (const k of Object.keys(sum)) out[k] = sum[k] / n[k];
  out.Other = Math.max(0, 1 - Object.values(out).reduce((s, v) => s + v, 0));
  return out;
}

/**
 * Restrict a full result (any party keys) to the model's keys plus "Other",
 * so a party named in the past but absent from the poll cannot read as a
 * 100% national loss.
 */
export function toModelKeys(shares) {
  const out = {};
  for (const p of NATION_PARTY_KEYS) out[p] = shares[p] || 0;
  out.Other = Math.max(0, 1 - Object.values(out).reduce((s, v) => s + v, 0));
  return out;
}

/** England "now" from the GB average with Scotland and Wales taken out. */
export function deriveEnglandPolling({ gb, scotland, wales, weights }) {
  const wS = weights.scotland;
  const wW = weights.wales;
  if (!(wS >= 0 && wW >= 0 && wS + wW < 1)) throw new Error("deriveEnglandPolling: bad weights");
  const keys = new Set([...Object.keys(gb), ...Object.keys(scotland), ...Object.keys(wales)]);
  const raw = {};
  for (const p of keys) {
    if (p === "SNP" || p === "Plaid Cymru") continue;
    const v = ((gb[p] || 0) - wS * (scotland[p] || 0) - wW * (wales[p] || 0)) / (1 - wS - wW);
    raw[p] = Math.max(0, v);
  }
  const total = Object.values(raw).reduce((s, v) => s + v, 0);
  const out = {};
  for (const [p, v] of Object.entries(raw)) out[p] = total > 0 ? v / total : 0;
  out.SNP = 0;
  out["Plaid Cymru"] = 0;
  return out;
}

/**
 * Build the per-nation polling. Inputs:
 *   gbNow       GB poll average (model keys)
 *   scotlandPolls, walesPolls  poll rows ({ fieldwork_end, shares })
 *   cutoff      ISO date: the GB average's last fieldwork day
 *   past        { england, scotland, wales } base-election results (any keys)
 *   weights     { scotland, wales } shares of GB valid votes at the base election
 */
export function buildNationPolling({ gbNow, scotlandPolls, walesPolls, cutoff, past, weights, windowDays = 91, minPolls = 3 }) {
  const sSel = selectNationPolls(scotlandPolls, { cutoff, windowDays, minPolls });
  const wSel = selectNationPolls(walesPolls, { cutoff, windowDays, minPolls });
  const scotland = averageNationPolls(sSel.polls);
  const wales = averageNationPolls(wSel.polls);
  const england = deriveEnglandPolling({ gb: gbNow, scotland, wales, weights });
  return {
    england: { aggregate: england, ge2024_baseline: toModelKeys(past.england) },
    scotland: { aggregate: scotland, ge2024_baseline: toModelKeys(past.scotland) },
    wales: { aggregate: wales, ge2024_baseline: toModelKeys(past.wales) },
    selection: { scotland: sSel, wales: wSel },
  };
}

/** The polling for one seat, or null where the module has nothing to say (Northern Ireland). */
export function nationPollingFor(nationPolling, country) {
  const key = String(country || "").toLowerCase();
  const entry = nationPolling?.[key];
  return entry?.aggregate ? { aggregate: entry.aggregate, ge2024_baseline: entry.ge2024_baseline } : null;
}
