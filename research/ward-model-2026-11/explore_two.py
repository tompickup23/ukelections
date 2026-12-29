"""Round two of EXPLORE_PLAN.md. `fit` writes cache fits2.pkl, `score` adds to results.

    uv run python explore_two.py fit && uv run python explore_two.py score
"""
import json
import sys
import time

import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from sklearn.ensemble import ExtraTreesRegressor
from threadpoolctl import threadpool_limits

from bridge_level_fit import KEYS, SCHEDULED
from common import CACHE, LANES, LANE_KEY, OUT, logit
from explore_fit import BASE, GE24, WORK, linear_ready
from explore_score import raw_logits, share, stat
from rolling_fit import make

NAT = [f"{p}nat_stand_{k}" for p in ("", "prev_") for k in KEYS]
SEEDS = (1, 2, 3)
SHOCK = [(k, s) for k in KEYS[:5] for s in (-0.006, 0.006)]


def job(params, X, cols, y, age, tr, te, late, may, shock):
    out = {}
    w = 0.5 ** (age[tr] / 365)
    full = BASE + (GE24 if late else [])
    with threadpool_limits(1):
        for tag, feats in (("", full), ("n", [f for f in full if f not in NAT])):
            j = [cols.index(f) for f in feats]
            Xt, Xp = X[np.ix_(tr, j)], X[np.ix_(te, j)]
            P = [Xp]
            if shock:
                for k, s in SHOCK if not tag else ():
                    q = Xp.copy()
                    q[:, feats.index(f"nat_stand_{k}")] = np.clip(q[:, feats.index(f"nat_stand_{k}")] + s, 0, 1)
                    P.append(q)
            A, B = linear_ready(Xt, np.vstack(P), feats.index("region_code"))
            cut = lambda v: np.split(v, len(P))
            H = Xt.copy()
            H[:, np.isnan(H).all(0)] = 0.0
            for s in SEEDS if may else SEEDS[:1]:
                et = lambda ww: cut(ExtraTreesRegressor(200, min_samples_leaf=5, max_features=0.4, random_state=s).fit(A, y[tr], ww).predict(B))
                out[f"et{tag}", s] = et(None)
                if not tag:
                    out["etw", s] = et(w)
            for name, ww in (("w365" + tag, w), *((("c2g", None),) if not tag else ())):
                out[name, 1] = cut(make(params, feats).fit(H, y[tr], sample_weight=ww).predict(np.vstack(P)))
    return out


def fit():
    t0 = time.time()
    d = pd.read_pickle(WORK / "fits.pkl")["d"]
    params = {LANE_KEY[p]: pd.read_pickle(CACHE / "fit_meta.pkl")["lanes"][p]["best_params"] for p in LANES}
    anch = d.anchor_kind.notna().to_numpy()
    cols = BASE + GE24
    X, dt = d[cols].astype(float).to_numpy(), pd.to_datetime(d.date)
    jobs, meta = [], []
    for c in sorted(set(d.cut) - {""}):
        before, age = anch & (d.date < c).to_numpy(), (pd.Timestamp(c) - dt).dt.days.to_numpy().astype(float)
        for k in KEYS:
            s = d[f"stood_{k}"].astype(bool).to_numpy()
            tr, te = np.flatnonzero(before & s), np.flatnonzero((d.cut == c).to_numpy() & anch & s)
            if len(tr) >= 50 and len(te):
                y = np.asarray(logit(d[f"s_{k}"])) - np.asarray(logit(d[f"a_{k}"]))
                jobs.append((len(tr), delayed(job)(params[k], X, cols, y, age, tr, te, c >= "2024-08-01", c in SCHEDULED, c in SCHEDULED[-2:]), (k, te)))
    jobs.sort(key=lambda j: -j[0])
    res = Parallel(n_jobs=7)(j[1] for j in jobs)
    pd.to_pickle([(j[2], r) for j, r in zip(jobs, res)], WORK / "fits2.pkl")
    print("done", round(time.time() - t0), "s")


