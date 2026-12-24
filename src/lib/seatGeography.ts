import links from "../../data/geography/pcon24-links.json";
import wardSeatLinks from "../../data/geography/ward26-seats.json";
import lookupCodes from "../../data/identity/parliament-lookup-codes.json";
import slugToLad from "../../data/identity/council-slug-to-lad24.json";
import { allCouncilRecords, councilNextRecord } from "./nextElections";
import { loadGePredictions } from "./predictions";

/**
 * Which constituencies border a seat, and which councils and seats overlap.
 *
 * Everything here reads data/geography/pcon24-links.json, which
 * scripts/build-seat-geography-links.mjs works out from the ONS boundary
 * files. No link between a seat and a council is typed by hand, and a link is
 * only returned for a page the site builds.
 */
export interface SeatRef {
  slug: string;
  name: string;
  /** Projected leader in the current forecast, as the model names the party. */
  winner: string | null;
}

export interface CouncilRef {
  slug: string;
  name: string;
  /** The verified next ordinary election year, where there is one. */
  nextYear: number | null;
}

type SeatEntry = { name: string; neighbours: string[]; councils: Array<{ lad24cd: string; name: string }> };
const SEATS = (links as { seats: Record<string, SeatEntry> }).seats;
const WARD_SEATS = (wardSeatLinks as { wards: Record<string, Array<{ pcon24cd: string; share: number }>> }).wards;
const LOOKUP = (lookupCodes as { entries: Record<string, { code?: string | null }> }).entries;

let _seatByCode: Map<string, SeatRef> | null = null;
let _codeBySlug: Map<string, string> | null = null;
function seatMaps() {
  if (_seatByCode && _codeBySlug) return { seatByCode: _seatByCode, codeBySlug: _codeBySlug };
  const seatByCode = new Map<string, SeatRef>();
  const codeBySlug = new Map<string, string>();
  const predictions = (loadGePredictions() as { predictions?: Record<string, any> }).predictions || {};
  for (const [slug, record] of Object.entries(predictions)) {
    if (!record?.prediction) continue;
    // 77 model records carry no ONS code; the lookup file is the same fallback
    // the seat page uses for its map.
    const code: string | null = record.pcon24cd ?? LOOKUP[slug]?.code ?? null;
    if (!code) continue;
    seatByCode.set(code, { slug, name: record.name, winner: record.winner || null });
    codeBySlug.set(slug, code);
  }
  _seatByCode = seatByCode;
  _codeBySlug = codeBySlug;
  return { seatByCode, codeBySlug };
}

let _councilByLad: Map<string, CouncilRef> | null = null;
let _ladBySlug: Map<string, string[]> | null = null;
function councilMaps() {
  if (_councilByLad && _ladBySlug) return { councilByLad: _councilByLad, ladBySlug: _ladBySlug };
  const councilByLad = new Map<string, CouncilRef>();
  const ladBySlug = new Map<string, string[]>();
  const add = (lad: string | null | undefined, slug: string, name: string) => {
    if (!lad) return;
    if (!ladBySlug.has(slug)) ladBySlug.set(slug, []);
    if (!ladBySlug.get(slug)!.includes(lad)) ladBySlug.get(slug)!.push(lad);
    if (!councilByLad.has(lad)) {
      councilByLad.set(lad, { slug, name, nextYear: nextYearFor(slug) });
    }
  };
  // Councils with a results page first, so their slug wins a shared code. The
  // two files give different codes for Barnsley and Sheffield (E08000038 and
  // E08000039 here, E08000016 and E08000019 in the next-election file and the
  // ONS boundary file), so a slug keeps every code either file gives it.
  const covered = (slugToLad as { map: Record<string, { lad24cd: string | null; lad_name: string | null }> }).map;
  for (const [slug, row] of Object.entries(covered)) {
    add(row.lad24cd, slug, councilNextRecord(slug)?.name || row.lad_name || slug);
  }
  // Then every other council with a page: the route builds a stub for any
  // next-election record that carries a code.
  for (const record of allCouncilRecords()) add(record.lad24cd, record.slug, record.name);
  _councilByLad = councilByLad;
  _ladBySlug = ladBySlug;
  return { councilByLad, ladBySlug };
}

function nextYearFor(slug: string): number | null {
  const record = councilNextRecord(slug);
  return record?.status === "verified" ? record.next_year : null;
}

/** The council page for a slug, or null where the site builds none. */
export function councilPage(councilSlug: string | null | undefined): { href: string } | null {
  if (!councilSlug) return null;
  const covered = (slugToLad as { map: Record<string, unknown> }).map;
  const { ladBySlug } = councilMaps();
  return councilSlug in covered || ladBySlug.has(councilSlug) ? { href: `/seats/${councilSlug}/` } : null;
}

const byName = <T extends { name: string }>(a: T, b: T) => a.name.localeCompare(b.name, "en-GB");

/** Constituencies sharing a land border with this one, alphabetical. */
export function neighbouringSeats(seatSlug: string): SeatRef[] {
  const { seatByCode, codeBySlug } = seatMaps();
  const code = codeBySlug.get(seatSlug);
  if (!code) return [];
  return (SEATS[code]?.neighbours || [])
    .map((c) => seatByCode.get(c))
    .filter((s): s is SeatRef => Boolean(s))
    .sort(byName);
}

