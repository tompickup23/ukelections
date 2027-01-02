/**
 * The opening paragraph on constituency, ward and by-election pages.
 *
 * Written from the same record the page renders below it, so it changes with
 * the nightly build and can never disagree with the tables. Every figure here
 * is one the page already shows, or the difference between two it shows.
 * Nothing is typed in, and the wording stays neutral: "projects", "rose",
 * "fell", never a characterisation of a party.
 *
 * No named individual appears in these paragraphs: they sit beside the
 * headline numbers, and the page's own sections carry the names.
 *
 * Demographic model steps (English identity, age structure, the Reform
 * ceilings) are never paraphrased here. Where they move a seat, the summary
 * points to the step list under "How this forecast was built", which states
 * them exactly.
 */
import { winnerVotes } from "./byElections";
import { resultWinnerLabel, shortPartyLabel } from "./siteData";
import { formatPct } from "./predictions";
import { tallySentence as sentenceFor, type TallySentenceInput } from "./tallySentence";

const pct1 = (x: number) => (x * 100).toFixed(1);
const pts1 = (x: number) => Math.abs(x * 100).toFixed(1);
const upDown = (x: number) => `${x >= 0 ? "up" : "down"} ${pts1(x)} ${pointWord(x)}`;
const prettyDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const monthYear = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const pointWord = (x: number) => (pts1(x) === "1.0" ? "point" : "points");
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const PROSE_NAMES: Record<string, string> = {
  "Liberal Democrats": "the Liberal Democrats",
  Conservative: "the Conservatives",
  "Green Party": "the Green Party",
  SNP: "the SNP",
  DUP: "the DUP",
  SDLP: "the SDLP",
  UUP: "the UUP",
  "Workers Party of Britain": "the Workers Party",
  "Speaker seeking re-election": "the Speaker",
  "Restore Britain": "Restore Britain",
  Other: "other candidates",
};

const ADJECTIVES: Record<string, string> = {
  "Liberal Democrats": "Liberal Democrat",
  "Green Party": "Green",
  Independent: "independent",
  "Workers Party of Britain": "Workers Party",
};
/** "the Liberal Democrat share", "the Green share". */
export function partyAdjective(party: string): string {
  return ADJECTIVES[party] ?? shortPartyLabel(party);
}

/**
 * A party as it reads in a sentence: "the Liberal Democrats won", not "Lib Dem
 * won". `one` is for a single winner, where "Independent" means one person.
 */
export function partyProse(party: string, one = false): string {
  if (party === "Independent") return one ? "an independent candidate" : "independent candidates";
  return PROSE_NAMES[party] ?? shortPartyLabel(party);
}

type Shares = Record<string, number>;

/* ------------------------------------------------------------------ */
/* Constituencies                                                      */
/* ------------------------------------------------------------------ */

/**
 * The 2024 result by the model's own party names.
 *
 * The rendered 2024 table lists candidates under their ballot descriptions
 * ("Labour and Co-operative Party", "Conservative and Unionist Party"), which
 * never match the model's "Labour" and "Conservative". The swing column used
 * to look them up by name, found nothing, and showed Burnley's Labour vote as
 * +27.2pp when it fell from 31.7% to 27.2%. The model's own GE2024 baseline
 * step carries the same result under the model's names.
 */
export function ge2024Baseline(record: any): Shares {
  const step = (record?.methodology || []).find((m: any) => m?.name === "GE2024 Baseline");
  if (step?.data) {
    return Object.fromEntries(Object.entries(step.data).filter(([, v]) => typeof v === "number")) as Shares;
  }
  const out: Shares = {};
  for (const c of record?.ge2024?.candidates || []) {
    const party = c.party_name || c.party;
    if (party) out[party] = (out[party] || 0) + (c.pct || 0);
  }
  return out;
}

/** Projected share minus the 2024 share, per party, as the swing bars show it. */
export function seatSwings(record: any): Shares {
  const base = ge2024Baseline(record);
  return Object.fromEntries(
    Object.entries(record?.prediction || {}).map(([party, p]: [string, any]) => [party, (p?.pct || 0) - (base[party] || 0)]),
  );
}

function ranked(shares: Shares): Array<[string, number]> {
  return Object.entries(shares).sort((a, b) => b[1] - a[1]);
}

