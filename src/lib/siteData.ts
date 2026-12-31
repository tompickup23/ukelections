import { councilNextElection, type NextElectionLabel } from "./nextElections";
/**
 * siteData.ts. shared headline data shown across the public surface.
 *
 * One canonical source for every page so headline numbers can never disagree
 * between, say, the homepage and the 7 May 2026 forecast page. Every page that
 * shows a top-line stat reads from here.
 */
import {
  loadSummary,
  loadIdentity,
  loadBacktest,
  loadGePredictions,
  loadGeSummary,
  loadGeBacktest,
  loadCouncilCycles,
  loadMay7Control,
  loadMay7Postaudit,
  type CouncilCycle,
} from "./predictions";

// Reference election dates. Tom updates ELECTION_DATE_MAY when the next
// election cycle rolls over (e.g. after 7 May 2026 → May 2027).
export const ELECTION_DATE_MAY = "2026-05-07";

export interface MayHeadline {
  date: string;
  council_count: number;
  ward_count: number;
  candidate_count: number;
  seats_total: number;
  seat_tallies: Array<{ party: string; seats: number; share: number }>;
  generated_at: string;
  /** Contests the May 2024 back-test scored. Never ward_count, which is the May 2026 list. */
  backtest_contests: number;
  backtest_winner_accuracy: number;
  backtest_major_party_mae: number;
}

export interface GeHeadline {
  total_seats: number;
  seat_tallies: Array<{ party: string; seats: number; share: number }>;
  national_vote_share: Array<{ party: string; share: number }>;
  generated_at: string;
  polling_window: string | null;
  backtest_winner_accuracy: number;
  backtest_major_party_mae: number;
}

function rankTallies(map: Record<string, number>, total: number) {
  return Object.entries(map)
    .filter(([, n]) => (n || 0) > 0)
    .sort((a, b) => (b[1] as number) - (a[1] as number))
    .map(([party, seats]) => ({
      party,
      seats: seats as number,
      share: total > 0 ? (seats as number) / total : 0,
    }));
}

export function loadMayHeadline(): MayHeadline {
  const summary = loadSummary();
  const identity = loadIdentity();
  const backtest = loadBacktest();
  const wardCount = identity.wards.filter(
    (w: any) => w.tier === "local" || w.tier === "mayor",
  ).length;
  const candidateCount = identity.wards.reduce(
    (s: number, w: any) => s + (w.candidate_count || 0),
    0,
  );
  const tallies: Record<string, number> = {};
  for (const c of summary.councils as any[]) {
    for (const [party, seats] of Object.entries(c.predicted_seat_winners || {})) {
      tallies[party] = (tallies[party] || 0) + (seats as number);
    }
  }
  const seatsTotal = Object.values(tallies).reduce((s, v) => s + v, 0);
  return {
    date: ELECTION_DATE_MAY,
    council_count: summary.council_count,
    ward_count: wardCount,
    candidate_count: candidateCount,
    seats_total: seatsTotal,
    seat_tallies: rankTallies(tallies, seatsTotal),
    generated_at: summary.snapshot.generated_at as string,
    backtest_winner_accuracy: backtest.winner_accuracy,
    backtest_contests: backtest.totals.with_actual,
    backtest_major_party_mae: backtest.overall_mae.major_parties_avg,
  };
}

export function loadGeHeadline(): GeHeadline {
  const summary = loadGeSummary();
  const ge = loadGePredictions();
  const backtest = loadGeBacktest();
  const totalSeats = Object.values(ge.predictions || {}).filter((p: any) => p?.prediction).length;
  const tallies = (summary.seat_tallies_by_party as Record<string, number>) || {};
  const shareMap = (summary.national_vote_share as Record<string, number>) || {};
  const ranked = Object.entries(shareMap)
    .filter(([, s]) => (s as number) > 0.005)
    .sort((a, b) => (b[1] as number) - (a[1] as number))
    .map(([party, share]) => ({ party, share: share as number }));
  // Polling window pulled from override.json if available, else the snapshot.
  let pollingWindow: string | null = null;
  try {
    const ov = (summary as any).snapshot?.polling_fieldwork_window || null;
    if (ov) pollingWindow = ov;
  } catch {
    /* ignore */
  }
  return {
    total_seats: totalSeats,
    seat_tallies: rankTallies(tallies, totalSeats),
    national_vote_share: ranked,
    generated_at: summary.snapshot.generated_at as string,
    polling_window: pollingWindow,
    backtest_winner_accuracy: backtest.summary?.stm?.winner_accuracy ?? 0,
    backtest_major_party_mae: backtest.summary?.stm?.major_party_mae_avg ?? 0,
  };
}

