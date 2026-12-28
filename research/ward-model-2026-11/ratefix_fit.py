"""Fits for RATEFIX_SPEC.md. Prints counts, timings and checks only; scoring is in ratefix_score.py.

    uv run python ratefix_fit.py scheduled      # six elections and January form, three seeds
    uv run python ratefix_fit.py byelections A  # monthly cuts, one arm, only after it passes rules 1 to 5

Input: the repaired dataset (RATEFIX_DATA, default ~/ukelections-research-cache/repaired-2026-12-27)
Output: cache/ratefix/*.pkl
"""
from __future__ import annotations

import os
import sys
import time
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from sklearn.ensemble import HistGradientBoostingRegressor
from threadpoolctl import threadpool_limits

import january_fit as jf
import prepare
from bridge_level_fit import BY_FROM, BY_TO, CLEAN, FEATS, KEYS, MIN_ROWS, SCHEDULED, renorm, standing_inputs
from common import CACHE, LANE_KEY, MAY26, expit, logit
from fit_predict import SEED

DATA = Path(os.environ.get("RATEFIX_DATA", Path.home() / "ukelections-research-cache/repaired-2026-12-27")) / "bridge_level_dataset.pkl"
WORK = CACHE / "ratefix"
SEEDS = [SEED, SEED + 1, SEED + 2]
NAT = [f"nat_stand_{k}" for k in KEYS]
COU = [f"cou_stand_{k}" for k in KEYS]
MAIN = [k for k in KEYS if k != "oth"]
COLS = list(dict.fromkeys(FEATS["c2"]))
DRAWS, WIDTH, HIT = 25, 0.02, 0.006
JOBS = 6


def features(arm: str, k: str) -> list[str]:
    if arm == "C0":
        return list(CLEAN)
    if arm == "A":
        return list(CLEAN) + COU
    if arm == "B":
        return list(CLEAN) + [f"nat_stand_{k}", f"prev_nat_stand_{k}"] + COU
    return list(FEATS["c2"])  # C2, and C which is C2's fit read at 25 nearby rates


SHIFT = np.random.default_rng(SEED).uniform(-WIDTH, WIDTH, size=(DRAWS, len(KEYS)))


def fit_job(params, seed, fit, k, Xt, yt, tests):
    """One fit; {arm: [offsets for each set of rows]}. The C2 fit also gives C."""
    f = features(fit, k)
    j = [COLS.index(c) for c in f]
    Xt = Xt[:, j].copy()
    Xt[:, np.isnan(Xt).all(axis=0)] = 0.0
    out = {}
    with threadpool_limits(1):
        m = HistGradientBoostingRegressor(categorical_features=[c == "region_code" for c in f], random_state=seed, **params).fit(Xt, yt)
        pred = lambda x: m.predict(x) if len(x) else np.array([])
        out[fit] = [pred(x[:, j]) for x in tests]
        if fit == "C2":
            nat = [f.index(c) for c in NAT]
            res = []
            for x in tests:
                tot = np.zeros(len(x))
                for s in SHIFT:
                    z = x[:, j].copy()
                    z[:, nat] = np.clip(z[:, nat] + s, 0, 1)
                    tot += pred(z)
                res.append(tot / DRAWS)
            out["C"] = res
    return out


def matrix(df):
    return df[COLS].astype(float).to_numpy()


def stress_frames(df, rows, day):
    """(name, frame of the test rows, mask of rows changed) for each stress case."""
    today = df[df.date == day]
    pos = today.index.get_indexer(rows)
    cases = []
    for ki, k in enumerate(MAIN):
        st = np.flatnonzero(today[f"stood_{k}"].to_numpy(bool) & ~today.is_by.to_numpy(bool))
        if not len(st):
            continue
        for draw in (0, 1):
            rng = np.random.default_rng([SEED, int(day[:4]), ki, draw])
            hit = rng.choice(st, size=max(1, round(HIT * len(rows))), replace=False)
            t = today.copy()
            v = t[f"stood_{k}"].to_numpy(bool).copy()
            v[hit] = False
            s = pd.Series(v.astype(float), index=t.index)
            t[f"nat_stand_{k}"] = s.mean()
            t[f"cou_stand_{k}"] = s.groupby(t["council"]).transform("mean")
            changed = np.zeros(len(t), bool)
            changed[hit] = True
            cases.append((f"remove_{k}_{draw}", t.iloc[pos], changed[pos]))
        t = today.iloc[pos].copy()
        t[f"nat_stand_{k}"] = (t[f"nat_stand_{k}"] + HIT).clip(upper=1.0)
        cases.append((f"raise_{k}", t, np.zeros(len(pos), bool)))
    return cases


def shares(a, off, ok):
    return renorm({k: expit(a[k] + off[k]) for k in KEYS}, ok)


def load():
    d = pd.read_pickle(DATA).reset_index(drop=True)  # our own research output
    d["is_by"] = d["is_by"].astype(bool)
    par = {LANE_KEY[p]: v["best_params"] for p, v in pd.read_pickle(CACHE / "fit_meta.pkl")["lanes"].items()}
    return d, par


def assemble(frame, rows, done, key, arm, seed, which, ok):
    off = {}
    st = {}
    for k in KEYS:
        st = frame.loc[rows, f"stood_{k}"].to_numpy(bool)
        v = np.full(len(rows), np.nan)
        r = done.get((key, arm if arm != "C" else "C2", seed, k))
        if r is not None:
            v[st] = r[arm][which]
        off[k] = v
    a = {k: np.asarray(logit(frame.loc[rows, f"a_{k}"].to_numpy(float))) for k in KEYS}
    return shares(a, off, ok)


