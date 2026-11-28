"""Fit arm B1 once (BYARM_SPEC.md): A2's 8 member council bag, on PR 221's extended dataset
without rule C (byarm_build.py), with S1's GE2024 inputs added at cuts from 1 August 2024.

  uv run python byarm_fit.py --spot      # A2 spot reproduction only (two cuts, corrected dataset)
  uv run python byarm_fit.py             # spot reproduction, then B1 at every cut

The spot reproduction refits A2 with this script's own code path on the corrected dataset with
C2's inputs, for the May 2025 cut and the 1 November 2026 cut, every lane, and stops unless every
predicted offset equals the cached off_a2_* in cache/averaging/corrected/averaging_predictions.pkl
exactly.

Council bag (BYARM_SPEC.md, part 3): member b's weight for a row is the number of times its council
is drawn in A2's bootstrap b, drawn over the sorted list of the corrected dataset's 321 councils with
numpy.random.default_rng([20261127, b]), exactly as averaging_fit.council_weights draws it. A council
not on that list takes weight 1 in every member.

Inputs (this folder's own research caches, hash checked; not untrusted data):
  cache/byarm/data/bridge_level_dataset.pkl  (sha256 in results/byarm_build_manifest.json)
  cache/rebuild/corrected/bridge_level_dataset.pkl (the council list, and the spot reproduction)
  cache/averaging/corrected/averaging_predictions.pkl (the spot reproduction)
  cache/fit_meta.pkl (frozen lane settings, sha256 936d07ee...)
Output: cache/byarm/byarm_predictions.pkl and cache/byarm/byarm_run.json; chunks under
cache/byarm/chunks/<fingerprint>/. Prints counts and timings only; scoring is in byarm_score.py.
"""
from __future__ import annotations

import argparse
import json
import sys
import time

import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from sklearn.ensemble import HistGradientBoostingRegressor
from threadpoolctl import threadpool_limits

from backtest_b_fit import CLEAN
from bridge_level_fit import BY_FROM, BY_TO, KEYS, MIN_ROWS, SCHEDULED, STAND, renorm, standing_inputs
from common import CACHE, HERE, LANES, LANE_KEY, expit, logit, sha256
from fit_predict import SEED

MEMBERS = 8
C2_FEATS = CLEAN + STAND                      # C2's 73 inputs, in averaging_fit.py's order
GE24 = ["ge24_reform", "ge24_labour", "ge24_con", "nb_ge24_reform"]
S1_FROM = "2024-08-01"
B1_FEATS_LATE = C2_FEATS + GE24
OUTDIR = CACHE / "byarm"
DATA = OUTDIR / "data" / "bridge_level_dataset.pkl"
CORRECTED = CACHE / "rebuild" / "corrected" / "bridge_level_dataset.pkl"
CORRECTED_SHA = "3393cfdba3437f46ad2f2b8485e1621b8a38d4c5605ee33c4c4cd9be38de53a8"
FIT_META = CACHE / "fit_meta.pkl"
FIT_META_SHA = "936d07ee4d9004d1cdd811796f60dbfb1b22a723e7575789b56292c287ac67ad"
A2_CACHE = HERE / "cache" / "averaging" / "corrected" / "averaging_predictions.pkl"
SPOT_CUTS = ["2025-05-01", "2026-11-01"]


def make(params, feats, seed):
    cat = [f == "region_code" for f in feats]
    return HistGradientBoostingRegressor(categorical_features=cat, random_state=seed, **params)


def a2_council_list() -> list[str]:
    # Our own research cache (rebuild.py), hash checked by the caller.
    return sorted(set(pd.read_pickle(CORRECTED)["council"].astype(str)))


def bag_weights(councils: np.ndarray, listed: list[str], members: int) -> list[np.ndarray]:
    """A2's bootstrap counts for listed councils; weight 1 for any other council."""
    idx = {c: i for i, c in enumerate(listed)}
    pos = np.array([idx.get(c, -1) for c in councils])
    out = []
    for b in range(members):
        rng = np.random.default_rng([SEED, b])
        counts = np.bincount(rng.integers(0, len(listed), len(listed)), minlength=len(listed)).astype(float)
        w = np.where(pos >= 0, counts[np.maximum(pos, 0)], 1.0)
        out.append(w)
    return out


