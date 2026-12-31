import { ACCURACY_HEADLINE } from "./accuracy-headline";
import changelog from "../../data/transparency/changelog.json";

export const SITE_NAME = "UK Elections";
export const SITE_URL = "https://ukelections.co.uk";
export const DEFAULT_DESCRIPTION =
  "UK election forecasts and results for the contests we cover. Candidates, history, forecasts, confidence intervals, source notes, and honest backtests in one place.";
// Static fallback card for pages with no Satori-rendered per-page card.
// Must be a PNG — Facebook, X, LinkedIn and Slack all decline to render
// an SVG og:image. Regenerate with `npm run build:og-default`.
export const DEFAULT_SOCIAL_IMAGE_PATH = "/og-default.png";

export type StructuredDataNode = Record<string, unknown>;

export interface ReleaseEntry {
  id: string;
  date: string;
  title: string;
  summary: string;
  sourceUrl: string;
}

export interface SearchEntry {
  href: string;
  title: string;
  kind: "page" | "section" | "release";
  description: string;
  priority: number;
}

export const NAV_ITEMS = [
  { href: "/forecasts/general-election/", label: "General Election" },
  { href: "/by-elections/", label: "By-elections" },
  { href: "/polling/", label: "Polling" },
  { href: "/past-results/", label: "Past Results" },
  { href: "/your-area/", label: "Find Your Elections" },
  { href: "/about/", label: "About" },
] as const;

export type NavGroup = {
  label: string;
  items: ReadonlyArray<{ href: string; label: string; desc: string }>;
};

export const NAV_GROUPS: ReadonlyArray<NavGroup> = [
  {
    label: "Forecasts",
    items: [
      { href: "/elections/", label: "Next elections", desc: "Every body's next election date, with its legal source and what we publish for it" },
      { href: "/forecasts/general-election/", label: "General Election", desc: "Full 650-seat projection from the latest Westminster polling" },
      { href: "/forecasts/lancashire-unitaries/", label: "Lancashire reorganisation", desc: "Hypothetical council scenarios; reorganisation is under review" },
      { href: "/forecasts/mayoral/", label: "Mayoral projections", desc: "The May 2027 mayoral races under the restored supplementary vote, plus the 2028 roster" },
      { href: "/by-elections/", label: "By-elections", desc: "Wins by party since a chosen date, results and upcoming contests" },
      { href: "/polling/", label: "Polling", desc: "Westminster vote intention from named pollsters" },
      { href: "/polling/trends/", label: "Polling trends", desc: "Every poll plotted over time, with the UK Elections average and pollster house effects" },
    ],
  },
  {
    label: "Past Results",
    items: [
      { href: "/past-results/", label: "All Past Results", desc: "Every contest we've forecast" },
      { href: "/past-results/by-region/", label: "By Region", desc: "Reform UK share heatmap across the 12 regions" },
      { href: "/forecasts/may-2026/", label: "Council Elections 2026", desc: ACCURACY_HEADLINE },
      { href: "/forecast-record/", label: "Forecast record", desc: "Live forecasts and back-tests kept apart, the model's changes, and other forecasters' figures" },
      { href: "/data-quality/", label: "Accuracy record", desc: "Every forecast graded, including the misses" },
      { href: "/by-elections/scoreboard/", label: "By-election scoreboard", desc: "Council by-election forecasts scored on the same contests, beside simple benchmarks" },
    ],
  },
  {
    label: "Browse",
    items: [
      { href: "/seats/parliament/", label: "650 Constituencies", desc: "Every UK parliamentary seat, with its projection" },
      { href: "/councils/", label: "Councils", desc: "Browse the councils covered by our results and forecasts" },
      { href: "/elections/2027/", label: "Local elections 2027", desc: "Councils we have verified as voting on 6 May 2027, each with its source" },
      { href: "/your-area/", label: "Election Lookup", desc: "Constituency and ward" },
    ],
  },
  {
    label: "About",
    items: [
      { href: "/about/", label: "About this site", desc: "Who runs it, sources and corrections" },
      { href: "/methodology/", label: "Methodology", desc: "How the model works" },
      { href: "/sources/", label: "Sources", desc: "Data provenance" },
      { href: "/downloads/", label: "Downloads", desc: "Published data files, dates and reuse terms" },
      { href: "/coverage/", label: "Coverage", desc: "What we forecast" },
      { href: "/transparency/", label: "Transparency", desc: "Funding & affiliations" },
      { href: "/releases/", label: "Releases", desc: "Version history" },
      { href: "/contact/", label: "Contact", desc: "Questions and corrections" },
    ],
  },
] as const;

