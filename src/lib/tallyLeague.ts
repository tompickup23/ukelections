/**
 * The league table on a tally page: seats won, lost and gained by every party,
 * or the same net figure beside what national polls pointed to.
 *
 * Runs at build time and in the browser, like tallyOverTime.ts, and is drawn by
 * the same functions in both, so a table for chosen dates is the page's own
 * table with other dates. The saved picture (tallyCard.ts) reads the same rows.
 *
 * One scale for both views: seats gained less seats lost, which is seats won
 * less seats defended. The polls side is expected seats less seats defended.
 */
import { dayAfter, seatChanges } from "../../scripts/lib/byelection-tally.mjs";
import { spread, usualRange } from "../../scripts/lib/expected-seats.mjs";
import { countRange, dayNumber, decodeDays, esc, isoOf, longDate, signed, startOf, type DayCount, type SeriesContest, type TallySeries } from "./tallyOverTime";

export const OTHER = "Other";
/** A party that won, gained and lost nothing has a row only if it stood in this part of the contests. */
export const ROW_SHARE = 1 / 20;

export interface Lane { key: string; name: string; colour: string }
/** What the table needs beyond the chart's series. Made by leagueSeries() in tallyOverTimeData.ts. */
export interface LeagueSeries {
  /** First day of the record of previous holders. */
  holdersFrom: string | null;
  /** Contests to this day also rest on the Local Elections Archive Project. */
  archiveTo: string;
  /** Names in the table, by party, where they differ from the party's key. */
  names: Record<string, string>;
  /** Pages, by party. */
  pages: Record<string, string>;
  /** "since the May 2026 elections", by the id of an open-ended start. */
  asks: Record<string, string>;
  polls: {
    /** A view against the polls needs this part of its contests to have a chance worked out. */
    minCoverage: number;
    /** A party with fewer seats than this, won and expected, joins the last row. */
    ownRow: number;
    /** The pooled lane is first, and holds any party that has no lane. */
    lanes: Lane[];
    /** See encodeChances(). */
    contests: string;
  } | null;
}

/* ------------------------------------------------------------------ */
/* The chances, packed                                                 */
/* ------------------------------------------------------------------ */

/** Lanes are places in LeagueSeries.polls.lanes. */
export interface Chances { chances: Array<[lane: number, chance: number]>; won: number[]; held: number[] }

/**
 * One entry for each contest with a chance, in the order of decodeDays(): the
 * step from the last such contest in base 36, a bar, then one character for
 * each lane and three for its chance in ten thousandths. The last lane has no
 * chance written: it holds what is left. The lanes of the winners and of the
 * seats defended follow, after a bar each, where the contest's own parties do
 * not give them: see leagueContests().
 */
export function encodeChances(contests: Array<Chances | null>): string {
  let last = -1;
  return contests.flatMap((c, i) => {
    if (!c) return [];
    const step = i - last;
    last = i;
    const lanes = (xs: number[]) => xs.map((x) => x.toString(36)).join("");
    return [`${step.toString(36)}|${c.chances.map(([lane, q], k) => lane.toString(36) + (k === c.chances.length - 1 ? "" : Math.round(q * 10_000).toString(36).padStart(3, "0"))).join("")}|${lanes(c.won)}|${lanes(c.held)}`];
  }).join(",");
}
export function decodeChances(text: string): Map<number, Chances> {
  let i = -1;
  const lanes = (s: string) => [...s].map((x) => parseInt(x, 36));
  return new Map(text.split(",").filter(Boolean).map((entry) => {
    const [step, chances, won, held] = entry.split("|");
    i += parseInt(step, 36);
    const given = (chances.match(/.{4}/g) ?? []).map((x): [number, number] => [parseInt(x[0], 36), parseInt(x.slice(1), 36)]);
    const left = 10_000 - given.reduce((n, [, q]) => n + q, 0);
    return [i, { chances: [...given, [parseInt(chances.at(-1)!, 36), left] as [number, number]].map(([lane, q]): [number, number] => [lane, Math.max(0, q) / 10_000]), won: lanes(won), held: lanes(held) }];
  }));
}