def bag_job(params, feats, X, y, tr, te, weights):
    """The council bag of averaging_fit.fit_job (its a2 branch), on the given input columns."""
    Xt = X[tr].copy()
    Xt[:, np.isnan(Xt).all(axis=0)] = 0.0
    yt = y[tr]
    Xp = X[te]
    preds, skipped = [], 0
    with threadpool_limits(1):
        for b in range(len(weights)):
            w = weights[b][tr]
            keep = w > 0
            if keep.sum() < MIN_ROWS:
                skipped += 1
                continue
            Xb = Xt[keep].copy()
            Xb[:, np.isnan(Xb).all(axis=0)] = 0.0
            preds.append(make(params, feats, SEED + b).fit(Xb, yt[keep], sample_weight=w[keep]).predict(Xp))
        if not preds:
            # As averaging_fit: every member skipped, take the single fit.
            return make(params, feats, SEED).fit(Xt, yt).predict(Xp), skipped
    return np.mean(preds, axis=0), skipped


def frame(df):
    df = df.reset_index(drop=True)
    df["is_by"] = df["is_by"].astype(bool)
    df = standing_inputs(df)
    test = (~df.is_by & df.date.isin(SCHEDULED)) | (df.is_by & (df.date >= BY_FROM) & (df.date < BY_TO))
    cut = pd.Series(np.where(df.date.isin(SCHEDULED), df.date, df.date.str[:7] + "-01"), index=df.index)
    df["cut"] = np.where(test, cut, None)
    return df, test.to_numpy()


def plan(df, params, weights, cuts, feats_for):
    anch = df.anchor_kind.notna().to_numpy()
    cols = list(dict.fromkeys(C2_FEATS + GE24))
    X = df[cols].astype(float).to_numpy()
    ys = {k: np.asarray(logit(df[f"s_{k}"])) - np.asarray(logit(df[f"a_{k}"])) for k in KEYS}
    stood = {k: df[f"stood_{k}"].to_numpy().astype(bool) for k in KEYS}
    jobs, meta, fitted, by_feats = [], [], {}, {}
    for c in cuts:
        feats = feats_for(c)
        key = tuple(feats)
        if key not in by_feats:  # one column subset per input list, shared by every job that uses it
            by_feats[key] = X[:, [cols.index(f) for f in feats]]
        Xc = by_feats[key]
        rows = np.flatnonzero((df.cut == c).to_numpy() & anch)
        before = anch & (df.date < c).to_numpy()
        fitted[c] = set()
        for p in LANES:
            k = LANE_KEY[p]
            tr = np.flatnonzero(before & stood[k])
            te = rows[stood[k][rows]]
            if len(tr) < MIN_ROWS:
                continue
            fitted[c].add(k)
            if len(te):
                jobs.append(delayed(bag_job)(params[p], feats, Xc, ys[k], tr, te, weights))
                meta.append((c, k, te))
    return jobs, meta, fitted, anch, stood


