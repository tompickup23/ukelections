"""Round three of EXPLORE_PLAN.md: nearby recent results, polling-day and January forms.

    uv run python explore_near.py fit && uv run python explore_near.py score
"""
import hashlib
import json
import sys
import time
from datetime import date

import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from sklearn.ensemble import ExtraTreesRegressor
from threadpoolctl import threadpool_limits

import backtest_b_anchor as bba
from bridge_level_anchor import R0
from bridge_level_fit import KEYS, SCHEDULED, standing_inputs
from common import CACHE, HERE, LANES, LANE_KEY, OUT, REPO, logit
from explore_fit import BASE, DATA, GE24, WORK, linear_ready
from explore_score import raw_logits, share, stat
from january_fit import rule_frame
from local_level import km, places
from rolling_fit import make

SEALED = "2024-05-02"
KMS = (3.0, 15.0)
NEAR = [f"near{int(h)}_{k}" for h in KMS for k in [*KEYS, "weight"]]
POLLS = [*[CACHE / f"pr192/westminster-{x}.json" for x in ("2017-06-08-to-2017-12-31", "2018-01-01-to-2019-05-02", "2019-05-03-to-2019-12-12")], REPO / "data/polling/wikipedia/westminster-2019-12-13-to-2024-07-04.json",
         HERE / "bridge_level_polls_2024-07-05_to_2025-04-14.json", REPO / "data/polling/wikipedia/westminster-2025-04-15-to-2026-04-25.json"]


def january_anchor(when):
    bba.POLL_FILES = POLLS
    a = bba.anchor(bba.load_polls()[1], when, R0)
    return a[1] if a else None


def add_near(df, asof=None):
    """Nearby evidence dated strictly before each row's date (or before `asof` for the rows given there)."""
    ward, council = places()
    own = np.array([ward.get(g) or (np.nan, np.nan) for g in df.gss.fillna("")], float)
    wide = np.where(np.isnan(own), np.array([council.get(c) or (np.nan, np.nan) for c in df.council], float), own)
    day = pd.to_datetime(df.date).to_numpy().astype("datetime64[D]").astype(int)
    see = day if asof is None else asof
    S = df[[f"s_{k}" for k in KEYS]].to_numpy(float)
    A = df[[f"a_{k}" for k in KEYS]].to_numpy(float)
    on = df[[f"stood_{k}" for k in KEYS]].to_numpy(bool) & ~np.isnan(S) & ~np.isnan(A)
    V = np.where(on, np.asarray(logit(np.where(on, S, 0.5))) - np.asarray(logit(np.where(on, A, 0.5))), 0.0)
    out = np.full((len(df), len(NEAR)), np.nan)
    for t in np.unique(see):
        rows = np.flatnonzero(see == t)
        past = np.flatnonzero((day < t) & (day > t - 1461) & on.any(1))
        if not len(past):
            continue
        rec = 0.5 ** ((t - day[past]) / 365.0)
        for h, P, c0 in ((KMS[0], own, 0), (KMS[1], wide, len(KEYS) + 1)):
            W = np.nan_to_num(np.exp(-(km(P[rows], P[past]) / h) ** 2 / 2)) * rec
            n = W @ on[past].astype(float)
            out[np.ix_(rows, range(c0, c0 + len(KEYS)))] = np.where(n > 0.05, (W @ V[past]) / np.where(n > 0, n, 1), np.nan)
            out[rows, c0 + len(KEYS)] = np.log1p(W.sum(1))
    return pd.concat([df.reset_index(drop=True), pd.DataFrame(out, columns=NEAR)], axis=1)


def job(params, A, y, age, B, sets):
    out = {}
    w = 0.5 ** (age / 365)
    with threadpool_limits(1):
        for tag, idx, feats in sets:
            a, b = A[:, idx], B[:, idx]
            h = a.copy()
            h[:, np.isnan(h).all(0)] = 0.0
            out["c2g" + tag] = make(params, feats).fit(h, y).predict(b)
            out["w365g" + tag] = make(params, feats).fit(h, y, sample_weight=w).predict(b)
            p, q = linear_ready(a, b, feats.index("region_code"))
            out["etw" + tag] = ExtraTreesRegressor(200, min_samples_leaf=5, max_features=0.4, random_state=1).fit(p, y, w).predict(q)
    return out