let _pollingLatest: string | null | undefined;
/**
 * Last fieldwork day of the newest poll in the Westminster average the GE
 * forecast is built on (data/polling/override.json). This is the date the
 * forecast speaks for. It moves only when a new poll enters the average, unlike
 * the snapshot's generated_at, which the nightly rewrites even when nothing
 * changed, and which the discovery fingerprint deliberately ignores.
 */
export function loadPollingFieldworkLatest(): string | null {
  if (_pollingLatest !== undefined) return _pollingLatest;
  try {
    const ov = JSON.parse(readFileSync(resolve(process.cwd(), "data/polling/override.json"), "utf8"));
    const latest = ov?.sources?.uk_westminster?.fieldwork_window?.latest;
    _pollingLatest = typeof latest === "string" && /^\d{4}-\d{2}-\d{2}$/.test(latest) ? latest : null;
  } catch {
    _pollingLatest = null;
  }
  return _pollingLatest;
}

export interface Countdown {
  days_until: number;
  has_passed: boolean;
  date_iso: string;
  date_pretty: string;
}

export function countdownToMay(now: Date = new Date()): Countdown {
  // Use UTC midnight of the election date so the count is timezone-stable.
  const target = new Date(`${ELECTION_DATE_MAY}T00:00:00Z`);
  const diffMs = target.getTime() - now.getTime();
  const days = Math.ceil(diffMs / 86400_000);
  return {
    days_until: Math.max(0, days),
    has_passed: diffMs <= 0,
    date_iso: ELECTION_DATE_MAY,
    date_pretty: "Thursday 7 May 2026",
  };
}

// ---------- Council cycles + 7 May 2026 actuals ----------

export interface May7Headline {
  contesting_councils: number;
  reform_majorities: number;
  reform_largest_noc: number;
  reform_seats_won: number;
  control_by_party: Record<string, number>;
  noc_count: number;
  /** Share of the target cohort declared, as a fraction (0.977, not 97.7). */
  declared_coverage_share: number;
  /** Ward and mayoral ballots the May 2026 scorecard graded. */
  ballots_evaluated: number;
  live_winner_accuracy: number;
  live_major_party_mae: number;
  prereg_winner_accuracy: number;
  prereg_major_party_mae: number;
}

/**
 * Councils that held their scheduled elections on 7 May 2026. The control
 * record also holds councils where the only vote that day was a by-election.
 * Counting those as elections won credited Reform UK with taking West
 * Northamptonshire, which it had held since May 2025, off one by-election seat.
 */
export function loadMay7ScheduledCouncils(): any[] {
  const scheduled = new Set(
    (loadIdentity().wards as any[])
      .filter((w) => w.tier === "local" && !w.ballot_paper_id.includes(".by."))
      .map((w) => w.council_slug),
  );
  return (loadMay7Control().councils as any[]).filter((c) => scheduled.has(c.council_slug));
}

/** Seats won in the scheduled elections, by party slug. By-elections held the same day are left out. */
export function loadMay7SeatsWon(): Record<string, number> {
  const won: Record<string, number> = {};
  for (const c of loadMay7ScheduledCouncils()) {
    for (const [party, n] of Object.entries((c.may7_wins?.by_party || {}) as Record<string, number>)) {
      won[party] = (won[party] || 0) + n;
    }
  }
  return won;
}

