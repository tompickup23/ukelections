/**
 * One page per council voting on 6 May 2027, at /elections/2027/<council>/.
 *
 * The list, the seats up, the control and every source come from
 * data/identity/councils-2027.json. The forecast comes only from the locked
 * file, through wardForecast2027.ts. Nothing here is typed per council, and
 * nothing here adds up seats, gives a chance or calls control: the
 * pre-registration (docs/preregistration-2027.md, term 9 and F) bars all three.
 *
 * These pages own "<council> council election 2027". The council page under
 * /seats/ keeps results and history and links here.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import data from "../../data/identity/councils-2027.json";
import { councilAreaNoun } from "./councilAreaNoun";
import { controlAfterMay2026, councilPhrase } from "./councilPage";
import { councilNextRecord, firstThursdayInMay, longDate } from "./nextElections";
import type { OgEntry } from "./ogEntries";
import { councilElection2027Summary } from "./pageSummaries";
import { loadIdentity, loadMay7Control, partyColour } from "./predictions";
import { TITLE_LIMIT } from "./seo";
import { partySlugToName, shortPartyLabel } from "./siteData";
import { councilForecast2027, isClose, wardForecast2027 } from "./wardForecast2027";

export const POLLING_DAY_2027 = firstThursdayInMay(2027);
export const HUB_2027 = "/elections/2027/";
/** Search results cut a longer description off; the SEO audit counts any over this. */
const DESCRIPTION_LIMIT = 155;

export interface Sourced { label: string; url: string }
interface ListFigure { value?: number | null; basis?: string; note?: string; source_label?: string; source_url?: string }
export interface Council2027 {
  slug: string;
  name: string;
  nation: "E" | "S" | "W";
  cycle: string;
  year_source: { label: string; url: string; read_at?: string };
  checked_at: string;
  seats_up: ListFigure;
  total_seats?: ListFigure;
  control?: { label?: string | null; seat_counts?: Record<string, number>; basis?: string | null; source_label?: string; source_url?: string };
  last_election?: { date?: string | null; source_label?: string; source_url?: string };
}

const LIST = (data as unknown as { councils: Council2027[] }).councils;
const BY_SLUG = new Map(LIST.map((c) => [c.slug, c]));

export const councils2027 = (): Council2027[] => LIST;
export const council2027 = (slug: string | null | undefined): Council2027 | null => BY_SLUG.get(slug ?? "") ?? null;
/** The council's 2027 page, or null where it is not on the verified list. */
export const council2027Path = (slug: string | null | undefined): string | null => (council2027(slug) ? `${HUB_2027}${slug}/` : null);

export const hasForecast2027 = (slug: string): boolean => (councilForecast2027(slug)?.forecast ?? 0) > 0;

/**
 * Only a page with a locked forecast is offered to search engines. The others
 * give a date, seats and a source, which 54 pages would share nearly word for
 * word: the thin pages the ward quality reset (wardIndexing.ts) took out.
 */
export const council2027Indexed = (slug: string): boolean => hasForecast2027(slug) && !wardForecast2027()!.rehearsal;
export const getCouncil2027Paths = (): string[] => LIST.filter((c) => council2027Indexed(c.slug)).map((c) => council2027Path(c.slug)!);

const sourced = (s: { source_label?: string; source_url?: string } | null | undefined): Sourced | null =>
  s?.source_url ? { label: s.source_label || s.source_url, url: s.source_url } : null;

const WARD_LIST: Sourced = { label: "Our ward list for 2027", url: "https://github.com/tompickup23/ukelections/blob/main/docs/wards-2027-method.md" };

export interface SeatsUp { value: number | null; note: string; source: Sourced | null }

/**
 * Seats up. Where the council's own page or order gives the number, that. Where
 * it does not but every ward is in the locked forecast's ward list, the sum of
 * that list, said to be ours. Otherwise blank.
 */