// The scaffold entries from April 2026, before the changelog began. Kept so
// their RSS guids and #anchors stay valid.
const EARLY_RELEASES: ReleaseEntry[] = [
  {
    date: "2026-04-20",
    id: "review-action-audit",
    title: "Review action audit",
    summary: "Added a reproducible local audit pipeline and review-action classes for post-boundary, temporal-validation, winner-signal, and vote-share calibration gaps.",
    sourceUrl: buildAbsoluteUrl("/data-quality/")
  },
  {
    date: "2026-04-18",
    id: "model-input-validation",
    title: "Model input validation",
    summary: "Added poll aggregate and model feature validation, including asylum route safeguards and area-specific population quality metadata.",
    sourceUrl: buildAbsoluteUrl("/data-quality/")
  },
  {
    date: "2026-04-18",
    id: "electoral-history-quality-gates",
    title: "Electoral history quality gates",
    summary: "Added boundary-versioned electoral history coverage for local, Westminster, Senedd, Scottish, and STV elections.",
    sourceUrl: buildAbsoluteUrl("/data-quality/")
  },
  {
    date: "2026-04-18",
    id: "full-election-model-scope",
    title: "Full election model scope",
    summary: "Expanded the modelling plan to cover borough, county, unitary, Westminster, Senedd, and Scottish Parliament election families with source quality gates.",
    sourceUrl: buildAbsoluteUrl("/forecasts/")
  },
  {
    date: "2026-04-18",
    id: "uk-elections-scaffold",
    title: "UK Elections scaffold",
    summary: "Initial public scaffold, GitHub repository, Cloudflare Pages project, and placeholder deployment.",
    sourceUrl: SITE_URL
  }
];

export const RELEASE_CATEGORY_LABELS: Record<string, string> = {
  model: "Forecast model",
  corrections: "Correction",
};

// Model and scoring releases: the changelog entries for forecast model changes,
// research tests and corrections, newest first. The changelog, written by
// scripts/build-changelog.mjs from merged pull requests, is the one source;
// this list never carries a line of its own.
export const RELEASES: (ReleaseEntry & { category?: string; recordUrl?: string })[] = [
  ...(changelog.entries as { date: string; pr: number; url: string; category: string; summary: string }[])
    .filter((e) => e.category in RELEASE_CATEGORY_LABELS)
    .map((e) => ({
      id: `change-${e.pr}`,
      date: e.date,
      title: e.summary.split(/;\s|\.\s/)[0].replace(/\.$/, ""),
      summary: e.summary,
      sourceUrl: e.url,
      recordUrl: e.url,
      category: e.category,
    })),
  ...EARLY_RELEASES,
];

const STATIC_PATHS = [
  "/",
  "/councils/",
  "/past-results/",
  "/downloads/",
  "/seats/parliament/",
  "/your-area/",
  "/elections/",
  "/elections/2027/",
  "/forecasts/",
  "/forecasts/may-2026/",
  "/forecasts/general-election/",
  "/forecasts/lancashire-unitaries/",
  "/forecasts/mayor-of-lancashire/",
  "/forecasts/mayoral/",
  "/by-elections/",
  "/by-elections/local/",
  "/by-elections/post-mortem/",
  "/by-elections/barometer/",
  "/by-elections/scoreboard/",
  "/by-elections/makerfield/",
  "/by-elections/aberdeen-south/",
  "/by-elections/arbroath-and-broughty-ferry/",
  "/by-elections/clacton/",
  "/by-elections/holborn-and-st-pancras/",
  "/past-results/may-2025/",
  "/past-results/indicators/",
  "/forecasts/senedd-2026/",
  "/forecasts/holyrood-2026/",
  "/polling/",
  "/polling/trends/",
  "/data-quality/",
  "/forecast-record/",
  "/data-quality/2024-backtest/",
  "/data-quality/ge-backtest/",
  "/methodology/",
  "/methodology/general-election/",
  "/methodology/national-model/",
  "/methodology/demographic-ward-model/",
  "/methodology/local-by-elections/",
  "/sources/",
  "/releases/",
  "/privacy/",
  "/terms/",
  "/accessibility/",
  "/coverage/",
  "/past-results/by-region/",
  "/transparency/",
  "/changelog/",
  "/contact/",
  "/about/"
] as const;

