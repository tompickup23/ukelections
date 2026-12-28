/**
 * local-election-config.mjs: which council election the local (ward) engine is
 * forecasting. `scripts/run-bulk-predictions.mjs --election=<id>` picks one;
 * with no flag it is May 2026, so every existing command is unchanged.
 *
 * This file holds only what differs from one election to the next: the polling
 * day, the files read and written, and the label on the output. It does not
 * choose the engine. Calibrations, features and the poll reader belong to the
 * engine, and the calibration guard compares polling dates by itself.
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export const DEFAULT_LOCAL_ELECTION = "may-2026";

export const LOCAL_ELECTIONS = {
  "may-2026": {
    id: "may-2026",
    date: "2026-05-07",
    modelVersion: "ukelections.local.v0.2.0-may2026-lcc2025",
    identity: "data/identity/wards-may-2026.json",
    identityFormat: "ballots",
    history: "data/history/dc-historic-results.json",
    historyHint: "It is gitignored. Copy it from a checkout that has it, or run node scripts/ingest-dc-historic-results.mjs.",
    rosterDir: "data/candidates/may-2026",
    candidateOverrides: "data/overrides/candidate-bonuses.json",
    outputs: {
      predictions: "data/predictions/may-2026/local-and-mayor.json",
      summary: "data/predictions/may-2026/summary.json",
    },
  },
  "may-2027": {
    id: "may-2027",
    date: "2027-05-06",
    // Not the pre-registered forecast (U1): this is the engine on main, unchanged.
    modelVersion: "ukelections.local.v0.2.0-may2027-dry-run",
    identity: "data/identity/wards-2027.json",
    identityFormat: "ward-list",
    history: "data/history/dc-historic-results-2027.json",
    historyHint: "It is gitignored. node scripts/ingest-dc-historic-results.mjs --scope=2027 --model-inputs builds the indexed ward and reference results.",
    // No candidate data exists until the statements of persons nominated.
    rosterDir: null,
    candidateOverrides: null,
    // .cache is gitignored: a dry run can never write a tracked forecast.
    outputs: {
      predictions: ".cache/predictions/may-2027/local-and-mayor.json",
      summary: ".cache/predictions/may-2027/summary.json",
    },
  },
};

/** An input is absent or unusable. The runner prints the message without a stack trace. */
export class ElectionInputError extends Error {}

export function electionYear(election) {
  return Number(election.date.slice(0, 4));
}

/** Read `--election=<id>` from the arguments; no flag means the default. */
export function resolveLocalElection(argv = []) {
  const flags = argv.filter((a) => a === "--election" || a.startsWith("--election="));
  if (flags.length > 1) throw new ElectionInputError("--election was given more than once.");
  const id = flags.length ? flags[0].slice("--election=".length) : DEFAULT_LOCAL_ELECTION;
  if (!Object.hasOwn(LOCAL_ELECTIONS, id)) {
    throw new ElectionInputError(`Unknown election "${id}". Use --election=<id> with one of: ${Object.keys(LOCAL_ELECTIONS).join(", ")}.`);
  }
  return LOCAL_ELECTIONS[id];
}

function readInput(root, rel, election, label, hint = "") {
  const full = path.join(root, rel);
  if (!existsSync(full)) {
    throw new ElectionInputError(`Cannot forecast ${election.id}: missing input, ${label} (${rel}).${hint ? ` ${hint}` : ""}`);
  }
  return JSON.parse(readFileSync(full, "utf8"));
}

/**
 * Turn data/identity/wards-2027.json into the ballot rows the engine reads.
 * Only verified councils, and only wards whose seats up are known: the 2027
 * protocol gives no forecast to a ward with "seats up unknown". No party list
 * is made up, so parties_standing is empty until nominations close.
 */
export function ballotsFromWardList(doc, election) {
  const names = new Map((doc.councils || []).map((c) => [c.slug, c.name]));
  const wards = (doc.wards || [])
    .filter((w) => w.block === "verified" && w.seats_up > 0)
    .map((w) => ({
      ballot_paper_id: `local.${w.council_slug}.${w.ward_slug}.${election.date}`,
      gss_code: w.gss_code,
      ward_name: w.ward_name,
      ward_slug: w.ward_slug,
      council_slug: w.council_slug,
      council_name: names.get(w.council_slug) || w.council_slug,
      election_group_id: `local.${w.council_slug}.${election.date}`,
      tier: "local",
      winner_count: w.seats_up,
      cancelled: false,
      parties_standing: [],
    }));
  return { election_date: election.date, wards };
}

export function loadElectionIdentity(root, election) {
  const doc = readInput(root, election.identity, election, "ward list");
  const polled = doc.election_date || doc.polling_day;
  // The calibration guard trusts the date on each ward, so a list for another
  // election must stop here rather than slip past it.
  if (polled !== election.date) {
    throw new ElectionInputError(`Cannot forecast ${election.id}: ${election.identity} is for ${polled}, not ${election.date}.`);
  }
  return election.identityFormat === "ward-list" ? ballotsFromWardList(doc, election) : doc;
}

/**
 * The ward history. The engine reads a missing index or a missing earlier
 * election as "no history" and forecasts from fallbacks without saying so, so
 * what it depends on is checked here.
 */
export function loadElectionHistory(root, election) {
  const history = readInput(root, election.history, election, "ward history", election.historyHint);
  if (election.id === "may-2027" && history.references) {
    if (history.election_date_target !== election.date) throw new ElectionInputError("Wrong history election date.");
    history.results = [...history.results, ...history.references];
  }
  const lacks = [
    [Object.keys(history.by_ballot || {}).length && Object.keys(history.by_ward_slug || {}).length, "the by_ballot and by_ward_slug indexes"],
    [(history.results || []).some((r) => r.tier === "parl" && r.election_date === "2024-07-04"), "the July 2024 general election results"],
    [(history.results || []).some((r) => r.tier === "local" && r.election_date === "2025-05-01"), "the May 2025 council results"],
  ].filter(([ok]) => !ok).map(([, what]) => what);
  if (lacks.length) {
    throw new ElectionInputError(`Cannot forecast ${election.id}: ${election.history} is there but lacks ${lacks[0]}.`);
  }
  return history;
}
