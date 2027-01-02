import { byElectionResultCards } from "./byElectionCards";
import { loadPollingDays, type PollingDay } from "./byElectionDays";
import { loadTallyViews, winningShare, winningShareCard } from "./byElectionTally";
import { loadTallyParties } from "./tallyParties";
import { prettyElectionDate } from "./byElections";
import councils2027 from "../../data/identity/councils-2027.json";
import { loadScoreboard } from "./byelectionScoreboard";
import { loadModelRecord } from "./forecastRecord";
import { council2027Cards } from "./council2027";
/**
 * ogEntries.ts. single source of truth for which pages get a
 * Satori-rendered Open Graph card, and what goes on it.
 *
 * Two consumers:
 *   - src/pages/og/[...slug].png.ts  → renders one PNG per entry
 *   - src/layouts/BaseLayout.astro   → decides whether a page's
 *     <meta property="og:image"> may point at /og/<slug>.png
 *
 * They MUST agree. Before this module existed the layout mapped every
 * page path → /og/<path>.png unconditionally, so the ~3,000 ward pages
 * (and every page during a BUILD_OG=0 build) advertised an OG URL that
 * was never generated. Cloudflare Pages answers those with the HTML
 * 404 body under a 200, so crawlers got text/html where they expected
 * image/png and every social preview broke.
 *
 * Gated behind BUILD_OG=1. When unset, buildEntries() returns [] —
 * which now also means the layout falls back to the static card for
 * every page, so an iteration build never advertises a card it did not
 * render.
 *
 * Slug shape:
 *   index                              → homepage
 *   forecasts/general-election         → GE forecast hub
 *   by-elections/makerfield            → Makerfield by-election
 *   polling                            → /polling/
 *   past-results                       → /past-results/
 *   councils                           → /councils/
 *   elections/2027/<council>           → each council voting on 6 May 2027
 *   seats/parliament/<slug>            → each of 650 PCONs
 *   seats/<council>                    → ~360 LADs
 *
 * Ward pages (~3,000) are skipped in v1 to keep build time under
 * 12 minutes; they fall back to the static card.
 */
import {
  loadGePredictions,
  loadIdentity,
  loadMay7Control,
  partyColour,
} from "./predictions";
import {
  loadGeHeadline,
  loadMay7Headline,
  loadUpcomingElections,
  shortPartyLabel,
  controllingPartyName,
  partySlugToName,
} from "./siteData";
import { UK_WESTMINSTER_2026_APRIL_AVERAGE } from "./nationalPolling.js";
import type { OgLeagueRow, OgShare, OgPoint } from "./ogRenderer";

export const BUILD_OG = process.env.BUILD_OG === "1";

export interface OgEntry {
  slug: string; // url path WITHOUT leading /og and trailing .png, e.g. "index" or "seats/parliament/wigan"
  eyebrow: string;
  headline: string;
  subline?: string;
  shares?: OgShare[];
  sharesCaption?: string;
  accentColour?: string;
  partyChipLabel?: string | null;
  partyChipColour?: string | null;
  /** Printed at the foot in place of the tagline, for a card that names its source. */
  footerNote?: string;
  /** A short series drawn as a line, in place of the share bar. */
  points?: OgPoint[];
  league?: OgLeagueRow[];
}

// Helper: convert {party → number} into the top-N OgShare list with
// optional sub-labels (e.g. seat counts).
function topShares(
  rawShares: Record<string, number>,
  topN: number,
  subLabelOf?: (party: string, value: number) => string | undefined,
): OgShare[] {
  return Object.entries(rawShares)
    .filter(([, v]) => (v as number) > 0)
    .sort((a, b) => (b[1] as number) - (a[1] as number))
    .slice(0, topN)
    .map(([party, value]) => ({
      party,
      partyLabel: shortPartyLabel(party),
      pct: value as number,
      colour: partyColour(party),
      subLabel: subLabelOf ? subLabelOf(party, value as number) : undefined,
    }));
}

