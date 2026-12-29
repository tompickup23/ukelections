"""C2 with and without a forecast ward's own past result (FILLED_SPEC.md). Prints no score.

    uv run python filled_history_fit.py [--jobs 4]

Output: results/filled_forecasts.csv, results/filled_fit.json
"""
from __future__ import annotations

import argparse
import json
import time
from datetime import date

import numpy as np
import pandas as pd
from joblib import Parallel, delayed

import january_fit as jf
import prepare
from bridge_level_fit import KEYS, MIN_ROWS, standing_inputs
from common import CACHE, LANE_KEY, MAY26, OUT, sha256
from fit_predict import SEED

AGED_BEFORE = "2022-11-08"
MAY23 = "2023-05-04"
EXT = CACHE / "history/bridge_level_dataset.pkl"
HIST = CACHE / "filled/history.pkl"
SEEDS = [SEED, *jf.OTHER_SEEDS]
stop = jf.stop


def blanked(rows, rule):
    out = rows.copy()
    out[[c for c in jf.LAGS if c != "has_prev"] + jf.PREV_NAT] = np.nan
    out["has_prev"] = 0
    if rule:
        out["stood_oth"] = False
    return counted(out)


def counted(rows):
    rows["n_standing"] = rows[[f"stood_{k}" for k in KEYS]].astype(bool).sum(axis=1)
    return rows


