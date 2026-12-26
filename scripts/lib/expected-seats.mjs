// expected-seats.mjs
//
// Expected seats: football's expected goals, for council by-elections. Each
// party on the ballot gets a chance of winning; its expected seats are those
// chances added up over the contests. Descriptive only. This is not the site's
// forecast and no forecast reads it.
//
// The chance of each party, from what was known on polling day:
//   1. Its share at the ward's previous ordinary election, plus the change in
//      its Great Britain poll average between the two dates. A party that was
//      not on that ballot starts no lower than its poll average now, because a
//      missing candidate is not a vote of nothing.
//   2. Those shares, as log-odds, are turned into chances (WEIGHT sets how far
//      a lead counts).
//   3. An even slice (UPSET) is shared by everyone standing.
//   4. The part of a favourite's chance above HOLD_ABOVE is cut by HOLD and
//      given to the others in proportion. Without this step parties given about
//      88% won 78% of the time.
//
// WEIGHT, UPSET and HOLD are fitted by maximum likelihood on every contest with
// a chance. A contest in the fit takes its chance from the fit that leaves its
// own month out, so no result helps to set its own expectation.

import { PRESENT } from "./byelection-barometer.mjs";
import { canonParty } from "./local-byelection-model.mjs";

export const HOLD_ABOVE = 0.7;
export const START = [2, -3, 0.3];
/** Range that holds the middle nine tenths of outcomes. */
export const RANGE = [0.05, 0.95];
export const BANDS = [[0, 0.1], [0.1, 0.25], [0.25, 0.4], [0.4, 0.6], [0.6, 0.8], [0.8, 1.01]];

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const logit = (s) => { const x = Math.min(0.99, Math.max(0.01, s)); return Math.log(x / (1 - x)); };
const sigmoid = (x) => 1 / (1 + Math.exp(-x));

/** Shares on the day, one per party on the ballot, before they become chances. */
export function movedShares({ from, to, now, then }) {
  return Object.keys(to).filter((p) => to[p] > 0).map((party) => {
    const [a, b] = [now.shares[party], then.shares[party]];
    const moved = (from[party] || 0) + (typeof a === "number" && typeof b === "number" ? a - b : 0);
    return { party, share: (from[party] || 0) < PRESENT ? Math.max(moved, a ?? 0) : moved };
  });
}

/** Chances for one contest. `b` is [weight, upset on the log-odds scale, hold]. */
export function chances(shares, b) {
  const z = shares.map((s) => b[0] * logit(s.share));
  const top = Math.max(...z);
  const e = z.map((x) => Math.exp(x - top));
  const all = sum(e);
  const upset = sigmoid(b[1]);
  const q = e.map((x) => ((1 - upset) * x) / all + upset / e.length);
  const i = q.indexOf(Math.max(...q));
  if (q.length > 1 && q[i] > HOLD_ABOVE) {
    const cut = Math.min(1, Math.max(0, b[2])) * (q[i] - HOLD_ABOVE);
    const rest = 1 - q[i];
    for (let j = 0; j < q.length; j += 1) q[j] += j === i ? -cut : (cut * q[j]) / rest;
  }
  return q;
}

/** Nelder and Mead's simplex search, for three parameters. */
export function minimise(f, start, { iterations = 400, tolerance = 1e-7 } = {}) {
  const n = start.length;
  let s = [start, ...start.map((x, i) => start.map((y, j) => (i === j ? y * 1.2 + 0.05 : y)))].map((x) => ({ x, y: f(x) }));
  const at = (c, w, t) => { const x = c.map((v, i) => v + t * (w[i] - v)); return { x, y: f(x) }; };
  for (let k = 0; k < iterations; k += 1) {
    s.sort((a, b) => a.y - b.y);
    if (s[n].y - s[0].y < tolerance) break;
    const c = start.map((_, i) => sum(s.slice(0, n).map((p) => p.x[i])) / n);
    const w = s[n];
    const r = at(c, w.x, -1);
    if (r.y < s[0].y) { const e = at(c, w.x, -2); s[n] = e.y < r.y ? e : r; }
    else if (r.y < s[n - 1].y) s[n] = r;
    else {
      const m = r.y < w.y ? at(c, r.x, 0.5) : at(c, w.x, 0.5);
      if (m.y < Math.min(r.y, w.y)) s[n] = m;
      else s = s.map((p, i) => (i ? at(s[0].x, p.x, 0.5) : p));
    }
  }
  return s.sort((a, b) => a.y - b.y)[0].x;
}

