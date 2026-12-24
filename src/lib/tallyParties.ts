/**
 * One page for each party that has stood in OWN_ROW_CONTESTS or more council
 * by-elections in the record: the same rule that gives it a table row.
 *
 * Everything on a page is made here from the contests the tally counts, with
 * the same counting functions, so no figure can differ from the tally table's.
 * Independents and the pooled small groups are not parties and have no page.
 */
import { seatChanges, tallyPeriod } from "../../scripts/lib/byelection-tally.mjs";
import barometer from "../../data/transparency/byelection-barometer.json";
import {
  OWN_ROW_CONTESTS, TALLY_PATH, TIERS, loadTallyData, loadTallyViews, tallyPartyName, tallySource,
  type TallyContest, type TallyData, type TallyView,
} from "./byElectionTally";
import { councilIdentity } from "./councilByElections";
import { archiveYears, isIndexedYear, prettyElectionDate } from "./byElections";
import type { OgEntry } from "./ogEntries";
import { partyHolderCoverage, partyTallyDescription, partyTallySentence, partyTallyTitle, partyTitleName } from "./pageSummaries";
import { partySlug } from "./partySlug";
import { partyColour } from "./predictions";

export const PARTY_INDEX_PATH = `${TALLY_PATH}party/`;
/** The limit on indexed tally and year pages together (the tally research paper, section 7.5). */
export const INDEXED_LIMIT = 16;
/** Indexed party pages are chosen by contests stood in from the 2024 general election, the day after it. */
export const INDEX_FROM = "2024-07-05";
/** A list of latest contests is this long, and longer lists are on the year pages. */
export const LATEST_WON = 20;
export const LATEST_STOOD = 10;
/** Councils shown before the rest fold away. */
export const COUNCILS_SHOWN = 24;

const NOT_PARTIES = new Set(["Independent", "Other"]);
const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const stoodIn = (c: TallyContest, party: string) => c.parties_standing.some((p) => p.party === party);
const wonIn = (c: TallyContest, party: string) => c.winners.filter((w) => w.party === party).length;

export interface PartyCount { stood: number; seats: number; contestsWon: number }
/** Counted by tallyPeriod(), the function behind the tally tables. */
function countOf(list: TallyContest[], party: string, from: string, to: string): PartyCount {
  const row = tallyPeriod(list, { id: party, counts_from: from, end_date: to }, to).parties.find((r: any) => r.party === party);
  return { stood: row?.contests_stood ?? 0, seats: row?.seats ?? 0, contestsWon: row?.contests_won ?? 0 };
}

export interface PartyChanges {
  from: string; coverage: string;
  defended: number; held: number; won: number; gained: number; lost: number; net: number;
  gainedFrom: Array<{ name: string; party: string; seats: number }>;
  lostTo: Array<{ name: string; party: string; seats: number }>;
  /** Seats gained or lost that no source lets us pair with another party. */
  unpairedGained: number; unpairedLost: number;
}

export interface TallyParty extends PartyCount {
  key: string; name: string; slug: string; path: string; indexed: boolean;
  from: string; to: string; first: string; last: string;
  title: string; description: string; h1: string; sentence: string;
  nations: Array<PartyCount & { name: string; sub: boolean }>;
  councils: Array<{ name: string; seats: number; stood: number }>;
  councilsStood: number;
  starts: Array<PartyCount & { label: string; path: string; start: string }>;
  years: Array<PartyCount & { year: string }>;
  changes: PartyChanges | null;
  latestWon: TallyContest[]; latestStood: TallyContest[];
  barometer: string | null;
  /** The names on the ballot papers counted as this party. */
  labels: string[];
  source: string;
  card: OgEntry;
}

