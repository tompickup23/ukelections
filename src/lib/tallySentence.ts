/**
 * The opening sentence of a tally. Kept apart from pageSummaries.ts because the
 * chart on the tally pages says the same sentence in the browser, and that file
 * reads the disk. The caller supplies how a party reads in a sentence.
 */
export interface TallySentenceInput {
  span: string; contests: number; seats: number; ranked: boolean; rows: Array<{ party: string; seats: number }>;
}
export const listAnd = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0]);
export const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function tallySentence(t: TallySentenceInput, prose: (party: string) => string): string {
  const n = (x: number) => x.toLocaleString("en-GB");
  const opening = `${t.span}, ${n(t.contests)} council ${t.contests === 1 ? "by-election" : "by-elections"} filled ${n(t.seats)} ${t.seats === 1 ? "seat" : "seats"}.`;
  if (!t.ranked) return `${opening} That is too few to compare parties, so they are listed in alphabetical order.`;
  const parties = t.rows.filter((r) => r.seats > 0 && r.party !== "Independent" && r.party !== "Other");
  const fourth = parties[Math.min(3, parties.length - 1)]?.seats ?? 0;
  const groups = new Map<number, string[]>();
  for (const r of parties.filter((x) => x.seats >= fourth)) groups.set(r.seats, [...(groups.get(r.seats) || []), prose(r.party)]);
  const said = [...groups].map(([seats, names], i) => {
    const who = listAnd(names);
    if (i === 0) return names.length > 1 ? `${who} are level on ${n(seats)} each` : `${who} won ${n(seats)}`;
    return `${who} ${i === 1 && [...groups.values()][0].length > 1 ? "won " : ""}${n(seats)}${names.length > 1 ? " each" : ""}`;
  });
  return said.length ? `${opening} ${cap(listAnd(said))}.` : opening;
}