/** `won` is the part of the seats each party took, in the order of `shares`. */
const loss = (rows, b) => -sum(rows.map((r) => { const q = chances(r.shares, b); return sum(r.won.map((w, i) => (w ? w * Math.log(q[i] + 1e-9) : 0))); }));
export const fit = (rows) => minimise((b) => loss(rows, b), START);

/** Lane for a winner or a ballot label, the lanes the ward shares use. */
export const laneOf = (w) => (w.party === "Independent" ? "Independent" : w.party === "Other" ? canonParty(w.label) : canonParty(w.party));

/**
 * One row per contest the method can cover: in the tally, with a previous
 * ordinary result in the same ward and enough polls at both dates.
 */
export function fitRows(corpus, contests, average) {
  const tally = new Map(contests.map((c) => [c.ballot_paper_id, c]));
  const rows = [];
  for (const x of corpus) {
    const c = tally.get(x.ballot_paper_id);
    if (!c || !c.winners.length) continue;
    const [now, then] = [average(x.date), average(x.prior_date)];
    if (!now || !then) continue;
    const shares = movedShares({ ...x, now, then });
    const lanes = c.winners.map(laneOf);
    if (lanes.some((l) => !shares.some((s) => s.party === l))) throw new Error(`${x.ballot_paper_id}: a winner is not among the parties standing`);
    rows.push({ id: x.ballot_paper_id, date: x.date, previous: x.prior_date, shares, won: shares.map((s) => lanes.filter((l) => l === s.party).length / lanes.length) });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

const dp4 = (x) => Number(x.toFixed(4));
/** Chances as the file holds them, most likely first. */
export const contestRow = (r, b) => {
  const q = chances(r.shares, b);
  return {
    ballot_paper_id: r.id, date: r.date, previous: r.previous,
    chances: Object.fromEntries(r.shares.map((s, i) => [s.party, dp4(q[i])]).sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))),
  };
};

/** Fit on every row, then give each contest its chance from the fit without its month. */
export function fitAll(rows) {
  const months = [...new Set(rows.map((r) => r.date.slice(0, 7)))];
  const held = new Map(months.map((m) => [m, fit(rows.filter((r) => r.date.slice(0, 7) !== m))]));
  const contests = rows.map((r) => contestRow(r, held.get(r.date.slice(0, 7))));
  const pairs = rows.flatMap((r, i) => r.shares.map((s, j) => ({ q: contests[i].chances[s.party], w: r.won[j] })));
  const calibration = BANDS.map(([from, to]) => {
    const b = pairs.filter((p) => p.q >= from && p.q < to);
    return { from, to: Math.min(1, to), chances: b.length, given: dp4(sum(b.map((p) => p.q)) / b.length), won: dp4(sum(b.map((p) => p.w)) / b.length) };
  });
  return { parameters: fit(rows).map(dp4), contests, calibration };
}

/** Exact spread of seats won, from independent contests: spread[n] is the chance of n seats. */
export function spread(chancesAndSeats) {
  let d = [1];
  for (const { chance, seats } of chancesAndSeats) {
    const next = new Array(d.length + seats).fill(0);
    d.forEach((x, n) => { next[n] += x * (1 - chance); next[n + seats] += x * chance; });
    d = next;
  }
  return d;
}
/** Lowest and highest totals that hold the middle nine tenths of outcomes. */
export function usualRange(d) {
  let run = 0;
  const at = [];
  d.forEach((x, n) => { run += x; RANGE.forEach((q, i) => { if (at[i] === undefined && run >= q - 1e-12) at[i] = n; }); });
  return [at[0], at[1] ?? d.length - 1];
}