export function seatsUp(c: Council2027): SeatsUp {
  const total = c.total_seats?.value ?? null;
  const up = c.seats_up?.value ?? null;
  if (up !== null) {
    const note = total === null || total === up ? electsText(c)
      : c.cycle === "All out" ? `${electsText(c)}, which has ${total} seats now` : `${electsText(c)}, which has ${total} seats`;
    return { value: up, note, source: sourced(c.seats_up) };
  }
  const wards = councilForecast2027(c.slug)?.wards ?? [];
  if (wards.length) {
    return {
      value: wards.reduce((n, w) => n + w.seats_up, 0),
      note: `${electsText(c)}, added up from our ward list. The council confirms it in March`,
      source: WARD_LIST,
    };
  }
  return { value: null, note: `${electsText(c)}. We have not found a source for the number`, source: null };
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "4 May 2023", "May 2023" or "2023": as exact as the source was, and no more. */
export function partialDate(iso: string | null | undefined): string {
  const m = String(iso ?? "").match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/);
  if (!m) return "";
  return [m[3] && Number(m[3]), m[2] && MONTHS[Number(m[2]) - 1], m[1]].filter(Boolean).join(" ");
}
/** "30 December 2026", without the weekday. */
export const shortDay = (iso: string): string => longDate(iso).replace(/^\w+ /, "");

/** "Liberal Democrat" on a council's page is "Liberal Democrats" here. */
const CONTROL_WORDS: Record<string, string> = { "Liberal Democrat": "Liberal Democrats" };
export const controlNow = (c: Council2027): string | null => (c.control?.label ? CONTROL_WORDS[c.control.label] ?? c.control.label : null);

/** Control after 7 May 2026, for a council whose own page we could not read. Null unless it held a full round of elections that day. */
export function controlFromResults(slug: string): string | null {
  const row = (loadMay7Control().councils as any[]).find((c) => c.council_slug === slug);
  return row && may2026Seats(slug) ? controlAfterMay2026(row) : null;
}

export const electsText = (c: Council2027): string =>
  c.cycle === "Thirds" ? "A third of the council" : c.cycle === "Halves" ? "Half of the council" : "The whole council";

/* ------------------------------------------------------------------ */
/* Seats held now, in the words of the council's own page               */
/* ------------------------------------------------------------------ */