export interface LeagueContest extends SeriesContest { chances: Chances | null }
export function leagueContests(series: TallySeries): LeagueContest[] {
  const chances = decodeChances(series.league?.polls?.contests ?? "");
  const lanes = series.league?.polls?.lanes.map((l) => l.key) ?? [];
  const laneFor = (p: { party: string }) => Math.max(0, lanes.indexOf(p.party));
  return decodeDays(series).flatMap((d) => d.contests).map((c, i) => {
    const q = chances.get(i);
    return { ...c, chances: q ? { ...q, won: q.won.length ? q.won : c.winners.map(laneFor), held: q.held.length ? q.held : (c.defending?.seats ?? []).map(laneFor) } : null };
  });
}

/* ------------------------------------------------------------------ */
/* Order                                                               */
/* ------------------------------------------------------------------ */

/** How a party reads in the table, where that is not its name in the record. */
const TABLE_NAMES: Record<string, string> = { Conservative: "Conservatives", Independent: "Independents", Other: "Other parties" };
export const tableName = (key: string) => TABLE_NAMES[key] ?? key;
/** Long ballot names, for a picture's name column. */
const SHORT_NAMES: Record<string, string> = {
  "Trade Unionist and Socialist Coalition": "TUSC", "UK Independence Party (UKIP)": "UKIP", "Workers Party of Britain": "Workers Party",
  "Women's Equality Party": "Women's Equality", "Scottish Family Party": "Scottish Family",
};
export const pictureName = (key: string) => SHORT_NAMES[key] ?? tableName(key);

const byText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export const isGroup = (key: string) => key === "Independent" || key === OTHER;
/** Most first by net, then by seats won, then by name. Independents and pooled groups are not a party, so they follow the parties. */
export const inOrder = <R extends { key: string; won: number; net: number | null }>(rows: R[], ranked: boolean): R[] => [...rows].sort((a, b) =>
  Number(isGroup(a.key)) - Number(isGroup(b.key))
  || (ranked ? (b.net ?? 0) - (a.net ?? 0) || b.won - a.won : 0)
  || byText(a.key, b.key));
export const hasRow = (r: { won: number; gained: number | null; lost: number | null; stood: number }, contests: number) =>
  Boolean(r.won || r.gained || r.lost) || (r.stood > 0 && r.stood >= contests * ROW_SHARE);

/* ------------------------------------------------------------------ */
/* Counting                                                            */
/* ------------------------------------------------------------------ */

export interface LeagueRow { key: string; name: string; colour: string; won: number; stood: number; gained: number | null; lost: number | null; net: number | null }
export interface PollsRow {
  key: string; name: string; colour: string; won: number; held: number;
  /** Seats the chances add up to, to one place. */
  expected: number;
  /** Seats won less seats defended, and expected less defended. */
  net: number; polls: number;
  /** Net seats that hold the middle nine tenths of outcomes, if the chances were right. */
  low: number; high: number;
}
export interface League {
  start: string; end: string; contests: number; seats: number;
  /** Contests whose previous holder is on record. */
  known: number;
  /** False where the dates start before the record of previous holders. */
  changes: boolean;
  /** Contests the order rests on, and whether that is enough for one. */
  basis: number; ranked: boolean;
  rows: LeagueRow[]; rest: string[];
  flows: Array<{ from: string; to: string; seats: number }>;
  polls: PollsRow[] | null;
  /** Contests with a chance, and those of them with a known holder too. */
  covered: number; used: number;
}
export type TableView = "net" | "polls";

const covers = (c: LeagueContest) => c.chances !== null;
const usable = (c: LeagueContest) => c.chances !== null && Boolean(c.defending);

