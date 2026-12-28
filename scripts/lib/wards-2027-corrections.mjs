// Brings wards-2027.json and wards-2027-baselines.json into line with the
// current public calendar and applies hand-sourced corrections, in place.
//
// Why in place: the full build (scripts/build-wards-2027.mjs) reads a Democracy
// Club export that no longer exists (docs/wards-2027-method.md, section 12), so
// it cannot be rerun without losing sourced results.
//
// Two inputs decide everything here:
//   data/identity/councils-2027.json       the public calendar
//   data/identity/wards-2027-corrections.json   council pages, seats and votes
//                                               read by hand, each with its source
//
// The function changes the two objects it is given and is idempotent. It needs
// no results history, so a test runs it on the committed files.

import { fullSlateShares, pooledShares } from "./wards-2027-lib.mjs";

export const CORRECTIONS_FILE = "data/identity/wards-2027-corrections.json";

export function applyCorrections({ wardsJson, baseJson, councils27, corrections }) {
  const log = { council_totals: [], verified_by_calendar: [], verified_by_council_page: [], baselines: [], seats: [], not_voting: [] };
  const rows = new Map(wardsJson.councils.map((c) => [c.slug, c]));
  const calendar = new Map(councils27.councils.filter((c) => c.nation === "E").map((c) => [c.slug, c]));

  // 1. Councils the calendar now verifies.
  for (const [slug, src] of calendar) {
    const row = rows.get(slug);
    if (!row) throw new Error(`${slug} is verified in councils-2027.json but absent from wards-2027.json: its wards must be built`);
    if (row.block === "verified" && row.verified_by?.file !== CORRECTIONS_FILE) {
      // Already verified: only a changed council total is carried across.
      if (src.seats_up?.value != null && row.council_seats_up !== src.seats_up.value) {
        row.council_seats_up = src.seats_up.value;
        row.council_seats_up_source = `data/identity/councils-2027.json (${src.seats_up.source_label})`;
        row.notes = row.notes.filter((n) => !/councils-2027\.json, which looks like the size of the council before the order/.test(n));
        log.council_totals.push(slug);
      }
      continue;
    }
    if (!row.wards_listed) throw new Error(`${slug} is verified in councils-2027.json but no wards are listed for it`);
    Object.assign(row, {
      block: "verified",
      status_2027: "verified",
      cycle: src.cycle || row.cycle,
      council_seats_up: src.seats_up?.value ?? null,
      council_seats_up_source: src.seats_up?.value != null ? `data/identity/councils-2027.json (${src.seats_up.source_label})` : "blank in data/identity/councils-2027.json",
    });
    delete row.verified_by;
    log.verified_by_calendar.push(slug);
  }

  // 2. Councils whose own page (or the boundary commission) names a 2027
  //    election, which the calendar does not carry yet.
  for (const e of corrections.councils_verified) {
    if (calendar.has(e.slug)) continue;
    const row = rows.get(e.slug);
    if (!row?.wards_listed) throw new Error(`${e.slug}: no wards listed`);
    if (row.block !== "verified") log.verified_by_council_page.push(e.slug);
    Object.assign(row, {
      block: "verified",
      status_2027: "verified",
      council_seats_up: e.seats_up ?? null,
      council_seats_up_source: e.seats_up != null ? `${CORRECTIONS_FILE} (${e.source.label})` : null,
      verified_by: { file: CORRECTIONS_FILE, label: e.source.label, url: e.source.url },
    });
  }

  // 3. Wards with no seat due: they leave the list, as in the build.
  for (const n of corrections.wards_not_voting) {
    const i = wardsJson.wards.findIndex((w) => w.id === n.id);
    if (i < 0) continue;
    const [w] = wardsJson.wards.splice(i, 1);
    const j = baseJson.wards.findIndex((b) => b.id === n.id);
    baseJson.wards.splice(j, 1);
    const row = rows.get(w.council_slug);
    (row.wards_not_voting_2027 ??= []).push({ ward_name: w.ward_name, gss_code: w.gss_code, source: `${n.source.label}: ${n.basis}`, url: n.source.url });
    row.wards_listed = wardsJson.wards.filter((x) => x.council_slug === row.slug).length;
    log.not_voting.push(n.id);
  }

  const wards = new Map(wardsJson.wards.map((w) => [w.id, w]));
  const bases = new Map(baseJson.wards.map((b) => [b.id, b]));

  // 4. Seats read from a named source for wards that were blank.
  for (const s of corrections.seats) {
    const w = wards.get(s.id);
    if (!w) throw new Error(`${s.id}: no such ward`);
    if (w.seats_up !== s.seats_up) log.seats.push(s.id);
    w.seats_up = s.seats_up;
    w.seats_up_basis = "hand_sourced";
    w.seats_up_note = s.basis;
    w.seats_up_source = { source: "hand", label: s.source.label, url: s.source.url, quote: s.source.quote, corroboration: null };
    delete w.may_not_vote_2027;
    delete w.seats_up_null_reason;
    delete w.seats_up_null_note;
  }

  // 5. Baselines: every candidate's votes as published, same convention.
  for (const f of corrections.baselines) {
    const b = bases.get(f.id);
    const w = wards.get(f.id);
    if (!b) throw new Error(`${f.id}: no baseline row`);
    const cands = Object.entries(f.votes).flatMap(([party, vs]) => vs.map((votes) => ({ party, votes })));
    const { shares, total_votes } = fullSlateShares(cands);
    if (total_votes !== f.total_votes) throw new Error(`${f.id}: votes sum to ${total_votes}, not ${f.total_votes}`);
    if (b.baseline?.total_votes !== total_votes || JSON.stringify(b.baseline.shares) !== JSON.stringify(shares)) log.baselines.push(f.id);
    b.method = "same_ward";
    b.baseline = {
      date: f.date,
      ballot_paper_id: f.ballot_paper_id ?? b.baseline?.ballot_paper_id ?? null,
      source: "hand",
      source_url: f.source.url,
      rows: cands.length,
      total_votes,
      elected: f.elected ?? b.baseline?.elected ?? null,
      shares,
      pooled: pooledShares(shares),
    };
    b.note = f.reason;
    w.baseline_method = "same_ward";
  }
  for (const u of corrections.uncontested) {
    const b = bases.get(u.id);
    if (b.method !== "none") throw new Error(`${u.id}: has a baseline, so it was contested`);
    b.note = `${u.basis} (${u.source.label}, ${u.source.url})`;
  }

  // 2019 results the build's join missed: context only, never a baseline.
  for (const f of corrections.fallbacks_2019) {
    const cands = Object.entries(f.votes).flatMap(([party, vs]) => vs.map((votes) => ({ party, votes })));
    const { shares, total_votes } = fullSlateShares(cands);
    if (total_votes !== f.total_votes) throw new Error(`${f.id}: votes sum to ${total_votes}, not ${f.total_votes}`);
    bases.get(f.id).fallback_2019 = { method: "same_ward", date: f.date, source: "hand", source_url: f.source.url, rows: cands.length, total_votes, shares, pooled: pooledShares(shares) };
  }

  // 6. A ward's block always follows its council's.
  for (const w of wardsJson.wards) w.block = rows.get(w.council_slug).block;
  for (const b of baseJson.wards) b.block = rows.get(b.council_slug).block;
  return log;
}