// Normalise an absolute-value distribution (e.g. seat counts) into
// 0..1 shares. Returns the same shape as topShares but with pct
// renormalised so the bar fills 100%.
function topSharesAbsolute(
  rawCounts: Record<string, number>,
  topN: number,
  subLabelOf?: (party: string, count: number) => string | undefined,
): OgShare[] {
  const entries = Object.entries(rawCounts).filter(([, v]) => (v as number) > 0);
  const sorted = entries.sort((a, b) => (b[1] as number) - (a[1] as number)).slice(0, topN);
  const sum = sorted.reduce((s, [, v]) => s + (v as number), 0) || 1;
  return sorted.map(([party, count]) => ({
    party,
    partyLabel: shortPartyLabel(party),
    pct: (count as number) / sum,
    colour: partyColour(party),
    subLabel: subLabelOf ? subLabelOf(party, count as number) : `${(count as number).toLocaleString()} seats`,
  }));
}

const NEUTRAL_ACCENT = "#e3d9c3";
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * One card per council by-election polling day. Once results are in, the bar
 * is the seats won by each party that day, the page's own headline figure.
 * Before that it is a plain card: the date, the count and the councils.
 */
export function pollingDayCard(day: PollingDay): OgEntry {
  const n = day.contests.length;
  const date = prettyElectionDate(day.date);
  const winners = day.tally.filter((row) => row.won > 0).sort((x, y) => y.won - x.won || x.party.localeCompare(y.party));
  // The bar holds six segments. On a day when more parties won, the smallest
  // are counted together as "Other" so every seat is still on the card.
  const named = winners.length > 6 ? winners.filter((row) => row.party !== "Other").slice(0, 5) : winners;
  const won: Record<string, number> = {};
  for (const row of named) won[row.party] = row.won;
  const rest = winners.filter((row) => !named.includes(row)).reduce((sum, row) => sum + row.won, 0);
  if (rest > 0) won.Other = (won.Other || 0) + rest;
  // The bar is seats won, so each segment prints the count. A percentage of
  // three seats would read as a vote share.
  const shares = topSharesAbsolute(won, 6, () => undefined).map((share) => ({
    ...share,
    subLabel: undefined,
    valueLabel: `${won[share.party]} won`,
  }));
  const councilLine = day.councils.length > 4
    ? `${day.councils.slice(0, 4).join(", ")} and ${day.councils.length - 4} more`
    : day.councils.join(", ");
  const base = { slug: `by-elections/week/${day.date}`, accentColour: NEUTRAL_ACCENT };
  if (day.declared > 0 && shares.length > 0) {
    return {
      ...base,
      eyebrow: `Council by-election results · ${date}`,
      headline: day.declared === n ? `${plural(n, "result")} declared` : `${day.declared} of ${n} results declared`,
      shares,
      sharesCaption: `Seats won, ${councilLine}`,
    };
  }
  return {
    ...base,
    eyebrow: `Council by-elections · ${date}`,
    headline: day.phase === "upcoming" ? `${plural(n, "contest")} on ${date}` : `${plural(n, "contest")}, results awaited`,
    subline: councilLine,
  };
}

/** Cards for the hub pages a reader is most likely to share. Counts only, no party data. */
export function hubCards(days: PollingDay[]): OgEntry[] {
  const upcoming = days.filter((d) => d.phase === "upcoming");
  const upcomingContests = upcoming.reduce((sum, d) => sum + d.contests.length, 0);
  const declared = days.reduce((sum, d) => sum + d.declared, 0);
  const verified2027 = (councils2027 as { councils: unknown[] }).councils.length;
  return [
    {
      slug: "by-elections",
      eyebrow: "UK by-elections",
      headline: "By-election results and upcoming polls",
      subline: `${plural(declared, "council by-election result")} recorded · ${plural(upcomingContests, "contest")} still to poll`,
      accentColour: NEUTRAL_ACCENT,
    },
    {
      slug: "elections",
      eyebrow: "Election calendar",
      headline: "When is the next election?",
      subline: "Council by-elections, 6 May 2027 councils, London 2028 and the general election, each with its source",
      accentColour: NEUTRAL_ACCENT,
    },
    {
      slug: "elections/2027",
      eyebrow: "Local elections · Thursday 6 May 2027",
      headline: "Which councils vote in 2027?",
      subline: `${plural(verified2027, "council")} verified as voting, each with its source`,
      accentColour: NEUTRAL_ACCENT,
    },
  ];
}