/**
 * How much of a party's change comes from the national polling swing alone,
 * where the model records it.
 */
function nationalChange(record: any, party: string): number | null {
  const step = (record?.methodology || []).find((m: any) => String(m?.name || "").startsWith("National Swing"));
  const v = step?.details?.[party]?.localChange;
  return typeof v === "number" ? v : null;
}

export interface SeatBacktestSummary {
  predictedWinner: string | null;
  actualWinner: string | null;
  winnerCorrect: boolean;
  /** Major-party mean absolute error, as a share (0.0234 = 2.34 points). */
  mae: number;
}

export function constituencySummary(record: any, backtest: SeatBacktestSummary | null): string[] {
  const name = record.name;
  const sentences: string[] = [];

  const base = ranked(ge2024Baseline(record));
  const [first, second] = base;
  if (first && second) {
    sentences.push(
      `At the 2024 general election ${partyProse(first[0], true)} won ${name} with ${pct1(first[1])}% of the vote, ` +
        `${pts1(first[1] - second[1])} ${pointWord(first[1] - second[1])} ahead of ${partyProse(second[0])}.`,
    );
  }

  const winner = record.winner;
  const runnerUp = record.runner_up;
  const winnerShare = record.prediction?.[winner]?.pct;
  if (winner && runnerUp && typeof winnerShare === "number") {
    const holds = first && first[0] === winner;
    sentences.push(
      `The model now projects ${partyProse(winner, true)} ${holds ? "to hold the seat" : "to win it"} on ${pct1(winnerShare)}%, ` +
        `${pts1(record.majority_pct || 0)} ${pointWord(record.majority_pct || 0)} clear of ${partyProse(runnerUp)}.`,
    );
  }

  const swings = Object.entries(seatSwings(record))
    .filter(([, v]) => Math.abs(v) >= 0.0005)
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 2);
  if (swings.length === 2) {
    const [[pa, sa], [pb, sb]] = swings;
    // "Mainly national polling" only where the national swing step alone lands
    // within a point of the final change for both parties.
    const mostlyNational = swings.every(([party, swing]) => {
      const nat = nationalChange(record, party);
      return nat !== null && Math.abs(nat - swing) <= 0.01;
    });
    sentences.push(
      `The largest changes since 2024 are ${partyProse(pa)} ${upDown(sa)} and ${partyProse(pb)} ${upDown(sb)}` +
        (mostlyNational
          ? `, both mainly from the change in national polling.`
          : `, from the change in national polling and the seat-level adjustments listed under ‘How this forecast was built’.`),
    );
  }

  if (backtest?.predictedWinner && backtest.actualWinner) {
    sentences.push(
      backtest.winnerCorrect
        ? `Replayed from the 2019 result with the actual 2024 national shares, the model called this seat correctly for ${partyProse(backtest.actualWinner)} at the 2024 election, with a mean error of ${(backtest.mae * 100).toFixed(2)} points across the major parties.`
        : `Replayed from the 2019 result with the actual 2024 national shares, the model named ${partyProse(backtest.predictedWinner, true)} here, but ${partyProse(backtest.actualWinner, true)} won in 2024; its mean error across the major parties was ${(backtest.mae * 100).toFixed(2)} points.`,
    );
  }
  return sentences;
}

/* ------------------------------------------------------------------ */
/* Wards (7 May 2026)                                                  */
/* ------------------------------------------------------------------ */

export interface WardSummaryInput {
  wardName: string;
  councilName: string;
  /** e.g. "Reform UK (2), Labour (1)" or "Reform UK", as the page renders it. */
  seatsWon: string;
  seats: number;
  turnoutPct: number | null;
  majority: number | null;
  majorityOverParty: string | null;
  incomplete: boolean;
  backtest: { predicted_winner: string; actual_winner: string; winner_match: boolean; major_party_mae: number } | null;
}

