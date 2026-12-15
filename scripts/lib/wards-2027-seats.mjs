// Seats up on 6 May 2027, ward by ward: the second pass over wards-2027.json.
//
// scripts/build-wards-2027.mjs gives each ward a first figure (seats_up and
// seats_up_basis). This pass, run after it, does four things the first cut did
// not:
//
// 1. Gives every ward its council's election cycle (all_out, thirds, halves)
//    and the source of that cycle.
// 2. Corrects nine councils elected by thirds whose 2023 poll filled every
//    seat in each ward after a redraw. The first cut counted all three 2023
//    winners as up in 2027; each council's Electoral Changes Order says only
//    one of them retires in 2027 (data/identity/wards-2027-retirement-orders-2023.json).
// 3. Checks every ward of a council elected in parts against a second source
//    for 2023, Andrew Teale's LEAP pages (data/identity/wards-2027-leap-2023.json):
//    a ward Democracy Club does not have because it was returned unopposed
//    gets its seats from LEAP; a second seat at the 2023 poll that LEAP marks
//    as filling a casual vacancy is not counted as up in 2027, because a
//    councillor elected to a casual vacancy serves only the rest of the
//    predecessor's term (Local Government Act 1972, s.90).
// 4. Records for every ward where its figure came from (seats_up_source) and,
//    where there is none, why (seats_up_null_reason).
//
// Nothing here estimates a figure. Where the sources do not settle a ward, its
// seats_up stays null with a reason.

import { slugify, looseSlug } from "./wards-2027-lib.mjs";

export const NULL_REASONS = {
  no_2023_poll_in_either_source: "Council elected in parts: neither Democracy Club nor LEAP has a 2023 poll in this ward, though the council's other wards polled. The ward probably skips this year of the cycle (wards with fewer councillors do), so it may not vote in 2027; the council's notice of election (due by late March 2027) settles it.",
  no_2023_result_on_hand: "No 2023 result for this ward in Democracy Club, and no second source for 2023 was read for this council (LEAP links it to the council's own results page). A ward returned unopposed has no votes and is missing from Democracy Club's results; the council's 2023 declaration settles it.",
  withheld_total_mismatch: "The 2023 winners in this council do not reconcile with the seats up in councils-2027.json, and no source explains the difference, so the figure is withheld.",
  withheld_2019_unreconciled: "All-out council with no 2023 result for this ward: the 2019 figure could not be checked against a sourced council total, so it is withheld.",
  only_casual_vacancy_2023: "Council elected in parts: the ward's only 2023 contest filled a casual vacancy (LEAP names the councillor replaced), whose term ends with the predecessor's rather than in 2027 (Local Government Act 1972, s.90). The ward probably has no seat due in 2027; the council's notice of election settles it.",
  multiple_elected_2023_unexplained: "Council elected in parts, yet the 2023 poll filled more than one seat in this ward and no source says why. One of them may have filled a casual vacancy with a shorter term, so the 2027 figure is withheld.",
  ward_code_newer_than_2023: "The ward's ONS code was first used after 2023, so its boundaries changed since the 2023 poll and that poll's winners cannot be read as this ward's, and no order on hand gives its 2027 retirements.",
  ward_not_in_order: "The ward is in the May 2026 ONS layer but not in the Electoral Changes Order that set the council's 2027 retirements, so its 2027 seats cannot be read from the order.",
  order_retirement_unmatched: "The order says one of each ward's 2023 councillors retires in 2027, but the 2023 poll in this ward did not fill the three seats the order describes, so the figure is withheld.",
  not_established: "No source on hand gives this ward's 2027 seats.",
};

// LEAP's note for a seat filled to replace a councillor who left office, e.g.
// "Resignation of Bernard Priest". A note about a candidate's death ("Postponed
// poll ... death of candidate ...") is a delayed poll, not a casual vacancy.
export const VACANCY = /^(resignation|death|disqualification|removal) of (?!candidate)/i;

const CYCLE = { "all out": "all_out", thirds: "thirds", halves: "halves" };
export function normaliseCycle(s) {
  return s ? CYCLE[String(s).toLowerCase()] || null : null;
}

// Democracy Club ordinary 2023 results by council and loose ward slug.
export function index2023(results) {
  const m = new Map();
  for (const r of results) {
    if (r.tier !== "local" || r.is_by_election || r.year !== 2023) continue;
    const k = `${r.council_slug}|${looseSlug(r.ward_slug)}`;
    const elected = r.candidates.filter((c) => c.elected).length;
    m.set(k, { ballot_paper_id: r.ballot_paper_id, date: r.election_date, elected, candidates: r.candidates.length });
  }
  return m;
}