def scheduled():
    t0 = time.time()
    raw, par = load()
    d = standing_inputs(raw.copy())
    X = matrix(d)
    anch = d.anchor_kind.notna().to_numpy()
    jobs, tags, sets = [], [], {}
    for day in SCHEDULED:
        rows = np.flatnonzero(((d.date == day) & ~d.is_by).to_numpy())
        cases = stress_frames(d, rows, day)
        fitted = []
        for k in KEYS:
            st = d[f"stood_{k}"].to_numpy(bool)
            tr = np.flatnonzero(anch & (d.date < day).to_numpy() & st)
            if len(tr) < MIN_ROWS:
                continue
            fitted.append(k)
            te = st[rows]
            y = jf.target(d, k)[tr]
            base = X[rows][te]
            hard = [base] + [matrix(t)[te] for _, t, _ in cases]
            for fit in ("C0", "C2", "A", "B"):
                for s in SEEDS:
                    tests = hard if s == SEED and fit != "C0" else [base]
                    jobs.append(delayed(fit_job)(par[k], s, fit, k, X[tr], y, tests))
                    tags.append((day, fit, s, k))
        lacks = np.zeros(len(rows), bool)
        for k in KEYS:
            if k not in fitted:
                lacks |= d.loc[rows, f"stood_{k}"].to_numpy(bool)
        sets[day] = (d, rows, cases, anch[rows] & ~lacks)
    # January form
    wards = raw[(raw.date == MAY26) & ~raw.is_by].copy()
    jan, t = jf.rule_frame(raw, wards, jf.RUN_DATE, prepare.poll_anchor(jf.january_polls(), date.fromisoformat(jf.RUN_DATE), carry_forward=True))
    Xj, aj = matrix(jan), jan.anchor_kind.notna().to_numpy()
    for k in KEYS:
        st = jan[f"stood_{k}"].to_numpy(bool)
        tr = np.flatnonzero(aj & st)
        tr = tr[tr < t[0]]
        for fit in ("C0", "C2", "A", "B"):
            for s in SEEDS:
                jobs.append(delayed(fit_job)(par[k], s, fit, k, Xj[tr], jf.target(jan, k)[tr], [Xj[t[st[t]]]]))
                tags.append(("jan", fit, s, k))
    sets["jan"] = (jan, t, [], np.ones(len(t), bool))
    order = np.argsort([-len(j[1][4]) for j in jobs], kind="stable")
    res = Parallel(n_jobs=JOBS, max_nbytes="1M")(jobs[i] for i in order)
    done = {tags[i]: r for i, r in zip(order, res)}
    print(f"{len(jobs)} fits in {time.time() - t0:.0f}s", flush=True)

    out = {}
    for key, (f, rows, cases, ok) in sets.items():
        actual = d[d.ballot_paper_id.isin(f.loc[rows, "ballot_paper_id"])].set_index("ballot_paper_id").loc[f.loc[rows, "ballot_paper_id"]]
        o = {"ids": actual.index.tolist(), "actual": {k: actual[f"s_{k}"].to_numpy(float) for k in KEYS}, "region": actual.region.tolist(), "arms": {}, "stress": {}}
        for arm in ("C0", "C2", "A", "B", "C"):
            for s in SEEDS:
                o["arms"][arm, s] = assemble(f, rows, done, key, arm, s, 0, ok)
            if arm != "C0":
                for i, (name, _, changed) in enumerate(cases):
                    o["stress"][arm, name] = (assemble(f, rows, done, key, arm, SEED, i + 1, ok), changed)
        out[key] = o
    WORK.mkdir(exist_ok=True)
    pd.to_pickle(out, WORK / "scheduled.pkl")
    print("wrote", {k: len(v["ids"]) for k, v in out.items()}, f"{time.time() - t0:.0f}s")


def byelections(arm):
    t0 = time.time()
    raw, par = load()
    d = standing_inputs(raw)
    X, anch = matrix(d), d.anchor_kind.notna().to_numpy()
    test = (d.is_by & (d.date >= BY_FROM) & (d.date < BY_TO)).to_numpy()
    cut = np.where(d.date.isin(SCHEDULED), d.date, d.date.str[:7] + "-01")
    fit = "C2" if arm == "C" else arm
    jobs, meta = [], []
    lacks = np.zeros(len(d), bool)
    for c in sorted(set(cut[test])):
        rows = np.flatnonzero(test & (cut == c) & anch)
        before = anch & (d.date < c).to_numpy()
        for k in KEYS:
            st = d[f"stood_{k}"].to_numpy(bool)
            tr, te = np.flatnonzero(before & st), rows[st[rows]]
            if len(tr) < MIN_ROWS:
                lacks[te] = True
            elif len(te):
                jobs.append(delayed(fit_job)(par[k], SEED, fit, k, X[tr], jf.target(d, k)[tr], [X[te]]))
                meta.append((k, te))
    res = Parallel(n_jobs=JOBS, max_nbytes="1M")(jobs)
    rows = np.flatnonzero(test)
    off = {k: np.full(len(d), np.nan) for k in KEYS}
    for (k, te), r in zip(meta, res):
        off[k][te] = r[arm][0]
    a = {k: np.asarray(logit(d[f"a_{k}"].to_numpy(float)))[rows] for k in KEYS}
    f = shares(a, {k: off[k][rows] for k in KEYS}, (anch & ~lacks)[rows])
    pd.to_pickle({"ids": d.ballot_paper_id.iloc[rows].tolist(), "actual": {k: d[f"s_{k}"].to_numpy(float)[rows] for k in KEYS}, "shares": f}, WORK / f"byelections_{arm}.pkl")
    print(f"{len(jobs)} fits, {len(rows)} contests, {time.time() - t0:.0f}s")


if __name__ == "__main__":
    byelections(sys.argv[2]) if sys.argv[1] == "byelections" else scheduled()