export function wardSummary(input: WardSummaryInput): string[] {
  const s: string[] = [];
  s.push(
    `${input.wardName} in ${input.councilName} elected ${input.seats === 1 ? "one councillor" : `${input.seats} councillors`} on 7 May 2026: ${input.seatsWon}.`,
  );
  if (input.turnoutPct != null) s.push(`Turnout was ${formatPct(input.turnoutPct)}.`);
  if (input.majority != null && !input.incomplete && input.majorityOverParty) {
    s.push(
      `${input.seats === 1 ? "The winner" : "The last seat"} was decided by ${input.majority.toLocaleString("en-GB")} ${input.majority === 1 ? "vote" : "votes"} over ${partyProse(input.majorityOverParty)}.`,
    );
  }
  const bt = input.backtest;
  if (bt?.predicted_winner && bt.actual_winner) {
    s.push(
      bt.winner_match
        ? `The forecast as it stood on polling day had ${partyProse(bt.predicted_winner, true)} ahead here, which was right, with a mean error of ${((bt.major_party_mae || 0) * 100).toFixed(2)} points across the major parties.`
        : `The forecast as it stood on polling day had ${partyProse(bt.predicted_winner, true)} ahead here, but ${partyProse(bt.actual_winner, true)} won; its mean error across the major parties was ${((bt.major_party_mae || 0) * 100).toFixed(2)} points.`,
    );
  }
  return s;
}

/* ------------------------------------------------------------------ */
/* Council by-elections                                                */
/* ------------------------------------------------------------------ */

function sourceLabel(result: any): string {
  if (result?.review_status === "hand_verified_declaration") return "the returning officer's declaration";
  if (result?.review_status === "hand_verified_two_sources") return "two independent published sources";
  const src = String(result?.source || "");
  if (/democracyclub\.org\.uk/.test(src)) return "Democracy Club's results record";
  try {
    return `the published result at ${new URL(src).hostname.replace(/^www\./, "")}`;
  } catch {
    return "the source linked below";
  }
}

/**
 * The first thing a reader searching "<ward> by-election result" needs, in two
 * or three sentences: who won, by how much, how the shares moved since the
 * ward was last fought, and where the result comes from. `areaNoun` is
 * "division" for a county council (councilAreaNoun).
 */
export function byElectionResultSummary(d: any, areaNoun: string = "ward"): string[] {
  const c = d?.contest;
  const result = d?.result;
  const where = `the ${c.ward_name} by-election in ${c.council_name} on ${prettyDate(c.polling_day)}`;
  if (result?.declared && result.winner_party) {
    const s: string[] = [];
    // A by-election that filled several seats: say how many each party took,
    // and no share or majority, which mean something else when every voter
    // had several votes (Castle Bromwich, Solihull, 26 November 2026).
    const seats = Number(result.seats_contested) || 1;
    if (seats > 1 && Array.isArray(result.winners)) {
      const byParty = new Map<string, number>();
      for (const w of result.winners) byParty.set(w.party, (byParty.get(w.party) || 0) + 1);
      const words = ["", "one", "two", "three", "four", "five"];
      const n = (k: number) => words[k] ?? String(k);
      // "Reform UK won all three seats", or "Reform UK won two of the three
      // seats and Labour one".
      const [lead, ...rest] = [...byParty.entries()].sort((a, b) => b[1] - a[1]);
      const leadText = `${cap(partyProse(lead[0], true))} won ${lead[1] === seats ? `all ${n(seats)} seats` : `${n(lead[1])} of the ${n(seats)} seats`}`;
      const restText = rest.map(([party, k]) => `${partyProse(party, true)} ${n(k)}`);
      const joined = restText.length ? `${leadText}${restText.length > 1 ? `, ${restText.slice(0, -1).join(", ")}` : ""} and ${restText.at(-1)}` : leadText;
      s.push(`${joined} in ${where}.`);
      s.push(
        `Each voter could vote for up to ${n(seats)} candidates, and ${result.total_votes.toLocaleString("en-GB")} votes were cast in all. The result is taken from ${sourceLabel(result)}${result.checked_at ? `, checked on ${prettyDate(result.checked_at)}` : ""}.`,
      );
      return s;
    }
    // A winner pooled under "Other" is named by its own label, on its own votes.
    const named = result.winner_party === "Other" && result.winner_party_name;
    // The winner's own votes, not the party total: two independents pool under
    // one label, so Bryn (Conwy, 19 November 2026) read "50.5% of the vote"
    // for a winner who took 37.3%.
    const own = winnerVotes(d);
    const share =
      own !== null && result.total_votes
        ? own / result.total_votes
        : named
          ? undefined
          : result.shares?.[result.winner_party];
    s.push(
      `${named ? resultWinnerLabel(result) : cap(partyProse(result.winner_party, true))} won ${where}` +
        (typeof share === "number" ? ` with ${pct1(share)}% of the vote` : "") +
        (result.majority_votes != null && result.runner_up_party
          ? `, ${result.majority_votes.toLocaleString("en-GB")} ${result.majority_votes === 1 ? "vote" : "votes"} ahead of ${partyProse(result.runner_up_party, true)}.`
          : "."),
    );
    const prior = d.prior_result;
    if (prior?.usable_as_baseline && prior.election_date && prior.shares && !c.boundary_changed_since_prior) {
      const moves = [result.winner_party, result.runner_up_party]
        .filter(Boolean)
        .map((party: string) => {
          const before = prior.shares[party] || 0;
          const now = result.shares?.[party] || 0;
          if (before === 0) return party === "Independent" ? "no independent stood then" : `${partyProse(party)} had no candidate then`;
          const delta = now - before;
          return `the ${partyAdjective(party)} share ${delta >= 0 ? "rose" : "fell"} ${pts1(delta)} ${pointWord(delta)}`;
        });
      if (moves.length) {
        s.push(
          `Against the ${areaNoun}'s ${monthYear(prior.election_date)} result${prior.seats_contested && prior.seats_contested > 1 ? " (each party's best-placed candidate)" : ""}, ${moves.join(" and ")}.`,
        );
      }
    }
    s.push(
      `In all, ${result.total_votes.toLocaleString("en-GB")} valid votes were counted. The result is taken from ${sourceLabel(result)}${result.checked_at ? `, checked on ${prettyDate(result.checked_at)}` : ""}.`,
    );
    return s;
  }
  const dec = d?.declaration;
  if (dec?.declared && dec.winner_party) {
    return [
      `${cap(partyProse(dec.winner_party, true))} won ${where}.` +
        (dec.turnout_pct != null ? ` Turnout was ${dec.turnout_pct}%.` : ""),
      `The vote counts have not been published in a form we can check, so this page shows the declared winner only.`,
    ];
  }
  return [];
}