function pollsRows(used: LeagueContest[], polls: NonNullable<LeagueSeries["polls"]>): PollsRow[] {
  const total = polls.lanes.map(() => ({ won: 0, held: 0, expected: 0 }));
  for (const c of used) {
    for (const [lane, q] of c.chances!.chances) total[lane].expected += q * c.seats;
    for (const lane of c.chances!.won) total[lane].won += 1;
    for (const lane of c.chances!.held) total[lane].held += 1;
  }
  const other = polls.lanes.findIndex((l) => l.key === OTHER);
  const own = total.map((t, i) => i !== other && Math.max(t.won, t.expected) >= polls.ownRow);
  const rowOf = (lane: number) => (own[lane] ? lane : other);
  return polls.lanes.flatMap((lane, i): PollsRow[] => {
    if (rowOf(i) !== i) return [];
    const parts = total.filter((_, j) => rowOf(j) === i);
    const sum = (key: "won" | "held" | "expected") => parts.reduce((n, t) => n + t[key], 0);
    const [won, held] = [sum("won"), sum("held")];
    // One decimal, taken once, so every printed difference is the printed figures' difference.
    const expected = Math.round(sum("expected") * 10) / 10;
    if (!won && !held && !expected) return [];
    const [low, high] = usualRange(spread(used.map((c) => ({
      seats: c.seats, chance: Math.min(1, c.chances!.chances.filter(([j]) => rowOf(j) === i).reduce((n, [, q]) => n + q, 0)),
    })))) as [number, number];
    return [{ key: lane.key, name: lane.name, colour: lane.colour, won, held, expected, net: won - held, polls: Math.round((expected - held) * 10) / 10, low: low - held, high: high - held }];
  });
}

export function leagueOf(series: TallySeries, days: DayCount[], contests: LeagueContest[], start: string, end: string): League {
  const info = series.league!;
  const list = contests.filter((c) => c.date > start && c.date <= end);
  const range = countRange(series, days, start, end);
  const changes = Boolean(info.holdersFrom && range.known && dayAfter(start) >= info.holdersFrom);
  const basis = changes ? range.known : range.contests;
  const ranked = basis >= series.minContests;
  const all = series.parties.map((p, i): LeagueRow => {
    const c = range.parties[i];
    return {
      key: p.key, name: info.names[p.key] ?? p.key, colour: p.colour, won: c.seats, stood: c.contestsStood,
      gained: changes ? c.gained : null, lost: changes ? c.lost : null, net: changes ? c.net : null,
    };
  });
  const covered = list.filter(covers).length;
  const used = list.filter(usable);
  const enough = info.polls && used.length >= series.minContests && covered >= info.polls.minCoverage * list.length;
  return {
    start, end, contests: range.contests, seats: range.seats, known: range.known, changes, basis, ranked,
    rows: inOrder(all.filter((r) => hasRow(r, range.contests)), ranked),
    rest: all.filter((r) => r.stood && !hasRow(r, range.contests)).map((r) => r.name).sort(byText),
    flows: changes ? seatChanges(list).flows : [],
    polls: enough ? inOrder(pollsRows(used, info.polls!), true) : null,
    covered, used: used.length,
  };
}

/** The earliest start, as a day to count after, from which the polls view can be drawn up to `end`. */
export function pollsFrom(series: TallySeries, contests: LeagueContest[], end: string): string | null {
  const polls = series.league?.polls;
  if (!polls) return null;
  const list = contests.filter((c) => c.date <= end);
  let [all, covered, used] = [0, 0, 0];
  let found: string | null = null;
  for (let i = list.length - 1; i >= 0; i -= 1) {
    all += 1;
    covered += Number(covers(list[i]));
    used += Number(usable(list[i]));
    if (list[i - 1]?.date === list[i].date) continue;
    if (used >= series.minContests && covered >= polls.minCoverage * all) found = isoOf(dayNumber(list[i].date) - 1);
  }
  return found;
}

/* ------------------------------------------------------------------ */
/* Words                                                               */
/* ------------------------------------------------------------------ */

const num = (n: number) => n.toLocaleString("en-GB");
export const signedTenth = (n: number) => (n.toFixed(1).replace("-", "") === "0.0" ? "0.0" : `${n > 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}`);