def score():
    o = pd.read_pickle(WORK / "fits.pkl")
    d, off, two = o["d"], dict(o["off"]), pd.read_pickle(WORK / "fits2.pkl")
    a = np.asarray(logit(d[[f"a_{k}" for k in KEYS]].to_numpy(float)))
    Z = raw_logits(d, off)

    def grid(name, seed=1, case=0):
        g = np.full(a.shape, np.nan)
        for (k, te), r in two:
            v = r.get((name, seed), r[name, 1])
            g[te, KEYS.index(k)] = v[case if len(v) > 1 else 0]
        return a + g
    mean = lambda *z: np.mean(z, 0)
    recipe = {"c2g": lambda s, c: grid("c2g", s, c), "et_g": lambda s, c: grid("et", s, c), "et_w": lambda s, c: grid("etw", s, c), "et_n": lambda s, c: grid("etn", s, 0),
              "mix3": lambda s, c: mean(grid("et", s, c), grid("w365", 1, c), Z["swing"]),
              "mix3n": lambda s, c: mean(grid("etn", s, 0), grid("w365n", 1, 0), Z["swing"])}
    F = {"c2": share(Z["c2"]), "mix5": share(Z["mix5"]), **{n: share(f(1, 0)) for n, f in recipe.items()}}
    t = d[[f"s_{k}" for k in KEYS]].fillna(0).to_numpy(float)
    by, on = d.is_by.to_numpy(), (d.cut != "").to_numpy()
    sets = {x: on & ~by & (d.date == x).to_numpy() for x in SCHEDULED}
    lanc = d.council.isin("lancashire blackburn-with-darwen blackpool burnley chorley hyndburn pendle preston west-lancashire".split()).to_numpy()
    lon = (d.region == "London").to_numpy()
    sets |= {"six": on & ~by, "five": on & ~by & (d.date < "2026-01-01").to_numpy(), "May26_no_London": sets["2026-05-07"] & ~lon, "Lancs25": sets["2025-05-01"] & lanc, "Lancs26": sets["2026-05-07"] & lanc,
             "by_all": on & by, "by_May25_on": on & by & (d.date >= "2025-05-01").to_numpy(), "by_after_May26": on & by & (d.date > "2026-05-07").to_numpy()}
    res = {s: {"rows": int(m.sum()), "reform_led": int((t[m].argmax(1) == 0).sum()), **{n: stat(f[m], t[m]) for n, f in F.items()}} for s, m in sets.items()}
    hit = {n: ((f.sum(1) > 0) & (f.argmax(1) == t.argmax(1))).astype(float) for n, f in F.items()}
    rng, ci = np.random.default_rng(20261228), {}
    for s in ("six", "five", "2025-05-01", "2026-05-07", "by_all"):
        m = sets[s]
        g, u = pd.factorize(d.council[m] + d.date[m])
        pick = rng.multinomial(len(u), np.full(len(u), 1 / len(u)), 4000)
        ci[s] = {n: [int((hit[n] - hit["c2"])[m].sum()), *map(int, np.percentile(pick @ np.bincount(g, (hit[n] - hit["c2"])[m], len(u)), [2.5, 97.5]))] for n in F if n != "c2"}
    seeds = {n: {x: [stat(share(recipe[n](s, 0))[sets[x]], t[sets[x]])["called"] for s in SEEDS] for x in ("five", "2025-05-01", "2026-05-07")} for n in ("et_g", "et_w", "et_n", "mix3", "mix3n")}
    steady = {n: {x: max((int((share(f(1, c + 1))[sets[x]].argmax(1) != F[n][sets[x]].argmax(1)).sum()), *SHOCK[c]) for c in range(len(SHOCK))) for x in SCHEDULED[-2:]} for n, f in recipe.items()}
    p = OUT / "repaired" / "explore_results.json"
    j = json.loads(p.read_text())
    j["round_two"] = {"sets": res, "gain_over_c2_95": ci, "called_by_seed": seeds, "wards_moved_by_rate_shock": steady}
    p.write_text(json.dumps(j, indent=1) + "\n")
    for s, r in res.items():
        print(s.ljust(16), r["rows"], r["reform_led"], {n: (r[n]["called"], r[n]["error"], r[n]["reform_first"]) for n in F})
    for x in (ci, seeds, steady):
        print(json.dumps(x))


if __name__ == "__main__":
    {"fit": fit, "score": score}[sys.argv[1]]()
