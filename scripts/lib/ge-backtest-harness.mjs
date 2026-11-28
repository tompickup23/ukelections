/**
 * ge-backtest-harness.mjs: the seat loop of scripts/run-ge-backtest.mjs, with
 * the polling and the model options chosen per seat, so a diagnosis or a new
 * arm can run without changing that script's default behaviour.
 *
 * The loop is a copy, not a re-implementation: same baseline choice (actual
 * 2019 result where the 2024 slug matches a 2019 seat, else the notional 2019
 * result), same party canonicalisation, same per-candidate winner. Every
 * caller checks parity with runBacktest() from run-ge-backtest.mjs before it
 * reports anything (see assertParity), so a drift between the two fails
 * loudly instead of moving a figure.
 */
import { predictConstituencyGE } from "../../src/lib/electionModel.js";
import {
  readJson,
  candidateWinner,
  actualWinnerOf,
  runBacktest,
} from "../run-ge-backtest.mjs";
import { UK_WESTMINSTER_2019_GE_RESULT, UK_WESTMINSTER_2024_MAY_AVERAGE } from "../../src/lib/nationalPolling.js";

export { readJson, candidateWinner, actualWinnerOf };

// Copy of canonParty() in run-ge-backtest.mjs (not exported there).
export function canonParty(p) {
  if (!p) return "Unknown";
  if (/^Labour Party$/i.test(p)) return "Labour";
  if (/^Labour and Co-operative Party$/i.test(p)) return "Labour";
  if (/^Conservative and Unionist Party$/i.test(p)) return "Conservative";
  if (/^The Conservative Party/i.test(p)) return "Conservative";
  if (/^Liberal Democrats?$/i.test(p)) return "Liberal Democrats";
  if (/^Reform UK$/i.test(p)) return "Reform UK";
  if (/^The Brexit Party$/i.test(p)) return "Reform UK";
  if (/^UK Independence Party/i.test(p)) return "Reform UK";
  if (/^Green Party$/i.test(p)) return "Green Party";
  if (/^The Green Party/i.test(p)) return "Green Party";
  if (/^Plaid Cymru/i.test(p)) return "Plaid Cymru";
  if (/^Scottish National Party/i.test(p)) return "SNP";
  if (/independent/i.test(p)) return "Independent";
  return p;
}

export function canonicalShares(candidates) {
  const total = candidates.reduce((s, c) => s + (c.votes || 0), 0);
  if (total <= 0) return {};
  const shares = {};
  for (const c of candidates) {
    const p = canonParty(c.party_name || c.party);
    shares[p] = (shares[p] || 0) + (c.votes || 0) / total;
  }
  return shares;
}

export function parlIndex(results, year) {
  const out = {};
  for (const r of results) {
    if (r.year !== year || r.tier !== "parl" || r.is_by_election) continue;
    out[r.ward_slug] = r;
  }
  return out;
}

// Fourteen English seats carry region null in pcons-ge-next.json (pre-2023
// district codes in Cumbria, North Yorkshire and Somerset; see
// src/lib/parliamentRegions.ts). Their county fixes the region.
const REGION_FILL = {
  "barrow-and-furness": "north_west", carlisle: "north_west", "penrith-and-solway": "north_west",
  "westmorland-and-lonsdale": "north_west", "whitehaven-and-workington": "north_west",
  bridgwater: "south_west", "glastonbury-and-somerton": "south_west", "taunton-and-wellington": "south_west", yeovil: "south_west",
  "harrogate-and-knaresborough": "yorkshire", "richmond-and-northallerton": "yorkshire", "scarborough-and-whitby": "yorkshire",
  "skipton-and-ripon": "yorkshire", "thirsk-and-malton": "yorkshire",
};

/** Seats for the 2019 to 2024 back-test, exactly as runBacktest() builds them. */
export function seats2024({ pcons, dcResults, notional2019, pconDemographics, baselineMode = "default" }) {
  const baseIdx = parlIndex(dcResults, 2019);
  const targetIdx = parlIndex(dcResults, 2024);
  const out = [];
  for (const pcon of pcons) {
    const target = targetIdx[pcon.slug];
    if (!target) continue;
    let baseline = null;
    let source = "actual";
    const notional = (pcon.pcon24cd && notional2019?.by_gss?.[pcon.pcon24cd]) || notional2019?.by_slug?.[pcon.slug];
    const baseRecord = baseIdx[pcon.slug];
    if (baselineMode === "notional" && notional?.candidates?.length) {
      baseline = canonicalShares(notional.candidates);
      source = "notional";
    } else if (baseRecord) {
      baseline = canonicalShares(baseRecord.candidates || []);
    } else if (notional?.candidates?.length) {
      baseline = canonicalShares(notional.candidates);
      source = "notional";
    }
    if (!baseline) continue;
    const actual = canonicalShares(target.candidates || []);
    if (!Object.keys(baseline).length || !Object.keys(actual).length) continue;
    out.push({
      slug: pcon.slug,
      name: pcon.name,
      country: pcon.country,
      region: pcon.country === "england" ? (pcon.region || REGION_FILL[pcon.slug] || null) : pcon.country,
      baseline,
      baseline_source: source,
      actual,
      actual_winner: candidateWinner(target.candidates),
      demographics: pcon.pcon24cd && pconDemographics ? pconDemographics.by_pcon?.[pcon.pcon24cd] || null : null,
    });
  }
  return out;
}