/* ------------------------------------------------------------------ */
/* Region hubs                                                         */
/* ------------------------------------------------------------------ */

/** The party that topped the 2024 poll in a seat, by the model's names. */
export function ge2024Winner(record: any): string | null {
  return ranked(ge2024Baseline(record))[0]?.[0] ?? null;
}

export function tally(parties: Array<string | null>): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const p of parties) if (p) counts.set(p, (counts.get(p) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

const countLabel = (party: string) =>
  party === "Independent" ? "independents" : partyProse(party);
function listCounts(counts: Array<[string, number]>, limit = 4): string {
  const shown = counts.slice(0, limit).map(([p, n]) => `${countLabel(p)} ${n}`);
  const rest = counts.slice(limit).reduce((s, [, n]) => s + n, 0);
  if (rest) shown.push(`others ${rest}`);
  return shown.length > 1 ? `${shown.slice(0, -1).join(", ")} and ${shown.at(-1)}` : shown[0] ?? "";
}

/** `regionName` as it reads mid-sentence, e.g. "the North East". */
export function regionSummary(regionName: string, records: any[]): string[] {
  if (!records.length) return [];
  const won2024 = tally(records.map(ge2024Winner));
  const projected = tally(records.map((r) => r.winner || null));
  const changing = records.filter((r) => r.winner && ge2024Winner(r) && r.winner !== ge2024Winner(r)).length;
  return [
    `${cap(regionName)} has ${records.length} parliamentary constituencies.`,
    `At the 2024 general election the seats went ${listCounts(won2024)}.`,
    `On current polling the model projects ${listCounts(projected)}, with ${changing === 0 ? "no seats" : changing === 1 ? "one seat" : `${changing} seats`} changing hands against the 2024 result.`,
  ];
}

/* ------------------------------------------------------------------ */
/* By-election forecaster scoreboard                                   */
/* ------------------------------------------------------------------ */

const countOfN = (called: number, n: number) => `${called} of ${n}`;
const numberWord = (n: number) => (n === 1 ? "one" : String(n));

/**
 * The opening of /by-elections/scoreboard/, from the scoreboard the page
 * renders (buildScoreboard). Counts only, each with its denominator; live and
 * retrospective records are never added together. Forecasters are organisations
 * and are named as the ledger names them.
 */
export function scoreboardSummary(board: any): string[] {
  const c = board?.counts;
  if (!c) return [];
  const s: string[] = [];
  // Research models are reported apart, so a research record is never read as
  // this site's published forecast.
  const liveBlocks = (board.live || []).filter((b: any) => b.score.contests > 0 && !b.research);
  const researchLive = (board.live || []).filter((b: any) => b.research);
  if (liveBlocks.length) {
    const parts = liveBlocks.map((b: any) => {
      const last = b.benchmarks.find((x: any) => x.id === "last_leader");
      const bench = last && last.score.contests
        ? ` On ${last.score.contests === b.score.contests ? "the same" : `${last.score.contests} of those`} contests, calling the party that led the ward last time would have been right ${numberWord(last.score.called)} ${last.score.called === 1 ? "time" : "times"}.`
        : "";
      return `${b.name} recorded ${numberWord(b.score.contests)} forecasts before polls opened that now have a result, and the party it named as most likely to win led the vote in ${countOfN(b.score.called, b.score.contests)}.${bench}`;
    });
    s.push(parts.join(" "));
  } else {
    s.push("No forecast recorded before polls opened has a result yet, so the live record is empty.");
  }
  const sitePending = (board.live || []).filter((b: any) => !b.research).reduce((n: number, b: any) => n + b.pending, 0);
  if (sitePending) {
    s.push(`${cap(numberWord(sitePending))} more live ${sitePending === 1 ? "forecast is" : "forecasts are"} waiting for a result.`);
  }
  for (const b of researchLive) {
    const who = `${b.name}, a research model and not this site's published forecast,`;
    if (b.score.contests === 0) {
      s.push(
        b.pending === 1
          ? `${who} has recorded one forecast before polls opened, and it has no result yet.`
          : `${who} has recorded ${b.pending} forecasts before polls opened, and none of them has a result yet.`,
      );
    } else {
      s.push(
        `${who} recorded ${numberWord(b.score.contests)} forecasts before polls opened that now have a result, and the party it named as most likely to win led the vote in ${countOfN(b.score.called, b.score.contests)}.` +
          (b.pending ? ` ${cap(numberWord(b.pending))} more ${b.pending === 1 ? "is" : "are"} waiting for a result.` : ""),
      );
    }
  }
  const retro = (board.retrospective || []).filter((b: any) => b.score.contests > 0);
  if (retro.length) {
    s.push(
      `A further ${c.retrospective_entries} entries were recorded after polling day, so they are scored separately as retrospective: ` +
        retro.map((b: any) => `${b.short_name ?? b.name} ${countOfN(b.score.called, b.score.contests)}`).join("; ") +
        ".",
    );
  }
  if (!c.outside_entries) s.push("No outside forecaster's calls have been added yet.");
  return s;
}

/* ------------------------------------------------------------------ */
/* Council by-election polling days                                    */
/* ------------------------------------------------------------------ */

const numberWords = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const nWord = (n: number) => numberWords[n] ?? String(n);
/** "the contest", "both contests", "all six contests". */
const allOf = (n: number, noun: string) => (n === 1 ? `the ${noun}` : n === 2 ? `both ${noun}s` : `all ${nWord(n)} ${noun}s`);
const listAnd = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0] ?? "");

