/**
 * Democracy Club files English and Welsh council ballots under one tier,
 * "local", so /coverage/ separates them by the ward's ONS code: Welsh ward codes
 * are W05. Wards with placeholder codes (2026 boundary reviews) are English, and
 * some of those start with a W ("WSY:" for West Surrey), so one letter is not enough.
 */
export interface CoverageBallot {
  tier?: string;
  gss_code?: string | null;
}

export function splitLocalBallots<T extends CoverageBallot>(wards: T[]): { english: T[]; welsh: T[] } {
  const local = wards.filter((w) => w.tier === "local");
  const isWelsh = (w: T) => Boolean(/^W05\d{6}$/.test(w.gss_code ?? ""));
  return { english: local.filter((w) => !isWelsh(w)), welsh: local.filter(isWelsh) };
}