/** The heading of a table or picture, by rule. It never names a party. */
export const headingFor = (view: TableView, changes: boolean, when: string) =>
  `${view === "polls" ? "Council seats against the polls" : changes ? "Council seats gained and lost" : "Council seats won"}${view === "net" && /^[a-z]/.test(when) ? "" : ","} ${when}`;
export function leagueTitle(series: TallySeries, l: League, view: TableView): string {
  const at = startOf(series, l);
  const ask = at && series.league!.asks[at.id];
  const first = longDate(dayAfter(l.start));
  return headingFor(view, l.changes, ask || (l.end === series.last ? `from ${first}` : `${first} to ${longDate(l.end)}`));
}
export const leagueSpan = (l: League, view: TableView) => {
  // The polls view leaves some contests out, so it never gives its own number as all that were held.
  const part = view === "polls" && l.polls && l.used < l.contests ? `${num(l.used)} of ` : "";
  return `${part}${num(l.contests)} council ${l.contests === 1 ? "by-election" : "by-elections"}, ${longDate(dayAfter(l.start))} to ${longDate(l.end)}`;
};

/** Anything a reader must know before reading the order. */
export function leagueNote(series: TallySeries, l: League): string {
  if (!l.contests) return "No council by-election is on our record in these dates.";
  if (!l.ranked) return `${l.basis === 1 ? "One contest is" : `${num(l.basis)} contests are`} too few to compare parties, so they are listed in alphabetical order.`;
  return "";
}
/** Why the polls view is empty, in one sentence. */
export function pollsReason(series: TallySeries, l: League): string {
  const polls = series.league!.polls;
  if (!polls) return "The comparison with the polls is not available.";
  if (l.contests < series.minContests) return `This comparison needs at least ${series.minContests} by-elections, and these dates have ${num(l.contests)}.`;
  if (l.covered < polls.minCoverage * l.contests) {
    return `Only ${Math.floor((100 * l.covered) / l.contests)}% of these by-elections can be compared with the polls, and we ask for ${Math.round(100 * polls.minCoverage)}%. The rest were in wards with no comparable earlier result.`;
  }
  return `This comparison needs at least ${series.minContests} by-elections where we know who held the seat, and these dates have ${num(l.used)}.`;
}
export const NET_KEY = "Net is seats gained less seats lost.";
/** The rule in inOrder(), said wherever an order is drawn. */
const orderKey = (by: string) => `Parties are listed by ${by}, with independents and other parties last.`;
/** Goes with expected seats wherever they are shown: the page, the picture and each contest. One line of the picture holds about 70 characters. */
export const ADJUSTED = "We cut strong favourites' chances in December 2026, after the results.";
export const POLLS_KEY: Array<[mark: "dot" | "tick" | "band", text: string]> = [
  ["dot", "Result: seats gained less seats lost."],
  ["tick", "What national polls pointed to."],
  ["band", "If the polls were right, nine in ten results would fall here."],
];
/** What the figures rest on. */
export function leagueBasis(series: TallySeries, l: League, view: TableView): string {
  if (view === "polls") {
    return `Covers the ${num(l.used)} of ${num(l.contests)} by-elections with a comparable earlier result and a known previous holder, so net figures can differ from the other table. A party with fewer than ${series.league!.polls!.ownRow} seats, won and expected, is counted with other parties. ${ADJUSTED} Polls: Great Britain polls listed on Wikipedia.`;
  }
  const { holdersFrom } = series.league!;
  const early = holdersFrom && dayAfter(l.start) < holdersFrom;
  const said = [
    l.changes && `Gains and losses are against the party the member sat for when the seat fell vacant, known for ${num(l.known)} of ${num(l.contests)} contests.`,
    !l.changes && l.contests && (early
      ? `Our record of who held each seat before begins on ${longDate(holdersFrom)}, so gains and losses are not given for these dates.`
      : "We do not know who held these seats before, so gains and losses are not given."),
    l.rest.length && `Also stood, without winning ${l.changes ? "or losing " : ""}a seat: ${l.rest.join(", ")}.`,
  ];
  return said.filter(Boolean).join(" ");
}

