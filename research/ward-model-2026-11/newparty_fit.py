"""Forecasts for NEWPARTY_SPEC.md. Prints no score.

    uv run python newparty_fit.py [--jobs 6]

Output: cache/newparty/rolling.pkl, cache/newparty/january.pkl, results/newparty_fit.json
"""
from __future__ import annotations

import argparse
import json
import time
from datetime import date

import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from sklearn.ensemble import HistGradientBoostingRegressor
from threadpoolctl import threadpool_limits

import filled_history_fit as ff
import january_fit as jf
import prepare
import v2027_forecast as v
import v2027_trial as trial
from bridge_level_fit import KEYS, MIN_ROWS, standing_inputs
from common import CACHE, LANE_KEY, MAY26, OUT, sha256
from fit_predict import SEED
from spread_fit import GE24

COLS = {"c2": jf.COLS, "s1": [*jf.COLS, *GE24]}
MAYS = ("2025-05-01", MAY26)
JAN_SEEDS = [SEED, SEED + 1, SEED + 2, SEED + 3]
DIR = CACHE / "newparty"


def full_history():
    """filled/history.pkl plus the results held only as lane shares in the baselines file."""
    h = pd.read_pickle(ff.HIST)
    have, rows = set(zip(h.gss, h.date)), []
    for b in v.load_baselines().values():
        x = b.get("baseline") if b.get("method") == "same_ward" else None
        if not x or not b.get("gss_code") or (b["gss_code"], x["date"]) in have:
            continue
        s = dict.fromkeys(KEYS, 0.0)
        for label, share in x["shares"].items():
            s[LANE_KEY[trial.lane_of_label(label)]] += float(share or 0)
        if abs(sum(s.values()) - 1) < 0.001:
            rows.append({"gss": b["gss_code"], "date": x["date"], "src": "baselines", **{f"s_{k}": s[k] for k in KEYS}, **{f"stood_{k}": s[k] > 0 for k in KEYS}})
            have.add((b["gss_code"], x["date"]))
    return pd.concat([h, pd.DataFrame(rows)], ignore_index=True)


def trial_dataset():
    v.RUN_DATE, v.CONTEST_COMMIT, v.POLLS_TS = trial.RUN_DATE, trial.CONTESTS, trial.POLLS
    wards = [w for w in v.read_json(v.WARDS)["wards"] if w["block"] == "verified"][:3]
    universe = set(pd.read_csv(v.UNIVERSE, usecols=["gss"]).gss)
    bridge = pd.read_pickle(v.BRIDGE)
    df = trial.original_build(wards, v.routes(wards, universe, bridge), bridge, v.lf.load_polls(trial.POLLS), v.load_contests_at(trial.CONTESTS))[0]
    return df[~df._target].reset_index(drop=True)


def fit_lane(params, seed, cols, Xt, yt, tests):
    """january_fit.fit_lane with the region column marked for either set of inputs."""
    Xt = Xt.copy()
    Xt[:, np.isnan(Xt).all(axis=0)] = 0.0
    with threadpool_limits(1):
        m = HistGradientBoostingRegressor(categorical_features=[c == "region_code" for c in cols], random_state=seed, **params).fit(Xt, yt)
        return [m.predict(x) if len(x) else np.array([]) for x in tests]


