// polls-against-byelections.mjs
//
// Change against change: council by-elections beside Great Britain Westminster
// polls over the same pair of dates. Descriptive only; no forecast reads it.
// The method is the one set out in the By-election Tally research paper of
// 23 December 2026, section 9.2, and is fixed: do not tune it to a result.
//
// - A contest is a council by-election paired with the same ward's previous
//   ordinary result (buildSwingCorpus; Scottish contests are left out there).
// - A party counts where it stood both times (2% or more, the barometer rule).
// - By-election change: share at the by-election less share last time, in points.
// - Poll change: the unweighted mean of every GB poll whose fieldwork ended in
//   the 14 days up to the by-election, less the same mean for the 14 days up to
//   the ward's previous election. A window with fewer than three polls has no
//   figure. A party counts in a window only when every poll in it reports it.
//
// No share LEVEL ever leaves this file: the output holds changes and counts.

import { isGreatBritainSample, isUnitedKingdomSample } from "./poll-sample-area.mjs";
import { median, stoodBoth, partyInProse, SHOWN_LANES } from "./byelection-barometer.mjs";

export const WINDOW_DAYS = 14;
export const MIN_POLLS = 3;
export const MIN_SHOWN = 5;
export const AFTER = "2024-07-04";
export const PARTIES_SHOWN = [...SHOWN_LANES].sort((a, b) => a.localeCompare(b));

/** The fixed poll files, oldest first. Each row in them names its pollster. */
export const POLL_FILES = [
  "data/polling/wikipedia/westminster-2019-12-13-to-2024-07-03.json",
  "research/ward-model-2026-11/bridge_level_polls_2024-07-05_to_2025-04-14.json",
  "data/polling/wikipedia/westminster-2025-04-15-to-2026-04-25-v2.json",
];
/**
 * The site's polling record from 26 April 2026 to the join date, held so that
 * later edits to the source page cannot move earlier figures. The record did
 * not note sample areas, so each row carries the area matched from the page.
 */
export const LEDGER_FILE = "data/polling/polls-against/ledger-2026-04-26-to-2026-11-06.json";
/** Fieldwork ending on or before this date comes from the files above. */
export const JOIN_DATE = "2026-11-06";
/** Later polls, rewritten by each polling refresh (scripts/lib/polls-after-join.mjs). */
export const AFTER_JOIN_FILE = "data/polling/polls-against/polls-after-2026-11-06.json";
/** A later-file row this close to the join, matching an earlier one, is that poll re-dated. */
const REDATE_DAYS = 3;

// A blank share is absent in one source and 0 in another.
const sameShares = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])]
  .filter((party) => party !== "Other")
  .every((party) => (a[party] || 0) === (b[party] || 0));

/**
 * @param {(file: string) => {polls: any[]}} read
 * Only rows marked as Great Britain samples count. United Kingdom samples are
 * left out, as on the site's GB series, and so is any row with no stated area:
 * the eleven of those held are Wales or London polls the first extract picked
 * up by mistake (data/polling/polls-against/regional-samples-left-out.json).
 *
 * @returns {{polls: Array<{date: string, pollster: string, shares: object}>, ukRows: number, noAreaRows: number}}
 */
export function loadPolls(read) {
  const polls = [];
  let ukRows = 0;
  let noAreaRows = 0;
  const counts = (p) => {
    if (isGreatBritainSample(p.area)) return true;
    if (isUnitedKingdomSample(p.area)) ukRows += 1;
    else noAreaRows += 1;
    return false;
  };
  for (const file of POLL_FILES) {
    for (const p of read(file).polls) {
      if (counts(p)) polls.push({ date: p.fieldwork_end, pollster: p.pollster, shares: p.shares });
    }
  }
  const held = read(LEDGER_FILE).polls.filter(counts);
  for (const p of held) polls.push({ date: p.date, pollster: p.pollster, shares: p.shares });
  const later = [];
  for (const p of read(AFTER_JOIN_FILE).polls) {
    if (p.fieldwork_end <= JOIN_DATE) continue;
    if (!counts(p)) continue;
    const row = { date: p.fieldwork_end, pollster: p.pollster, shares: p.shares };
    const sameAs = (q) => q.pollster === row.pollster && sameShares(q.shares, row.shares);
    const redated = held.some((q) => sameAs(q) && q.date >= addDays(row.date, -REDATE_DAYS));
    if (redated || later.some((q) => q.date === row.date && sameAs(q))) continue;
    later.push(row);
  }
  polls.push(...later);
  polls.sort((a, b) => a.date.localeCompare(b.date));
  return { polls, ukRows, noAreaRows };
}

