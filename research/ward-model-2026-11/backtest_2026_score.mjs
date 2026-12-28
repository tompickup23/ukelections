/** The May 2026 count of BACKTEST_MIXN_SPEC.md, on scripts/score-may-2026-like-for-like.mjs. Writes results/backtest_mixn_may26.json.
 *    node research/ward-model-2026-11/backtest_2026_score.mjs */
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { VERSIONS, forecastShares, localRows, poolParty, pooledShares, readJson, scoreWards, topParty } from "../../scripts/score-may-2026-like-for-like.mjs";
import { deriveFromCandidates } from "../../scripts/lib/may-2026-corrections.mjs";

const HERE = "research/ward-model-2026-11/results";
const PLACE = `${homedir()}/ukelections-research-cache/backtest-2026-12-28`;
const actuals = { ...readJson("data/results/may-2026/local-and-mayor.merged.json").by_ballot };
for (const [id, r] of Object.entries(readJson(`${HERE}/backtest_added_results.json`).results)) {
  if (actuals[id]) throw new Error(`${id} already has a result`);
  actuals[id] = { ...r, ...deriveFromCandidates(r.candidates, r.winner_count) };
}
const audit = readJson("data/transparency/may-2026-postaudit-2026-05-10.json");
const identity = readJson("data/identity/wards-may-2026.json").by_ballot;
const A = Object.keys(identity).filter((id) => identity[id].tier === "local" && !identity[id].cancelled && !id.includes(".by.")).sort();
const B = localRows(audit, "live").map((r) => r.ballot_paper_id).sort();
if (A.length !== 2945 || B.length !== 2897 || A.some((id) => !actuals[id])) throw new Error(`lists ${A.length} ${B.length}`);
const noForecast = (id) => /^local\.(east|west)-surrey\./.test(id);

const published = (version) => {
  const buf = execFileSync("git", ["show", `${VERSIONS[version].commit}:data/predictions/may-2026/local-and-mayor.json`], { maxBuffer: 256 * 1024 * 1024 });
  if (createHash("sha256").update(buf).digest("hex") !== VERSIONS[version].sha256) throw new Error(`${version}: hash`);
  // On the wards audited in May the leader is the audited one, so List B gives the published count.
  const audited = new Map(localRows(audit, version).map((r) => [r.ballot_paper_id, poolParty(r.predicted_winner)]));
  const p = JSON.parse(buf).predictions;
  return (id) => p[id]?.prediction && { shares: forecastShares(p[id]), leader: audited.get(id) };
};
const saved = (tag) => {
  const p = JSON.parse(readFileSync(`${PLACE}/may26_${tag}.json`, "utf8")).predictions;
  return (id) => p[id] && { shares: forecastShares(p[id]) };
};
const forecasts = {
  "published, locked 26 April": published("prereg"), "published, polling day": published("live"),
  ...Object.fromEntries(["january", "april", "polling_day"].flatMap((f) => [[`mixN ${f}`, saved(f)], [`C2 ${f}`, saved(`${f}_c2`)], [`mixN ${f}, 239 redrawn wards by name`, saved(`${f}_by_name`)]])),
};
const count = (ids, f) => {
  const wards = [];
  for (const id of ids) {
    const x = f(id);
    if (x) wards.push({ ballot_paper_id: id, predicted_shares: x.shares, predicted_leader: x.leader || topParty(pooledShares(x.shares)) });
  }
  const s = scoreWards(wards, actuals);
  const err = Object.values(s.signed_bias).reduce((t, b) => [t[0] + b.n * (b.mae_pp || 0), t[1] + b.n], [0, 0]);
  const right = new Set(wards.filter((w) => w.predicted_leader === topParty(pooledShares(actuals[w.ballot_paper_id].vote_shares))).map((w) => w.ballot_paper_id));
  if (right.size !== s.vote_leader.correct) throw new Error("count");
  return { row: { wards: ids.length, no_forecast: ids.length - wards.length, called: right.size, pct: Math.round((1000 * right.size) / ids.length) / 10, share_error: Math.round((100 * err[0]) / err[1]) / 100,
    by_party: Object.fromEntries(Object.entries(s.by_party).map(([p, v]) => [p, { won: v.actual_wins, forecast_first: v.predicted_wins, called: v.called }])) }, right };
};
// Interval on the gap between two forecasts: whole councils drawn with replacement, 10,000 times.
const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const interval = (ids, x, y) => {
  const by = {};
  for (const id of ids) { const c = (by[id.split(".")[1]] ||= [0, 0]); c[0] += x.has(id) - y.has(id); c[1] += 1; }
  const g = Object.values(by), r = rng(20261228), d = [];
  for (let i = 0; i < 10000; i++) { let a = 0, n = 0; for (let j = 0; j < g.length; j++) { const k = g[(r() * g.length) | 0]; a += k[0]; n += k[1]; } d.push((100 * a) / n); }
  d.sort((a, b) => a - b);
  return [d[249], d[9749]].map((v) => Math.round(v * 10) / 10);
};
const lists = { "A: 2,945 scheduled wards that voted": A, "A without Surrey": A.filter((id) => !noForecast(id)), "B: the published 2,897": B, "B without Surrey": B.filter((id) => !noForecast(id)) };
const out = { spec: "BACKTEST_MIXN_SPEC.md", forecast_hashes: Object.fromEntries(Object.entries(VERSIONS).map(([k, v]) => [k, v.sha256])), lists: {} };
for (const [name, ids] of Object.entries(lists)) {
  const got = Object.fromEntries(Object.entries(forecasts).map(([n, f]) => [n, count(ids, f)]));
  const gap = (n, base) => { got[n].row[`points_above_${base.split(", ")[1].replaceAll(" ", "_")}_95`] = interval(ids, got[n].right, got[base].right); };
  gap("mixN april", "published, locked 26 April");
  gap("mixN polling_day", "published, polling day");
  out.lists[name] = Object.fromEntries(Object.entries(got).map(([n, g]) => [n, g.row]));
  console.log(`\n${name}`);
  for (const [n, { row: r }] of Object.entries(got)) console.log(`  ${n.padEnd(46)} ${r.called} of ${r.wards} = ${r.pct}%  blanks ${r.no_forecast}  error ${r.share_error}`, Object.entries(r).filter(([k]) => k.endsWith("_95")).map(([, v]) => v.join(" to ")).join(""));
}
writeFileSync(`${HERE}/backtest_mixn_may26.json`, `${JSON.stringify(out, null, 1)}\n`);
