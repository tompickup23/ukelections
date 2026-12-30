/**
 * Council by-election results over time, for any start, end and measure.
 *
 * Runs at build time and in the browser, so it reads no file and holds no party
 * name, colour or threshold of its own: those arrive in the series, which
 * src/lib/tallyOverTimeData.ts makes from the record. Each polling day is
 * counted once by tallyPeriod() and seatChanges(), the functions behind every
 * other tally figure, and a range is the sum of its days.
 *
 * The league table above the chart is in tallyLeague.ts and reads the same days.
 *
 * To add a measure, add an entry to MEASURES. The switch, the lines, the
 * totals, the table and the shared address all read that list.
 */
import { dayAfter, seatChanges, tallyPeriod } from "../../scripts/lib/byelection-tally.mjs";
import type { LeagueSeries } from "./tallyLeague";
import { cap, listAnd, tallySentence } from "./tallySentence";

export interface SeriesParty {
  key: string; name: string; short: string; prose: string; colour: string;
  /** Independents and pooled groups: counted, and never named in a sentence as a party. */
  group?: true;
}
export interface SeriesStart { id: string; label: string; start: string; end: string | null; path: string; mark: number | null }
export interface TallySeries {
  /** Earliest day the count can start after, and the last day it holds. */
  first: string; last: string;
  /** Fewest contests before parties are put in order, and fewest stood in before a share is given. */
  minContests: number; minStood: number;
  parties: SeriesParty[];
  /** Named starting points, and how many rows their marks need. */
  starts: SeriesStart[]; markRows: number;
  /** See encodeDays(). */
  days: string;
  /** What the league table needs as well. Only on a tally page. */
  league?: LeagueSeries;
}

/* ------------------------------------------------------------------ */
/* Dates                                                               */
/* ------------------------------------------------------------------ */

export const dayNumber = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
export const isoOf = (day: number) => new Date(day * 86_400_000).toISOString().slice(0, 10);
const written = (iso: string, options: Intl.DateTimeFormatOptions) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
export const longDate = (iso: string) => written(iso, { day: "numeric", month: "long", year: "numeric" });

/**
 * Ordinary council election days between two dates: the first Thursday in May
 * (Representation of the People Act 1983, section 37). The 2020 elections were
 * put off to 2021 by the Coronavirus Act 2020, section 60.
 */
export function mayElections(after: string, to: string): string[] {
  const days: string[] = [];
  for (let year = Number(after.slice(0, 4)); year <= Number(to.slice(0, 4)); year += 1) {
    if (year === 2020) continue;
    const first = dayNumber(`${year}-05-01`);
    const iso = isoOf(first + ((4 - new Date(first * 86_400_000).getUTCDay() + 7) % 7));
    if (iso > after && iso <= to) days.push(iso);
  }
  return days;
}

/* ------------------------------------------------------------------ */
/* The compact series                                                  */
/* ------------------------------------------------------------------ */

interface Named { party: string; label: string }
export interface SeriesContest { date: string; seats: number; winners: Named[]; parties_standing: Named[]; defending?: { seats: Named[] } | null }

/**
 * One entry for each polling day, "days since the last one|contest,contest".
 * A contest is the parties standing as a bit mask in base 36, a dot, one
 * character for each winner and, where the previous holder is on record, a
 * colon and one for each seat defended. A prime after a character marks a second
 * local group filed under Other in the same contest, so a seat passing between
 * two of them is not read as held.
 */
export function encodeDays(contests: SeriesContest[], parties: string[], first: string): string {
  if (parties.length > 36) throw new Error("The series holds at most 36 parties");
  const at = (party: string) => {
    const i = parties.indexOf(party);
    if (i < 0) throw new Error(`${party} is not in the series`);
    return i;
  };
  const byDate = new Map<string, string[]>();
  for (const c of [...contests].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))) {
    const groups: string[] = [];
    const code = (p: Named) => {
      if (p.party !== "Other") return at(p.party).toString(36);
      if (!groups.includes(p.label)) groups.push(p.label);
      return at(p.party).toString(36) + "'".repeat(groups.indexOf(p.label));
    };
    const mask = [...new Set(c.parties_standing.map((p) => at(p.party)))].reduce((n, i) => n + 2 ** i, 0);
    const text = `${mask.toString(36)}.${c.winners.map(code).join("")}${c.defending ? `:${c.defending.seats.map(code).join("")}` : ""}`;
    byDate.set(c.date, [...(byDate.get(c.date) || []), text]);
  }
  let last = dayNumber(first);
  return [...byDate].map(([date, list]) => {
    const step = dayNumber(date) - last;
    last += step;
    return `${step.toString(36)}|${list.join(",")}`;
  }).join(";");
}