/**
 * The opening of /by-elections/week/<date>/, from the polling day the page
 * renders (buildPollingDays in byElectionDays.ts). Counts of contests, seats
 * and candidates only, each with its denominator; parties named as the
 * contests name them, ordered by seats won. Councils are named; candidates
 * never are.
 */
export function pollingDaySummary(day: any): string[] {
  if (!day?.contests?.length) return [];
  const n: number = day.contests.length;
  const date = prettyDate(day.date);
  const councils = day.councils.length > 6
    ? `${day.councils.length} councils, among them ${listAnd(day.councils.slice(0, 4))}`
    : listAnd(day.councils);
  const what = `${cap(nWord(n))} council ${n === 1 ? "by-election" : "by-elections"}`;
  const s: string[] = [];
  if (day.phase === "upcoming") {
    s.push(`${what} ${n === 1 ? "is" : "are"} due on ${date}, in ${councils}.`);
    const listed = day.candidates === 0
      ? "No candidates are listed yet"
      : `${day.candidates} ${day.candidates === 1 ? "candidate is" : "candidates are"} listed so far`;
    const forecast = day.forecasts === 0
      ? "no forecast is published yet"
      : `a forecast is published for ${day.forecasts === n ? allOf(n, "contest") : `${nWord(day.forecasts)} of the ${nWord(n)}`}`;
    s.push(`${listed}, and ${forecast}.`);
    return s;
  }
  s.push(`${what} ${n === 1 ? "was" : "were"} held on ${date}, in ${councils}.`);
  if (day.declared === 0) {
    s.push(`No result has been declared here yet; each contest shows its candidates and the forecast published before the poll.`);
    return s;
  }
  const counts = (day.tally || []).filter((t: any) => t.won > 0).map((t: any) => `${countLabel(t.party)} ${t.won}`);
  s.push(
    `${day.declared === n ? (n === 1 ? "The result has been declared" : `${cap(allOf(n, "result"))} have been declared`) : `${cap(nWord(day.declared))} of the ${nWord(n)} results ${day.declared === 1 ? "has" : "have"} been declared`}. Seats won: ${listAnd(counts)}.`,
  );
  if (day.changeKnown) {
    s.push(
      `Where the previous holder is recorded, ${day.changedHands === 0 ? "no seat changed hands" : `${nWord(day.changedHands)} ${day.changedHands === 1 ? "seat" : "seats"} changed hands`} in ${day.changeKnown === day.declared ? (day.declared === 1 ? "the one contest" : day.declared === 2 ? "both contests" : `all ${nWord(day.declared)} contests`) : `${nWord(day.changeKnown)} of the ${nWord(day.declared)} declared contests`}.`,
    );
  } else {
    s.push("The previous holder is not recorded for any declared contest, so no hold or gain is given.");
  }
  return s;
}