const NO_PARTY = /^(not parsed|party blank|none \(no party|no group shown|not specified)/i;
const EMPTY_SEAT = /^vacan/i;
const PARTY_WORDS: Array<[RegExp, string]> = [
  [/^labour( (and|&) co-?operative)?( group)?$/i, "Labour"],
  [/^conservatives?( and unionists?)?$/i, "Conservative"],
  [/^(liberal democrats?|lib dem)$/i, "Liberal Democrats"],
  [/^greens?$/i, "Green Party"],
  [/^(reform ?uk|uk reform|reform)$/i, "Reform UK"],
  [/^(snp|national( \(snp\))?)$/i, "SNP"],
  [/^plaid cymru$/i, "Plaid Cymru"],
  [/^restore britain$/i, "Restore Britain"],
  [/^workers party of (great )?britain$/i, "Workers Party of Britain"],
];
/**
 * The national party a label on a council's page plainly names, for its colour
 * only. A mixed or local group is not any party's, so it stays neutral.
 */
export function partyOfLabel(label: string): string | null {
  const plain = label.replace(/^the /i, "").replace(/^(scottish|welsh|wales) /i, "")
    .replace(/ (scotland|wales)$/i, "").replace(/ (party|group)$/i, "").replace(/ party( \(|$)/i, "$1").trim();
  return PARTY_WORDS.find(([words]) => words.test(plain))?.[1] ?? null;
}

export interface SeatRow { label: string; seats: number; colour: string }
/** Most seats first, then alphabetical; empty seats last. Labels are the cited page's own. */
export function seatsNow(c: Council2027): SeatRow[] {
  const rows = new Map<string, number>();
  for (const [raw, n] of Object.entries(c.control?.seat_counts ?? {})) {
    if (!(n > 0)) continue;
    const label = NO_PARTY.test(raw) ? "No party listed" : EMPTY_SEAT.test(raw) ? "Vacant" : raw;
    rows.set(label, (rows.get(label) ?? 0) + n);
  }
  const empty = (label: string) => (label === "Vacant" ? 1 : 0);
  return [...rows]
    .map(([label, seats]) => ({ label, seats, colour: label === "Vacant" ? "var(--border)" : partyColour(partyOfLabel(label) ?? "Independent") }))
    .sort((a, b) => empty(a.label) - empty(b.label) || b.seats - a.seats || a.label.localeCompare(b.label, "en-GB"));
}

export interface LastResult { rows: Array<{ party: string; seats: number }>; seats: number; undeclared: number }
/**
 * Seats won on 7 May 2026, read from the same record as the council page. Null
 * where the council held only a by-election that day, or none.
 */
export function may2026Seats(slug: string): LastResult | null {
  const wards = loadIdentity().wards.filter((w: any) => w.council_slug === slug && w.tier === "local");
  if (!wards.length || wards.every((w: any) => /\.by\.2026-05-07$/.test(w.ballot_paper_id || ""))) return null;
  const wins = (loadMay7Control().councils as any[]).find((c) => c.council_slug === slug)?.may7_wins;
  const rows = Object.entries((wins?.by_party ?? {}) as Record<string, number>)
    .filter(([, n]) => n > 0)
    .map(([party, seats]) => ({ party: partySlugToName(party), seats }))
    .sort((a, b) => b.seats - a.seats || a.party.localeCompare(b.party, "en-GB"));
  if (!rows.length) return null;
  return { rows, seats: rows.reduce((n, r) => n + r.seats, 0), undeclared: wins?.undeclared_seats ?? 0 };
}

/* ------------------------------------------------------------------ */
/* Neighbours                                                          */
/* ------------------------------------------------------------------ */

let _neighbours: Map<string, Set<string>> | null = null;
/**
 * Councils that share a border, by the rule build-seat-geography-links.mjs
 * uses for seats: two outlines with at least two points in common. The file is
 * thinned so that a shared border keeps the same points on each side.
 */
function neighbourCodes(): Map<string, Set<string>> {
  if (_neighbours) return _neighbours;
  const features = JSON.parse(readFileSync(resolve(process.cwd(), "data/geography/lad24-bgc.geojson"), "utf8")).features as any[];
  const atPoint = new Map<string, string[]>();
  for (const f of features) {
    const polys = f.geometry.type === "MultiPolygon" ? f.geometry.coordinates : [f.geometry.coordinates];
    const points = new Set<string>();
    for (const poly of polys) for (const ring of poly) for (const [x, y] of ring) points.add(`${x},${y}`);
    for (const p of points) {
      const at = atPoint.get(p);
      if (at) at.push(f.properties.LAD24CD); else atPoint.set(p, [f.properties.LAD24CD]);
    }
  }
  const shared = new Map<string, number>();
  for (const codes of atPoint.values()) {
    for (const a of codes) for (const b of codes) if (a !== b) shared.set(`${a}|${b}`, (shared.get(`${a}|${b}`) ?? 0) + 1);
  }
  const out = new Map<string, Set<string>>();
  for (const [pair, n] of shared) {
    if (n < 2) continue;
    const [a, b] = pair.split("|");
    out.set(a, (out.get(a) ?? new Set()).add(b));
  }
  return (_neighbours = out);
}

/** Bordering councils that also vote on 6 May 2027, alphabetical. */
export function votingNeighbours(slug: string): Council2027[] {
  const mine = neighbourCodes().get(councilNextRecord(slug)?.lad24cd ?? "");
  if (!mine) return [];
  return LIST.filter((c) => mine.has(councilNextRecord(c.slug)?.lad24cd ?? "")).sort((a, b) => a.name.localeCompare(b.name, "en-GB"));
}

/* ------------------------------------------------------------------ */
/* Title, snippet, summary and card                                    */
/* ------------------------------------------------------------------ */

const firstFit = (forms: string[], limit: number) => forms.find((f) => f.length <= limit) ?? forms[forms.length - 1];

export function council2027Heading(c: Council2027): string {
  return `${councilPhrase(c.name)} election 2027${hasForecast2027(c.slug) ? " forecast" : ""}`;
}

export function council2027Title(c: Council2027): string {
  const lead = `${councilPhrase(c.name)} election 2027`;
  const area = councilAreaNoun(c.name);
  return firstFit(hasForecast2027(c.slug)
    ? [`${lead}: ${area.one} by ${area.one} forecast`, `${lead}: forecast`, `${c.name} election 2027: forecast`]
    : [`${lead}: date, seats and sources`, `${lead}: date and seats`, `${c.name} election 2027`], TITLE_LIMIT);
}

export function council2027Description(c: Council2027): string {
  const f = councilForecast2027(c.slug);
  const body = councilPhrase(c.name);
  if (!f?.forecast) {
    return firstFit([
      `${body} votes on ${longDate(POLLING_DAY_2027)}. See what is up for election, who runs it now and the source for each. We publish no forecast here.`,
      `${body} votes on ${longDate(POLLING_DAY_2027)}. See what is up for election and who runs it now, with sources.`,
    ], DESCRIPTION_LIMIT);
  }
  const area = councilAreaNoun(c.name);
  const scope = f.forecast === f.wards.length ? `all ${f.forecast} ${area.many}` : `${f.forecast} of ${f.wards.length} ${area.many}`;
  const locked = shortDay(wardForecast2027()!.run_date);
  return firstFit([
    `Our prediction for ${scope} on ${body}, 6 May 2027: each party's vote share and who is named first, locked on ${locked}.`,
    `Our prediction for ${scope} on ${body}, 6 May 2027: each party's vote share and who is named first.`,
    `Our prediction for ${scope}, 6 May 2027: each party's vote share and who is named first.`,
  ], DESCRIPTION_LIMIT);
}

export function council2027Lede(c: Council2027): string {
  const f = councilForecast2027(c.slug);
  const up = seatsUp(c);
  return councilElection2027Summary({
    council: c.name,
    nation: c.nation,
    pollingDay: POLLING_DAY_2027,
    thirds: c.cycle === "Thirds",
    seatsUp: up.value,
    area: councilAreaNoun(c.name),
    forecast: f?.forecast ? { wards: f.forecast, first: f.first, close: f.wards.filter(isClose).length } : null,
  }).join(" ");
}

/** One share card per page. The bar counts wards, the page's own first chart, and says it is not seats. */
export function council2027Card(c: Council2027): OgEntry {
  const f = councilForecast2027(c.slug);
  const area = councilAreaNoun(c.name);
  const up = seatsUp(c);
  const base = { slug: `elections/2027/${c.slug}`, accentColour: "#e3d9c3", headline: `${councilPhrase(c.name)} election 2027` };
  if (!f?.forecast) {
    return { ...base, eyebrow: longDate(POLLING_DAY_2027), subline: `${electsText(c)} votes${up.value ? ` · ${up.value} seats up` : ""} · every figure with its source` };
  }
  // The bar holds six parts: past that, the smallest are counted together.
  const rows = f.first.length > 6 ? [...f.first.slice(0, 5), { party: "Others", wards: f.first.slice(5).reduce((n, r) => n + r.wards, 0) }] : f.first;
  return {
    ...base,
    eyebrow: `Forecast for ${longDate(POLLING_DAY_2027)}`,
    shares: rows.map((r) => ({ party: r.party, partyLabel: shortPartyLabel(r.party), pct: r.wards / f.forecast, colour: partyColour(r.party), valueLabel: `${r.wards}` })),
    sharesCaption: `${area.Many} where each party is named first, of ${f.forecast}. ${area.Many}, not seats`,
  };
}
export const council2027Cards = (): OgEntry[] => LIST.map(council2027Card);