/** The polling the existing STM real-polling arm feeds every seat. */
export const GB_ARM_POLLING_2024 = {
  aggregate: UK_WESTMINSTER_2024_MAY_AVERAGE.shares,
  ge2024_baseline: UK_WESTMINSTER_2019_GE_RESULT.shares,
};

/**
 * Run one arm. pollingFor(seat) returns { aggregate, ge2024_baseline };
 * optsFor(seat) returns extra opts merged over the back-test's own
 * ({ useSTM: true, geDampening: 1, demographics }).
 */
export function runArm(seats, { pollingFor, optsFor = () => ({}), useSTM = true } = {}) {
  const rows = [];
  for (const s of seats) {
    const constituency = { name: s.name, ge2024: { results: Object.entries(s.baseline).map(([party, pct]) => ({ party, pct })) } };
    const opts = { useSTM, geDampening: 1.0, demographics: s.demographics, ...optsFor(s) };
    const result = predictConstituencyGE(constituency, pollingFor(s), {}, opts);
    if (!result?.prediction) continue;
    const predicted = {};
    for (const [p, v] of Object.entries(result.prediction)) predicted[p] = v.pct || 0;
    rows.push({ ...s, demographics: undefined, predicted, steps: result.methodology.map((m) => m.name) });
  }
  return rows;
}

export function topTwo(shares) {
  const sorted = Object.entries(shares).sort((a, b) => b[1] - a[1]);
  return { first: sorted[0]?.[0] || null, second: sorted[1]?.[0] || null, margin: (sorted[0]?.[1] || 0) - (sorted[1]?.[1] || 0) };
}

export function score(rows) {
  let correct = 0;
  const seatsPred = {};
  const seatsAct = {};
  const absErr = {};
  const n = {};
  for (const r of rows) {
    const pw = topTwo(r.predicted).first;
    const aw = actualWinnerOf(r);
    if (pw === aw) correct += 1;
    seatsPred[pw] = (seatsPred[pw] || 0) + 1;
    seatsAct[aw] = (seatsAct[aw] || 0) + 1;
    for (const p of new Set([...Object.keys(r.predicted), ...Object.keys(r.actual)])) {
      absErr[p] = (absErr[p] || 0) + Math.abs((r.predicted[p] || 0) - (r.actual[p] || 0));
      n[p] = (n[p] || 0) + 1;
    }
  }
  const major = ["Labour", "Conservative", "Liberal Democrats", "Reform UK", "Green Party"];
  const mae = Object.fromEntries(Object.keys(absErr).map((p) => [p, absErr[p] / n[p]]));
  const majorMae = major.filter((p) => mae[p] != null).reduce((s, p) => s + mae[p], 0) / major.filter((p) => mae[p] != null).length;
  return { seats: rows.length, correct, accuracy: rows.length ? correct / rows.length : 0, seats_predicted: seatsPred, seats_actual: seatsAct, major_party_mae: majorMae, mae };
}

/**
 * Parity with run-ge-backtest.mjs: the harness's default arm must give the
 * same per-seat prediction as runBacktest(mode "stm", useRealPolling true).
 */
export function assertParity({ pcons, dcResults, notional2019, pconDemographics, rows }) {
  const ref = runBacktest({ pcons, dcResults, baseYear: 2019, targetYear: 2024, mode: "stm", notional2019, useRealPolling: true, pconDemographics });
  const bySlug = Object.fromEntries(rows.map((r) => [r.slug, r]));
  if (ref.rows.length !== rows.length) throw new Error(`parity: ${ref.rows.length} reference rows vs ${rows.length}`);
  for (const r of ref.rows) {
    const mine = bySlug[r.slug];
    if (!mine) throw new Error(`parity: ${r.slug} missing`);
    for (const p of new Set([...Object.keys(r.predicted), ...Object.keys(mine.predicted)])) {
      if (Math.abs((r.predicted[p] || 0) - (mine.predicted[p] || 0)) > 1e-12) throw new Error(`parity: ${r.slug} ${p} ${r.predicted[p]} vs ${mine.predicted[p]}`);
    }
  }
  return { reference_rows: ref.rows.length, reference_correct: ref.rows.filter((r) => topTwo(r.predicted).first === actualWinnerOf(r)).length };
}

export function loadInputs() {
  return {
    pcons: readJson("data/identity/pcons-ge-next.json").pcons,
    dcResults: readJson("data/history/dc-historic-results.json").results,
    notional2019: readJson("data/history/ge-notional-2019.json"),
    pconDemographics: readJson("data/features/pcon-demographics.json"),
  };
}