def is_new(rows):
    return ((rows.has_prev == 1) & rows.prev_rel_ref.isna() & rows.stood_ref.astype(bool)).to_numpy()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--jobs", type=int, default=6)
    args = ap.parse_args()
    t0 = time.time()
    DIR.mkdir(exist_ok=True)
    params = {LANE_KEY[p]: x["best_params"] for p, x in pd.read_pickle(jf.FIT_META)["lanes"].items()}
    hist = full_history()
    df = trial_dataset()
    dates = df.date.to_numpy(dtype=str)

    # ---- rolling forecast rows, filled one by one from contests dated before each
    pick = ((df.is_by & (df.date >= "2024-08-01")) | (~df.is_by & df.date.isin(MAYS))) & df.anchor_kind.notna()
    rows = df[pick].copy()
    cut = np.where(rows.is_by, rows.date.str[:7] + "-01", rows.date)
    rows["cut"], rows["filled"] = cut, False
    for d in sorted(rows.date[rows.has_prev != 1].unique()):
        at = rows.index[(rows.date == d) & (rows.has_prev != 1)]
        got, used = ff.filled(rows.loc[at], df[df.date < d], hist, d, False)
        rows.loc[at, got.columns] = got
        rows.loc[at, "filled"] = [bool(u) for u in used]
    rows = rows.sort_values(["cut", "ballot_paper_id"]).reset_index(drop=True)
    X = {a: df[c].astype(float).to_numpy() for a, c in COLS.items()}
    R = {a: rows[c].astype(float).to_numpy() for a, c in COLS.items()}
    anch = df.anchor_kind.notna().to_numpy()
    stood = {k: df[f"stood_{k}"].to_numpy(dtype=bool) for k in KEYS}
    jobs, tags = [], []
    for c in sorted(set(rows.cut)):
        for k in KEYS:
            tr = np.flatnonzero(anch & (dates < c) & stood[k])
            te = np.flatnonzero((rows.cut == c).to_numpy() & rows[f"stood_{k}"].to_numpy(dtype=bool))
            if len(tr) < MIN_ROWS or not len(te):
                continue
            for a in COLS:
                jobs.append(delayed(fit_lane)(params[k], SEED, COLS[a], X[a][tr], jf.target(df, k)[tr], [R[a][te]]))
                tags.append(("roll", a, k, te))

    # ---- January 2026 model on May 2026, as filled_history_fit.py builds it
    ds = pd.read_pickle(jf.BASE).reset_index(drop=True)
    ds["is_by"] = ds["is_by"].astype(bool)
    wards = ds[(ds.date == MAY26) & ~ds.is_by].copy()
    anchor = prepare.poll_anchor(jf.january_polls(), date.fromisoformat(jf.RUN_DATE), carry_forward=True)
    jan, jt = jf.rule_frame(ds, wards, jf.RUN_DATE, anchor)
    nj = int(jt[0])
    native = jan.loc[jt]
    native = native[native.region != "London"].reset_index(drop=True)
    blank = ff.blanked(native, True)
    aged, aged_from = ff.filled(blank, jan.iloc[:nj], hist, ff.AGED_BEFORE, True)
    full, _ = ff.filled(blank, jan.iloc[:nj], hist, jf.RUN_DATE, True)
    run = native.copy()
    gap = run.has_prev != 1
    run.loc[gap] = full.loc[gap]
    keep = np.array(aged_from) != ""
    arms = {"T1": aged[keep].reset_index(drop=True), "T2": run}
    for a, c in COLS.items():
        Xj, anj = jan[c].astype(float).to_numpy(), jan.anchor_kind.notna().to_numpy()
        for k in KEYS:
            tr = np.flatnonzero(anj & jan[f"stood_{k}"].to_numpy(dtype=bool))
            tr = tr[tr < nj]
            for s in JAN_SEEDS:
                jobs.append(delayed(fit_lane)(params[k], s, c, Xj[tr], jf.target(jan, k)[tr], [x.loc[x[f"stood_{k}"].astype(bool), c].astype(float).to_numpy() for x in arms.values()]))
                tags.append(("jan", a, k, s))
    done = Parallel(n_jobs=args.jobs)(jobs)

    off = {a: {k: np.full(len(rows), np.nan) for k in KEYS} for a in COLS}
    jo = {}
    for tag, out in zip(tags, done):
        if tag[0] == "roll":
            off[tag[1]][tag[2]][tag[3]] = out[0]
        else:
            jo[tag[1:]] = out
    stored = pd.read_pickle(jf.STORED).drop_duplicates("ballot_paper_id").set_index("ballot_paper_id")
    ref = (~rows.filled & (rows.date < MAY26) & rows.ballot_paper_id.isin(stored.index)).to_numpy()
    worst = max(jf.same(off["c2"][k][ref], stored.loc[rows.ballot_paper_id[ref], f"off_c2_{k}"]) for k in KEYS)
    if worst > 1e-9:
        jf.stop(f"C2 is not reproduced on {int(ref.sum())} stored forecasts: {worst}")

    keepcols = ["ballot_paper_id", "date", "cut", "council", "gss", "is_by", "filled", *[f"s_{k}" for k in KEYS], *[f"stood_{k}" for k in KEYS]]
    roll = rows[keepcols].copy()
    roll["new"] = is_new(rows)
    for a in COLS:
        sh = jf.shares(rows, np.arange(len(rows)), off[a])
        for k in KEYS:
            roll[f"{a}_{k}"] = sh[k]
    roll.to_pickle(DIR / "rolling.pkl")
    actual = wards.set_index("ballot_paper_id")
    parts = []
    for i, (name, x) in enumerate(arms.items()):
        out = x[["ballot_paper_id", "council", "region", *[f"stood_{k}" for k in KEYS]]].copy()
        out["test"], out["new"] = name, is_new(x)
        for k in KEYS:
            out[f"s_{k}"] = actual.loc[x.ballot_paper_id, f"s_{k}"].to_numpy()
        for a in COLS:
            for s in JAN_SEEDS:
                o = {}
                for k in KEYS:
                    z = np.full(len(x), np.nan)
                    z[x[f"stood_{k}"].astype(bool).to_numpy()] = jo[(a, k, s)][i]
                    o[k] = z
                sh = jf.shares(x, np.arange(len(x)), o)
                for k in KEYS:
                    out[f"{a}_{s}_{k}"] = sh[k]
        parts.append(out)
    pd.concat(parts, ignore_index=True).to_pickle(DIR / "january.pkl")
    facts = {"spec": "NEWPARTY_SPEC.md", "stored_forecasts_reproduced": int(ref.sum()), "largest_difference": worst, "lane_fits": len(jobs), "seconds": round(time.time() - t0),
             "new_contests": roll[roll.new].groupby(np.where(roll[roll.new].is_by, "by-elections", roll[roll.new].date)).size().to_dict(),
             "T1_new": int(parts[0].new.sum()), "T2": len(parts[1]), "T2_new": int(parts[1].new.sum()),
             "sha256": {n: sha256(DIR / n) for n in ("rolling.pkl", "january.pkl")}}
    (OUT / "newparty_fit.json").write_text(json.dumps(facts, indent=1) + "\n")
    print(json.dumps(facts, indent=1))


if __name__ == "__main__":
    main()
