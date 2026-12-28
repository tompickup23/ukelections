"""Round four of EXPLORE_PLAN.md: UKIP's 2013 to 2016 ward vote as an input.

    uv run python explore_ukip.py
"""
import json
import sqlite3
import time
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from sklearn.ensemble import ExtraTreesRegressor
from threadpoolctl import threadpool_limits

from bridge_level_fit import KEYS, standing_inputs
from common import CACHE, LANES, LANE_KEY, OUT, expit, logit
from explore_fit import BASE, DATA, GE24, linear_ready
from explore_near import january_anchor
from explore_score import share, stat
from january_fit import rule_frame
from local_level import km, places
from rolling_fit import make

LIB = Path.home() / "ukelections-research-cache/election-library-2026-12/elections.sqlite"
COLS = [f"ukip{h}{x}" for h in (3, 15) for x in ("", "_weight")]


def ukip_wards():
    with sqlite3.connect(f"file:{LIB}?mode=ro", uri=True) as con:
        q = pd.read_sql("select date, ward_code, party, max(votes) v from leap_annual where substr(date,1,4) between '2013' and '2016' and votes > 0 and ward_code <> '' group by 1, 2, 3", con)
    tot = q.groupby(["date", "ward_code"]).v.sum()
    u = q[q.party == "UKIP"].set_index(["date", "ward_code"]).v
    s = (u / tot.loc[u.index]).reset_index(name="s")
    s["z"] = np.asarray(logit(s.s))
    s["z"] -= s.groupby(s.date.str[:4]).z.transform("mean")
    ward, _ = places()
    s["xy"] = s.ward_code.map(ward)
    print("UKIP ward contests", len(s), "placed on the map", int(s.xy.notna().sum()), s.groupby(s.date.str[:4]).size().to_dict())
    return s[s.xy.notna()]


def add(df, u):
    ward, council = places()
    own = [ward.get(g) for g in df.gss.fillna("")]
    P = {3: np.array([p or (np.nan, np.nan) for p in own], float), 15: np.array([p or council.get(c) or (np.nan, np.nan) for p, c in zip(own, df.council)], float)}
    Q, z = np.array(u.xy.tolist(), float), u.z.to_numpy()
    out = np.zeros((len(df), 4))
    for i, h in enumerate((3, 15)):
        for a in range(0, len(df), 2000):
            W = np.nan_to_num(np.exp(-(km(P[h][a:a + 2000], Q) / h) ** 2 / 2))
            n = W.sum(1)
            out[a:a + 2000, 2 * i] = np.where(n > 0.05, W @ z / np.where(n > 0, n, 1), np.nan)
            out[a:a + 2000, 2 * i + 1] = np.log1p(n)
    return pd.concat([df.reset_index(drop=True), pd.DataFrame(out, columns=COLS)], axis=1)


def job(params, A, y, w, B, feats):
    out = {}
    with threadpool_limits(1):
        for tag, n in (("", len(feats) - len(COLS)), ("U", len(feats))):
            a, b = A[:, :n], B[:, :n]
            h = a.copy()
            h[:, np.isnan(h).all(0)] = 0.0
            out["w365g" + tag] = make(params, feats[:n]).fit(h, y, sample_weight=w).predict(b)
            p, q = linear_ready(a, b, feats.index("region_code"))
            out["etw" + tag] = ExtraTreesRegressor(200, min_samples_leaf=5, max_features=0.4, random_state=1).fit(p, y, w).predict(q)
    return out


def main():
    t0 = time.time()
    u = ukip_wards()
    ds = pd.read_pickle(DATA).reset_index(drop=True)
    ds["is_by"] = ds.is_by.astype(bool)
    params = {LANE_KEY[p]: pd.read_pickle(CACHE / "fit_meta.pkl")["lanes"][p]["best_params"] for p in LANES}
    full = add(standing_inputs(ds.copy()), u)
    feats = BASE + GE24 + COLS
    frames, jobs, meta = {}, [], []
    for c in ("2025-05-01", "2026-05-07"):
        rows = np.flatnonzero(((full.date == c) & ~full.is_by).to_numpy())
        run = c[:4] + "-01-31"
        jan, t = rule_frame(ds, ds.iloc[rows].copy(), run, january_anchor(date.fromisoformat(run)))
        frames["day", c], frames["jan", c] = (full, rows, c), (add(jan, u), t, run)
        truth = full.iloc[rows][[f"s_{k}" for k in KEYS]].fillna(0).to_numpy(float)
        for form in ("day", "jan"):
            f, tt, r = frames[form, c]
            X = f[feats].astype(float).to_numpy()
            past = f.anchor_kind.notna().to_numpy() & (f.date < r).to_numpy()
            past[tt] = False
            age = (pd.Timestamp(r) - pd.to_datetime(f.date)).dt.days.to_numpy(float)
            for k in KEYS:
                s, a = f[f"stood_{k}"].to_numpy(bool), f[f"a_{k}"].to_numpy(float)
                tr, te = np.flatnonzero(past & s & ~np.isnan(a)), np.flatnonzero(s[tt])
                y = np.asarray(logit(f[f"s_{k}"].to_numpy(float)[tr])) - np.asarray(logit(a[tr]))
                jobs.append(delayed(job)(params[k], X[tr], y, 0.5 ** (age[tr] / 365), X[tt[te]], feats))
                meta.append((form, c, k, te, np.asarray(logit(a[tt[te]]))))
        frames["truth", c] = truth
    res = Parallel(n_jobs=7)(jobs)
    out = {}
    for form in ("day", "jan"):
        for c in ("2025-05-01", "2026-05-07"):
            t = frames["truth", c]
            Z = {n: np.full(t.shape, np.nan) for n in ("w365g", "etw", "w365gU", "etwU")}
            for (fo, cc, k, te, a), r in zip(meta, res):
                if (fo, cc) == (form, c):
                    for n in Z:
                        Z[n][te, KEYS.index(k)] = a + r[n]
            Z["trees"], Z["treesU"] = (Z["w365g"] + Z["etw"]) / 2, (Z["w365gU"] + Z["etwU"]) / 2
            out[f"{form} {c}"] = {"rows": len(t), "reform_led": int((t.argmax(1) == 0).sum()), **{n: stat(share(z), t) for n, z in Z.items()}}
            print(form, c, len(t), {n: (v["called"], v["error"], v["reform_first"]) for n, v in out[f"{form} {c}"].items() if isinstance(v, dict)})
    p = OUT / "repaired" / "explore_results.json"
    j = json.loads(p.read_text())
    j["round_four"] = out
    p.write_text(json.dumps(j, indent=1) + "\n")
    print(round(time.time() - t0), "s")


if __name__ == "__main__":
    main()
