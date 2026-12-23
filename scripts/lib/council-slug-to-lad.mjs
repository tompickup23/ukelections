/**
 * Joins Democracy Club council slugs to ONS local authority district codes by
 * matching names against the HP v7.0 area list. Used by build-la-features.mjs.
 *
 * Only whole names match, after the known "City of" and borough-prefix
 * variants. There is no partial match: a county council shares the start of
 * its name with a district ("surrey" and "surrey-heath"), and the county has
 * no district code, so it stays unmatched.
 */
export function slugify(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

const STRIP_PREFIXES = [
  /^city-of-/,
  /^royal-borough-of-/,
  /^london-borough-of-/,
  /^borough-of-/,
];

/**
 * @param {{ wards: Array<{ tier: string, council_slug: string }> }} identity
 * @param {Record<string, { areaName: string }>} hpAreas
 */
export function buildSlugToLad(identity, hpAreas) {
  const slugToCode = {};
  const codeToName = {};
  for (const [code, area] of Object.entries(hpAreas)) {
    slugToCode[slugify(area.areaName)] = code;
    codeToName[code] = area.areaName;
  }

  function tryMatch(slug) {
    if (slugToCode[slug]) return slugToCode[slug];
    // "Kingston upon Hull, City of" slugifies with a -city-of suffix.
    for (const suffix of ["city-of", "the-city-of"]) {
      if (slugToCode[`${slug}-${suffix}`]) return slugToCode[`${slug}-${suffix}`];
    }
    for (const prefix of STRIP_PREFIXES) {
      const stripped = slug.replace(prefix, "");
      if (slugToCode[stripped]) return slugToCode[stripped];
    }
    if (slugToCode[`${slug}-london`]) return slugToCode[`${slug}-london`];
    return null;
  }

  const councilSlugs = [...new Set(identity.wards
    .filter((w) => w.tier === "local" || w.tier === "mayor")
    .map((w) => w.council_slug))].sort();

  /** @type {Record<string, { lad24cd: string | null, lad_name: string | null, match_type: string }>} */
  const map = {};
  const matched = [];
  const unmatched = [];
  for (const slug of councilSlugs) {
    const lad = tryMatch(slug);
    map[slug] = {
      lad24cd: lad,
      lad_name: lad ? codeToName[lad] : null,
      match_type: lad === slugToCode[slug] ? "exact" : (lad ? "fuzzy" : "unmatched"),
    };
    if (lad) matched.push(slug); else unmatched.push(slug);
  }
  return { map, matched, unmatched, codeToName };
}