/** Councils overlapping this constituency that have a page here, largest share of the seat first. */
export function councilsForSeat(seatSlug: string): CouncilRef[] {
  const { codeBySlug } = seatMaps();
  const { councilByLad } = councilMaps();
  const code = codeBySlug.get(seatSlug);
  if (!code) return [];
  return (SEATS[code]?.councils || [])
    .map((c) => councilByLad.get(c.lad24cd))
    .filter((c): c is CouncilRef => Boolean(c));
}

let _seatsByLad: Map<string, SeatRef[]> | null = null;
/** Constituencies overlapping this council's area, alphabetical. Empty for a
 *  council with no district code (the county councils). */
export function seatsForCouncil(councilSlug: string): SeatRef[] {
  const { seatByCode } = seatMaps();
  const { ladBySlug } = councilMaps();
  if (!_seatsByLad) {
    _seatsByLad = new Map();
    for (const [code, entry] of Object.entries(SEATS)) {
      const seat = seatByCode.get(code);
      if (!seat) continue;
      for (const council of entry.councils) {
        if (!_seatsByLad.has(council.lad24cd)) _seatsByLad.set(council.lad24cd, []);
        _seatsByLad.get(council.lad24cd)!.push(seat);
      }
    }
    for (const list of _seatsByLad.values()) list.sort(byName);
  }
  const found = new Map<string, SeatRef>();
  for (const lad of ladBySlug.get(councilSlug) || []) {
    for (const seat of _seatsByLad.get(lad) || []) found.set(seat.slug, seat);
  }
  return [...found.values()].sort(byName);
}

/**
 * The constituency or constituencies a ward or county division lies in,
 * largest share of the ward first. Null when the ward's code is not in the
 * May 2026 ONS files (a ward redrawn since, or a contest with no code), so a
 * caller can tell "not known" from "none".
 */
export function seatsForWard(wardGss: string | null | undefined): SeatRef[] | null {
  const rows = wardGss ? WARD_SEATS[wardGss] : null;
  if (!rows) return null;
  const { seatByCode } = seatMaps();
  return rows.map((row) => seatByCode.get(row.pcon24cd)).filter((s): s is SeatRef => Boolean(s));
}

export interface ContestRef {
  href: string;
  label: string;
  pollingDay: string;
  declared: boolean;
  /** False where the ward's boundary is not on file, so the contest is listed
   *  because its council overlaps the seat, not because the ward is known to. */
  wardMatched?: boolean;
}

/**
 * Council by-elections inside a constituency: every one still to poll, then
 * the most recent. A contest counts when its ward or division lies wholly or
 * partly in the seat. Where the ward's boundary is not on file it is listed
 * if its council overlaps the seat, and marked wardMatched: false so the page
 * can say so.
 */
export function contestsForSeat(seatSlug: string, contests: any[], today: string, recentLimit = 3): ContestRef[] {
  const councils = new Set(councilsForSeat(seatSlug).map((c) => c.slug));
  const mine: any[] = [];
  const unmatched = new Set<string>();
  for (const d of contests) {
    const seats = seatsForWard(d?.contest?.ward_gss);
    if (seats) {
      if (seats.some((seat) => seat.slug === seatSlug)) mine.push(d);
    } else if (d?.contest?.council_slug && councils.has(d.contest.council_slug)) {
      mine.push(d);
      unmatched.add(d.slug);
    }
  }
  return pickContests(mine, today, recentLimit).map((ref) => ({ ...ref, wardMatched: !unmatched.has(ref.href.split("/")[3]) }));
}

/** Council by-elections in the given councils: every one still to poll, then the most recent. */
export function contestsForCouncils(
  councilSlugs: string[],
  contests: any[],
  today: string,
  recentLimit = 3,
): ContestRef[] {
  const wanted = new Set(councilSlugs);
  return pickContests(contests.filter((d) => d?.contest?.council_slug && wanted.has(d.contest.council_slug)), today, recentLimit);
}

function pickContests(contests: any[], today: string, recentLimit: number): ContestRef[] {
  const mine = contests.filter((d) => d?.contest?.polling_day);
  const ref = (d: any): ContestRef => ({
    href: `/by-elections/local/${d.slug}/`,
    label: `${d.contest.ward_name}, ${d.contest.council_name}`,
    pollingDay: d.contest.polling_day,
    declared: Boolean(d.result?.declared || d.declaration?.declared),
  });
  const upcoming = mine
    .filter((d) => d.contest.polling_day >= today)
    .sort((a, b) => a.contest.polling_day.localeCompare(b.contest.polling_day) || a.slug.localeCompare(b.slug));
  const recent = mine
    .filter((d) => d.contest.polling_day < today)
    .sort((a, b) => b.contest.polling_day.localeCompare(a.contest.polling_day) || a.slug.localeCompare(b.slug))
    .slice(0, recentLimit);
  return [...upcoming, ...recent].map(ref);
}