function leapIndex(leap) {
  const m = new Map();
  for (const c of leap?.councils || []) {
    const wards = new Map();
    for (const w of c.wards) wards.set(looseSlug(slugify(w.name)), w);
    m.set(c.slug, { url: c.url, wards });
  }
  return m;
}

const vacancies = (lw) => (lw ? lw.notes.filter((n) => VACANCY.test(n)).length : 0);

export function resolveSeatsUp({ wardsJson, councils27, evidence, leap, orders, results2023 }) {
  const c27 = new Map([...councils27.councils, ...councils27.not_verified].map((c) => [c.slug, c]));
  const ev = new Map(evidence.councils.map((c) => [c.slug, c]));
  const L = leapIndex(leap);
  const O = new Map(orders.orders.map((o) => [o.council_slug, o]));
  const dc = results2023;
  const log = { changed: [], disagreements: [] };

  for (const c of wardsJson.councils) {
    // 1. Cycle and its source.
    const src = c27.get(c.slug);
    let cycle = normaliseCycle(c.cycle);
    let cycle_source = null;
    if (cycle && c.block === "verified") {
      cycle_source = { file: "data/identity/councils-2027.json", label: src?.year_source?.label || null, url: src?.year_source?.url || null };
    } else if (cycle) {
      cycle_source = { file: "data/identity/councils-2027.json (not_verified block)", label: src?.note || null, url: null };
    }
    const e = ev.get(c.slug);
    if (!cycle && e?.dc_cycle?.pattern === "whole_council") {
      cycle = "all_out";
      cycle_source = { file: "data/identity/councils-2027-cycle-evidence.json", label: e.dc_cycle.basis, url: null };
    }
    c.cycle_code = cycle;
    c.cycle_source = cycle_source;
    const total = src?.total_seats?.value ?? null;
    c.council_total_seats = total;
    c.council_total_seats_source = total != null ? { label: src.total_seats.source_label, url: src.total_seats.source_url } : null;
  }

  const councilBySlug = new Map(wardsJson.councils.map((c) => [c.slug, c]));
  const byBallot = new Map([...dc.values()].map((x) => [x.ballot_paper_id, x]));
  for (const w of wardsJson.wards) {
    const c = councilBySlug.get(w.council_slug);
    w.cycle = c.cycle_code;
    const parts = c.cycle_code === "thirds" || c.cycle_code === "halves";
    const key = `${w.council_slug}|${looseSlug(w.ward_slug)}`;
    const noteBallot = (w.seats_up_note || "").match(/\((local\.[^)]+)\)/)?.[1];
    // The Democracy Club record: from the history on hand, or else the one the
    // build read from the 2027-scope export and wrote into the ward's note
    // ("3 elected on 2023-05-04 (local....)"), which is the broader corpus.
    const fromNote = (w.seats_up_note || "").match(/^(\d+) elected on (2023-\d\d-\d\d) \((local\.[^)]+)\)/);
    const d = (noteBallot && byBallot.get(noteBallot)) || dc.get(key)
      || (fromNote ? { ballot_paper_id: fromNote[3], date: fromNote[2], elected: Number(fromNote[1]), from_note: true } : null);
    const lc = L.get(w.council_slug);
    const lw = lc ? lc.wards.get(looseSlug(w.ward_slug)) || null : null;
    const leapRef = lw ? { source: "leap2023", url: `${lc.url}#ward${lw.leap_ward_id}`, seats: lw.seats, unopposed: lw.unopposed, notes: lw.notes } : null;
    const before = { seats_up: w.seats_up, basis: w.seats_up_basis };
    const set = (n, basis, note) => { w.seats_up = n; w.seats_up_basis = basis; w.seats_up_note = note; };
    delete w.seats_up_null_reason;

    // 2. Councils redrawn for an all-out 2023 poll that return to thirds.
    const o = O.get(w.council_slug);
    if (o && w.boundaries === "current" && (w.seats_up_basis === "elected_2023_same_ward" || (w.seats_up == null && d))) {
      const rt = o.retirement_2027;
      const elected = d?.elected ?? w.seats_up;
      if (rt?.basis === "one_per_ward" && rt.elected_in === 2023 && elected === 3) {
        set(1, "order_retirement_2027", `${o.title}: of the three councillors elected for each ward in 2023, one retires at the 2027 ordinary election.`);
        w.seats_up_source = { source: "order", title: o.title, url: o.url, quote: rt.quote, elected_2023: d ? { ballot_paper_id: d.ballot_paper_id, elected: d.elected } : null };
      } else {
        set(null, "order_retirement_unmatched", null);
        w.seats_up_null_reason = "order_retirement_unmatched";
      }
    } else if (w.seats_up_basis === "elected_2023_same_ward" || (parts && w.seats_up_basis === "blank_total_mismatch") || (w.seats_up == null && w.seats_up_basis == null && w.boundaries !== "new")
        || (!parts && w.seats_up_basis === "blank_2019_unreconciled" && lw && !d)) {
      // A blank is only filled from 2023 where the ward is known to be on its
      // 2023 boundaries: in a council elected in parts, the first cut's
      // may_not_vote_2027 wards (ONS code in use by 2023); in an all-out
      // council, one whose last ordinary poll was in 2023 (no order can have
      // changed its wards since, as the build's name join already relies on).
      const sameSince2023 = w.seats_up != null || w.seats_up_basis === "blank_total_mismatch" || w.may_not_vote_2027
        || (!parts && String(c.last_ordinary_poll || "").startsWith("2023"));
      if (!sameSince2023) {
        w.seats_up_null_reason = w.council_slug === "tunbridge-wells" ? "ward_not_in_order" : "ward_code_newer_than_2023";
      } else {
      // 3. The 2023 figure, checked against LEAP.
      const dcElected = d?.elected ?? null;
      const v = vacancies(lw);
      if (dcElected != null) {
        if (lw && lw.seats !== dcElected) log.disagreements.push({ id: w.id, dc_elected: dcElected, leap_seats: lw.seats });
        if (parts && dcElected === 1 && lw && lw.seats === 1 && v === 1) {
          // The ward's only 2023 seat filled a casual vacancy: that term ends
          // with the predecessor's, not in 2027.
          set(null, null, null);
          w.seats_up_null_reason = "only_casual_vacancy_2023";
        } else if (parts && dcElected > 1) {
          if (lw && lw.seats === dcElected && v >= 1 && dcElected - v >= 1) {
            set(dcElected - v, "elected_2023_less_casual_vacancy", `${dcElected} elected on ${d.date} (${d.ballot_paper_id}); LEAP marks ${v} of them as filling a casual vacancy ("${lw.notes.filter((n) => VACANCY.test(n)).join("; ")}"), which runs only to the end of the predecessor's term (Local Government Act 1972, s.90). ${dcElected - v} term(s) end in 2027.`);
          } else {
            set(null, w.seats_up_basis === "blank_total_mismatch" ? "blank_total_mismatch" : null, null);
            w.seats_up_null_reason = w.seats_up_basis === "blank_total_mismatch" ? "withheld_total_mismatch" : "multiple_elected_2023_unexplained";
          }
        } else if (w.seats_up == null && dcElected > 0) {
          set(dcElected, "elected_2023_same_ward", `${dcElected} elected on ${d.date} (${d.ballot_paper_id}); four-year terms end in 2027.`);
        }
        if (w.seats_up != null) w.seats_up_source = { source: "dc2027", ballot_paper_id: d.ballot_paper_id, elected_2023: dcElected, corroboration: leapRef };
      } else if (lw) {
        // Not in Democracy Club, but LEAP has a 2023 poll here: returned
        // unopposed, or a ballot Democracy Club does not hold.
        if (parts && lw.seats === v) {
          set(null, null, null);
          w.seats_up_null_reason = "only_casual_vacancy_2023";
        } else if (lw.seats - v >= 1 && (!parts || lw.seats - v === 1)) {
          set(lw.seats - v, lw.unopposed ? "elected_2023_unopposed" : "elected_2023_leap_only", `${lw.seats} seat(s) filled on 2023-05-04 per LEAP${lw.unopposed ? ", returned unopposed (no votes recorded)" : ""}${v ? `; ${v} filled a casual vacancy (Local Government Act 1972, s.90)` : ""}. Not in Democracy Club's results.`);
          w.seats_up_source = { ...leapRef };
          delete w.may_not_vote_2027;
        } else {
          set(null, null, null);
          w.seats_up_null_reason = "multiple_elected_2023_unexplained";
        }
      } else if (w.seats_up == null) {
        w.seats_up_null_reason = parts && lc ? "no_2023_poll_in_either_source" : "no_2023_result_on_hand";
      }
      }
    }

    // 4. Every ward records its source or the reason it has none.
    if (w.seats_up != null && !w.seats_up_source) {
      const b = w.seats_up_basis;
      if (b === "elected_2023_same_ward") w.seats_up_source = { source: d ? "dc2027" : "dc", ballot_paper_id: d?.ballot_paper_id || noteBallot || null, elected_2023: d?.elected ?? w.seats_up, corroboration: leapRef };
      else if (b === "order_schedule_all_out") w.seats_up_source = { source: "order", title: w.ward_order || c.boundary_order?.find((x) => x.effect === "redraw")?.title || null, url: w.ward_source_url || c.boundary_order?.find((x) => x.effect === "redraw")?.url || null };
      else if (b === "order_retirement_2027") { const r = c.boundary_order?.find((x) => x.effect === "retirement_2027"); w.seats_up_source = { source: "order", title: r?.title || null, url: r?.url || null, quote: r?.retirement_2027 || null }; }
      else if (b === "elected_2019_same_ward_code") w.seats_up_source = { source: "leap2019", note: "Winners in the same ONS ward code on 2 May 2019, kept because the council's wards sum to its sourced total." };
    }
    if (w.seats_up == null) {
      const r = w.seats_up_null_reason;
      delete w.seats_up_null_reason; delete w.seats_up_null_note; delete w.seats_up_source;
      if (r) w.seats_up_null_reason = r;
      if (!w.seats_up_null_reason) {
        if (w.seats_up_basis === "blank_total_mismatch") w.seats_up_null_reason = "withheld_total_mismatch";
        else if (w.seats_up_basis === "blank_2019_unreconciled") w.seats_up_null_reason = "withheld_2019_unreconciled";
        else if (w.council_slug === "tunbridge-wells") w.seats_up_null_reason = "ward_not_in_order";
        else if (/all_out/.test(w.cycle || "")) w.seats_up_null_reason = "no_2023_result_on_hand";
        else w.seats_up_null_reason = "not_established";
      }
      w.seats_up_source = null;
      w.seats_up_null_note = NULL_REASONS[w.seats_up_null_reason];
    } else {
      delete w.seats_up_null_note;
    }
    if (before.seats_up !== w.seats_up || before.basis !== w.seats_up_basis) log.changed.push({ id: w.id, from: before, to: { seats_up: w.seats_up, basis: w.seats_up_basis } });
  }

  // Council totals, the same rule as the build.
  for (const c of wardsJson.councils) {
    const mine = wardsJson.wards.filter((w) => w.council_slug === c.slug);
    if (!mine.length) continue;
    c.ward_seats_known = mine.filter((w) => w.seats_up != null).length;
    c.ward_seats_sum = c.ward_seats_known === mine.length ? mine.reduce((t, w) => t + w.seats_up, 0) : null;
    // A sourced council total the wards no longer meet: withhold again.
    if (c.council_seats_up != null && c.ward_seats_sum != null && c.ward_seats_sum !== c.council_seats_up && c.ward_seats_check !== "order_differs_from_councils_2027_json"
        && mine.some((w) => /^elected_2023/.test(w.seats_up_basis || ""))) {
      for (const w of mine) if (/^elected_2023/.test(w.seats_up_basis || "")) {
        w.seats_up = null; w.seats_up_basis = "blank_total_mismatch"; delete w.seats_up_note; w.seats_up_source = null;
        w.seats_up_null_reason = "withheld_total_mismatch"; w.seats_up_null_note = NULL_REASONS.withheld_total_mismatch;
      }
      c.ward_seats_known = mine.filter((w) => w.seats_up != null).length;
      c.ward_seats_sum = null;
    }
    if (c.ward_seats_check !== "order_differs_from_councils_2027_json") {
      c.ward_seats_check = c.council_seats_up != null && c.ward_seats_sum === c.council_seats_up ? "matches_council_total" : null;
    }
    c.ward_seats_known_sum = mine.reduce((t, w) => t + (w.seats_up || 0), 0);
    // All-out councils: every seat is up, so a complete ward sum should equal
    // the council's size where councils-2027.json sources it.
    c.ward_seats_vs_council_size = c.cycle_code === "all_out" && c.council_total_seats != null && c.ward_seats_sum != null && c.boundaries !== "new"
      ? (c.ward_seats_sum === c.council_total_seats ? "matches" : "differs") : null;
  }
  return log;
}

export function seatsSummary(wardsJson) {
  const count = (xs) => xs.reduce((o, x) => ((o[x] = (o[x] || 0) + 1), o), {});
  const by = (b) => {
    const ws = wardsJson.wards.filter((w) => w.block === b);
    return {
      wards: ws.length,
      councils: new Set(ws.map((w) => w.council_slug)).size,
      seats_up: ws.reduce((t, w) => t + (w.seats_up || 0), 0),
      wards_with_seats_up: ws.filter((w) => w.seats_up != null).length,
      wards_by_cycle: count(ws.map((w) => w.cycle || "unknown")),
      wards_by_seats_up_basis: count(ws.filter((w) => w.seats_up != null).map((w) => w.seats_up_basis)),
      wards_with_null_seats_up: ws.filter((w) => w.seats_up == null).length,
      null_seats_up_by_reason: count(ws.filter((w) => w.seats_up == null).map((w) => w.seats_up_null_reason)),
    };
  };
  return { verified: by("verified"), unverified: by("unverified"), null_reasons: NULL_REASONS };
}
