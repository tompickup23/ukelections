/**
 * The ward forecast for 6 May 2027, once it is locked.
 *
 * research/ward-model-2026-11/lock_run.py writes the file and
 * scripts/preregister-sealed.mjs records its sha256 in a manifest. Nothing is
 * shown unless a committed manifest names the file and the hash matches, so a
 * draft, an edited file or a rehearsal cannot reach a page by being present.
 *
 * To see the pages before the lock, point UKE_FORECAST_PREVIEW at a rehearsal
 * file kept outside this repository. Those pages say REHEARSAL, are noindex,
 * and scripts/audit-seo.mjs refuses to pass a build that holds one.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import councils2027 from "../../data/identity/councils-2027.json";
import earlier from "../../research/ward-model-2026-11/results/backtest_mixn_earlier.json";
import may2026 from "../../research/ward-model-2026-11/results/backtest_mixn_may26.json";
import { normaliseAreaName } from "./wardBoundaryJoin";

export interface ForecastWard {
  id: string;
  council_slug: string;
  ward_name: string;
  gss_code: string | null;
  boundaries: string;
  seats_up: number;
  redrawn_from?: string;
  reason?: string;
  forecast: { shares: Record<string, number>; leader: string } | null;
}
export interface WardForecast {
  run_date: string;
  last_poll: string;
  model_version: string;
  polling_day: string;
  vintage: string | null;
  sha256: string;
  file: string | null;
  rehearsal: boolean;
  wards: ForecastWard[];
}

const LOCKED = "LOCKED FORECAST";
const REHEARSAL = "REHEARSAL, NOT A FORECAST";
const sha = (text: string) => createHash("sha256").update(text).digest("hex");

function shape(text: string, extra: Pick<WardForecast, "vintage" | "file" | "rehearsal">): WardForecast {
  const doc = JSON.parse(text);
  if (doc.model !== "mixN") throw new Error(`Only the named model is shown, got ${doc.model}`);
  if (doc.polling_day !== "2027-05-06") throw new Error(`Wrong polling day: ${doc.polling_day}`);
  if (doc.status !== (extra.rehearsal ? REHEARSAL : LOCKED)) throw new Error(`Unexpected status: ${doc.status}`);
  return { run_date: doc.run_date, last_poll: doc.inputs.polls.last_poll, model_version: doc.model_version, polling_day: doc.polling_day, sha256: sha(text), wards: doc.wards, ...extra };
}

/** The newest locked vintage, or null. A manifest that names a missing or changed file stops the build. */
export function lockedForecast(root = process.cwd()): WardForecast | null {
  const dir = path.join(root, "data/transparency");
  if (!existsSync(dir)) return null;
  const manifests = readdirSync(dir)
    .map((f) => f.match(/^preregistration-2027-v(\d+)\.json$/))
    .filter((m) => m !== null)
    .sort((a, b) => Number(b[1]) - Number(a[1]));
  for (const [name] of manifests) {
    const manifest = JSON.parse(readFileSync(path.join(dir, name), "utf8"));
    const entry = manifest.published.find((p: { path: string }) => /^data\/forecasts\/may-2027\/wards-\d{4}-\d{2}-\d{2}-mixn\.json$/.test(p.path));
    if (!entry) continue;
    const text = readFileSync(path.join(root, entry.path), "utf8");
    if (sha(text) !== entry.sha256) throw new Error(`${entry.path} is not the file locked in ${name}`);
    return shape(text, { vintage: manifest.vintage, file: entry.path, rehearsal: false });
  }
  return null;
}

export function previewForecast(file: string, root = process.cwd()): WardForecast {
  if (process.env.UKE_ON_VPS_MAIN) throw new Error("UKE_FORECAST_PREVIEW must not be set on the publishing server");
  const full = path.resolve(file);
  if (!path.relative(root, full).startsWith("..")) throw new Error("Keep the rehearsal file outside this repository, which is public");
  return shape(readFileSync(full, "utf8"), { vintage: null, file: null, rehearsal: true });
}

let cached: WardForecast | null | undefined;
export function wardForecast2027(): WardForecast | null {
  if (cached === undefined) {
    const preview = process.env.UKE_FORECAST_PREVIEW;
    cached = preview ? previewForecast(preview) : lockedForecast();
  }
  return cached;
}

const NAMES = new Map((councils2027 as { councils: Array<{ slug: string; name: string }> }).councils.map((c) => [c.slug, c.name]));