function changesFor(party: string, data: TallyData): PartyChanges | null {
  const from = data.holdersFrom;
  if (!from) return null;
  const since = data.contests.filter((c) => c.date >= from && c.date <= data.asAt);
  const stood = since.filter((c) => stoodIn(c, party));
  const known = since.filter((c) => c.defending && (stoodIn(c, party) || c.defending.seats.some((s) => s.party === party)));
  const all = seatChanges(since);
  const row = all.parties.find((r: any) => r.party === party);
  // Six noughts say nothing a reader cannot see above.
  if (!row || (!row.defended && !row.won)) return null;
  const flows = (mine: "from" | "to", other: "from" | "to") => all.flows.filter((f: any) => f[mine] === party)
    .map((f: any) => ({ party: f[other] as string, name: tallyPartyName(f[other]), seats: f.seats as number }))
    .sort((a: any, b: any) => b.seats - a.seats || byText(a.party, b.party));
  const gainedFrom = flows("to", "from");
  const lostTo = flows("from", "to");
  const total = (xs: Array<{ seats: number }>) => xs.reduce((n, x) => n + x.seats, 0);
  const knownStood = known.filter((c) => stoodIn(c, party)).length;
  return {
    from,
    coverage: partyHolderCoverage({ party, from, known: knownStood, stood: stood.length, defendedOnly: known.length - knownStood }),
    defended: row.defended, held: row.won - row.gained, won: row.won, gained: row.gained, lost: row.lost, net: row.net,
    gainedFrom, lostTo, unpairedGained: row.gained - total(gainedFrom), unpairedLost: row.lost - total(lostTo),
  };
}

/** Parties with a page, in alphabetical order. Empty while the main count is not on show. */
export function tallyParties(data: TallyData = loadTallyData(), views: TallyView[] = loadTallyViews()): TallyParty[] {
  if (!views.some((v) => v.main)) return [];
  const from = data.countsFrom;
  const to = data.asAt;
  const inRecord = data.contests.filter((c) => c.date >= from && c.date <= to);
  const stood = new Map<string, TallyContest[]>();
  for (const c of inRecord) {
    for (const key of new Set(c.parties_standing.map((p) => p.party))) stood.set(key, [...(stood.get(key) ?? []), c]);
  }
  const keys = [...stood].filter(([key, list]) => !NOT_PARTIES.has(key) && list.length >= OWN_ROW_CONTESTS).map(([key]) => key).sort((a, b) => a.localeCompare(b, "en-GB"));

  // What is left of the limit after the tally pages, the year pages and the list of parties.
  const others = views.filter((v) => v.indexed).length + archiveYears().filter(isIndexedYear).length + 1;
  const recent = (key: string) => stood.get(key)!.filter((c) => c.date >= INDEX_FROM).length;
  const indexed = new Set(keys.filter((k) => recent(k) >= OWN_ROW_CONTESTS)
    .sort((a, b) => recent(b) - recent(a) || byText(a, b))
    .slice(0, Math.max(0, INDEXED_LIMIT - others)));

  return keys.map((key): TallyParty => {
    const list = [...stood.get(key)!].sort((a, b) => byText(b.date, a.date) || byText(a.council, b.council) || byText(a.ward, b.ward));
    const total = countOf(inRecord, key, from, to);
    const first = list.at(-1)!.date;
    const last = list[0].date;

    const tiers = TIERS.map((t) => ({ name: t.name, sub: !["scottish_council_area", "welsh_principal_area"].includes(t.key), list: inRecord.filter((c) => c.tier === t.key) }));
    const england = { name: "England", sub: false, list: inRecord.filter((c) => c.nation === "England") };
    const nations = [england, ...tiers.filter((t) => t.sub), ...tiers.filter((t) => !t.sub)]
      .map((t) => ({ name: t.name, sub: t.sub, ...countOf(t.list, key, from, to) }))
      .filter((t) => t.stood > 0);

    const councils = new Map<string, { name: string; seats: number; stood: number }>();
    for (const c of list) {
      // Newest first, so a council keeps its latest name.
      const body = councilIdentity(c);
      const row = councils.get(body.key) ?? { name: body.name ?? c.council, seats: 0, stood: 0 };
      row.stood += 1;
      row.seats += wonIn(c, key);
      councils.set(body.key, row);
    }

    const years = [];
    for (let y = Number(first.slice(0, 4)); y <= Number(to.slice(0, 4)); y += 1) {
      years.push({ year: String(y), ...countOf(inRecord, key, `${y}-01-01`, `${y}-12-31`) });
    }

    const starts = views.filter((v) => v.indexed).map((v) => {
      const row = v.rows.find((r) => r.party === key);
      return { label: v.short, path: v.path, start: v.period.start_date, stood: row?.contestsStood ?? 0, seats: row?.seats ?? 0, contestsWon: row?.contestsWon ?? 0 };
    }).sort((a, b) => byText(a.start, b.start));

    const slug = partySlug(key);
    const path = `${PARTY_INDEX_PATH}${slug}/`;
    const summary = { party: key, from, to, first, last, ...total };
    const source = tallySource(from);
    const card: OgEntry = {
      slug: path.replace(/^\/|\/$/g, ""),
      eyebrow: `${partyTitleName(key)} at council by-elections`,
      headline: `${total.stood.toLocaleString("en-GB")} contests stood in, ${total.seats.toLocaleString("en-GB")} ${total.seats === 1 ? "seat" : "seats"} won`,
      points: years.map((y) => ({ label: y.year, value: y.seats, valueLabel: String(y.seats), subLabel: y.stood.toLocaleString("en-GB") })),
      subline: `Seats won ${years.length > 1 ? "each year" : `in ${years[0].year}`} to ${prettyElectionDate(to)}. Small figures: contests stood in`,
      accentColour: "#e3d9c3",
      footerNote: "Source: Democracy Club, Local Elections Archive Project",
    };

    return {
      key, name: key, slug, path, indexed: indexed.has(key), from, to, first, last, ...total,
      title: partyTallyTitle(key), description: partyTallyDescription(summary),
      h1: `${partyTitleName(key)}: council by-elections`,
      sentence: partyTallySentence(summary),
      nations,
      councils: [...councils.values()].filter((c) => c.seats > 0).sort((a, b) => b.seats - a.seats || byText(a.name, b.name)),
      councilsStood: councils.size,
      starts, years,
      changes: changesFor(key, data),
      latestWon: list.filter((c) => wonIn(c, key) > 0).slice(0, LATEST_WON),
      latestStood: list.slice(0, LATEST_STOOD),
      barometer: (barometer.parties_shown as string[]).includes(key) ? `/by-elections/barometer/#barometer-${slug}` : null,
      labels: [...new Set(list.flatMap((c) => c.parties_standing.filter((p) => p.party === key).map((p) => p.label)))].sort((a, b) => a.localeCompare(b, "en")),
      source, card,
    };
  });
}