function buildEntries(): OgEntry[] {
  if (!BUILD_OG) return [];

  // A scoped build validates the complete by-election card set without rendering unrelated cards.
  if (process.env.BUILD_OG_SCOPE === "by-elections") return byElectionResultCards();
  if (process.env.BUILD_OG_SCOPE === "council-elections") return council2027Cards();
  const out: OgEntry[] = byElectionResultCards();

  // Hub pages and one card per by-election polling day: the pages shared on
  // a results morning were all falling back to the generic card.
  const pollingDays = loadPollingDays();
  out.push(...hubCards(pollingDays), ...pollingDays.map(pollingDayCard));
  // One card per council voting on 6 May 2027.
  out.push(...council2027Cards());
  // One card per tally page, made by the function that writes the page.
  out.push(...loadTallyViews().map((view) => view.card));
  out.push(...loadTallyParties().map((party) => party.card));
  // And one for the winning share chart, which only the main tally draws.
  for (const view of loadTallyViews().filter((v) => v.main)) {
    const chart = winningShare(view);
    if (chart) out.push(winningShareCard(chart, view));
  }

  // 1. Homepage. promote whatever the soonest upcoming contest is
  const upcoming = loadUpcomingElections();
  const top = upcoming[0];
  if (top) {
    const upcomingShares: OgShare[] = top.central_shares.slice(0, 5).map((s) => {
      const cand = top.key_candidates.find((c) => c.party === s.party);
      return {
        party: s.party,
        partyLabel: shortPartyLabel(s.party),
        pct: s.pct,
        colour: partyColour(s.party),
        subLabel: cand?.candidate,
      };
    });
    out.push({
      slug: "index",
      eyebrow: `Polling day · ${top.polling_day_short_label}`,
      headline: top.short_name,
      shares: upcomingShares,
      subline: upcomingShares.length ? undefined : top.headline_summary,
      sharesCaption: upcomingShares.length ? "Central forecast, projected vote share" : undefined,
      accentColour: partyColour(top.headline_winner || "Reform UK"),
      partyChipLabel: top.headline_winner
        ? `${shortPartyLabel(top.headline_winner)} forecast to win`
        : null,
      partyChipColour: top.headline_winner ? partyColour(top.headline_winner) : null,
    });
  } else {
    out.push({
      slug: "index",
      eyebrow: "UK Elections",
      headline: "Every constituency, every forecast",
      subline: "650 UK parliamentary seats · backtests on every page",
      accentColour: "#e3d9c3",
    });
  }

  // 2. GE forecast hub
  const geHead = loadGeHeadline();
  const geLeader = geHead.seat_tallies[0];
  if (geLeader) {
    // Seats by party. top 6, normalised across the bar
    const geSeatRaw: Record<string, number> = {};
    for (const t of geHead.seat_tallies) geSeatRaw[t.party] = t.seats;
    const geSeatShares = topSharesAbsolute(
      geSeatRaw,
      6,
      (_p, n) => `${n.toLocaleString()} seats`,
    );
    out.push({
      slug: "forecasts/general-election",
      eyebrow: "If a UK general election were held today",
      headline: `${shortPartyLabel(geLeader.party)} ${geLeader.seats} seats`,
      shares: geSeatShares,
      sharesCaption: `Projected Commons composition · 326-seat majority threshold`,
      accentColour: partyColour(geLeader.party),
      partyChipLabel: shortPartyLabel(geLeader.party),
      partyChipColour: partyColour(geLeader.party),
    });
  }

  // 3. By-elections (Makerfield + any future ones from loadUpcomingElections)
  for (const u of upcoming) {
    const ucShares: OgShare[] = u.central_shares.slice(0, 5).map((s) => {
      const cand = u.key_candidates.find((c) => c.party === s.party);
      return {
        party: s.party,
        partyLabel: shortPartyLabel(s.party),
        pct: s.pct,
        colour: partyColour(s.party),
        subLabel: cand?.candidate,
      };
    });
    out.push({
      slug: `by-elections/${u.id.replace(/-\d{4}-\d{2}-\d{2}$/, "")}`,
      eyebrow: `Polling day · ${u.polling_day_short_label}`,
      headline: u.short_name,
      shares: ucShares,
      subline: ucShares.length ? undefined : u.headline_summary,
      sharesCaption: ucShares.length ? "Central forecast, projected vote share" : undefined,
      accentColour: partyColour(u.headline_winner || "Reform UK"),
      partyChipLabel: u.headline_winner ? shortPartyLabel(u.headline_winner) : null,
      partyChipColour: u.headline_winner ? partyColour(u.headline_winner) : null,
    });
  }

  // 4. Polling
  const ukShares = (UK_WESTMINSTER_2026_APRIL_AVERAGE.shares || {}) as Record<string, number>;
  const pollShares = topShares(ukShares, 6);
  out.push({
    slug: "polling",
    eyebrow: "Westminster polling, current",
    headline: "The numbers driving the forecast",
    shares: pollShares,
    sharesCaption: "Wikipedia 14-day rolling average + Restore Britain overlay",
    accentColour: "#e3d9c3",
  });

  // 5 & 6. Past results + Councils hub. both share the same "council
  // majorities by party" breakdown as the visual.
  const may7 = loadMay7Headline();
  const controlSlugs = may7.control_by_party || {};
  // The control_by_party dict is slug-keyed (lab / con / ref / etc.);
  // expand to display names so the bar shares the partyColour palette.
  const councilControlRaw: Record<string, number> = {};
  for (const [slug, n] of Object.entries(controlSlugs)) {
    const name = partySlugToName(slug);
    councilControlRaw[name] = ((councilControlRaw[name] || 0) + (n as number));
  }
  const councilShares = topSharesAbsolute(
    councilControlRaw,
    6,
    (_p, n) => `${n} ${n === 1 ? "council" : "councils"}`,
  );

  out.push({
    slug: "past-results",
    eyebrow: "7 May 2026 · polling-day forecast scored",
    headline: (() => {
      const w = (loadModelRecord().tests || []).find((t: any) => t.id === "council-wards")?.live;
      return w?.called != null ? `Ward leader named in ${((100 * w.called) / w.of).toFixed(1)}% of wards` : "Results, and how we did";
    })(),
    shares: councilShares,
    sharesCaption: "Council control after 7 May 2026",
    accentColour: partyColour("Reform UK"),
  });

  // Forecaster scoreboard: counts only, no party data, so no party colours.
  const board = loadScoreboard();
  const liveBlock = board.live.find((b: any) => b.score.contests > 0);
  out.push({
    slug: "by-elections/scoreboard",
    eyebrow: "Council by-elections · forecaster scoreboard",
    headline: "How accurate are by-election forecasts?",
    subline: liveBlock
      ? `${liveBlock.name}, forecasts made before polls opened: leading party called in ${liveBlock.score.called} of ${liveBlock.score.contests}`
      : "Every recorded forecast scored on the same contests",
    accentColour: "#e3d9c3",
  });

  // Forecast record: counts only, no party data, so no party colours. The
  // sub-line follows the page's primary data, the live May 2026 ward record.
  const record = loadModelRecord();
  const wardsTest = (record.tests || []).find((t: any) => t.id === "council-wards");
  out.push({
    slug: "forecast-record",
    eyebrow: "Forecast record · live and back-tested",
    headline: "How accurate is the UK Elections forecast?",
    subline: wardsTest?.live?.called != null
      ? `Live, 7 May 2026: leading party called in ${wardsTest.live.called.toLocaleString("en-GB")} of ${wardsTest.live.of.toLocaleString("en-GB")} wards. Back-test of the research model: ${wardsTest.backtest.called.toLocaleString("en-GB")} of ${wardsTest.backtest.of.toLocaleString("en-GB")}`
      : "Live forecasts and back-tests, kept apart",
    accentColour: "#e3d9c3",
  });

  out.push({
    slug: "councils",
    eyebrow: "Council elections",
    headline: "Every council, before and after 7 May 2026",
    shares: councilShares,
    sharesCaption: `${may7.contesting_councils} contested · current control breakdown`,
    accentColour: "#e3d9c3",
  });

  // 7. Parliament seat pages (650)
  const ge = loadGePredictions();
  const preds = ge.predictions || {};
  for (const [slug, p] of Object.entries(preds) as Array<[string, any]>) {
    if (!p?.prediction || !p?.name || !p?.winner) continue;
    const predRaw: Record<string, number> = {};
    for (const [party, info] of Object.entries(p.prediction)) {
      const pctShare = (info as any)?.pct;
      if (typeof pctShare === "number" && pctShare > 0) predRaw[party] = pctShare;
    }
    const predShares = topShares(predRaw, 5);
    const margin = (p.majority_pct || 0) * 100;
    out.push({
      slug: `seats/parliament/${slug}`,
      eyebrow: "General election forecast",
      headline: p.name,
      shares: predShares,
      sharesCaption: `Predicted vote share · ${margin.toFixed(1)}pp margin over ${shortPartyLabel(p.runner_up || "")}`,
      accentColour: partyColour(p.winner),
      partyChipLabel: shortPartyLabel(p.winner),
      partyChipColour: partyColour(p.winner),
    });
  }

  // 8. Council pages (~360). show seats won by each party on 7 May 2026
  const identity = loadIdentity();
  const ctl = loadMay7Control();
  const ctlBySlug = new Map<string, any>();
  for (const c of ctl.councils as any[]) ctlBySlug.set(c.council_slug, c);
  const seenCouncils = new Set<string>();
  for (const w of identity.wards as any[]) {
    if (w.tier !== "local" && w.tier !== "mayor") continue;
    if (!w.council_slug || seenCouncils.has(w.council_slug)) continue;
    seenCouncils.add(w.council_slug);
    const ctlRow = ctlBySlug.get(w.council_slug);
    const controllingSlug: string | null = ctlRow?.control?.controlling_party || null;
    const controllingName = controllingSlug
      ? controllingPartyName(ctlRow.control)!
      : "No overall control";

    // Build seats-won-by-party shares from may7_wins.by_party (slug-keyed)
    const byPartySlug: Record<string, number> = (ctlRow?.may7_wins?.by_party || {}) as Record<string, number>;
    const byPartyRaw: Record<string, number> = {};
    for (const [slug, n] of Object.entries(byPartySlug)) {
      const count = n as number;
      if (count <= 0) continue;
      const name = partySlugToName(slug);
      byPartyRaw[name] = (byPartyRaw[name] || 0) + count;
    }
    const councilSeatShares = topSharesAbsolute(
      byPartyRaw,
      5,
      (_p, n) => `${n} ${n === 1 ? "seat" : "seats"}`,
    );

    out.push({
      slug: `seats/${w.council_slug}`,
      eyebrow: "Council · 7 May 2026",
      headline: w.council_name || w.council_slug,
      shares: councilSeatShares.length > 0 ? councilSeatShares : undefined,
      sharesCaption: controllingSlug
        ? `Seats won on 7 May 2026 · ${controllingName} majority`
        : `Seats won on 7 May 2026 · No overall control`,
      subline: councilSeatShares.length > 0
        ? undefined
        : `No seat data yet · ${ctlRow?.reform?.won_seats || 0} Reform seats won`,
      accentColour: partyColour(controllingName),
      partyChipLabel: controllingName,
      partyChipColour: partyColour(controllingName),
    });
  }

  return out;
}

/** Every card this build will emit. Empty when BUILD_OG is unset. */
export const OG_ENTRIES: OgEntry[] = buildEntries();

/** Slug lookup for the layout. Empty when BUILD_OG is unset. */
export const OG_CARD_SLUGS: ReadonlySet<string> = new Set(OG_ENTRIES.map((e) => e.slug));

/**
 * Page pathname → card slug, matching ogPathFor() in BaseLayout.
 * "/" → "index"; "/seats/parliament/wigan/" → "seats/parliament/wigan".
 */
export function ogSlugForPathname(pathname: string): string {
  if (pathname === "/" || pathname === "") return "index";
  return pathname.replace(/^\/+|\/+$/g, "");
}

/** True when this build actually rendered a card for this page. */
export function hasOgCard(pathname: string): boolean {
  return OG_CARD_SLUGS.has(ogSlugForPathname(pathname));
}