def filled(rows, past, hist, before, rule):
    """rows (already blanked) given the latest contest in hist dated before `before`; the date used, or blank."""
    last = hist[hist.date < before].sort_values("date").groupby("gss").tail(1).set_index("gss")
    ref = past[past.gss.notna() & (past.gss != "") & past.s_ref.notna()]
    yr = ref.date.str[:4]
    mean = {y: {k: float(g.loc[g[f"stood_{k}"].astype(bool), f"s_{k}"].mean()) for k in KEYS} for y, g in ref.groupby(yr)}
    nat = past.groupby("date")[[f"nat_stand_{k}" for k in KEYS]].first()
    out, used = rows.copy(), []
    for i in out.index:
        g = out.at[i, "gss"]
        if g not in last.index:
            used.append("")
            continue
        p = last.loc[g]
        ym = mean.get(p.date[:4], dict.fromkeys(KEYS, np.nan))
        for k in KEYS:
            out.at[i, f"prev_rel_{k}"] = p[f"s_{k}"] - ym[k] if p[f"stood_{k}"] else np.nan
            out.at[i, f"prev_nat_stand_{k}"] = float(nat.at[p.date, f"nat_stand_{k}"]) if p.date in nat.index else np.nan
        out.at[i, "prev_gap_years"] = (out.at[i, "d"] - pd.Timestamp(p.date)).days / 365.25
        out.at[i, "has_prev"] = 1
        if rule:
            out.at[i, "stood_oth"] = bool(p["stood_oth"])
        used.append(p.date)
    return counted(out), used


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--jobs", type=int, default=4)
    args = ap.parse_args()
    t0 = time.time()
    for p in (jf.BASE, jf.FIT_META):
        if sha256(p) != jf.HASHES[p]:
            stop(f"{p.name} changed")
    build = json.loads((OUT / "filled_build.json").read_text())
    if sha256(HIST) != build["history_sha256"]:
        stop("the filled history is not the one checked")
    # This folder's own caches, hash checked.
    ds = pd.read_pickle(jf.BASE).reset_index(drop=True)
    ds["is_by"] = ds["is_by"].astype(bool)
    params = {LANE_KEY[p]: v["best_params"] for p, v in pd.read_pickle(jf.FIT_META)["lanes"].items()}
    hist = pd.read_pickle(HIST)

    # ---- A: the January frame
    wards = ds[(ds.date == MAY26) & ~ds.is_by].copy()
    anchor = prepare.poll_anchor(jf.january_polls(), date.fromisoformat(jf.RUN_DATE), carry_forward=True)
    jan, jt = jf.rule_frame(ds, wards, jf.RUN_DATE, anchor)
    nj = int(jt[0])
    native = jan.loc[jt]
    native = native[native.region != "London"].reset_index(drop=True)
    a_blank = blanked(native, True)
    a_full, a_full_d = filled(a_blank, jan.iloc[:nj], hist, jf.RUN_DATE, True)
    a_aged, a_aged_d = filled(a_blank, jan.iloc[:nj], hist, AGED_BEFORE, True)

    # ---- B: May 2023. The day's standing rates come from every ordinary contest held that day.
    ext = pd.read_pickle(EXT)
    ext["is_by"] = ext["is_by"].astype(bool)
    day = ext[(ext.date == MAY23) & ~ext.is_by]
    past = ds[ds.date < MAY23]
    b = standing_inputs(pd.concat([past, day], ignore_index=True))
    nb = len(past)
    tb = b.iloc[nb:]
    tb = tb[tb.source == "history_baselines_dc2027"].reset_index(drop=True)
    if len(tb) != 2677 or tb.has_prev.sum():
        stop("the May 2023 wards are not PR 221's 2,677 without history")
    b_blank = blanked(tb, False)
    b_full, b_full_d = filled(b_blank, b.iloc[:nb], hist, MAY23, False)

    tests = {"A": (jan, nj, {"native": native, "blank": a_blank, "filled": a_full, "aged": a_aged}),
             "B": (b, nb, {"blank": b_blank, "filled": b_full})}
    jobs, tags, trained = [], [], {}
    for name, (df, n, arms) in tests.items():
        X, anch = jf.matrix(df), df.anchor_kind.notna().to_numpy()
        for k in KEYS:
            tr = np.flatnonzero(anch & df[f"stood_{k}"].to_numpy(dtype=bool))
            tr = tr[tr < n]
            y = jf.target(df, k)[tr]
            trained[f"{name} {k}"] = int(len(tr))
            if len(tr) < MIN_ROWS:
                # As the published back-tests: a lane with too few contests to learn from has no model.
                trained[f"{name} {k} fitted"] = False
                continue
            for s in SEEDS:
                jobs.append(delayed(jf.fit_lane)(params[k], s, X[tr], y, [jf.matrix(a[a[f"stood_{k}"].astype(bool)]) for a in arms.values()]))
                tags.append((name, k, s))
    done = dict(zip(tags, Parallel(n_jobs=args.jobs)(jobs)))

    parts = []
    for name, (_, _, arms) in tests.items():
        first = next(iter(arms.values()))
        out = pd.DataFrame({"test": name, "ballot_paper_id": first.ballot_paper_id, "gss": first.gss, "council": first.council,
                            "region": first.region, "dataset_history": first.has_prev.astype(int)})
        if name == "A":
            out["filled_from"], out["aged_from"] = a_full_d, a_aged_d
        else:
            out["filled_from"] = b_full_d
        for j, (arm, a) in enumerate(arms.items()):
            for s in SEEDS:
                off = {}
                for k in KEYS:
                    v = np.full(len(a), np.nan)
                    if (name, k, s) in done:
                        v[a[f"stood_{k}"].astype(bool).to_numpy()] = done[(name, k, s)][j]
                    off[k] = v
                sh = jf.shares(a, np.arange(len(a)), off)
                m = np.column_stack([sh[k] for k in KEYS])
                if s == SEED:
                    for q, k in enumerate(KEYS):
                        out[f"{arm}_{k}"] = np.round(m[:, q], 6)
                bad = np.isnan(m).any(axis=1)
                out[f"{arm}_lead_{s}"] = np.where(bad, "", np.array(KEYS)[np.nan_to_num(m, nan=-1).argmax(axis=1)])
        parts.append(out)
    res = pd.concat(parts, ignore_index=True).sort_values(["test", "ballot_paper_id"])
    res.to_csv(OUT / "filled_forecasts.csv", index=False, lineterminator="\n")
    facts = {"spec": "FILLED_SPEC.md", "seeds": SEEDS, "base_sha256": sha256(jf.BASE), "extended_sha256": sha256(EXT), "history_sha256": sha256(HIST),
             "training_rows": trained, "lane_fits": len(jobs), "seconds": round(time.time() - t0),
             "wards": {"A": len(native), "A filled": sum(map(bool, a_full_d)), "A aged": sum(map(bool, a_aged_d)), "B": len(tb), "B filled": sum(map(bool, b_full_d))}}
    (OUT / "filled_fit.json").write_text(json.dumps(facts, indent=1) + "\n")
    print(json.dumps(facts, indent=1))


if __name__ == "__main__":
    main()
