"""Fit arms H and E of ENTRY_SPEC.md as 8 member council bags (PR 222's A2), with exact reuse.

  uv run python entry_fit.py --check      # refit 12 jobs of R on R's inputs; must equal R's cached offsets
  uv run python entry_fit.py --arm H
  uv run python entry_fit.py --arm E      # needs H's output

A job whose training and test inputs, targets and weights are identical to those of the arm it
builds on (R for H, H for E) copies that arm's offsets instead of refitting: every fit is deterministic.

Inputs (this folder's own research caches, hash checked): cache/rebuild/corrected/bridge_level_dataset.pkl
and fit_meta.pkl (R's inputs); cache/entry/reference/averaging_predictions.pkl (R's forecasts);
cache/entry/H/bridge_level_dataset.pkl and cache/entry/history_lag_rows.pkl (entry_build.py).
Output: cache/entry/<arm>/predictions.pkl and run.json; chunks under cache/entry/<arm>/chunks/.
Prints counts and timings only; scoring is in entry_score.py. Research only.
"""
from __future__ import annotations

import argparse
import json
import sys
import time

import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from threadpoolctl import threadpool_limits

from averaging_fit import FEATS, MEMBERS, council_weights, make
from bridge_level_fit import BY_FROM, BY_TO, MIN_ROWS, SCHEDULED, renorm, standing_inputs
from common import LANES, LANE_KEY, expit, logit, sha256
from entry_common import BASE_DATA, ENTRY, META, REF_PRED, check_hashes
from fit_predict import SEED

KEYS = [LANE_KEY[p] for p in LANES]
H_DATA = ENTRY / "H" / "bridge_level_dataset.pkl"
LAG_ROWS = ENTRY / "history_lag_rows.pkl"
BUILD_MANIFEST = "results/entry_build_manifest.json"


def prev_sched_with_lag_rows(df: pd.DataFrame, extra: pd.DataFrame) -> pd.DataFrame:
    """ENTRY_SPEC.md, H step 4: prev_nat_stand_* also counts the lag contests as scheduled contests."""
    nat = df.groupby("date")[[f"nat_stand_{k}" for k in KEYS]].first()
    ex = extra[["gss", "d", "date"]].sort_values("d")
    ex = ex.rename(columns={"d": "lag_d", "date": "lag_date"})
    left = df[["gss", "d"]].reset_index().sort_values("d")
    m = pd.merge_asof(left, ex, left_on="d", right_on="lag_d", by="gss", allow_exact_matches=False,
                      direction="backward").set_index("index").sort_index()
    cur = pd.to_datetime(df["prev_sched_date"])
    use = m["lag_d"].notna() & (cur.isna() | (m["lag_d"] > cur))
    for k in KEYS:
        df.loc[use, f"prev_nat_stand_{k}"] = m.loc[use, "lag_date"].map(nat[f"nat_stand_{k}"]).astype(float)
    df.loc[use, "prev_sched_date"] = m.loc[use, "lag_date"]
    df.attrs["prev_sched_changed_by_lag_rows"] = int(use.sum())
    return df


def prepare_frame(path, extra=None):
    # Our own research cache, hash checked by the caller.
    df = pd.read_pickle(path).reset_index(drop=True)
    df["is_by"] = df["is_by"].astype(bool)
    df = standing_inputs(df)
    if extra is not None:
        df = prev_sched_with_lag_rows(df, extra)
    return df


def jobs_of(df):
    anch = df.anchor_kind.notna().to_numpy()
    test = (~df.is_by & df.date.isin(SCHEDULED)) | (df.is_by & (df.date >= BY_FROM) & (df.date < BY_TO))
    cut = pd.Series(np.where(df.date.isin(SCHEDULED), df.date, df.date.str[:7] + "-01"), index=df.index)
    df["cut"] = np.where(test, cut, None)
    stood = {k: df[f"stood_{k}"].to_numpy().astype(bool) for k in KEYS}
    out, fitted = [], {}
    for c in sorted(set(df.cut.dropna())):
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
                out.append((c, p, k, tr, te))
    return out, fitted, test.to_numpy(), anch, stood


