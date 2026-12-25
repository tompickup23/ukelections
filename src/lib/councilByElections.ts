/**
 * One council's by-elections from the tally record, for its page under /seats/.
 *
 * The record files each contest under a council slug. A page takes a contest
 * only where the body that held it is certainly the body the page is about:
 * the same slug, another spelling of it, or an earlier name of the same
 * council. Every other contest is in one of the lists below, with the reason,
 * and a test fails if a contest is in neither. Nothing is moved to a successor
 * council.
 */
import { loadTallyData, contestPages, seatOutcome, type TallyContest, type TallyData } from "./byElectionTally";
import { seatChanges } from "../../scripts/lib/byelection-tally.mjs";
import { councilByElectionSummary } from "./pageSummaries";

/** Below this many contests there is no chart and no count by party. */
export const MIN_COUNCIL_CONTESTS = 5;

/** Record slugs that are another spelling of a page's slug. */
export const SPELLINGS: Record<string, string> = {
  edinburgh: "city-of-edinburgh",
  "folkestone-hythe": "folkestone-and-hythe",
  "na-h-eileanan-an-iar": "na-h-eileanan-siar",
  "rhondda-cynon-taff": "rhondda-cynon-taf",
  "the-vale-of-glamorgan": "vale-of-glamorgan",
};

/** The same council under an earlier name. */
export const EARLIER_NAMES: Record<string, { page: string; name: string }> = {
  shepway: { page: "folkestone-and-hythe", name: "Shepway" },
};

/**
 * County councils wound up when a new single council took the county's name
 * (SI 2018/648, article 8; SI 2019/957, article 4). The page is the new
 * council's, so the county council's contests are not counted on it.
 */
export const FORMER_COUNTIES: Record<string, string> = {
  buckinghamshire: "2020-04-01",
  dorset: "2019-04-01",
};

/**
 * County councils that carried on as the single council when their districts
 * were abolished (SI 2022/328 and 2022/329). Their county contests are the
 * same council's, and the page says which they were.
 */
export const CONTINUING_COUNTIES: Record<string, string> = {
  "north-yorkshire": "2023-04-01",
  somerset: "2023-04-01",
};

/** County councils the site has no page for. */
export const COUNTIES_WITHOUT_PAGE = [
  "cambridgeshire", "derbyshire", "devon", "kent", "lancashire", "leicestershire",
  "lincolnshire", "nottinghamshire", "oxfordshire", "staffordshire", "warwickshire", "worcestershire",
];

/** Councils since abolished or merged into another, with no page. */
export const ABOLISHED_WITHOUT_PAGE = [
  "allerdale", "aylesbury-vale", "barrow-in-furness", "bournemouth", "carlisle", "chiltern", "christchurch",
  "copeland", "corby", "craven", "cumbria", "daventry", "east-dorset", "east-northamptonshire", "eden",
  "forest-heath", "hambleton", "harrogate", "kettering", "mendip", "north-dorset", "northampton",
  "northamptonshire", "poole", "richmondshire", "ryedale", "scarborough", "sedgemoor", "selby",
  "somerset-west-and-taunton", "south-bucks", "south-lakeland", "south-northamptonshire", "south-somerset",
  "st-edmundsbury", "suffolk-coastal", "taunton-deane", "waveney", "wellingborough", "west-dorset",
  "west-somerset", "weymouth-and-portland",
];

export type Remainder = "former-county" | "county-without-page" | "abolished";

/** The page a contest belongs on, or why it belongs on none. */
export function placeContest(c: Pick<TallyContest, "council_slug" | "date">): { page: string; remainder: null } | { page: null; remainder: Remainder } {
  const slug = c.council_slug;
  if (FORMER_COUNTIES[slug] && c.date < FORMER_COUNTIES[slug]) return { page: null, remainder: "former-county" };
  if (COUNTIES_WITHOUT_PAGE.includes(slug)) return { page: null, remainder: "county-without-page" };
  if (ABOLISHED_WITHOUT_PAGE.includes(slug)) return { page: null, remainder: "abolished" };
  return { page: SPELLINGS[slug] ?? EARLIER_NAMES[slug]?.page ?? slug, remainder: null };
}

/**
 * One key and one name for the body that held a contest, for lists of councils:
 * spellings and earlier names join, and a former county council stays apart
 * from the council that took its name. Null name means the record's own.
 */
export function councilIdentity(c: Pick<TallyContest, "council_slug" | "date" | "council">): { key: string; name: string | null } {
  const slug = c.council_slug;
  if (FORMER_COUNTIES[slug] && c.date < FORMER_COUNTIES[slug]) {
    return { key: `${slug}:former-county`, name: `${c.council.replace(/ (County )?Council$/, "")} County Council (former)` };
  }
  return { key: SPELLINGS[slug] ?? EARLIER_NAMES[slug]?.page ?? slug, name: null };
}