let _parties: TallyParty[] | null = null;
export const loadTallyParties = () => (_parties ??= tallyParties());

let _paths: Map<string, string> | null = null;
/** The page for a table row's party, or null where it has none. */
export const partyPagePath = (party: string) => (_paths ??= new Map(loadTallyParties().map((p) => [p.key, p.path]))).get(party) ?? null;

/** Sitemap paths: the list of parties and the indexed party pages. */
export const getTallyPartyPaths = () => (loadTallyParties().length
  ? [PARTY_INDEX_PATH, ...loadTallyParties().filter((p) => p.indexed).map((p) => p.path)] : []);

/**
 * Every other name on a ballot paper, for the list of parties: names with their
 * own page are left out, and so is the plain description "Independent".
 */
export function smallerNames(data: TallyData = loadTallyData(), parties: TallyParty[] = loadTallyParties()) {
  const paged = new Set(parties.map((p) => p.key));
  const rows = new Map<string, { label: string; independent: boolean; stood: number; seats: number }>();
  for (const c of data.contests.filter((x) => x.date >= data.countsFrom && x.date <= data.asAt)) {
    const seen = new Set<string>();
    for (const p of c.parties_standing) {
      if (paged.has(p.party) || p.label === "Independent" || seen.has(p.label)) continue;
      seen.add(p.label);
      const row = rows.get(p.label) ?? { label: p.label, independent: p.party === "Independent", stood: 0, seats: 0 };
      row.stood += 1;
      row.seats += c.winners.filter((w) => w.label === p.label).length;
      rows.set(p.label, row);
    }
  }
  const all = [...rows.values()].sort((a, b) => a.label.localeCompare(b.label, "en"));
  return { others: all.filter((r) => !r.independent), independents: all.filter((r) => r.independent) };
}
