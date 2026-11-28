/**
 * ge-live-replica.mjs: the per-seat loop of scripts/run-ge-predictions.mjs,
 * with extra model options chosen per seat, so a research step can be dry
 * run against today's forecast without editing the live script or writing
 * any file a page reads.
 *
 * The loop is a copy (that script exports neither its loop nor its
 * canonicaliser): same inputs, same GE_MODEL_OPTIONS (imported, not copied),
 * same BES prior choice, MP roster, by-election overlay, demographics and
 * local register. replicaParity() compares the replica's default run with the
 * committed data/predictions/ge-next/constituencies.json seat by seat before
 * any dry run is reported; seats the Restore Britain overlay rewrites after
 * the main run are reported, not hidden.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { predictConstituencyGE } from "../../src/lib/electionModel.js";
import { buildMpRosterFromGe2024 } from "../../src/lib/incumbencyTracker.js";
import { UK_WESTMINSTER_2024_GE_RESULT, UK_WESTMINSTER_2026_APRIL_AVERAGE } from "../../src/lib/nationalPolling.js";
import { GE_MODEL_OPTIONS } from "../run-ge-predictions.mjs";
import { partiesStoodByNation, excludedPartiesFor } from "../../src/lib/geStandingParties.js";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const readJson = (p) => JSON.parse(readFileSync(join(REPO, p), "utf8"));
const tryJson = (p) => { try { return readJson(p); } catch { return null; } };

// Copy of canonParty() in scripts/run-ge-predictions.mjs.
export function liveCanonParty(p) {
  if (!p) return "Unknown";
  if (/^Labour Party$/i.test(p)) return "Labour";
  if (/^Labour and Co-operative Party$/i.test(p)) return "Labour";
  if (/^Conservative and Unionist Party$/i.test(p)) return "Conservative";
  if (/^Liberal Democrats?$/i.test(p)) return "Liberal Democrats";
  if (/^Reform UK$/i.test(p)) return "Reform UK";
  if (/^Green Party$/i.test(p)) return "Green Party";
  if (/^Scottish Green Party$/i.test(p)) return "Green Party";
  if (/^Plaid Cymru/i.test(p)) return "Plaid Cymru";
  if (/^Scottish National Party/i.test(p)) return "SNP";
  if (/independent/i.test(p)) return "Independent";
  if (/Sinn F/i.test(p)) return "Sinn Féin";
  if (/^DUP|^Democratic Unionist/i.test(p)) return "DUP";
  if (/^Alliance/i.test(p)) return "Alliance";
  if (/^SDLP|^Social Democratic & Labour/i.test(p)) return "SDLP";
  if (/^UUP|^Ulster Unionist/i.test(p)) return "UUP";
  return p;
}

function canonShares(candidates) {
  const total = candidates.reduce((s, c) => s + (c.votes || 0), 0);
  if (total <= 0) return {};
  const out = {};
  for (const c of candidates) {
    const p = liveCanonParty(c.party_name || c.party);
    out[p] = (out[p] || 0) + (c.votes || 0) / total;
  }
  return out;
}

// Copy of buildBesPriorMap() in scripts/run-ge-predictions.mjs.
function buildBesPriorMap(pcons, pconPriors, ladPriors) {
  const out = {};
  for (const pcon of pcons) {
    if (pcon.pcon24cd && pconPriors?.priors?.[pcon.pcon24cd]) {
      const p = pconPriors.priors[pcon.pcon24cd];
      out[pcon.slug] = { region: p.region, shares: p.shares, n_respondents_in_region: p.n_respondents, source: "pcon" };
      continue;
    }
    if (ladPriors?.priors) {
      const matched = (pcon.lad24cds || []).map((l) => ladPriors.priors[l]).filter(Boolean);
      if (matched.length > 0) {
        const blended = {};
        let nResp = 0;
        for (const prior of matched) {
          for (const [party, share] of Object.entries(prior.shares || {})) blended[party] = (blended[party] || 0) + share;
          nResp += prior.n_respondents_in_region || 0;
        }
        for (const k of Object.keys(blended)) blended[k] /= matched.length;
        out[pcon.slug] = { region: matched[0].region, shares: blended, n_respondents_in_region: Math.round(nResp / matched.length), lads_blended: matched.length, source: "lad_blend" };
        continue;
      }
    }
    const regional = pconPriors?.regions?.[pcon.region] || ladPriors?.regions?.[pcon.region];
    if (pcon.region && regional) out[pcon.slug] = { region: pcon.region, shares: regional, n_respondents_in_region: null, source: "region" };
  }
  return out;
}

/** Everything the live loop reads, loaded once. */
export function loadLiveInputs() {
  const pcons = readJson("data/identity/pcons-ge-next.json").pcons;
  const dcRaw = readJson("data/history/dc-historic-results.json");
  const standingDownMap = tryJson("data/identity/mps-standing-down.json")?.by_slug || {};
  const byElectionResults = dcRaw.results.filter((r) => r.tier === "parl" && r.is_by_election && r.election_date >= "2024-07-04");
  const byElectionShareMap = {};
  for (const r of byElectionResults) byElectionShareMap[r.ward_slug] = canonShares(r.candidates || []);
  const ge2024National = {};
  for (const [k, v] of Object.entries(UK_WESTMINSTER_2024_GE_RESULT.shares || {})) ge2024National[liveCanonParty(k)] = (ge2024National[liveCanonParty(k)] || 0) + v;
  const currentNational = {};
  for (const [k, v] of Object.entries(UK_WESTMINSTER_2026_APRIL_AVERAGE.shares || {})) currentNational[liveCanonParty(k)] = (currentNational[liveCanonParty(k)] || 0) + v;
  return {
    pcons,
    mpRoster: buildMpRosterFromGe2024(pcons, byElectionResults, standingDownMap),
    standingDownMap,
    byElectionShareMap,
    besPriorMap: buildBesPriorMap(pcons, tryJson("data/features/pcon-mrp-priors.json"), tryJson("data/features/ward-mrp-priors.json")),
    pconDemographics: tryJson("data/features/pcon-demographics.json"),
    localRegister: tryJson("data/identity/local-party-register.json"),
    polling: { aggregate: currentNational, ge2024_baseline: ge2024National },
    pollingMeta: UK_WESTMINSTER_2026_APRIL_AVERAGE._meta || null,
  };
}