export function loadMay7Headline(): May7Headline {
  const councils = loadMay7ScheduledCouncils();
  const pa = loadMay7Postaudit();
  const totalDeclared = councils.filter((c) => c.may7_wins?.evaluated_ballots).length;
  const totalTargeted = councils.length;
  const controlByParty: Record<string, number> = {};
  for (const c of councils) {
    if (c.control?.status !== "majority") continue;
    controlByParty[c.control.controlling_party] = (controlByParty[c.control.controlling_party] || 0) + 1;
  }
  return {
    contesting_councils: councils.length,
    reform_majorities: councils.filter((c) => c.reform?.has_majority).length,
    reform_largest_noc: councils.filter((c) => c.reform?.is_largest && !c.reform?.has_majority).length,
    reform_seats_won: loadMay7SeatsWon().ref || 0,
    control_by_party: controlByParty,
    noc_count: councils.filter((c) => c.control?.status === "no_overall_control").length,
    // The post-audit snapshot stores coverage_pct already multiplied by 100
    // (97.7). Read raw, then multiplied by 100 again on /past-results/, it
    // published "9770.0% of the target cohort". Convert at the boundary so
    // every reader gets a fraction, the same unit as the fallback.
    declared_coverage_share: typeof pa.snapshot?.coverage_pct === "number"
      ? pa.snapshot.coverage_pct / 100
      : (totalTargeted ? totalDeclared / totalTargeted : 0),
    ballots_evaluated: pa.live?.summary?.ballots_evaluated ?? 0,
    live_winner_accuracy: pa.live?.summary?.winner_accuracy ?? 0,
    live_major_party_mae: pa.live?.summary?.major_party_mae_avg ?? 0,
    prereg_winner_accuracy: pa.prereg?.summary?.winner_accuracy ?? 0,
    prereg_major_party_mae: pa.prereg?.summary?.major_party_mae_avg ?? 0,
  };
}

/**
 * Council by-election results in the tracked ledger that were read from the
 * returning officer's own declaration (review_status hand_verified_declaration).
 * Rows checked another way are not counted.
 */
export function loadDeclarationCheckedCount(): number {
  const ledger = readJsonIfExists("data/history/byelection-appends.json");
  const rows: any[] = Array.isArray(ledger) ? ledger : (ledger?.results ?? []);
  return rows.filter((row) => row?.review_status === "hand_verified_declaration").length;
}

export function loadCycleFor(councilSlug: string): CouncilCycle | null {
  const f = loadCouncilCycles();
  return f.councils[councilSlug] || null;
}

const COUNCIL_TYPE_LABELS: Record<string, string> = {
  london_borough: "London borough",
  metropolitan_borough: "Metropolitan borough",
  unitary_authority: "Unitary authority",
  district_council: "District council",
  county_council: "County council",
  welsh_principal_area: "Welsh principal area",
  unclassified: "Council",
};

export function councilTypeLabel(type: string | undefined | null): string {
  return COUNCIL_TYPE_LABELS[type || ""] || "Council";
}

/**
 * Public-facing label for a council's next election. Dates come only from
 * council-next-elections.json records verified against an electoral change
 * order or the council's own notices; anything else shows "Not verified".
 */
export function formatNextElection(cycle: CouncilCycle | null): NextElectionLabel {
  return councilNextElection(cycle?.council_slug);
}

// ---------- Upcoming elections ----------

import { readFileSync, existsSync, readdirSync } from "node:fs";
import { resolve, basename } from "node:path";

export interface UpcomingContest {
  id: string;
  kind: "by_election" | "general_election" | "devolved";
  name: string;
  short_name: string;
  region: string;
  polling_day_iso: string;
  polling_day_label: string;
  polling_day_short_label: string;
  days_until: number;
  headline_summary: string;
  headline_winner: string | null;
  headline_runner_up: string | null;
  margin_pp: number | null;
  classification: string | null;
  href: string;
  source_file: string | null;
  central_shares: Array<{ party: string; pct: number }>;
  key_candidates: Array<{ party: string; candidate: string }>;
  trigger_note: string | null;
}

// Astro runs `astro build` from the project root, so process.cwd() is the
// reliable anchor here. same pattern as predictions.ts. Don't switch this
// to import.meta.url: Vite rewrites the JS bundle path during build and
// loadUpcomingElections() then silently returns [] (no homepage hero).
function readJsonIfExists(rel: string): any | null {
  const p = resolve(process.cwd(), rel);
  if (!existsSync(p)) return null;
  try {
    return JSON.parse(readFileSync(p, "utf8"));
  } catch {
    return null;
  }
}

function daysUntil(iso: string, now: Date = new Date()): number {
  const target = new Date(`${iso}T00:00:00Z`);
  return Math.ceil((target.getTime() - now.getTime()) / 86_400_000);
}

function prettyDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * When a refreshed forecast was generated, for stamping on any page that
 * quotes a number from it.
 *
 * Every page carrying the GE seat tally said "refreshed daily" and none of
 * them said *when*. The tally moves with the polling: it ran 288, then 322,
 * then 325 across a single month. A reader served a stale cached copy of one
 * page and a fresh copy of another had no way to tell staleness from
 * contradiction, and at least one external audit concluded the site published
 * two different current forecasts. A visible timestamp settles it without
 * depending on anyone's cache behaving.
 */
export function forecastStamp(isoTimestamp: string): string {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }) + " UTC";
}

/**
 * Returns every imminent UK contest the site currently models, ordered by
 * polling day ascending. Skips contests whose polling day has already passed.
 *
 * Auto-discovered from any forecast JSON in `data/predictions/by-elections/`
 * whose filename matches `<slug>-YYYY-MM-DD.json` (skipping `.analysis.json`
 * sidecars). The slug must also have a matching page at
 * `/src/pages/by-elections/<slug>/index.astro` for the link to resolve.
 *
 * Forecast JSON shape (canonical):
 *   {
 *     contest: { polling_day: "YYYY-MM-DD", pcon24cd: "...", region: "..." },
 *     forecast: { winner, runner_up, margin_pp, classification, headline }
 *   }
 *
 * Drop a new file in that directory and a new `[slug]/index.astro` page .
 * the homepage card appears with no further code changes.
 *
 * A contest whose polling day is not yet set is stored WITHOUT the date suffix
 * (`<slug>.json`), which is why the filename match below is a filter and not
 * just a slug parser: an undated contest has nothing to count down to, so it is
 * deliberately invisible to the homepage hero while still listing on
 * /by-elections/. Rename the file the day a writ fixes a polling day.
 */
export function loadUpcomingElections(now: Date = new Date()): UpcomingContest[] {
  const dirRel = "data/predictions/by-elections";
  const dirAbs = resolve(process.cwd(), dirRel);
  if (!existsSync(dirAbs)) return [];

  const out: UpcomingContest[] = [];
  for (const filename of readdirSync(dirAbs)) {
    if (!filename.endsWith(".json")) continue;
    // Skip analysis sidecar files (e.g. makerfield-2026-06-18.analysis.json).
    if (filename.endsWith(".analysis.json")) continue;

    // Parse <slug>-YYYY-MM-DD.json. The slug may itself contain hyphens
    // (e.g. "newcastle-upon-tyne-east-2026-...") so anchor on the trailing
    // ISO date.
    const stem = basename(filename, ".json");
    const dateMatch = stem.match(/^(.+)-(\d{4}-\d{2}-\d{2})$/);
    if (!dateMatch) continue;
    const [, slug, pollingDay] = dateMatch;

    const data = readJsonIfExists(`${dirRel}/${filename}`);
    if (!data) continue;

    const pdIso: string = data.contest?.polling_day || pollingDay;
    const days = daysUntil(pdIso, now);
    if (days < 0) continue;

    const winner = data.forecast?.winner || null;
    const runnerUp = data.forecast?.runner_up || null;
    const marginPp = data.forecast?.margin_pp != null ? data.forecast.margin_pp * 100 : null;
    const region: string =
      data.contest?.region_label ||
      data.contest?.region ||
      data.contest?.country ||
      "United Kingdom";
    // Forecast files use `contest.constituency_name` (canonical) or `pcon_name`
    // historically. Prefer the proper name + "parliamentary by-election"
    // suffix; fall back to slug-derived name only if no constituency name is
    // present.
    const constituencyName: string | null =
      data.contest?.constituency_name || data.contest?.pcon_name || null;
    const contestName: string =
      data.contest?.name ||
      (constituencyName
        ? `${constituencyName} parliamentary by-election`
        : `${slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())} by-election`);
    const shortName: string = constituencyName
      ? `${constituencyName} by-election`
      : contestName;

    // Pull central-share dict; sort descending and convert to array of
    // {party, pct}. Filter to parties with >= 0.005 share so trivial
    // independents don't bloat the hero.
    const sharesDict: Record<string, number> = data.forecast?.central_shares || {};
    const centralShares = Object.entries(sharesDict)
      .filter(([, p]) => (p as number) > 0.005)
      .sort((a, b) => (b[1] as number) - (a[1] as number))
      .map(([party, pct]) => ({ party, pct: pct as number }));

    // Pull candidates whose party is in centralShares. gives us the
    // race-bar a name to attach to each segment.
    const partySet = new Set(centralShares.map((s) => s.party));
    const keyCandidates: Array<{ party: string; candidate: string }> = (
      (data.candidates || []) as any[]
    )
      .filter((c) => partySet.has(c.party) && c.candidate && c.candidate !== "to be confirmed")
      .map((c) => ({ party: c.party, candidate: c.candidate }));

    out.push({
      id: stem,
      kind: "by_election",
      name: contestName,
      short_name: shortName,
      region,
      polling_day_iso: pdIso,
      polling_day_label: prettyDate(pdIso),
      polling_day_short_label: shortDate(pdIso),
      days_until: days,
      headline_summary:
        data.forecast?.headline ||
        (winner && runnerUp ? `${winner} expected to beat ${runnerUp}` : "Forecast pending"),
      headline_winner: winner,
      headline_runner_up: runnerUp,
      margin_pp: marginPp,
      classification: data.forecast?.classification || null,
      href: `/by-elections/${slug}/`,
      source_file: `${dirRel}/${filename}`,
      central_shares: centralShares,
      key_candidates: keyCandidates,
      trigger_note: data.contest?.trigger?.stated_reason || null,
    });
  }

  return out.sort((a, b) => a.days_until - b.days_until);
}

