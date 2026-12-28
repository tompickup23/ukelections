// Keep the source archive intact. Only the separate model index links a ballot
// to a 2027 ward. Identical names on different boundaries are not a link.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { canonicalParty, fullSlateShares, ladSlug, pooledShares, slugify, wardSlugIndex, councilLadSlug } from "./wards-2027-lib.mjs";

export function wardEditions(root) {
  const indexes = new Map();
  for (const year of [2022, 2023, 2024, 2025]) {
    const suffix = year === 2022 ? "" : "-wd" + String(year).slice(2);
    const file = join(root, "data/features/lsoa21-to-ward" + suffix + ".json");
    const wards = new Map();
    for (const x of Object.values(JSON.parse(readFileSync(file, "utf8")).lookup)) {
      const code = x.wdcd ?? x.wd22cd;
      if (code?.startsWith("E05")) wards.set(code, {
        code, slug: slugify(x.wdnm ?? x.wd22nm), ladSlug: ladSlug(x.ladnm ?? x.lad22nm),
      });
    }
    indexes.set(year, wardSlugIndex(wards));
  }
  // May 2026 identity also contains provisional election identifiers.
  // Resolve real codes against the actual May edition, including redraws.
  const geo = JSON.parse(readFileSync(join(root, "data/geography/wd26-bgc.geojson"), "utf8"));
  indexes.set(2026, wardSlugIndex(geo.features.filter(f => f.properties.WD26CD.startsWith("E05"))
    .map(({ properties: p }) => ({ code: p.WD26CD, slug: slugify(p.WD26NM), ladSlug: ladSlug(p.LAD26NM) }))));
  return indexes;
}

export function completeSlate(row) {
  return row.candidates?.length > 1 && row.candidates.every(c =>
    Number.isSafeInteger(c.votes) && c.votes >= 0 && c.party_name
  ) && row.candidates.some(c => c.votes > 0);
}

function matchesBaseline(row, b) {
  const slate = fullSlateShares(row.candidates.map(c => ({
    party: canonicalParty(c.party_name, c.party_ec_id), votes: c.votes,
  })));
  const pooled = pooledShares(slate.shares);
  return b.date === row.election_date && b.rows === row.candidates.length &&
    b.total_votes === slate.total_votes && b.elected === row.candidates.filter(c => c.elected).length &&
    Object.keys(pooled).every(k => Math.abs(pooled[k] - b.pooled[k]) < 0.000002);
}

export function indexHistory(results, wards, baselines, editions, appends = []) {
  // Keep the incoming archive unmodified, but prefer reviewed declarations
  // in the model. A winner without counts never enters this index.
  const rows = new Map(results.map(r => [r.ballot_paper_id, r]));
  if (rows.size !== results.length) throw Error("Repeated ballot in DC archive");
  for (const r of appends) {
    if (!r.is_by_election || !completeSlate(r)) continue;
    if (["hand_verified_declaration", "hand_verified_two_sources"].includes(r.review_status) ||
        (!rows.has(r.ballot_paper_id) && r.review_status === "auto_ingested_dc")) {
      rows.set(r.ballot_paper_id, r);
    }
  }
  const current = new Map(wards.filter(w => w.gss_code && w.boundaries === "current").map(w => [w.id, w]));
  const byCode = new Map([...current.values()].map(w => [w.gss_code, w]));
  const links = new Map();
  for (const b of baselines) {
    const w = current.get(b.id);
    if (!w || w.gss_code !== b.gss_code) continue;
    for (const [record, by] of [[b.method === "same_ward" && b.baseline, false], [b.last_by_election, true]]) {
      if (!record?.ballot_paper_id) continue;
      if (links.has(record.ballot_paper_id)) throw Error("Repeated baseline " + record.ballot_paper_id);
      links.set(record.ballot_paper_id, { w, record, by });
    }
  }
  const by_ballot = {}, by_ward_slug = {}, by_code = {}, held = {};
  for (const r of rows.values()) {
    const id = r.ballot_paper_id;
    if (r.tier !== "local" || r.election_date >= "2027-05-06" || !completeSlate(r)) continue;
    const link = links.get(id);
    const g = editions.get(r.year)?.(r.council_slug, r.ward_slug);
    let w = byCode.get(g);
    if (link) {
      if (link.by !== r.is_by_election || link.record.date !== r.election_date ||
          (g && g !== link.w.gss_code) || (!link.by && !matchesBaseline(r, link.record))) {
        held[id] = "conflict with ward list or reviewed baseline";
        continue;
      }
      w = link.w;
    }
    if (w && councilLadSlug(w.council_slug) !== councilLadSlug(r.council_slug)) throw Error("Wrong council " + id);
    const code = w?.gss_code || g;
    if (!code) continue;
    // Also retain older codes for research on predecessor wards. Never
    // index those as current by the ward's name alone.
    by_ballot[id] = r;
    (by_code[code] ??= []).push(id);
    if (w) (by_ward_slug["local::" + w.council_slug + "::" + w.ward_slug] ??= []).push(id);
  }
  return { by_ballot, by_ward_slug, by_code, held };
}