/* ------------------------------------------------------------------ */
/* Council by-election tally                                           */
/* ------------------------------------------------------------------ */

/**
 * The answer sentence of the by-election tally, from the rows of its table
 * (tallyView in byElectionTally.ts). The same shape for every starting point:
 * the four parties with most seats, and any level with the fourth. Independents
 * and the pooled small parties are in the table but are not a party, so they are
 * not named here. Parties level at the top are said to be level, never one
 * ahead of the other. Below the minimum number of contests no party is named.
 */
export const tallySentence = (t: TallySentenceInput): string => sentenceFor(t, (party) => partyProse(party));

/* ------------------------------------------------------------------ */
/* One party in the by-election tally                                  */
/* ------------------------------------------------------------------ */

/** Ballot names that read with "the" in a sentence and are not covered above. */
const PARTY_SUBJECTS: Record<string, string> = {
  "Trade Unionist and Socialist Coalition": "the Trade Unionist and Socialist Coalition",
  "UK Independence Party (UKIP)": "the UK Independence Party (UKIP)",
  "Workers Party of Britain": "the Workers Party of Britain",
  "Yorkshire Party": "the Yorkshire Party",
  "Women's Equality Party": "the Women's Equality Party",
  "Scottish Family Party": "the Scottish Family Party",
};
/** Used where the registered name would break the length of a title or description. */
const PARTY_TITLE_NAMES: Record<string, string> = {
  "Trade Unionist and Socialist Coalition": "TUSC",
  "UK Independence Party (UKIP)": "UKIP",
  "Workers Party of Britain": "Workers Party",
};
export const partySubject = (party: string) => PARTY_SUBJECTS[party] ?? partyProse(party);
export const partyTitleName = (party: string) => PARTY_TITLE_NAMES[party] ?? party;

export interface PartySummaryInput {
  party: string; from: string; to: string; first: string; last: string;
  stood: number; seats: number; contestsWon: number;
}
const times = (n: number, one: string) => `${n.toLocaleString("en-GB")} ${n === 1 ? one : `${one}s`}`;

/** The opening of a party's page: the same two sentences, in the same shape, for every party. */
export function partyTallySentence(t: PartySummaryInput): string {
  const won = t.seats === 0 ? "won no seats"
    : `won ${times(t.seats, "seat")}${t.seats === t.contestsWon ? "" : ` in ${times(t.contestsWon, "contest")}`}`;
  return `From ${prettyDate(t.from)} to ${prettyDate(t.to)}, ${partySubject(t.party)} stood in ${times(t.stood, "council by-election")} and ${won}. `
    + (t.first === t.last ? `That contest was on ${prettyDate(t.last)}.`
      : `The first of those contests was on ${prettyDate(t.first)} and the latest on ${prettyDate(t.last)}.`);
}