export interface LocalHeroContest {
  status: string;
  contest: { polling_day: string; ballot_paper_id: string };
}

export interface LocalPollingDay {
  kind: "local_by_elections";
  polling_day_iso: string;
  headline: string;
  count: number;
  href: string;
}

/** Select the next polling day inside the fortnight, retaining the parliamentary hero. */
export function selectHomepageContest(
  parliamentary: UpcomingContest[],
  local: LocalHeroContest[],
  now: Date = new Date(),
): UpcomingContest | LocalPollingDay | null {
  const withinFortnight = (iso: string) => {
    const days = daysUntil(iso, now);
    return days >= 0 && days <= 14;
  };
  const parliament = parliamentary
    .filter(c => withinFortnight(c.polling_day_iso))
    .sort((a, b) => a.polling_day_iso.localeCompare(b.polling_day_iso))[0];
  const eligible = local.filter(c => c.status === "upcoming" && withinFortnight(c.contest.polling_day));
  const date = eligible.map(c => c.contest.polling_day).sort()[0];
  // The existing parliamentary presentation wins when both types poll together.
  if (parliament && (!date || parliament.polling_day_iso <= date)) return parliament;
  if (!date) return null;
  const count = new Set(eligible.filter(c => c.contest.polling_day === date).map(c => c.contest.ballot_paper_id)).size;
  const words = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve"];
  const label = new Date(`${date}T00:00:00Z`).toLocaleDateString("en-GB", {
    weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
  });
  return {
    kind: "local_by_elections", polling_day_iso: date, count,
    headline: `${words[count] ?? count} council by-election${count === 1 ? "" : "s"} on ${label}`,
    href: "/by-elections/this-week/",
  };
}

export function loadHomepageContest(now: Date = new Date()) {
  const directory = "data/contests/local-byelections";
  const absolute = resolve(process.cwd(), directory);
  const local: LocalHeroContest[] = existsSync(absolute)
    ? readdirSync(absolute).filter(name => name.endsWith(".json"))
      .map(name => readJsonIfExists(`${directory}/${name}`))
      .filter((record): record is LocalHeroContest => Boolean(record?.contest?.polling_day && record?.contest?.ballot_paper_id))
    : [];
  return selectHomepageContest(loadUpcomingElections(now), local, now);
}

function shortDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Lower-cased two/three-letter slug → full party name. Council-control.json
 * keys its by_party tallies on slugs ("con", "lab", "ld", "ref", "green",
 * "snp", "pc", "nat", "ukip", "other") which we expand for display.
 */
/** The party in control by its own name where the control record holds one ("other" pools every smaller party). */
export function controllingPartyName(control: any): string | null {
  if (!control?.controlling_party) return null;
  return control.controlling_party_name || partySlugToName(control.controlling_party);
}

export function partySlugToName(slug: string): string {
  switch (slug) {
    case "con": return "Conservative";
    case "lab": return "Labour";
    case "ld": return "Liberal Democrats";
    case "ref": return "Reform UK";
    case "green": return "Green Party";
    case "snp": return "SNP";
    case "pc": return "Plaid Cymru";
    case "nat": return "Nationalist";
    case "ukip": return "UKIP";
    case "other": return "Independent / Other";
    default: return slug;
  }
}