export const SEARCH_ENTRIES: SearchEntry[] = [
  {
    href: "/elections/",
    title: "Next UK elections: dates and sources",
    kind: "page",
    description: "When the next general election, council elections, mayoral elections, Senedd and Scottish Parliament elections are due, with the statute or official notice behind each date and what this site does and does not cover.",
    priority: 112
  },
  {
    href: "/past-results/indicators/",
    title: "Demographic indicators, backtest 2025 → 2026",
    kind: "page",
    description: "What predicts vote share for each major party across both the 1 May 2025 and 7 May 2026 council elections. Reform's degree-share correlation (−0.85) is the most stable lawful relationship in modern English local elections. Labour's coalition reshuffled hard between 2025 and 2026. Train-2025 predict-2026 MAE per party.",
    priority: 109
  },
  {
    href: "/past-results/may-2025/",
    title: "1 May 2025 council elections, full review",
    kind: "page",
    description: "Comprehensive analytical review of the 1 May 2025 county council elections. 24 councils, 1,400 seats, 547 Reform UK seats (39.1%), 9 Reform majorities, with the demographic regression that explains 84% of cross-council Reform vote variance (no-quals r = +0.905; degree r = -0.896).",
    priority: 108
  },
  {
    href: "/by-elections/",
    title: "By-elections. Results, forecasts and what's next",
    kind: "page",
    description: "Every Westminster by-election we track, the declared result, and how the forecast or signal compared. Clacton, 13 August 2026: Reform hold, Farage returned on 63.3%, turnout 44.4%. The 18 June 2026 round: Labour held Makerfield (Burnham), Conservatives gained Aberdeen South, SNP held Arbroath and Broughty Ferry. Plus the weekly local council by-election scorecard.",
    priority: 111
  },
  {
    href: "/by-elections/local/",
    title: "Council by-elections. Every scheduled contest, one page each",
    kind: "page",
    description: "Every scheduled council by-election in Great Britain, with the candidates, the reason the seat fell vacant, how the ward last voted, and a projection wherever the ward gives an honest baseline. The method's record on every council by-election since May 2025 is published alongside it.",
    priority: 111
  },
  {
    href: "/by-elections/scoreboard/",
    title: "Council by-election predictions: forecaster scoreboard",
    kind: "page",
    description: "How accurate council by-election forecasts have been: every recorded forecast scored on the same contests, forecasts made before polls opened kept apart from those made after, beside two simple benchmarks.",
    priority: 110
  },
  {
    href: "/by-elections/clacton/",
    title: "Clacton by-election, 13 August 2026",
    kind: "page",
    description: "Nigel Farage resigned as MP for Clacton on 8 July 2026, amid a parliamentary standards investigation, to trigger a by-election and stand in it himself. Labour, the Conservatives, the Liberal Democrats, the Greens and Restore Britain all boycotted it. The declared result on a record 34-candidate ballot, why we published no vote-share forecast, and the GE2024 baseline.",
    priority: 112
  },
  {
    href: "/by-elections/makerfield/",
    title: "Makerfield by-election. Result vs forecast",
    kind: "page",
    description: "Andy Burnham (Labour) held Makerfield on 18 June 2026 with a 9,231 majority (54.8% to 34.5%). The UKE forecast wrongly called Reform (1.4pp toss-up) by blending a moot bimodal scenario; the final-polls poll-of-polls (Lab +7) called it right. Full result, scorecard, and the four methodology failures.",
    priority: 110
  },
  {
    href: "/by-elections/aberdeen-south/",
    title: "Aberdeen South by-election. Conservative gain",
    kind: "page",
    description: "The Conservatives gained Aberdeen South from the SNP on 18 June 2026 (Douglas Lumsden, 49.5%, majority 6,050). An upset on a 37% turnout: tactical unionist consolidation as Labour collapsed. Every area signal had pointed to an SNP hold.",
    priority: 106
  },
  {
    href: "/by-elections/arbroath-and-broughty-ferry/",
    title: "Arbroath and Broughty Ferry by-election. SNP hold",
    kind: "page",
    description: "The SNP held Arbroath and Broughty Ferry on 18 June 2026 (Lara Bird, 41.2%, majority 5,278), Reform UK third. The 7 May Holyrood signal in Angus South called the result almost exactly; the GE2024 baseline (Labour second) did not.",
    priority: 105
  },
  {
    href: "/polling/",
    title: "Polling, current Westminster average and how we use it",
    kind: "page",
    description: "Where our forecast's national polling input comes from. Current UK Westminster rolling 14-day average, the Restore Britain overlay, the refresh ledger, the frozen final pre-election Welsh and Scottish snapshots, and how it all flows into the seat forecast.",
    priority: 107
  },
  {
    href: "/councils/",
    title: "Councils",
    kind: "page",
    description: "Browse the councils and mayoralties in our coverage, with results, ward pages and verified next-election dates.",
    priority: 102
  },
  {
    href: "/past-results/",
    title: "Past Results. 7 May 2026",
    kind: "page",
    description: "Locked 7 May 2026 forecast scored against actual count. Per-party MAE, Step 9b isolation audit, and the councils where Reform UK won a majority.",
    priority: 101
  },
  {
    href: "/your-area/",
    title: "Your Area",
    kind: "page",
    description: "Postcode and place lookup that routes voters to the right contest.",
    priority: 95
  },
  {
    href: "/forecasts/",
    title: "Forecasts",
    kind: "page",
    description: "Model-family framework, confidence bands, backtests, and publication rules.",
    priority: 90
  },
  {
    href: "/data-quality/",
    title: "Data Quality",
    kind: "page",
    description: "Accuracy gates for source history, boundary changes, and model inputs.",
    priority: 88
  },
  {
    href: "/methodology/",
    title: "Methodology",
    kind: "page",
    description: "Source-first methodology for candidates, results, boundaries, polls, and probabilistic models.",
    priority: 85
  },
  {
    href: "/methodology/local-by-elections/",
    title: "Methodology, council by-elections",
    kind: "page",
    description: "The full council by-election method: the ward's own last result moved by swing measured only from comparable by-elections (same era, same Reform-entry condition), the calibration fitted on the published record, and the stratified-versus-pooled comparison that justifies the design.",
    priority: 86
  },
  {
    href: "/methodology/demographic-ward-model/",
    title: "Methodology, demographic ward model",
    kind: "page",
    description: "A machine-learning model of Reform UK's local vote built from Census 2021 ward demographics alone, walk-forward validated against the May 2026 results.",
    priority: 84
  },
  {
    href: "/sources/",
    title: "Sources",
    kind: "page",
    description: "Planned primary, secondary, and internal data sources with ingestion status.",
    priority: 80
  },
  {
    href: "/coverage/",
    title: "Coverage, what we are and aren't predicting",
    kind: "page",
    description: "Which contests are in scope, which wards have direct baselines vs predecessor blends, and which categories of seat we don't forecast.",
    priority: 86
  },
  {
    href: "/data-quality/2024-backtest/",
    title: "2024 backtest, predicted vs actual",
    kind: "page",
    description: "How accurate the model was on the last cycle. Per-party MAE and seat winner accuracy for 1 May 2024.",
    priority: 84
  },
  {
    href: "/data-quality/ge-backtest/",
    title: "GE2024 backtest",
    kind: "page",
    description: "Backtest of the general-election seat model against the 4 July 2024 result. Per-party MAE and confidence calibration.",
    priority: 83
  },
  {
    href: "/methodology/general-election/",
    title: "General election forecast, methodology",
    kind: "page",
    description: "How we forecast 650 constituencies: BES priors, swing models, demographic ceilings, by-election overlays, and tactical voting.",
    priority: 82
  },
  {
    href: "/methodology/national-model/",
    title: "Methodology, national model",
    kind: "page",
    description: "How the May 2026 model works step-by-step: baseline, swing, demographics, incumbency, Reform proxy, and the audit-driven Step 9b corrections.",
    priority: 81
  },
  {
    href: "/past-results/by-region/",
    title: "Reform UK by region, 7 May 2026",
    kind: "page",
    description: "Reform UK share by English region on 7 May 2026: actual vote share, council seats won, and the regional spread of the swing.",
    priority: 79
  },
  {
    href: "/about/",
    title: "About UK Elections",
    kind: "page",
    description: "Who runs UK Elections, where its data comes from, how forecasts are made and tested, and how to report an error.",
    priority: 61
  },
  {
    href: "/contact/",
    title: "Contact",
    kind: "page",
    description: "How to reach UK Elections. Questions, corrections and data queries go to info@ukelections.co.uk; corrections are applied to the page and noted.",
    priority: 60
  },
  {
    href: "/transparency/",
    title: "Pre-registration and audit log",
    kind: "page",
    description: "Locked forecasts, model parameter snapshots, post-audit changelog, and corrections SLA. The pre-registration record for every published forecast.",
    priority: 78
  }
];