def spot_reproduction(params, listed, n_jobs):
    if sha256(CORRECTED) != CORRECTED_SHA:
        sys.exit("STOP: the corrected dataset does not have its recorded hash")
    # Our own research caches (rebuild.py, averaging_fit.py).
    df, test = frame(pd.read_pickle(CORRECTED))
    weights = bag_weights(df["council"].astype(str).to_numpy(), listed, MEMBERS)
    jobs, meta, _, _, _ = plan(df, params, weights, SPOT_CUTS, lambda c: C2_FEATS)
    res = Parallel(n_jobs=n_jobs, verbose=0)(jobs)
    ref = pd.read_pickle(A2_CACHE).set_index("ballot_paper_id")
    worst, rows, bad = 0.0, 0, []
    for (c, k, te), (pred, _) in zip(meta, res):
        cached = ref.loc[df.ballot_paper_id.iloc[te].to_numpy(), f"off_a2_{k}"].to_numpy()
        d = float(np.max(np.abs(pred - cached))) if len(te) else 0.0
        worst = max(worst, d)
        rows += len(te)
        if d != 0.0 or np.isnan(cached).any():
            bad.append({"cut": c, "lane": k, "max_abs_diff": d})
    out = {"cuts": SPOT_CUTS, "lane_jobs": len(jobs), "rows_compared": rows, "max_abs_diff": worst, "exact": not bad, "failing": bad}
    print("A2 spot reproduction:", json.dumps(out), flush=True)
    if bad:
        sys.exit("STOP: this script's council bag does not reproduce A2's cached offsets exactly")
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--spot", action="store_true", help="run only the A2 spot reproduction")
    ap.add_argument("--jobs", type=int, default=4)
    args = ap.parse_args()
    if sha256(FIT_META) != FIT_META_SHA:
        sys.exit("STOP: fit_meta.pkl is not the frozen settings file")
    t0 = time.time()
    params = {p: pd.read_pickle(FIT_META)["lanes"][p]["best_params"] for p in LANES}
    listed = a2_council_list()
    if len(listed) != 321:
        sys.exit(f"STOP: the corrected dataset has {len(listed)} councils, not 321")
    spot = spot_reproduction(params, listed, args.jobs)
    if args.spot:
        return

    man = json.loads((HERE / "results/byarm_build_manifest.json").read_text())
    if man["failed"] or sha256(DATA) != man["outputs"]["bridge_level_dataset.pkl"]:
        sys.exit("STOP: the B1 dataset failed its checks or changed since results/byarm_build_manifest.json")
    # Our own research cache, written by byarm_build.py, hash checked just above.
    df, test = frame(pd.read_pickle(DATA))
    councils = df["council"].astype(str).to_numpy()
    weights = bag_weights(councils, listed, MEMBERS)
    unlisted = sorted(set(councils) - set(listed))
    cuts = sorted(set(df.cut.dropna()))
    jobs, meta, fitted, anch, stood = plan(df, params, weights, cuts, lambda c: B1_FEATS_LATE if c >= S1_FROM else C2_FEATS)

    missing_lane = np.zeros(len(df), dtype=bool)
    for i in np.flatnonzero(test & anch):
        if any(stood[k][i] and k not in fitted[df.at[i, "cut"]] for k in KEYS):
            missing_lane[i] = True
    no_anchor = test & ~anch
    ok = test & anch & ~missing_lane
    print(f"B1: test rows {int(test.sum())}, cuts {len(cuts)}, lane jobs {len(jobs)}, members {MEMBERS}, "
          f"councils outside A2's list {len(unlisted)}", flush=True)

    # Checkpointing as averaging_fit.py: fixed chunks, each written when finished, reused on restart
    # under the same fingerprint. Every job is deterministic and independent of the others.
    t1 = time.time()
    fingerprint = f"{man['outputs']['bridge_level_dataset.pkl'][:16]}-b1-m{MEMBERS}-j{len(jobs)}"
    chunk_dir = OUTDIR / "chunks" / fingerprint
    chunk_dir.mkdir(parents=True, exist_ok=True)
    size = 48
    results = []
    for start in range(0, len(jobs), size):
        f = chunk_dir / f"chunk_{start:04d}.pkl"
        if f.exists():
            # Our own checkpoint, written below by this script.
            part = pd.read_pickle(f)
            print(f"  chunk {start}: reused from disk", flush=True)
        else:
            part = Parallel(n_jobs=args.jobs, verbose=0)(jobs[start:start + size])
            pd.to_pickle(part, f.with_suffix(".tmp"))
            f.with_suffix(".tmp").rename(f)
            print(f"  chunk {start}: fitted, {time.time() - t1:.0f}s so far", flush=True)
        results.extend(part)
    fit_seconds = time.time() - t1

    off = {f"off_b1_{k}": np.full(len(df), np.nan) for k in KEYS}
    skipped = 0
    for (c, k, te), (pred, sk) in zip(meta, results):
        skipped += sk
        off[f"off_b1_{k}"][te] = pred
    for c, v in off.items():
        df[c] = v
    a = {k: np.asarray(logit(df[f"a_{k}"])) for k in KEYS}
    raw = {k: expit(a[k] + df[f"off_b1_{k}"]) for k in KEYS}
    for k, v in renorm(raw, ok).items():
        df[f"b1_{k}"] = v
    df["unforecastable"] = np.where(no_anchor, "no_anchor", np.where(missing_lane, "standing_lane_without_model", None))
    keep = ["ballot_paper_id", "date", "council", "gss", "is_by", "source", "cut", "unforecastable"] \
        + [f"s_{k}" for k in KEYS] + [f"stood_{k}" for k in KEYS] + [f"b1_{k}" for k in KEYS] + list(off)
    out = df.loc[test, keep].copy()
    out.to_pickle(OUTDIR / "byarm_predictions.pkl")
    run = {"arm": "b1", "members": MEMBERS, "lane_jobs": len(jobs), "cuts": len(cuts), "s1_from": S1_FROM,
           "fit_seconds": round(fit_seconds), "council_bag_members_skipped": skipped,
           "councils_outside_a2_list_weight_1": unlisted, "a2_spot_reproduction": spot,
           "test_rows": int(test.sum()), "forecast_rows": int(ok.sum()),
           "input_sha256": {"byarm/data/bridge_level_dataset.pkl": man["outputs"]["bridge_level_dataset.pkl"], "fit_meta.pkl": FIT_META_SHA},
           "total_seconds": round(time.time() - t0)}
    (OUTDIR / "byarm_run.json").write_text(json.dumps(run, indent=1) + "\n")
    print(json.dumps({k: v for k, v in run.items() if k != "a2_spot_reproduction"}))


if __name__ == "__main__":
    main()