export function partyTallyDescription(t: PartySummaryInput): string {
  const [a, b] = [t.first.slice(0, 4), t.last.slice(0, 4)];
  const years = a === b ? a : `${a} to ${b}`;
  return `${partyTitleName(t.party)} at council by-elections, ${years}: ${times(t.stood, "contest")} stood in, ${times(t.seats, "seat")} won. By year and by council, with sources.`;
}

export const partyTallyTitle = (party: string) => {
  const full = `${party} council by-election results and wins`;
  return full.length <= 60 ? full : `${partyTitleName(party)} council by-election results and wins`;
};

/** How far the record of previous holders reaches for one party. */
export function partyHolderCoverage(t: { party: string; from: string; known: number; stood: number; defendedOnly: number }): string {
  return `Our record of who held each seat before begins on ${prettyDate(t.from)}. `
    + `Since then ${partySubject(t.party)} stood in ${times(t.stood, "contest")}, and we know the previous holder in ${t.known.toLocaleString("en-GB")} of them.`
    + (t.defendedOnly ? ` ${times(t.defendedOnly, "further contest")} where the party held a seat and put up no candidate ${t.defendedOnly === 1 ? "is" : "are"} counted too.` : "");
}

/* ------------------------------------------------------------------ */
/* Forecast record                                                     */
/* ------------------------------------------------------------------ */

const fmtN = (n: number) => n.toLocaleString("en-GB");
const share1 = (called: number, of: number) => ((100 * called) / of).toFixed(1);

/**
 * The opening of /forecast-record/, from the record the page renders
 * (data/transparency/model-record.json, with the by-election cards resolved
 * from the scoreboard ledger). Live figures and back-tests are always named
 * as such and never added together. Names no individual.
 */
export function forecastRecordSummary(tests: any[]): string[] {
  const byId = Object.fromEntries((tests || []).map((t: any) => [t.id, t]));
  const s: string[] = [];
  s.push(
    "How the UK Elections forecast has done, test by test. Forecasts published before the count are shown apart from back-tests scored afterwards.",
  );
  const w = byId["council-wards"];
  if (w?.live?.called != null) {
    s.push(
      `On 7 May 2026 the published forecast named the party that topped the poll in ${fmtN(w.live.called)} of ${fmtN(w.live.of)} council wards: ${share1(w.live.called, w.live.of)}%.`,
    );
  }
  const b = byId["council-byelections"];
  if (b?.live?.called != null && b.live.of) {
    s.push(
      `Since June 2026, forecasts captured before polls opened have named the leading party in ${b.live.called} of ${b.live.of} council by-elections.`,
    );
  }
  s.push("Other forecasters beat the published forecast on several measures. Their own figures are below.");
  return s;
}

/* ------------------------------------------------------------------ */
/* One council's by-elections                                          */
/* ------------------------------------------------------------------ */

export interface CouncilByElectionInput {
  council: string; contests: number; seats: number; from: string; to: string;
  /** Seats by the winner's party, or null where there are too few contests to count by party. */
  won: Array<{ party: string; seats: number }> | null;
  changes: { from: string; to: string; contests: number; of: number; held: number; changed: number } | null;
  countyUntil: { date: string; contests: number } | null;
  leftOutBefore: { date: string; contests: number } | null;
  earlierName: { name: string; contests: number } | null;
}

/** Parties too small to have a name of their own in the tally are one group, so no ballot label reaches a sentence. */
const groupName = (party: string) => (party === "Independent" ? "independents"
  : party === "Other" ? "other parties and local groups" : partyProse(party));

