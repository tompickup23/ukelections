// poll-sample-area.mjs: the one rule for what a poll's sample covers.
//
// Polls with United Kingdom samples are left out of the Great Britain series
// (owner's rule, PR 166). The polling refresh, the polls the by-election
// comparison reads and the source-linked archive all decide that here, so a
// poll cannot be in one and out of another.

/**
 * "GB", "UK" or null (not stated, or not recognised) for a sample area as a
 * source writes it: "GB", "G.B.", "Great Britain", "UK", "U.K.", "United
 * Kingdom". A cell naming the United Kingdom is never read as Great Britain.
 */
export function sampleArea(text) {
  const t = String(text ?? "")
    .replace(/&nbsp;|\u00a0|<br\s*\/?>/gi, " ")
    .replace(/\./g, "")
    .replace(/\s+/g, " ")
    .toUpperCase();
  if (/\b(UK|UNITED KINGDOM)\b/.test(t)) return "UK";
  if (/\b(GB|GREAT BRITAIN)\b/.test(t)) return "GB";
  return null;
}

export const isGreatBritainSample = (text) => sampleArea(text) === "GB";
export const isUnitedKingdomSample = (text) => sampleArea(text) === "UK";