/**
 * Plain-English label for a UK party. Matches the way TV results graphics
 * shorten long official party names so readers aren't confronted with a
 * "Speaker seeking re-election" or "Workers Party of Britain" cell.
 */
export function shortPartyLabel(party: string): string {
  switch (party) {
    case "Liberal Democrats": return "Lib Dem";
    case "Speaker seeking re-election": return "Speaker";
    case "Workers Party of Britain": return "Workers Party";
    case "Traditional Unionist Voice - TUV": return "TUV";
    case "Sinn Féin": return "Sinn Féin";
    case "Restore Britain": return "Restore";
    case "National Housing Party United Kingdom": return "National Housing";
    default: return party;
  }
}

/**
 * The winner of a declared council result as readers should see it. A winner
 * filed under the pooled "Other" lane is named by its own ballot label.
 */
export function resultWinnerLabel(result: any): string {
  if (result?.winner_party === "Other" && result.winner_party_name) return result.winner_party_name;
  return shortPartyLabel(result?.winner_party);
}

// AI DOGE sister-site link (council spending). Two-step join, both keyed
// on ONS/GSS code, never on name: council_slug -> lad24cd (this repo's own
// registry, data/identity/council-slug-to-lad24.json) -> lad24cd -> aidoge
// council id (data/identity/aidoge-council-map.json, a snapshot of
// clawd's council_crosswalk.json joined against aidoge-site's published
// summaries/index.json, every principal council with an ONS code and an
// aidoge.co.uk page, whether or not it has a published spending total yet).
// The Barnsley and Sheffield (Boundary Change) Order 2024 reissued both
// codes from 1 April 2025 (Barnsley E08000016 -> E08000038, Sheffield
// E08000019 -> E08000039). This repo's own council-slug-to-lad24.json
// carries the new codes; the aidoge join table (built from clawd's
// council_crosswalk.json, keyed on the pre-2025 codes the Census 2021
// base and the LAD24 boundary file still use) does not. ukdemographics
// hit the identical split and documents it in
// src/data/lookups/area-code-aliases.json; this is the same two-entry fix.
const AIDOGE_CODE_ALIASES: Record<string, string> = {
  E08000038: "E08000016",
  E08000039: "E08000019",
};

let _aidogeSlugToLad: Record<string, { lad24cd: string | null }> | null = null;
let _aidogeCodeToCouncil: Record<string, { id: string; name: string; latest_fy: string | null }> | null = null;

function loadAidogeJoinTables() {
  if (!_aidogeSlugToLad) {
    const slugMap = JSON.parse(
      readFileSync(resolve(process.cwd(), "data/identity/council-slug-to-lad24.json"), "utf8")
    );
    _aidogeSlugToLad = slugMap.map;
  }
  if (!_aidogeCodeToCouncil) {
    const councilMap = JSON.parse(
      readFileSync(resolve(process.cwd(), "data/identity/aidoge-council-map.json"), "utf8")
    );
    _aidogeCodeToCouncil = councilMap.councils;
  }
  return { slugToLad: _aidogeSlugToLad!, codeToCouncil: _aidogeCodeToCouncil! };
}

export interface AidogeLink {
  url: string;
  name: string;
  hasSpendingData: boolean;
}

/**
 * Resolves a UKE council_slug to its AI DOGE council-spending page, if the
 * two registries agree on an ONS code. Returns null rather than guessing:
 * eleven council_slugs in council-slug-to-lad24.json have no lad24cd at all
 * (county-tier remnants), and anything else genuinely absent from the
 * aidoge crosswalk stays unlinked rather than pointed at a guess.
 */
export function getAidogeLink(councilSlug: string): AidogeLink | null {
  const { slugToLad, codeToCouncil } = loadAidogeJoinTables();
  const ladEntry = slugToLad[councilSlug];
  const lad24cd = ladEntry?.lad24cd;
  if (!lad24cd) return null;
  const council = codeToCouncil[lad24cd] ?? codeToCouncil[AIDOGE_CODE_ALIASES[lad24cd]];
  if (!council) return null;
  return {
    url: `https://aidoge.co.uk/councils/${council.id}/`,
    name: council.name,
    hasSpendingData: !!council.latest_fy,
  };
}