def fit():
    t0 = time.time()
    ds = pd.read_pickle(DATA).reset_index(drop=True)
    ds["is_by"] = ds.is_by.astype(bool)
    params = {LANE_KEY[p]: pd.read_pickle(CACHE / "fit_meta.pkl")["lanes"][p]["best_params"] for p in LANES}
    full = add_near(standing_inputs(ds.copy()))
    frames, jobs, meta = {}, [], []
    for c in SCHEDULED:
        assert c != SEALED
        rows = np.flatnonzero(((full.date == c) & ~full.is_by).to_numpy())
        frames["day", c] = (full, rows, c)
        run = c[:4] + "-01-31"
        an = january_anchor(date.fromisoformat(run))
        jan, t = rule_frame(ds, ds.iloc[rows].copy(), run, an)
        see = pd.to_datetime(jan.date).to_numpy().astype("datetime64[D]").astype(int)
        see[t] = (date.fromisoformat(run) - date(1970, 1, 1)).days
        jan["anchor_kind"] = jan.anchor_kind.where(~jan.index.isin(t), "january")
        frames["jan", c] = (add_near(jan, see), t, run)
        print(c, {k: round(v, 3) for k, v in an.items()}, flush=True)
    for (form, c), (f, t, run) in frames.items():
        late = c >= "2024-08-01"
        base = BASE + (GE24 if late else [])
        feats = base + NEAR
        X = f[feats].astype(float).to_numpy()
        sets = [("", list(range(len(base))), base), ("N", list(range(len(feats))), feats)]
        past = f.anchor_kind.notna().to_numpy() & (f.date < run).to_numpy()
        past[t] = False
        age = (pd.Timestamp(run) - pd.to_datetime(f.date)).dt.days.to_numpy(float)
        for k in KEYS:
            s = f[f"stood_{k}"].to_numpy(bool)
            tr, te = np.flatnonzero(past & s & f[f"a_{k}"].notna().to_numpy()), t[s[t] & f[f"a_{k}"].notna().to_numpy()[t]]
            if len(tr) >= 50 and len(te):
                y = np.asarray(logit(f[f"s_{k}"].to_numpy(float)[tr])) - np.asarray(logit(f[f"a_{k}"].to_numpy(float)[tr]))
                jobs.append((len(tr), delayed(job)(params[k], X[tr], y, age[tr], X[te], sets), (form, c, k, te)))
    jobs.sort(key=lambda j: -j[0])
    res = Parallel(n_jobs=7)(j[1] for j in jobs)
    out = {}
    for (form, c), (f, t, _) in frames.items():
        g = f.iloc[t].reset_index(drop=True)
        off = {n: np.full((len(t), len(KEYS)), np.nan) for n in ("c2g", "w365g", "etw", "c2gN", "w365gN", "etwN")}
        for (_, _, (fo, cc, k, te)), r in zip(jobs, res):
            if (fo, cc) == (form, c):
                for n in off:
                    off[n][np.searchsorted(t, te), KEYS.index(k)] = r[n]
        truth = full.iloc[np.flatnonzero(((full.date == c) & ~full.is_by).to_numpy())].reset_index(drop=True)
        assert (truth.ballot_paper_id == g.ballot_paper_id).all()
        out[form, c] = {"g": g, "off": off, "t": truth[[f"s_{k}" for k in KEYS]].fillna(0).to_numpy(float)}
    pd.to_pickle(out, WORK / "near.pkl")
    print("done", round(time.time() - t0), "s")


def shares_of(o):
    off = {**o["off"], "c2": o["off"]["c2g"], "pts": o["off"]["c2g"], "w365": o["off"]["w365g"], "w730": o["off"]["w365g"], "c2_g": o["off"]["c2g"], "ridge": o["off"]["c2g"],
           "ridge_g": o["off"]["c2g"], "et": o["off"]["etw"], "et_g": o["off"]["etw"], "w365_g": o["off"]["w365g"]}
    Z = raw_logits(o["g"], off)
    Z["mix"] = np.mean([Z["w365g"], Z["etw"], Z["swing"]], 0)
    Z["mixN"] = np.mean([Z["w365gN"], Z["etwN"], Z["swing"]], 0)
    Z["treesN"] = np.mean([Z["w365gN"], Z["etwN"]], 0)
    return {n: share(Z[n]) for n in ("c2g", "w365g", "etw", "mix", "c2gN", "w365gN", "etwN", "mixN", "treesN")}


def score():
    P = pd.read_pickle(WORK / "near.pkl")
    side = lambda c: int(hashlib.sha256(c.encode()).hexdigest()[0], 16) < 8
    names, res = None, {}
    for form in ("day", "jan"):
        F, T, G = [], [], []
        for c in SCHEDULED:
            o = P[form, c]
            f = shares_of(o)
            names = list(f)
            F.append(f), T.append(o["t"]), G.append(o["g"][["council", "date", "region", "gss", "near3_weight", "near15_weight", "has_prev"]])
        f, t, g = {n: np.vstack([x[n] for x in F]) for n in names}, np.vstack(T), pd.concat(G, ignore_index=True)
        g["date"] = [c for c, x in zip(SCHEDULED, T) for _ in range(len(x))]
        ex, y26 = g.council.map(side).to_numpy(), (g.date == SCHEDULED[-1]).to_numpy()
        sets = {c: (g.date == c).to_numpy() for c in SCHEDULED} | {"six": np.ones(len(g), bool), "explore": ex, "confirm": ~ex, "five": ~y26}
        dense = (g.near3_weight > np.log1p(1.0)).to_numpy()
        sets |= {"2026 dense": y26 & dense, "2026 thin": y26 & ~dense, "2026 no London": y26 & (g.region != "London").to_numpy()}
        r = {s: {"rows": int(m.sum()), "reform_led": int((t[m].argmax(1) == 0).sum()), **{n: stat(f[n][m], t[m]) for n in names}} for s, m in sets.items()}
        res[form] = r
        print("==", form, "called / share error over lanes / [Reform first]")
        for s, x in r.items():
            print(s.ljust(15), str(x["rows"]).rjust(6), str(x["reform_led"]).rjust(4), *[f"{x[n]['called']}/{x[n]['error']:.2f}/{x[n]['reform_first']}".rjust(15) for n in names])
        print(" " * 27, *[n.rjust(15) for n in names])
    p = OUT / "repaired" / "explore_results.json"
    j = json.loads(p.read_text())
    j["round_three"] = res
    p.write_text(json.dumps(j, indent=1) + "\n")


if __name__ == "__main__":
    {"fit": fit, "score": score}[sys.argv[1]]()