/** A seat's 2024 baseline shares, as the live loop builds them. */
export function liveBaseline(pcon) {
  const out = {};
  for (const c of pcon.ge2024?.candidates || []) {
    const p = liveCanonParty(c.party_name);
    out[p] = (out[p] || 0) + (c.pct || 0);
  }
  return out;
}

/**
 * Run the live loop. extraOptsFor(pcon, baseline) adds options per seat and
 * pollingFor(pcon) may replace the polling pair per seat.
 * Returns { predictions: { slug: { country, winner, prediction } }, by_winner, by_country_winner }.
 */
export function runLive(inputs, { extraOptsFor = () => ({}), pollingFor = null } = {}) {
  const I = inputs;
  const predictions = {};
  const byWinner = {};
  const byCountryWinner = {};
  // The live script applies the standing rule when GE_MODEL_OPTIONS says so
  // (since 28 Nov 2026); extraOptsFor may still override excludeParties.
  const stood = GE_MODEL_OPTIONS.standingRule
    ? partiesStoodByNation(I.pcons.map((p) => ({ country: p.country, baseline: liveBaseline(p) })))
    : null;
  for (const pcon of I.pcons) {
    const baseline = liveBaseline(pcon);
    if (!Object.keys(baseline).length) continue;
    const constituency = { name: pcon.name, ge2024: { results: Object.entries(baseline).map(([party, pct]) => ({ party, pct })) }, mp: I.mpRoster[pcon.slug] || null };
    const opts = {
      ...GE_MODEL_OPTIONS,
      besPrior: I.besPriorMap[pcon.slug] || null,
      mp: I.mpRoster[pcon.slug] || null,
      byElectionShares: I.byElectionShareMap[pcon.slug] || null,
      demographics: pcon.pcon24cd ? I.pconDemographics?.by_pcon?.[pcon.pcon24cd] || null : null,
      allowHighIndependent: I.standingDownMap[pcon.slug]?.allow_high_independent === true,
      lad24cd: Array.isArray(pcon.lad24cds) && pcon.lad24cds.length > 0 ? pcon.lad24cds[0] : null,
      localRegister: I.localRegister,
      ...(stood ? { excludeParties: excludedPartiesFor(stood, pcon.country) } : {}),
      ...extraOptsFor(pcon, baseline),
    };
    const result = predictConstituencyGE(constituency, pollingFor ? pollingFor(pcon) : I.polling, {}, opts);
    if (!result?.prediction) continue;
    predictions[pcon.slug] = { country: pcon.country, winner: result.winner, prediction: Object.fromEntries(Object.entries(result.prediction).map(([p, v]) => [p, v.pct])) };
    byWinner[result.winner] = (byWinner[result.winner] || 0) + 1;
    const c = (byCountryWinner[pcon.country] ||= {});
    c[result.winner] = (c[result.winner] || 0) + 1;
  }
  return { predictions, by_winner: byWinner, by_country_winner: byCountryWinner };
}

/**
 * Compare a default replica run with the committed forecast. Returns the
 * count of seats compared, the seats whose winner or any share differs (by
 * more than 0.0005, the committed file's rounding), and the committed and
 * replica seat totals.
 */
export function replicaParity(run) {
  const committed = readJson("data/predictions/ge-next/constituencies.json");
  const summary = readJson("data/predictions/ge-next/summary.json");
  const differ = [];
  let compared = 0;
  for (const [slug, c] of Object.entries(committed.predictions || {})) {
    if (!c?.prediction) continue;
    const mine = run.predictions[slug];
    compared += 1;
    if (!mine) { differ.push({ slug, reason: "missing in replica" }); continue; }
    const parties = new Set([...Object.keys(c.prediction), ...Object.keys(mine.prediction)]);
    let maxDiff = 0;
    for (const p of parties) maxDiff = Math.max(maxDiff, Math.abs((c.prediction[p]?.pct || 0) - (mine.prediction[p] || 0)));
    if (c.winner !== mine.winner || maxDiff > 0.0005) differ.push({ slug, committed_winner: c.winner, replica_winner: mine.winner, max_share_diff: Math.round(maxDiff * 10000) / 10000 });
  }
  return { compared, differ, committed_seat_totals: summary.seat_tallies_by_party, committed_generated_at: summary.snapshot?.generated_at || null, replica_seat_totals: run.by_winner };
}