const addDays = (iso, n) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Mean share by party over the window ending on `date`, or null. */
export function makeAverage(polls) {
  const first = polls[0]?.date;
  const last = polls.at(-1)?.date;
  const cache = new Map();
  return (date) => {
    if (cache.has(date)) return cache.get(date);
    const from = addDays(date, -(WINDOW_DAYS - 1));
    const rows = polls.filter((p) => p.date >= from && p.date <= date);
    let out = null;
    if (rows.length >= MIN_POLLS && date <= last && from >= first) {
      out = { n: rows.length, shares: {} };
      for (const party of PARTIES_SHOWN) {
        const xs = rows.map((r) => r.shares[party]).filter((v) => typeof v === "number");
        if (xs.length === rows.length) out.shares[party] = xs.reduce((a, b) => a + b, 0) / xs.length;
      }
    }
    cache.set(date, out);
    return out;
  };
}

const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
function quantile(xs, f) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * f;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
}
const dp1 = (x) => (x === null ? null : Number(x.toFixed(1)) || 0);

function monthsBetween(from, to) {
  const out = [];
  let [y, m] = from.slice(0, 7).split("-").map(Number);
  while (`${y}-${String(m).padStart(2, "0")}` <= to.slice(0, 7)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

/**
 * @param {Array} corpus rows from buildSwingCorpus
 * @param {Array} polls from loadPolls
 */
export function buildPollsAgainst(corpus, polls, { after = AFTER } = {}) {
  const average = makeAverage(polls);
  const lastPoll = polls.at(-1).date;
  const all = corpus.filter((c) => c.date > after);
  const leftOut = { after_last_poll: 0, too_few_polls_at_the_by_election: 0, too_few_polls_at_the_previous_election: 0 };
  const used = [];
  let fewestPolls = null;
  for (const c of all) {
    if (c.date > lastPoll) { leftOut.after_last_poll += 1; continue; }
    const now = average(c.date);
    const then = average(c.prior_date);
    if (!now) { leftOut.too_few_polls_at_the_by_election += 1; continue; }
    if (!then) { leftOut.too_few_polls_at_the_previous_election += 1; continue; }
    fewestPolls = Math.min(fewestPolls ?? now.n, now.n, then.n);
    used.push({ c, now, then });
  }

  const rowsFor = (party) =>
    used
      .filter(({ c, now, then }) => stoodBoth(c, party) && now.shares[party] > 0 && then.shares[party] > 0)
      .map(({ c, now, then }) => ({
        month: c.date.slice(0, 7),
        by: 100 * (c.to[party] - c.from[party]),
        poll: 100 * (now.shares[party] - then.shares[party]),
      }));

  const dates = used.map((u) => u.c.date).sort();
  const months = dates.length ? monthsBetween(addDays(after, 1), lastPoll) : [];
  const monthRows = months.map((month) => ({ month, parties: {} }));

  const table = PARTIES_SHOWN.map((party) => {
    const r = rowsFor(party);
    const shown = r.length >= MIN_SHOWN;
    const diffs = r.map((x) => x.by - x.poll);
    const byMonth = {};
    for (const x of r) (byMonth[x.month] ??= []).push(x);
    for (const row of monthRows) {
      const m = byMonth[row.month] ?? [];
      const ok = m.length >= MIN_SHOWN;
      row.parties[party] = {
        contests: m.length,
        by_election_median: ok ? dp1(median(m.map((x) => x.by))) : null,
        polls_median: ok ? dp1(median(m.map((x) => x.poll))) : null,
      };
    }
    const full = Object.values(byMonth).filter((m) => m.length >= MIN_SHOWN);
    const value = (x) => (shown ? dp1(x) : null);
    let blank = null;
    if (!shown) {
      if (!all.some((c) => stoodBoth(c, party))) blank = "no_paired_contest";
      else if (used.some(({ c }) => stoodBoth(c, party)) && !r.length) blank = "polls_do_not_all_report";
      else blank = "too_few_contests";
    }
    return {
      party,
      contests: r.length,
      blank_because: blank,
      by_election_mean: value(mean(r.map((x) => x.by))),
      by_election_median: value(median(r.map((x) => x.by))),
      polls_mean: value(mean(r.map((x) => x.poll))),
      polls_median: value(median(r.map((x) => x.poll))),
      difference_mean: value(mean(diffs)),
      difference_lower_quartile: value(quantile(diffs, 0.25)),
      difference_upper_quartile: value(quantile(diffs, 0.75)),
      months_compared: shown ? full.length : 0,
      months_above_polls: shown ? full.filter((m) => median(m.map((x) => x.by)) > median(m.map((x) => x.poll))).length : 0,
    };
  });

  const previousYears = {};
  for (const { c } of used) previousYears[c.prior_date.slice(0, 4)] = (previousYears[c.prior_date.slice(0, 4)] ?? 0) + 1;

  return {
    counts_from: addDays(after, 1),
    window_days: WINDOW_DAYS,
    min_polls: MIN_POLLS,
    min_contests: MIN_SHOWN,
    polls: { count: polls.length, first: polls[0].date, last: lastPoll },
    by_elections: {
      paired: all.length,
      compared: used.length,
      first: dates[0] ?? null,
      last: dates.at(-1) ?? null,
      left_out: leftOut,
      previous_election_years: previousYears,
      fewest_polls_in_a_window_used: fewestPolls,
    },
    table,
    months: monthRows,
  };
}

/** "up 2.1", "down 4.9" or "no change", for a change in points. */
export const moved = (v) => (Math.abs(v) < 0.05 ? "no change" : `${v > 0 ? "up" : "down"} ${Math.abs(v).toFixed(1)}`);

const list = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join("; ")}; and ${xs.at(-1)}`);
const longDate = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/**
 * The block's opening sentence, from the JSON. It reports the two medians and
 * the count for every party with a figure, alphabetically, and nothing else.
 * Where a party's mean and median differ in sign, on either side, it says so.
 */
export function pollsAgainstSummary(doc) {
  const shown = doc.table.filter((r) => r.blank_because === null);
  if (!shown.length) return "No party has enough paired by-elections to compare with the polls.";
  const parts = shown.map(
    (r, i) => `${partyInProse(r.party)} ${moved(r.by_election_median)}${i === 0 ? " points at by-elections and" : " against"} ${moved(r.polls_median)}${i === 0 ? " in the polls" : ""} (${r.contests} contests)`,
  );
  let text = `In the wards compared from ${longDate(doc.counts_from)} to ${longDate(doc.by_elections.last)}, the median change in share at council by-elections, set against the median change in the polls over the same dates, was: ${list(parts)}.`;
  const opposed = (a, b) => a * b < 0;
  for (const r of shown) {
    if (opposed(r.by_election_mean, r.by_election_median)) {
      text += ` For ${partyInProse(r.party)} the mean by-election change was ${moved(r.by_election_mean)} points and the median ${moved(r.by_election_median)}, so the direction is mixed (${r.contests} contests).`;
    }
    if (opposed(r.polls_mean, r.polls_median)) {
      text += ` For ${partyInProse(r.party)} the mean poll change was ${moved(r.polls_mean)} points and the median ${moved(r.polls_median)}, so the direction is mixed (${r.contests} contests).`;
    }
  }
  return text;
}