export function councilByElectionSummary(c: CouncilByElectionInput): string[] {
  const n = (x: number) => x.toLocaleString("en-GB");
  const of = (x: number, one: string) => `${n(x)} ${x === 1 ? one : `${one}s`}`;
  const were = (x: number) => (x === 1 ? "was" : "were");
  const out = [c.contests === 1
    ? `${c.council} has had one council by-election since 1 January 2016, on ${prettyDate(c.from)}, for ${of(c.seats, "seat")}.`
    : `${c.council} has had ${n(c.contests)} council by-elections since 1 January 2016, filling ${of(c.seats, "seat")}. The first on file was on ${prettyDate(c.from)} and the latest on ${prettyDate(c.to)}.`];
  if (c.won) {
    const said = [...c.won]
      .sort((a, b) => b.seats - a.seats || a.party.localeCompare(b.party, "en-GB"))
      .map((w) => `${groupName(w.party)} ${n(w.seats)}`);
    out.push(`Seats won: ${said.length > 1 ? `${said.slice(0, -1).join(", ")} and ${said.at(-1)}` : said[0]}.`);
  }
  if (c.changes) {
    const span = c.changes.from === c.changes.to ? `On ${prettyDate(c.changes.from)}` : `From ${prettyDate(c.changes.from)} to ${prettyDate(c.changes.to)}`;
    const cover = c.changes.contests === c.changes.of ? "" : `, counting the ${n(c.changes.contests)} of ${of(c.changes.of, "contest")} where the previous holder is on record`;
    const held = c.changes.held ? `${of(c.changes.held, "seat")} ${were(c.changes.held)} held` : "no seat was held";
    const changed = c.changes.changed ? `${n(c.changes.changed)} changed hands` : "none changed hands";
    out.push(`${span}${cover}, ${held} and ${changed}.`);
  }
  if (c.countyUntil?.contests) {
    out.push(`${of(c.countyUntil.contests, "contest")} ${were(c.countyUntil.contests)} held before ${prettyDate(c.countyUntil.date)}, when this was a county council.`);
  }
  if (c.earlierName?.contests) {
    out.push(`${of(c.earlierName.contests, "contest")} ${were(c.earlierName.contests)} held when the council was called ${c.earlierName.name}.`);
  }
  if (c.leftOutBefore?.contests) {
    out.push(`The former county council of the same name was wound up on ${prettyDate(c.leftOutBefore.date)}. Its ${of(c.leftOutBefore.contests, "by-election")} ${c.leftOutBefore.contests === 1 ? "is" : "are"} not counted here.`);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* One council's 6 May 2027 election                                   */
/* ------------------------------------------------------------------ */

export interface CouncilElection2027Input {
  council: string;
  nation: "E" | "S" | "W";
  pollingDay: string;
  thirds: boolean;
  seatsUp: number | null;
  area: { one: string; many: string };
  /** From the locked file: areas forecast, where each party is named first, and how many are close. */
  forecast: { wards: number; first: Array<{ party: string; wards: number }>; close: number } | null;
}

const SMALLER = "independents and smaller parties, counted together,";
/** "the Conservatives are", "Labour is": the prose name ends in an s where it is a plural. */
const isAre = (party: string) => (party === "Others" || /s$/.test(partyProse(party)) ? "are" : "is");

/**
 * The date, what is up, and where each party is named first, every one of
 * them. It counts wards and never seats, and says nothing about who would run
 * the council (docs/preregistration-2027.md, term 9 and F).
 */
export function councilElection2027Summary(c: CouncilElection2027Input): string[] {
  const body = c.council.replace(/ Council$/, "");
  const seats = c.seatsUp === null ? "" : `, ${c.seatsUp} seats,`;
  const out = [`${body} votes on Thursday ${prettyDate(c.pollingDay)}. ${c.thirds ? "A third of the council" : "The whole council"}${seats} is up for election.`];
  if (!c.forecast) {
    out.push(`We publish no forecast for councils in ${{ E: "this part of England", S: "Scotland", W: "Wales" }[c.nation]}.`);
    return out;
  }
  const f = c.forecast;
  const phrases = f.first.map((r, i) => i === 0
    ? `${r.party === "Others" ? SMALLER : partyProse(r.party)} ${isAre(r.party)} named first in ${r.wards} of the ${f.wards} ${c.area.many}`
    : `${r.party === "Others" ? SMALLER : partyProse(r.party)} in ${r.wards}`);
  out.push(`In our forecast ${phrases.length > 1 ? `${phrases.slice(0, -1).join(", ")} and ${phrases.at(-1)}` : phrases[0]}.`);
  if (f.close) out.push(`The first two are under 5 points apart in ${f.close} ${f.close === 1 ? c.area.one : c.area.many}.`);
  return out;
}