let _byPage: { data: TallyData; map: Map<string, TallyContest[]> } | null = null;
function byPage(data: TallyData): Map<string, TallyContest[]> {
  if (_byPage?.data === data) return _byPage.map;
  const map = new Map<string, TallyContest[]>();
  for (const c of data.contests) {
    if (c.date > data.asAt) continue;
    const { page } = placeContest(c);
    if (page) map.set(page, [...(map.get(page) || []), c]);
  }
  for (const list of map.values()) list.sort((a, b) => b.date.localeCompare(a.date) || a.ward.localeCompare(b.ward, "en-GB"));
  _byPage = { data, map };
  return map;
}

export interface PartySeats {
  /** A key partyColour() takes: the party, or the ballot label of a smaller one. */
  party: string;
  seats: number;
  stood: number;
}

export interface CouncilRecord {
  /** Newest first. */
  contests: TallyContest[];
  seats: number;
  from: string; to: string; asAt: string;
  ranked: boolean;
  /** Every party that stood, most seats first, then alphabetical. */
  parties: PartySeats[];
  years: string[];
  sentences: string[];
  /** Whether any contest here has a previous holder on record. */
  holders: boolean;
}

function partySeats(contests: TallyContest[]): PartySeats[] {
  const rows = new Map<string, PartySeats>();
  const row = (p: { party: string; label: string }) => {
    const party = p.party === "Other" ? p.label : p.party;
    if (!rows.has(party)) rows.set(party, { party, seats: 0, stood: 0 });
    return rows.get(party)!;
  };
  for (const c of contests) {
    for (const r of new Set(c.parties_standing.map(row))) r.stood += 1;
    for (const w of c.winners) row(w).seats += 1;
  }
  return [...rows.values()].sort((a, b) => b.seats - a.seats || a.party.localeCompare(b.party, "en-GB"));
}

/** Null where the record holds no contest for this page. */
export function councilRecord(page: string, councilName: string, data: TallyData = loadTallyData()): CouncilRecord | null {
  const contests = byPage(data).get(page);
  if (!contests?.length) return null;
  const from = contests.at(-1)!.date;
  const to = contests[0].date;
  const seats = contests.reduce((n, c) => n + c.seats, 0);
  const ranked = contests.length >= MIN_COUNCIL_CONTESTS;

  // Seats by the winner's own party key, so the sentence never prints a ballot label.
  const won = new Map<string, number>();
  for (const c of contests) for (const w of c.winners) won.set(w.party, (won.get(w.party) || 0) + 1);

  const known = contests.filter((c) => c.defending);
  const change = known.length ? seatChanges(known) : null;
  const countyUntil = CONTINUING_COUNTIES[page];
  const formerUntil = FORMER_COUNTIES[page];
  const earlier = Object.values(EARLIER_NAMES).find((e) => e.page === page);

  return {
    contests, seats, from, to, asAt: data.asAt, ranked,
    parties: partySeats(contests),
    years: [...new Set(contests.map((c) => c.date.slice(0, 4)))],
    holders: known.length > 0,
    sentences: councilByElectionSummary({
      council: councilName.replace(/ Council$/, ""),
      contests: contests.length, seats, from, to,
      won: ranked ? [...won].map(([party, n]) => ({ party, seats: n })) : null,
      changes: change && data.holdersFrom
        ? {
            from: data.holdersFrom > from ? data.holdersFrom : from, to,
            contests: known.length,
            // Contests polled inside the stretch the figures cover.
            of: contests.filter((c) => c.date >= data.holdersFrom!).length,
            held: change.held, changed: change.changed,
          }
        : null,
      countyUntil: countyUntil ? { date: countyUntil, contests: contests.filter((c) => c.date < countyUntil).length } : null,
      leftOutBefore: formerUntil
        ? { date: formerUntil, contests: data.contests.filter((c) => c.council_slug === page && c.date < formerUntil).length }
        : null,
      earlierName: earlier
        ? { name: earlier.name, contests: contests.filter((c) => EARLIER_NAMES[c.council_slug]).length }
        : null,
    }),
  };
}

export interface CouncilContestRow {
  id: string; date: string; ward: string; wardHref: string | null; resultHref: string | null;
  winners: Array<{ party: string; seats: number }>;
  outcome: string | null;
}

/** The list's rows. `wards` is the ward slugs that have a page under this council. */
export function councilContestRows(record: CouncilRecord, page: string, wards: Set<string>, pages = contestPages()): CouncilContestRow[] {
  return record.contests.map((c) => {
    const winners = new Map<string, number>();
    for (const w of c.winners) {
      const party = w.party === "Other" ? w.label : w.party;
      winners.set(party, (winners.get(party) || 0) + 1);
    }
    return {
      id: c.ballot_paper_id, date: c.date, ward: c.ward,
      wardHref: wards.has(c.ward_slug) ? `/seats/${page}/${c.ward_slug}/` : null,
      resultHref: pages.get(c.ballot_paper_id) ?? null,
      winners: [...winners].map(([party, seats]) => ({ party, seats })),
      outcome: seatOutcome(c),
    };
  });
}
