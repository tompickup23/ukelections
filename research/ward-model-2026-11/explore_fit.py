"""Exploratory variants of C2 (EXPLORE_PLAN.md). Writes cache/explore/fits.pkl (not committed).

    uv run python explore_fit.py
"""
import time
from pathlib import Path

import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from sklearn.ensemble import ExtraTreesRegressor
from sklearn.linear_model import Ridge
from threadpoolctl import threadpool_limits

from backtest_b_fit import CLEAN
from bridge_level_fit import KEYS, SCHEDULED, STAND, standing_inputs
from common import CACHE, LANES, LANE_KEY, logit
from rolling_fit import make

DATA = Path.home() / "ukelections-research-cache/repaired-2026-12-27/bridge_level_dataset.pkl"
WORK = Path.home() / "ukelections-research-cache/explore-2026-12-28"
GE24 = ["ge24_reform", "ge24_labour", "ge24_con", "nb_ge24_reform"]
BASE = CLEAN + [s for s in STAND if s not in CLEAN]


def linear_ready(Xt, Xp, region):
    """Median fill, missing flags, scaling, region as dummies; all learned from the training rows."""
    r = [np.nan_to_num(x[:, region], nan=-1) for x in (Xt, Xp)]
    lev = np.unique(r[0])
    keep = [j for j in range(Xt.shape[1]) if j != region and not np.isnan(Xt[:, j]).all()]
    A, B = Xt[:, keep], Xp[:, keep]
    med = np.nanmedian(A, 0)
    miss = [np.isnan(z).astype(float) for z in (A, B)]
    use = miss[0].std(0) > 0
    A, B = np.where(np.isnan(A), med, A), np.where(np.isnan(B), med, B)
    mu, sd = A.mean(0), A.std(0)
    sd[sd == 0] = 1
    f = lambda z, m, q: np.hstack([np.clip((z - mu) / sd, -5, 5), m[:, use], (q[:, None] == lev).astype(float)])
    return f(A, miss[0], r[0]), f(B, miss[1], r[1])


def job(params, X, cols, y, ypts, age, tr, te, late):
    out = {}
    with threadpool_limits(1):
        for g in ("", "_g") if late else ("",):
            feats = BASE + (GE24 if g else [])
            j = [cols.index(f) for f in feats]
            Xt, Xp = X[np.ix_(tr, j)], X[np.ix_(te, j)]
            Xh = Xt.copy()
            Xh[:, np.isnan(Xh).all(0)] = 0.0
            fit = lambda t, w=None: make(params, feats).fit(Xh, t[tr], sample_weight=w).predict(Xp)
            out["c2" + g] = fit(y)
            if not g:
                out["pts"] = fit(ypts)
                out["w730"] = fit(y, 0.5 ** (age[tr] / 730))
            out["w365" + g] = fit(y, 0.5 ** (age[tr] / 365))
            A, B = linear_ready(Xt, Xp, feats.index("region_code"))
            out["ridge" + g] = Ridge(alpha=100.0).fit(A, y[tr]).predict(B)
            out["et" + g] = ExtraTreesRegressor(200, min_samples_leaf=5, max_features=0.4, random_state=1).fit(A, y[tr]).predict(B)
    return out


def main():
    t0 = time.time()
    WORK.mkdir(parents=True, exist_ok=True)
    d = standing_inputs(pd.read_pickle(DATA).reset_index(drop=True).assign(is_by=lambda x: x.is_by.astype(bool)))
    params = {LANE_KEY[p]: pd.read_pickle(CACHE / "fit_meta.pkl")["lanes"][p]["best_params"] for p in LANES}
    anch = d.anchor_kind.notna().to_numpy()
    half = d.date.str[:4] + np.where(d.date.str[5:7] < "07", "-01-01", "-07-01")
    d["cut"] = np.where(~d.is_by & d.date.isin(SCHEDULED), d.date, np.where(d.is_by & (d.date >= "2018-07-01"), half, ""))
    cols = BASE + GE24
    X = d[cols].astype(float).to_numpy()
    ord_ = pd.to_datetime(d.date)
    jobs, meta = [], []
    for c in sorted(set(d.cut) - {""}):
        before = anch & (d.date < c).to_numpy()
        age = (pd.Timestamp(c) - ord_).dt.days.to_numpy().astype(float)
        for k in KEYS:
            s = d[f"stood_{k}"].astype(bool).to_numpy()
            tr, te = np.flatnonzero(before & s), np.flatnonzero((d.cut == c).to_numpy() & anch & s)
            if len(tr) < 50 or not len(te):
                continue
            y = np.asarray(logit(d[f"s_{k}"])) - np.asarray(logit(d[f"a_{k}"]))
            jobs.append(delayed(job)(params[k], X, cols, y, (d[f"s_{k}"] - d[f"a_{k}"]).to_numpy(float), age, tr, te, c >= "2024-08-01"))
            meta.append((k, te))
    print(len(jobs), "jobs", flush=True)
    res = Parallel(n_jobs=6)(jobs)
    names = sorted({n for r in res for n in r})
    off = {n: np.full((len(d), len(KEYS)), np.nan) for n in names}
    for (k, te), r in zip(meta, res):
        for n in names:
            off[n][te, KEYS.index(k)] = r.get(n, r[n.removesuffix("_g")] if n.endswith("_g") else None)
    pd.to_pickle({"d": d, "off": off}, WORK / "fits.pkl")
    print("done", round(time.time() - t0), "s")


if __name__ == "__main__":
    main()