def bag(params, X, y, tr, te, weights):
    """PR 222's A2 member loop (averaging_fit.fit_job, the a2 part), alone."""
    Xt = X[tr].copy()
    Xt[:, np.isnan(Xt).all(axis=0)] = 0.0
    yt = y[tr]
    Xp = X[te]
    preds, skipped = [], 0
    with threadpool_limits(1):
        for b in range(MEMBERS):
            w = weights[b][tr]
            keep = w > 0
            if keep.sum() < MIN_ROWS:
                skipped += 1
                continue
            Xb = Xt[keep].copy()
            Xb[:, np.isnan(Xb).all(axis=0)] = 0.0
            preds.append(make(params, SEED + b).fit(Xb, yt[keep], sample_weight=w[keep]).predict(Xp))
        if not preds:
            return make(params, SEED).fit(Xt, yt).predict(Xp), skipped
    return np.mean(preds, axis=0), skipped


def identical(Xa, Xb, ya, yb, idx):
    a, b = Xa[idx], Xb[idx]
    return bool(((a == b) | (np.isnan(a) & np.isnan(b))).all() and ((ya[idx] == yb[idx]) | (np.isnan(ya[idx]) & np.isnan(yb[idx]))).all())


def matrices(df, arm):
    X = df[FEATS].astype(float).to_numpy()
    Xref = X
    if arm == "E":
        Xref = X.copy()
        Xref[:, FEATS.index("prev_rel_ref")] = df["prev_rel_ref_entry"].astype(float).to_numpy()
    ys = {k: np.asarray(logit(df[f"s_{k}"])) - np.asarray(logit(df[f"a_{k}"])) for k in KEYS}
    return {k: (Xref if k == "ref" else X) for k in KEYS}, ys


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--arm", choices=["H", "E"])
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--jobs", type=int, default=4)
    args = ap.parse_args()
    check_hashes()
    params = {p: pd.read_pickle(META)["lanes"][p]["best_params"] for p in LANES}
    # R's cached forecasts (our own research cache, hash checked).
    refp = pd.read_pickle(REF_PRED).set_index("ballot_paper_id")

    base = prepare_frame(BASE_DATA)
    bjobs, bfit, btest, banch, bstood = jobs_of(base)
    bX, bys = matrices(base, "R")
    councils = base["council"].astype(str).to_numpy()
    weights = council_weights(councils, MEMBERS)

    if args.check:
        pick = list(range(4)) + [i for i, j in enumerate(bjobs) if j[0] == "2025-05-01"][:4] + [i for i, j in enumerate(bjobs) if j[0] == "2026-05-07"][:4]
        res = Parallel(n_jobs=args.jobs)(delayed(bag)(params[bjobs[i][1]], bX[bjobs[i][2]], bys[bjobs[i][2]], bjobs[i][3], bjobs[i][4], weights) for i in pick)
        out = []
        for i, (pr, _) in zip(pick, res):
            c, p, k, tr, te = bjobs[i]
            want = refp.loc[base.ballot_paper_id.iloc[te], f"off_a2_{k}"].to_numpy()
            out.append({"job": i, "cut": c, "lane": k, "test_rows": int(len(te)), "max_abs_diff": float(np.max(np.abs(pr - want)))})
        ok = all(o["max_abs_diff"] == 0.0 for o in out)
        (ENTRY / "check.json").write_text(json.dumps({"exact": ok, "jobs": out}, indent=1) + "\n")
        print(json.dumps(out), "EXACT" if ok else "DIFFERENT")
        sys.exit(0 if ok else 1)

    man = json.loads(open(BUILD_MANIFEST).read())
    if sha256(H_DATA) != man["outputs"]["cache/entry/H/bridge_level_dataset.pkl"] or sha256(LAG_ROWS) != man["outputs"]["cache/entry/history_lag_rows.pkl"]:
        sys.exit("STOP: H inputs differ from entry_build_manifest.json")
    chk = json.loads((ENTRY / "check.json").read_text()) if (ENTRY / "check.json").exists() else {"exact": False}
    reuse = bool(chk["exact"])
    # entry_build.py's own output, hash checked against its manifest just above.
    extra = pd.read_pickle(LAG_ROWS)
    df = prepare_frame(H_DATA, extra)
    if sorted(set(df.council.astype(str))) != sorted(set(councils)):
        sys.exit("STOP: council list differs from R's")
    jobs, fitted, test, anch, stood = jobs_of(df)
    assert [(j[0], j[2]) for j in jobs] == [(j[0], j[2]) for j in bjobs]
    Xs, ys = matrices(df, args.arm)

    out_dir = ENTRY / args.arm
    out_dir.mkdir(parents=True, exist_ok=True)
    if args.arm == "H":
        prevX, prevy = bX, bys
        prev_off = {k: refp[f"off_a2_{k}"] for k in KEYS}
    else:
        hp = pd.read_pickle(ENTRY / "H" / "predictions.pkl").set_index("ballot_paper_id")
        Hdf = prepare_frame(H_DATA, extra)
        prevX, prevy = matrices(Hdf, "H")
        prev_off = {k: hp[f"off_{k}"] for k in KEYS}

    todo, copied = [], {}
    for n, (c, p, k, tr, te) in enumerate(jobs):
        idx = np.concatenate([tr, te])
        if reuse and identical(Xs[k], prevX[k], ys[k], prevy[k], idx):
            copied[n] = prev_off[k].loc[df.ballot_paper_id.iloc[te]].to_numpy()
        else:
            todo.append(n)
    print(f"{args.arm}: lane jobs {len(jobs)}, copied {len(copied)}, to fit {len(todo)}, reuse check {'exact' if reuse else 'not passed'}", flush=True)

    t1 = time.time()
    fp = f"{man['outputs']['cache/entry/H/bridge_level_dataset.pkl'][:16]}-{args.arm}-m{MEMBERS}-j{len(todo)}"
    chunk_dir = out_dir / "chunks" / fp
    chunk_dir.mkdir(parents=True, exist_ok=True)
    size = 24
    fitted_res = {}
    skipped = 0
    for s in range(0, len(todo), size):
        part_ids = todo[s:s + size]
        f = chunk_dir / f"chunk_{s:04d}.pkl"
        if f.exists():
            # Our own checkpoint, written below by this script.
            part = pd.read_pickle(f)
            print(f"  chunk {s}: reused from disk", flush=True)
        else:
            part = Parallel(n_jobs=args.jobs)(delayed(bag)(params[jobs[n][1]], Xs[jobs[n][2]], ys[jobs[n][2]], jobs[n][3], jobs[n][4], weights) for n in part_ids)
            pd.to_pickle(part, f.with_suffix(".tmp"))
            f.with_suffix(".tmp").rename(f)
            print(f"  chunk {s}: fitted, {time.time() - t1:.0f}s so far", flush=True)
        for n, (pr, sk) in zip(part_ids, part):
            fitted_res[n] = pr
            skipped += sk
    fit_seconds = time.time() - t1

    off = {k: np.full(len(df), np.nan) for k in KEYS}
    for n, (c, p, k, tr, te) in enumerate(jobs):
        off[k][te] = copied[n] if n in copied else fitted_res[n]
    missing_lane = np.zeros(len(df), dtype=bool)
    for i in np.flatnonzero(test & anch):
        if any(stood[k][i] and k not in fitted[df.at[i, "cut"]] for k in KEYS):
            missing_lane[i] = True
    ok = test & anch & ~missing_lane
    a = {k: np.asarray(logit(df[f"a_{k}"])) for k in KEYS}
    raw = {k: expit(a[k] + off[k]) for k in KEYS}
    sh = renorm(raw, ok)
    for k in KEYS:
        df[f"off_{k}"] = off[k]
        df[f"{args.arm.lower()}_{k}"] = sh[k]
    df["unforecastable"] = np.where(test & ~anch, "no_anchor", np.where(missing_lane, "standing_lane_without_model", None))
    keep = ["ballot_paper_id", "date", "council", "is_by", "cut", "unforecastable"] + [f"s_{k}" for k in KEYS] \
        + [f"stood_{k}" for k in KEYS] + [f"{args.arm.lower()}_{k}" for k in KEYS] + [f"off_{k}" for k in KEYS]
    out = df.loc[test, keep].copy()
    out.to_pickle(out_dir / "predictions.pkl")
    run = {"arm": args.arm, "lane_jobs": len(jobs), "jobs_copied": len(copied), "jobs_fitted": len(todo),
           "reuse_check_exact": reuse, "members": MEMBERS, "council_bag_members_skipped_in_fitted_jobs": skipped,
           "fit_seconds": round(fit_seconds), "prev_sched_changed_by_lag_rows": df.attrs.get("prev_sched_changed_by_lag_rows"),
           "test_rows": int(test.sum()), "forecast_rows": int(ok.sum()),
           "output_sha256": sha256(out_dir / "predictions.pkl")}
    (out_dir / "run.json").write_text(json.dumps(run, indent=1) + "\n")
    print(json.dumps(run))


if __name__ == "__main__":
    main()