/**
 * The `<title>` as it should ship.
 *
 * This used to append " | UK Elections" to every page that did not already say
 * it, which pushed 89% of the site's titles past the ~60 characters Google
 * shows and left the median at 73. Dropping the suffix takes that to 42% and a
 * median of 58, and it costs nothing: Google renders the site name as its own
 * line from the homepage `WebSite` node and `og:site_name`, both of which this
 * site sets, so the suffix was spending the most valuable characters in the
 * result restating what Google already displays beside them.
 *
 * A page that names the site itself keeps its own wording. A legacy suffix
 * passed in by a caller is stripped so the two cannot both appear.
 */
export function normalisePageTitle(title: string): string {
  return title.replace(new RegExp(`\\s*\\|\\s*${SITE_NAME}\\s*$`, "i"), "").trim();
}

export function buildAbsoluteUrl(pathname: string): string {
  const normalizedPath = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return new URL(normalizedPath, SITE_URL).toString();
}

export function getIndexableSitePaths(): string[] {
  return [...STATIC_PATHS].sort((a, b) => a.localeCompare(b));
}

export function getPublicSearchEntries(): SearchEntry[] {
  return [...SEARCH_ENTRIES].sort((left, right) => right.priority - left.priority);
}

export function buildReleaseCollectionStructuredData(
  releases: ReleaseEntry[],
  options: {
    canonicalUrl: string;
    description: string;
    socialImageUrl: string;
  }
): StructuredDataNode[] {
  return [
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        {
          "@type": "ListItem",
          position: 1,
          name: "Home",
          item: SITE_URL
        },
        {
          "@type": "ListItem",
          position: 2,
          name: "Releases",
          item: options.canonicalUrl
        }
      ]
    },
    {
      "@context": "https://schema.org",
      "@type": "CollectionPage",
      name: "Release diary",
      description: options.description,
      url: options.canonicalUrl,
      image: options.socialImageUrl,
      isPartOf: {
        "@id": `${SITE_URL}/#website`
      }
    },
    {
      "@context": "https://schema.org",
      "@type": "ItemList",
      itemListElement: releases.map((release, index) => ({
        "@type": "ListItem",
        position: index + 1,
        item: {
          "@type": "CreativeWork",
          name: release.title,
          description: release.summary,
          url: release.sourceUrl
        }
      }))
    }
  ];
}