/* ------------------------------------------------------------------ */
/* Drawing                                                             */
/* ------------------------------------------------------------------ */

/** The largest gain or loss, so both sides of a bar share one scale. */
export const barTop = (rows: LeagueRow[]) => Math.max(1, ...rows.flatMap((r) => (r.net === null ? [r.won] : [r.gained!, r.lost!])));
/** The ends of the polls scale, always holding nought. */
export function pollsScale(rows: PollsRow[]): [number, number] {
  const all = rows.flatMap((r) => [r.low, r.high, r.net, r.polls]);
  const [low, high] = [Math.min(0, ...all), Math.max(0, ...all)];
  const room = (high - low) * 0.05;
  return [low - room, high + room];
}

const pc = (x: number) => `${(100 * x).toFixed(1)}%`;
const bar = (r: LeagueRow, top: number) => (r.net === null
  ? `<i class="tl-gain" style="left:0;width:${pc(r.won / top)};background:${r.colour}"></i>`
  : `<i class="tl-loss" style="right:50%;width:${pc(r.lost! / top / 2)};background:color-mix(in srgb, ${r.colour} 25%, var(--surface))"></i><i class="tl-gain" style="left:50%;width:${pc(r.gained! / top / 2)};background:${r.colour}"></i><i class="tl-nought" style="left:50%"></i>`);
const dots = (r: PollsRow, [low, high]: [number, number]) => {
  const x = (v: number) => (v - low) / (high - low);
  return `<i class="tl-nought" style="left:${pc(x(0))}"></i><i class="tl-band-mark" style="left:${pc(x(r.low))};width:${pc(x(r.high) - x(r.low))}"></i>`
    + `<i class="tl-tick" style="left:${pc(x(r.polls))}"></i><i class="tl-dot" style="left:${pc(x(r.net))};background:${r.colour}"></i>`;
};

function flowsOf(series: TallySeries, l: League, key: string): string {
  const names = series.league!.names;
  const say = (mine: "from" | "to", theirs: "from" | "to") => l.flows.filter((f) => f[mine] === key && f[theirs] !== key).map((f) => `${esc(names[f[theirs]] ?? f[theirs])} ${num(f.seats)}`).join(", ");
  const own = l.flows.filter((f) => f.from === key && f.to === key).reduce((n, f) => n + f.seats, 0);
  return `<p><b>Gained from</b> ${say("to", "from") || "nobody"}</p><p><b>Lost to</b> ${say("from", "to") || "nobody"}</p>${own ? `<p>${num(own)} passed between two groups that share this row.</p>` : ""}`;
}
const seats = (n: number) => `${num(n)} ${n === 1 ? "seat" : "seats"}`;
const sumOf = (r: PollsRow) => `<p>Won ${seats(r.won)}, defending ${num(r.held)}: net ${signed(r.net)}. The polls pointed to ${r.expected.toFixed(1)}, which is ${signedTenth(r.polls)}.</p>`;