export interface CouncilForecast {
  slug: string;
  name: string;
  wards: ForecastWard[];
  forecast: number;
  blank: ForecastWard[];
  redrawn: number;
  inferred: number;
  /** Wards in which each party is named first. Not a count of seats. */
  first: Array<{ party: string; wards: number }>;
}

export function summariseCouncil(slug: string, all: ForecastWard[]): CouncilForecast | null {
  const wards = all.filter((w) => w.council_slug === slug).sort((a, b) => a.ward_name.localeCompare(b.ward_name, "en-GB"));
  if (!wards.length) return null;
  const counts = new Map<string, number>();
  for (const w of wards) if (w.forecast) counts.set(w.forecast.leader, (counts.get(w.forecast.leader) ?? 0) + 1);
  return {
    slug,
    name: NAMES.get(slug) ?? slug,
    wards,
    forecast: wards.filter((w) => w.forecast).length,
    blank: wards.filter((w) => !w.forecast),
    redrawn: wards.filter((w) => w.redrawn_from).length,
    inferred: wards.filter((w) => w.redrawn_from === "inferred from documents").length,
    first: [...counts].map(([party, n]) => ({ party, wards: n })).sort((a, b) => b.wards - a.wards || a.party.localeCompare(b.party, "en-GB")),
  };
}

export function councilForecast2027(slug: string): CouncilForecast | null {
  const f = wardForecast2027();
  return f && summariseCouncil(slug, f.wards);
}

export interface WardPage {
  council_slug?: string | null;
  ward_name?: string | null;
  gss_code?: string | null;
}

/**
 * The forecast for one existing ward page, by ONS code. Councils whose wards
 * were redrawn for May 2026 have page records with a Democracy Club slug where
 * the code should be ("BNS:cudworth"), so those are matched by name inside the
 * council, only where the name is unique there and the 2027 boundaries are the
 * present ones. A page with an ONS code is never matched by name.
 */
export function matchWardForecast(page: WardPage, all: ForecastWard[]): ForecastWard | null {
  if (/^[EW]\d{8}$/.test(page.gss_code ?? "")) return all.find((w) => w.gss_code === page.gss_code && w.forecast) ?? null;
  const name = normaliseAreaName(page.ward_name ?? "");
  const same = all.filter((w) => w.council_slug === page.council_slug && normaliseAreaName(w.ward_name) === name);
  return name && same.length === 1 && same[0].boundaries === "current" && same[0].forecast ? same[0] : null;
}

export function wardForecastForPage(page: WardPage): ForecastWard | null {
  return matchWardForecast(page, wardForecast2027()?.wards ?? []);
}

/** Largest first. Where two shares are equal to four places, the party the locked file names as leader comes first. */
export function orderedShares(w: ForecastWard): Array<[string, number]> {
  const lead = (party: string) => (party === w.forecast?.leader ? 1 : 0);
  return Object.entries(w.forecast?.shares ?? {}).filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1] || lead(b[0]) - lead(a[0]));
}

/** First two under 5 points apart. The file holds four decimal places, so compare in those units: 0.2658 less 0.2158 is not under 0.05. */
export function isClose(w: ForecastWard): boolean {
  const s = orderedShares(w);
  return s.length > 1 && Math.round((s[0][1] - s[1][1]) * 10_000) < 500;
}

/**
 * How often the model named the right party in each past May, and how many points
 * its shares were out by on average (the back-test's "share error"), run as at the
 * back-test's date nearest this lock: 31 January, or 26 April. Read from the back-test's own files.
 */
export const recordForm = (runDate: string) => (runDate < "2027-04-01" ? "january" : "april");
export function modelRecord(runDate: string): Array<{ year: string; called: number; wards: number; pct: number; error: number }> {
  const form = recordForm(runDate);
  const past = Object.entries((earlier as any).mays).map(([day, r]: [string, any]) => ({ year: day.slice(0, 4), called: r[form].mixN.called, wards: r[form].wards, pct: r[form].mixN.pct, error: r[form].mixN.error }));
  const list = (may2026 as any).lists["A: 2,945 scheduled wards that voted"][`mixN ${form}`];
  return [...past, { year: "2026", called: list.called, wards: list.wards, pct: list.pct, error: list.share_error }].sort((a, b) => a.year.localeCompare(b.year));
}
