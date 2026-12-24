// tally-reconcile.mjs
//
// Matching council by-elections between Democracy Club, the Local Elections
// Archive Project and the Elections Centre. Pure functions: no files, no
// network. Used by scripts/build-tally-2016-2024.mjs.

const plain = (s) => String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** A council as each source prints it, as a key. */
export const councilKey = (name) => plain(name).replace(/&/g, " and ")
  .replace(/\b(county borough|metropolitan borough|borough|city|district|county|council|islands|of|the|and|upon|on)\b/g, " ")
  .replace(/[^a-z]/g, "");

const SAME = [[/\bst[. ]/g, "saint "], [/&/g, " and "], [/\bnth\b/g, "north"], [/\bsth\b/g, "south"], [/['\u2019.]/g, ""]];
/** A ward name as its words, without the small ones. */
export const wardWords = (name) => SAME.reduce((s, [a, b]) => s.replace(a, b), `${plain(name)} `)
  .split(/[^a-z0-9]+/).filter((w) => w && !["and", "the", "of", "with", "ward", "division", "ed"].includes(w));

/** 1 for the same words; otherwise the share of two-letter pairs in common. */
export function wardLikeness(a, b) {
  const [x, y] = [a, b].map((s) => wardWords(s).join(""));
  if (x === y) return 1;
  const pairs = (s) => Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2));
  const left = pairs(y);
  const total = pairs(x).length + left.length;
  let hit = 0;
  for (const p of pairs(x)) { const at = left.indexOf(p); if (at >= 0) { hit += 1; left.splice(at, 1); } }
  return total ? (2 * hit) / total * 0.99 : 0;
}

/**
 * Pair two lists of {key, date, council_slug, ward}. A pair has the same council
 * and polling day; the closest names go first. `same` maps a key on the right to
 * a key on the left where a person has settled that they are one contest.
 */
export function pairContests(left, right, { same = {}, least = 0.6 } = {}) {
  const pairs = [];
  const l = new Map(left.map((c) => [c.key, c]));
  const r = new Map(right.map((c) => [c.key, c]));
  for (const [rk, lk] of Object.entries(same)) {
    if (!l.has(lk) || !r.has(rk)) continue;
    pairs.push({ left: l.get(lk), right: r.get(rk), likeness: null });
    l.delete(lk); r.delete(rk);
  }
  const days = new Map();
  for (const c of l.values()) days.set(`${c.date} ${c.council_slug}`, [...(days.get(`${c.date} ${c.council_slug}`) || []), c]);
  const all = [];
  for (const c of r.values()) for (const d of days.get(`${c.date} ${c.council_slug}`) || []) all.push({ left: d, right: c, likeness: wardLikeness(d.ward, c.ward) });
  for (const p of all.sort((a, b) => b.likeness - a.likeness)) {
    if (p.likeness < least || !l.has(p.left.key) || !r.has(p.right.key)) continue;
    pairs.push(p); l.delete(p.left.key); r.delete(p.right.key);
  }
  return { pairs, leftOnly: [...l.values()], rightOnly: [...r.values()] };
}