/** Without `live` a name links to the party's page. With it a name is a button that opens the row, and the link is inside. */
export interface Drawn { live: boolean; open?: string | null }
export function renderLeague(series: TallySeries, l: League, view: TableView, { live, open = null }: Drawn): string {
  const rows: Array<LeagueRow | PollsRow> = view === "polls" ? l.polls ?? [] : l.rows;
  if (!rows.length) return "";
  const { pages } = series.league!;
  const top = barTop(l.rows);
  const scale = pollsScale(l.polls ?? []);
  const wins = view === "net" && !l.changes;
  const head = view === "polls"
    ? ["Polls", "Result"] : wins ? ["Won", "Stood in"] : ["Won", "Lost", "Gained", "Net"];
  const chart = (inner: string) => `<td class="tl-chart" aria-hidden="true"><span>${inner}</span></td>`;
  const heads = head.map((h) => `<th scope="col">${h}</th>`);
  // The drawing sits between what was lost and what was gained.
  heads.splice(view === "net" && !wins ? 2 : 0, 0, `<td class="tl-chart" aria-hidden="true"></td>`);
  const body = rows.map((r, i) => {
    const isOpen = live && open === r.key;
    const note = "stood" in r && !wins ? `<small>stood in ${num(r.stood)}</small>` : "";
    const label = `<span>${esc(r.name)}${note}</span>`;
    const swatch = `<i style="background:${r.colour}"></i>`;
    const name = live
      ? `<button type="button" class="tl-name" data-row="${esc(r.key)}" aria-expanded="${isOpen}">${swatch}${label}</button>`
      : `<span class="tl-name">${swatch}${pages[r.key] ? `<span><a href="${pages[r.key]}">${esc(r.name)}</a>${note}</span>` : label}</span>`;
    const cells = "polls" in r
      ? `${chart(dots(r, scale))}<td>${signedTenth(r.polls)}</td><td class="tl-net">${signed(r.net)}</td>`
      : wins
        ? `${chart(bar(r, top))}<td class="tl-net">${num(r.won)}</td><td>${num(r.stood)}</td>`
        : `<td>${num(r.won)}</td><td>${num(r.lost!)}</td>${chart(bar(r, top))}<td>${num(r.gained!)}</td><td class="tl-net">${signed(r.net!)}</td>`;
    const group = isGroup(r.key) && !isGroup(rows[i - 1]?.key ?? "");
    const inside = "polls" in r ? sumOf(r) : l.changes ? flowsOf(series, l, r.key) : "";
    const page = pages[r.key] ? `<p><a href="${pages[r.key]}">${esc(r.name)}: every start date, council and contest</a></p>` : "";
    return `<tr${group ? ' class="tl-group"' : ""} data-key="${esc(r.key)}"><th scope="row">${name}</th>${cells}</tr>`
      + (isOpen ? `<tr class="tl-more"><td colspan="${heads.length + 1}">${inside}${page || (inside ? "" : `<p>Stood in ${num((r as LeagueRow).stood)} contests.</p>`)}</td></tr>` : "");
  }).join("");
  return `<table class="tl-table tl-${wins ? "won" : view}"><caption class="tl-hide">${esc(leagueTitle(series, l, view))}. ${esc(leagueSpan(l, view))}</caption>`
    + `<thead><tr><th scope="col">Party</th>${heads.join("")}</tr></thead><tbody>${body}</tbody></table>`;
}

/** Everything under the band for one view: the note, the table, how to read it and what it rests on. */
export function renderPanel(series: TallySeries, l: League, view: TableView, contests: LeagueContest[], drawn: Drawn): string {
  if (view === "polls" && !l.polls) {
    const from = l.contests >= series.minContests ? pollsFrom(series, contests, l.end) : null;
    const offer = from && from > l.start
      ? drawn.live ? ` <button type="button" class="tl-offer" data-from="${from}">Count from ${longDate(dayAfter(from))}</button>` : ` It can be drawn for by-elections from ${longDate(dayAfter(from))}.`
      : "";
    return `<p class="tl-note">${pollsReason(series, l)}${offer}</p>`;
  }
  const note = view === "net" ? leagueNote(series, l) : "";
  const said = [
    l.changes && NET_KEY, l.ranked && orderKey(l.changes ? "net, then seats won" : "seats won"),
    drawn.live && l.changes && "Press a party to see who its seats came from and went to.",
  ].filter(Boolean);
  const key = view === "polls"
    ? `<ul class="tl-key">${POLLS_KEY.map(([mark, text]) => `<li><i class="tl-${mark === "band" ? "band-mark" : mark}" aria-hidden="true"></i>${text}</li>`).join("")}</ul><p class="tl-foot">${orderKey("result")}</p>`
    : said.length ? `<p class="tl-foot">${said.join(" ")}</p>` : "";
  return `${note ? `<p class="tl-note">${note}</p>` : ""}${renderLeague(series, l, view, drawn)}${l.contests ? `${key}<p class="tl-foot">${esc(leagueBasis(series, l, view))}</p>` : ""}`;
}