export function decodeDays(series: TallySeries): Array<{ date: string; contests: SeriesContest[] }> {
  let day = dayNumber(series.first);
  const named = (text: string): Named[] => [...text.matchAll(/([0-9a-z])('*)/g)].map(([, i, group]) => {
    const party = series.parties[parseInt(i, 36)].key;
    return { party, label: party + group };
  });
  return series.days.split(";").filter(Boolean).map((entry) => {
    const [step, list] = entry.split("|");
    day += parseInt(step, 36);
    const date = isoOf(day);
    return {
      date,
      contests: list.split(",").map((text) => {
        const [mask, seats] = text.split(".");
        const [won, held] = seats.split(":");
        const winners = named(won);
        let bits = parseInt(mask, 36);
        const parties_standing: Named[] = [];
        for (const p of series.parties) {
          if (bits % 2) parties_standing.push({ party: p.key, label: p.key });
          bits = Math.floor(bits / 2);
        }
        return { date, seats: winners.length, winners, parties_standing, defending: held ? { seats: named(held) } : null };
      }),
    };
  });
}

/* ------------------------------------------------------------------ */
/* Counting                                                            */
/* ------------------------------------------------------------------ */

const FIELDS = ["seats", "contestsWon", "contestsStood", "gained", "lost", "net", "inKnown"] as const;
/** `inKnown`: contests with a known previous holder that the party stood in or defended. */
export type PartyCount = Record<(typeof FIELDS)[number], number>;
export interface DayCount { date: string; contests: number; seats: number; known: number; parties: PartyCount[] }
export interface RangeCount { contests: number; seats: number; known: number; parties: PartyCount[] }
const nothing = (): PartyCount => ({ seats: 0, contestsWon: 0, contestsStood: 0, gained: 0, lost: 0, net: 0, inKnown: 0 });

/** Every polling day, counted by the same two functions as the tables. */
export function countDays(series: TallySeries): DayCount[] {
  const at = new Map(series.parties.map((p, i) => [p.key, i]));
  return decodeDays(series).map(({ date, contests }) => {
    const parties = series.parties.map(nothing);
    const count = tallyPeriod(contests, { id: date, counts_from: date, end_date: null }, date);
    for (const r of count.parties) {
      Object.assign(parties[at.get(r.party)!], { seats: r.seats, contestsWon: r.contests_won, contestsStood: r.contests_stood });
    }
    const changes = seatChanges(contests);
    for (const r of changes.parties) Object.assign(parties[at.get(r.party)!], { gained: r.gained, lost: r.lost, net: r.net });
    for (const c of contests.filter((x) => x.defending)) {
      for (const p of new Set([...c.parties_standing, ...c.defending!.seats].map((x) => x.party))) parties[at.get(p)!].inKnown += 1;
    }
    return { date, contests: count.contests, seats: count.seats, known: changes.contests, parties };
  });
}

const addDay = (sum: RangeCount, day: DayCount) => {
  sum.contests += day.contests; sum.seats += day.seats; sum.known += day.known;
  day.parties.forEach((p, i) => { for (const f of FIELDS) sum.parties[i][f] += p[f]; });
};

/** "Since" a day counts from the day after it, to the end of the last day. */
export function countRange(series: TallySeries, days: DayCount[], start: string, end: string): RangeCount {
  const sum: RangeCount = { contests: 0, seats: 0, known: 0, parties: series.parties.map(nothing) };
  for (const day of days) if (day.date > start && day.date <= end) addDay(sum, day);
  return sum;
}

/* ------------------------------------------------------------------ */
/* Measures                                                            */
/* ------------------------------------------------------------------ */

const num = (n: number) => n.toLocaleString("en-GB");
const many = (n: number, one: string) => `${num(n)} ${n === 1 ? one : `${one}s`}`;
export const signed = (n: number) => (n > 0 ? `+${num(n)}` : n < 0 ? `−${num(-n)}` : "0");
const percent = (v: number) => `${(100 * v).toFixed(1)}%`;
const heldBefore = (known: number, contests: number) => `we know which party held the seat before in ${num(known)} of ${many(contests, "council by-election")}`;
const TOO_FEW = "That is too few to compare parties, so they are listed in alphabetical order.";

export interface Row { party: SeriesParty; index: number; count: PartyCount; value: number | null }
interface Told { span: string; range: RangeCount; rows: Row[]; ranked: boolean; series: TallySeries }
export interface Measure {
  id: string; label: string;
  /** What the figures are, as a heading for the chart. */
  title: string;
  /** Contests the measure rests on: below the minimum no party is put ahead of another. */
  basis: (range: RangeCount) => number;
  value: (p: PartyCount, range: RangeCount, series: TallySeries) => number | null;
  format: (v: number) => string; tick: (v: number) => string;
  /** Beside each figure: what it rests on. */
  note: (p: PartyCount, value: number | null, series: TallySeries) => string;
  sentence: (t: Told) => string;
  /** Draw only across polling days with a known previous holder. */
  knownOnly?: true;
  /** Counted in whole seats, from nought. */
  whole?: true;
  caption: (series: TallySeries) => string;
}

/** The parties on the highest figure, by name in a sentence. Never one where several are level. */
const best = (rows: Row[], pick: (r: Row) => number) => {
  const top = Math.max(...rows.map(pick));
  return { top, names: rows.filter((r) => pick(r) === top).map((r) => r.party.prose), rows: rows.filter((r) => pick(r) === top) };
};
const named = (rows: Row[]) => rows.filter((r) => !r.party.group && r.value !== null);

export const MEASURES: Measure[] = [
  {
    id: "seats", label: "Seats won", title: "Council by-election seats won", whole: true,
    basis: (r) => r.contests,
    value: (p) => p.seats,
    format: num, tick: num,
    note: (p) => `stood in ${num(p.contestsStood)}`,
    sentence: ({ span, range, rows, ranked, series }) => tallySentence(
      { span, contests: range.contests, seats: range.seats, ranked, rows: rows.map((r) => ({ party: r.party.key, seats: r.count.seats })) },
      (key) => series.parties.find((p) => p.key === key)!.prose,
    ),
    caption: () => "A win is one seat filled.",
  },
  {
    id: "net", label: "Net seats", title: "Council by-election seats gained less seats lost", whole: true, knownOnly: true,
    basis: (r) => r.known,
    value: (p) => (p.inKnown ? p.net : null),
    format: signed, tick: signed,
    note: (p, v) => (v === null ? "in none of these contests" : `gained ${num(p.gained)}, lost ${num(p.lost)}`),
    sentence: ({ span, range, rows, ranked }) => {
      if (!range.known) return `${span}, ${heldBefore(0, range.contests).replace("in 0 of", "in none of")}, so no net change is shown.`;
      const opening = `${span}, ${heldBefore(range.known, range.contests)}.`;
      if (!ranked) return `${opening} ${TOO_FEW}`;
      const said = [["gain", 1], ["loss", -1]].map(([word, sign]) => {
        const { top, names } = named(rows).length ? best(named(rows), (r) => (sign as number) * r.value!) : { top: 0, names: [] };
        if (top <= 0) return null;
        return names.length > 1 ? `${listAnd(names)} are level on the largest net ${word}, ${many(top, "seat")} each` : `the largest net ${word} by a party was ${many(top, "seat")} (${names[0]})`;
      }).filter(Boolean) as string[];
      return said.length ? `${opening} In those, ${listAnd(said)}.` : opening;
    },
    caption: () => "Net seats are seats gained less seats lost, against the party the member sat for when the seat fell vacant.",
  },
  {
    id: "rate", label: "Share of contests won", title: "Contests won, as a share of those the party stood in",
    basis: (r) => r.contests,
    value: (p, _, s) => (p.contestsStood >= s.minStood ? p.contestsWon / p.contestsStood : null),
    format: percent, tick: (v) => `${Math.round(100 * v)}%`,
    note: (p, v, s) => (v === null ? `${p.contestsWon} of ${p.contestsStood}, under ${s.minStood}` : `${num(p.contestsWon)} of ${num(p.contestsStood)}`),
    sentence: ({ span, range, rows, ranked, series }) => {
      const opening = `${span}, ${many(range.contests, "council by-election")} ${range.contests === 1 ? "was" : "were"} held.`;
      if (!ranked) return `${opening} ${TOO_FEW}`;
      const list = named(rows);
      if (!list.length) return `${opening} No party stood in ${series.minStood} or more, so no share is given.`;
      const { top, names, rows: level } = best(list, (r) => r.value!);
      if (top === 0) return opening;
      return names.length > 1
        ? `${opening} ${cap(listAnd(names))} are level on the largest share of the contests they stood in: ${percent(top)}.`
        : `${opening} ${cap(names[0])} won the largest share of contests stood in: ${percent(top)}, or ${num(level[0].count.contestsWon)} of ${num(level[0].count.contestsStood)}.`;
    },
    caption: (s) => `A line starts once the party has stood in ${s.minStood} contests in the range. Parties do not stand everywhere, so each share rests on different contests.`,
  },
];
export const measureOf = (id: string) => MEASURES.find((m) => m.id === id) ?? MEASURES[0];

/* ------------------------------------------------------------------ */
/* One view                                                            */
/* ------------------------------------------------------------------ */

export interface State {
  start: string; end: string; measure: string; hidden: string[];
  /** The league table's view, where it is not the first. */
  table?: "polls";
}
export const slugOf = (p: SeriesParty) => p.key.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** A state the series can draw: both days inside the record, the start before the end, known names only. */
export function settle(series: TallySeries, s: State): State {
  const [first, last] = [dayNumber(series.first), dayNumber(series.last)];
  const end = Math.min(last, Math.max(first + 1, dayNumber(s.end)));
  const start = Math.max(first, Math.min(end - 1, dayNumber(s.start)));
  const slugs = series.parties.map(slugOf);
  return { start: isoOf(start), end: isoOf(end), measure: measureOf(s.measure).id, hidden: slugs.filter((x) => s.hidden.includes(x)), ...(s.table === "polls" ? { table: "polls" as const } : {}) };
}

/** The address after "#". Always both days, so the same view opens when later results are in. */
export const writeHash = (s: State) => `from=${s.start}&to=${s.end}&show=${s.measure}${s.hidden.length ? `&hide=${s.hidden.join(".")}` : ""}${s.table ? `&table=${s.table}` : ""}`;
export function readHash(series: TallySeries, hash: string, fallback: State): State | null {
  const q = new URLSearchParams(hash.replace(/^#/, ""));
  if (!q.has("from")) return null;
  const day = (key: string, other: string) => {
    const v = q.get(key) ?? "";
    return /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(`${v}T00:00:00Z`)) ? v : other;
  };
  return settle(series, { start: day("from", fallback.start), end: day("to", series.last), measure: q.get("show") ?? "", hidden: (q.get("hide") ?? "").split("."), ...(q.get("table") === "polls" ? { table: "polls" as const } : {}) });
}

export interface Line { row: Row; segments: Array<Array<[number, number]>>; end: number }
export interface View {
  series: TallySeries; state: State; measure: Measure; range: RangeCount; ranked: boolean; rows: Row[]; lines: Line[];
  /** Stretches with no known previous holder, as day numbers. */
  gaps: Array<[number, number]>;
  coverage: string | null;
  sentence: string; low: number; high: number; ticks: number[];
}

/** Round figures across a range, about four steps, always holding nought. */
export function scale(low: number, high: number, whole = false): { low: number; high: number; ticks: number[] } {
  const rough = Math.max(high - low, whole ? 1 : 0.01) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  let step = ([1, 2, 2.5, 5, 10].find((m) => m * power >= rough * 0.999) ?? 10) * power;
  if (whole) step = Math.max(1, Math.ceil(step));
  const from = Math.floor(low / step + 1e-9);
  const to = Math.max(from + 1, Math.ceil(high / step - 1e-9));
  const ticks = Array.from({ length: to - from + 1 }, (_, i) => Number(((from + i) * step).toFixed(6)));
  return { low: ticks[0], high: ticks.at(-1)!, ticks };
}

function coverageOf(days: DayCount[], state: State, range: RangeCount): string {
  const years = new Map<string, [number, number]>();
  for (const d of days) {
    if (d.date <= state.start || d.date > state.end) continue;
    const y = years.get(d.date.slice(0, 4)) ?? [0, 0];
    years.set(d.date.slice(0, 4), [y[0] + d.known, y[1] + d.contests]);
  }
  const parts = [...years].map(([year, [known, all]]) => `${num(known)} of ${num(all)} in ${year}`);
  return `This covers the ${many(range.known, "contest")} whose previous holder a published source names, of ${num(range.contests)} in the range${parts.length > 1 ? `: ${listAnd(parts)}` : ""}. The rest are left out, and nothing is drawn across polling days with none.`;
}

export function viewOf(series: TallySeries, days: DayCount[], wanted: State): View {
  const state = settle(series, wanted);
  const measure = measureOf(state.measure);
  const range = countRange(series, days, state.start, state.end);
  const ranked = measure.basis(range) >= series.minContests;
  const order = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  const rows: Row[] = series.parties
    .map((party, index) => ({ party, index, count: range.parties[index], value: measure.basis(range) ? measure.value(range.parties[index], range, series) : null }))
    .filter((r) => r.count.contestsStood || r.count.inKnown)
    .sort((a, b) => (ranked ? (b.value ?? -Infinity) - (a.value ?? -Infinity) || 0 : 0) || order(a.party.key, b.party.key));

  const [from, to] = [dayNumber(state.start), dayNumber(state.end)];
  const inside = days.filter((d) => d.date > state.start && d.date <= state.end);
  const hidden = new Set(state.hidden);
  const drawn = rows.filter((r) => r.value !== null && !hidden.has(slugOf(r.party)));

  // The running count after each polling day, once for every line.
  const sum = countRange(series, [], state.start, state.end);
  const values = inside.map((d) => {
    addDay(sum, d);
    return drawn.map((r) => measure.value(sum.parties[r.index], sum, series));
  });

  const gaps: View["gaps"] = [];
  const covered = inside.map((d) => !measure.knownOnly || d.known > 0);
  inside.forEach((d, i) => {
    if (covered[i]) return;
    if (i && !covered[i - 1]) gaps.at(-1)![1] = i + 1 < inside.length ? dayNumber(inside[i + 1].date) : to;
    else gaps.push([i ? dayNumber(d.date) : from, i + 1 < inside.length ? dayNumber(inside[i + 1].date) : to]);
  });

  const lines: Line[] = drawn.map((row, k) => {
    const segments: Line["segments"] = [];
    let open: Array<[number, number]> | null = null;
    let last = 0;
    if (!measure.knownOnly && measure.value(nothing(), range, series) !== null) segments.push(open = [[from, 0]]);
    inside.forEach((d, i) => {
      const day = dayNumber(d.date);
      if (!covered[i]) {
        if (open) open.push([day, last]);
        open = null;
        return;
      }
      const v = values[i][k];
      if (v === null) return;
      if (!open) {
        // A count resumes where it stood. A share has no figure before its first one.
        if (!segments.length && !measure.whole) last = v;
        segments.push(open = [[day, last]]);
      }
      if (v !== last) open.push([day, last], [day, v]);
      last = v;
    });
    if (open) (open as Array<[number, number]>).push([to, last]);
    return { row, segments, end: last };
  });

  const all = lines.flatMap((l) => l.segments.flat().map((p) => p[1]));
  const span = state.end === series.last ? `After ${longDate(state.start)}` : `From ${longDate(dayAfter(state.start))} to ${longDate(state.end)}`;
  return {
    series, state, measure, range, ranked, rows, lines, gaps,
    coverage: measure.knownOnly && range.known ? coverageOf(days, state, range) : null,
    sentence: range.contests ? measure.sentence({ span, range, rows, ranked, series }) : `${span}, no council by-election is on our record.`,
    ...scale(Math.min(0, ...all), Math.max(0, ...all), measure.whole),
  };
}

/* ------------------------------------------------------------------ */
/* Drawing                                                             */
/* ------------------------------------------------------------------ */

const W = 1000;
const H = 400;
export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const at = (n: number) => String(Number(n.toFixed(2)));

/** Rows for marks along one line, so that two closer than `gap` percent do not touch. */
export function stagger(xs: number[], gap: number, most = Infinity): number[] {
  const ends: number[] = [];
  return xs.map((x) => {
    let row = ends.findIndex((e) => x - e >= gap);
    if (row < 0) row = ends.length < most ? ends.length : ends.indexOf(Math.min(...ends));
    ends[row] = x;
    return row;
  });
}
export const MARK_GAP = 7.5;

/** Labels at the line ends, moved apart just enough to read, in percent of the height. */
export function spread(ys: number[], gap: number): number[] {
  const order = ys.map((y, i) => ({ y, i })).sort((a, b) => a.y - b.y || a.i - b.i);
  const room = Math.min(gap, order.length > 1 ? 100 / (order.length - 1) : gap);
  order.forEach((o, k) => { if (k) o.y = Math.max(o.y, order[k - 1].y + room); });
  for (let k = order.length - 1; k >= 0; k -= 1) order[k].y = Math.min(order[k].y, k === order.length - 1 ? 100 : order[k + 1].y - room);
  return order.sort((a, b) => a.i - b.i).map((o) => o.y);
}

/** Upright date labels that fit a phone: years, or months, or the two ends of a short range. */
export function dateTicks(start: string, end: string): Array<{ day: number; label: string }> {
  const [from, to] = [dayNumber(start), dayNumber(end)];
  for (const months of [1, 3, 6, 12, 24, 60]) {
    const ticks: Array<{ day: number; label: string }> = [];
    for (let m = Number(start.slice(0, 4)) * 12; m <= Number(end.slice(0, 4)) * 12 + 11; m += months) {
      const iso = `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}-01`;
      const day = dayNumber(iso);
      if (day > from && day <= to) ticks.push({ day, label: months >= 12 ? iso.slice(0, 4) : written(iso, { month: "short", year: "numeric" }) });
    }
    if (ticks.length > (months >= 12 ? 6 : 3)) continue;
    if (ticks.length > 1) return ticks;
    break;
  }
  const short = { day: "numeric", month: "short", year: "numeric" } as const;
  return [{ day: from, label: written(start, short) }, { day: to, label: written(end, short) }];
}

/** The chart. Lines are SVG stretched to the box; words are HTML placed by percentage, so they keep their size at any width. */
export function renderPlot(series: TallySeries, view: View): string {
  const { state, measure, lines, low, high } = view;
  const [from, to] = [dayNumber(state.start), dayNumber(state.end)];
  const px = (day: number) => (100 * (day - from)) / (to - from);
  const py = (v: number) => (100 * (high - v)) / (high - low);
  const X = (day: number) => Math.round((px(day) * W) / 100);
  const Y = (v: number) => Math.round((py(v) * H) / 100);
  const path = (points: Array<[number, number]>) => {
    let [x, y] = [X(points[0][0]), Y(points[0][1])];
    let d = `M${x} ${y}`;
    for (const [day, v] of points.slice(1)) {
      if (X(day) !== x) d += `H${x = X(day)}`;
      if (Y(v) !== y) d += `V${y = Y(v)}`;
    }
    return d;
  };
  const marks = series.starts.filter((s) => s.mark !== null && s.start > state.start && s.start < state.end).sort((a, b) => (a.start < b.start ? -1 : 1));
  const rows = stagger(marks.map((m) => px(dayNumber(m.start))), MARK_GAP, series.markRows);
  const mays = mayElections(state.start, state.end);
  // First in the order is drawn last, so the leading lines lie on top.
  const drawn = [...lines].reverse();
  const labels = spread(lines.map((l) => py(l.end)), 5.6);
  const label = `${measure.title}, ${longDate(dayAfter(state.start))} to ${longDate(state.end)}: ${lines.length === 1 ? "one line" : `${lines.length} lines`}, one for each party or group shown. The table under the chart has the figures.`;
  const upright = (day: number, cls: string) => `<path class="${cls}" d="M${X(day)} 0V${H}"/>`;

  return `<div class="tot-marks" aria-hidden="true" style="height:${at(1.6 * series.markRows)}em">${marks.map((m, i) => `<span style="left:${at(px(dayNumber(m.start)))}%;top:${at(1.6 * rows[i])}em">${m.mark}</span>`).join("")}</div>`
    + `<div class="tot-y" aria-hidden="true">${view.ticks.map((t) => `<span style="top:${at(py(t))}%">${measure.tick(t)}</span>`).join("")}</div>`
    + `<div class="tot-area"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${esc(label)}">`
    + `<defs>${drawn.map((l) => `<path id="tot-${slugOf(l.row.party)}" vector-effect="non-scaling-stroke" d="${l.segments.map(path).join("")}"/>`).join("")}</defs>`
    + view.gaps.map(([a, b]) => `<rect class="tot-gap" x="${X(a)}" y="0" width="${X(b) - X(a)}" height="${H}"/>`).join("")
    + view.ticks.map((t) => `<path class="${t === 0 ? "tot-zero" : "tot-grid"}" d="M0 ${Y(t)}H${W}"/>`).join("")
    + marks.filter((m) => !mays.includes(m.start)).map((m) => upright(dayNumber(m.start), "tot-start")).join("")
    + mays.map((d) => upright(dayNumber(d), "tot-may")).join("")
    + drawn.map((l) => {
      // The same thin edge under every line: a pale or a deep colour stays visible on either page, and no party looks bolder.
      const href = `href="#tot-${slugOf(l.row.party)}"`;
      return `<use class="tot-edge" ${href}/><use class="tot-line" style="stroke:${l.row.party.colour}" ${href}/>`;
    }).join("")
    + `</svg>${view.gaps.filter(([a, b]) => px(b) - px(a) > 40).map(([a, b]) => `<p class="tot-gap-note" style="left:${at(px(a))}%;width:${at(px(b) - px(a))}%">Previous holder not on our record</p>`).join("")}`
    + `${lines.length ? "" : `<p class="tot-empty">${view.rows.some((r) => r.value !== null) ? "No party is switched on." : "Nothing to draw for this measure in this range."}</p>`}</div>`
    + `<div class="tot-ends" aria-hidden="true"><svg viewBox="0 0 10 100" preserveAspectRatio="none">${lines.map((l, i) => `<path d="M0 ${at(py(l.end))}L10 ${at(labels[i])}"/>`).join("")}</svg>`
    + lines.map((l, i) => `<span style="top:${at(labels[i])}%"><i>${esc(l.row.party.short)}</i> <b>${measure.format(l.end)}</b></span>`).join("") + "</div>"
    + `<div class="tot-x" aria-hidden="true">${dateTicks(state.start, state.end).map((t) => {
      const x = px(t.day);
      return `<span${x < 8 ? ' class="first"' : x > 92 ? ' class="last"' : ""} style="left:${at(x)}%">${t.label}</span>`;
    }).join("")}</div>`;
}

/** The totals: every party in the range, and with script a switch for its line. */
export function renderParties(view: View, live: boolean): string {
  const hidden = new Set(view.state.hidden);
  return view.rows.map((r) => {
    const slug = slugOf(r.party);
    const inner = `<span class="tot-swatch" style="background:${r.party.colour}"></span><span class="tot-name">${esc(r.party.name)}</span> `
      + `<b data-final="${r.value ?? ""}">${r.value === null ? "n/a" : view.measure.format(r.value)}</b> <small>${view.range.contests ? view.measure.note(r.count, r.value, view.series) : ""}</small>`;
    return `<li>${live ? `<button type="button" data-party="${slug}" aria-pressed="${!hidden.has(slug)}">${inner}</button>` : `<span class="tot-static">${inner}</span>`}</li>`;
  }).join("");
}

/** The same figures as a table: at each May election day in the range and at its end. */
export function renderTable(series: TallySeries, days: DayCount[], view: View): string {
  const { state, measure } = view;
  const columns = [...new Set([...mayElections(state.start, state.end), state.end])];
  const counts = columns.map((d) => countRange(series, days, state.start, d));
  const cell = (r: Row, c: RangeCount) => {
    const v = measure.basis(c) ? measure.value(c.parties[r.index], c, series) : null;
    return v === null ? "n/a" : measure.format(v);
  };
  return `<table><caption>${measure.title}, counted from ${longDate(dayAfter(state.start))}</caption>`
    + `<thead><tr><th scope="col">Party</th>${columns.map((d) => `<th scope="col">To ${longDate(d)}</th>`).join("")}<th scope="col">At the end</th></tr></thead>`
    + `<tbody>${view.rows.map((r) => `<tr><th scope="row">${esc(r.party.name)}</th>${counts.map((c) => `<td>${cell(r, c)}</td>`).join("")}<td>${measure.note(r.count, r.value, series)}</td></tr>`).join("")}</tbody></table>`;
}

export const captionOf = (series: TallySeries, view: View) => [view.measure.caption(series), view.coverage].filter(Boolean).join(" ");

/** The named starting point a state matches, if any. */
export const startOf = (series: TallySeries, s: Pick<State, "start" | "end">) => series.starts.find((p) => p.start === s.start && (p.end ?? series.last) === s.end) ?? null;
