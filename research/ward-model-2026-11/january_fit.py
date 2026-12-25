"""The ward model (C2) on 7 May 2026 with and without candidate lists, and as it
would have stood on 31 January 2026 (JANUARY_SPEC.md). Fits and checks only: it
prints no score. Scoring is january_score.mjs.

    uv run python january_fit.py            # checks, 54 lane fits, about a minute or two
    uv run python january_fit.py --jobs 2   # fewer at once on a busy machine

Arms, all on the 2,576 scheduled wards of 7 May 2026:
  lists   the stored C2 forecast, refitted here and required to match it
  rule    the same fitted model, told the standing rule of V2027_SPEC.md instead of the slates
  jan     the method of V2027_SPEC.md moved back a year: run date 31 January 2026
  blank   jan's fitted model with every ward's own history removed
  seeds   jan refitted with seven other seeds (leaders only)

Inputs: this folder's gitignored cache (hashes in JANUARY_SPEC.md) and the pinned Wikipedia poll extract.
Outputs: results/january_c2_wards.csv, results/january_fit.json
"""
from __future__ import annotations

import argparse
import csv
import json
import time
from datetime import date, timedelta

import numpy as np
import pandas as pd
import sklearn
from joblib import Parallel, delayed
from threadpoolctl import threadpool_limits

import live_forecast as lf
import prepare
from averaging_fit import make
from bridge_level_fit import FEATS, KEYS, MIN_ROWS, renorm, standing_inputs
from common import CACHE, LANES, LANE_KEY, MAJOR, MAY26, OUT, POLLS_2025, expit, logit, read_json, sha256
from fit_predict import SEED
from history_v2027 import standing_rule_may26

RUN_DATE = "2026-01-31"
BASE = CACHE / "rebuild" / "corrected" / "bridge_level_dataset.pkl"
STORED = CACHE / "rebuild" / "corrected" / "bridge_level_predictions.pkl"
FIT_META = CACHE / "fit_meta.pkl"
HASHES = {
    BASE: "3393cfdba3437f46ad2f2b8485e1621b8a38d4c5605ee33c4c4cd9be38de53a8",
    STORED: "bb7586ce43bded0159aa7dca8af41fbf1532a26ac7ae3a5337c363d6d8e25d8a",
    FIT_META: "936d07ee4d9004d1cdd811796f60dbfb1b22a723e7575789b56292c287ac67ad",
    POLLS_2025: "1da7b7a373f1dee1de3fd55ce2b3e494f0a60db9ff40e56785cfa8fd014dc461",
}
COLS = list(dict.fromkeys(FEATS["c2"]))
LAGS = [f"prev_rel_{k}" for k in KEYS] + ["prev_gap_years", "has_prev"]
PREV_NAT = [f"prev_nat_stand_{k}" for k in KEYS]
OTHER_SEEDS = [SEED + b for b in range(1, 8)]
TOL = 1e-9


def stop(why: str):
    raise SystemExit(f"STOP: {why}")


def january_polls():
    """prepare.load_polls reads two files; the pinned extract alone covers January 2026."""
    return sorted(((date.fromisoformat(p["fieldwork_end"]), p["shares"]) for p in read_json(POLLS_2025)["polls"]), key=lambda x: x[0])


def rule_frame(ds: pd.DataFrame, wards: pd.DataFrame, run_date: str, anchor: dict | None):
    """Every contest dated before run_date, then the wards with their results removed and
    the standing rule's slates. Returns (frame, target row numbers)."""
    past = ds[ds.date < run_date]
    sched = past[~past.is_by & past.gss.notna() & (past.gss != "") & past.s_ref.notna()]
    last = sched.sort_values("date").groupby("gss").tail(1).set_index("gss")
    t = wards.copy()
    for p in LANES:
        k = LANE_KEY[p]
        t[f"s_{k}"] = np.nan
        t[f"stood_{k}"] = True if p in MAJOR else [bool(last.at[g, "stood_oth"]) if g in last.index else False for g in t.gss]
        if anchor is not None:
            t[f"a_{k}"] = anchor[p]
    df = pd.concat([past, t], ignore_index=True)
    tgt = np.arange(len(past), len(df))
    df["is_by"] = df["is_by"].astype(bool)
    for k in KEYS:
        df[f"stood_{k}"] = df[f"stood_{k}"].astype(bool)
    df["n_standing"] = df[[f"stood_{k}" for k in KEYS]].sum(axis=1)
    lf.ward_lags(df, list(tgt))
    return standing_inputs(df), tgt


def matrix(df):
    return df[COLS].astype(float).to_numpy()


def target(df, k):
    return np.asarray(logit(df[f"s_{k}"].to_numpy(dtype=float))) - np.asarray(logit(df[f"a_{k}"].to_numpy(dtype=float)))


def fit_lane(params, seed, Xt, yt, tests):
    """bridge_level_fit.fit_cut for one arm: one fit, then each set of rows predicted."""
    Xt = Xt.copy()
    Xt[:, np.isnan(Xt).all(axis=0)] = 0.0
    with threadpool_limits(1):
        m = make(params, seed).fit(Xt, yt)
        return [m.predict(x) if len(x) else np.array([]) for x in tests]


def shares(df, tgt, off):
    """expit(logit(anchor) + offset) for each standing lane, rescaled to one."""
    raw = {k: expit(np.asarray(logit(df[f"a_{k}"].to_numpy(dtype=float)[tgt])) + off[k]) for k in KEYS}
    return renorm(raw, np.ones(len(tgt), dtype=bool))


def same(a, b):
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    if not np.array_equal(np.isnan(a), np.isnan(b)):
        return float("inf")
    return float(np.nanmax(np.abs(a - b))) if (~np.isnan(a)).any() else 0.0


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--jobs", type=int, default=4)
    args = ap.parse_args()
    t0 = time.time()
    for p, want in HASHES.items():
        if sha256(p) != want:
            stop(f"{p.name} is not the file named in JANUARY_SPEC.md")

    # This folder's own research cache, hash checked above.
    ds = pd.read_pickle(BASE).reset_index(drop=True)
    ds["is_by"] = ds["is_by"].astype(bool)
    params = {LANE_KEY[p]: v["best_params"] for p, v in pd.read_pickle(FIT_META)["lanes"].items()}
    full = standing_inputs(ds.copy())
    rows = np.flatnonzero(((full.date == MAY26) & ~full.is_by).to_numpy())
    wards = ds.iloc[rows].copy()
    ids = wards.ballot_paper_id.tolist()
    checks = {"wards": len(ids)}

    # ---- the rule's slates, against V2027_SPEC.md's table
    err = standing_rule_may26(ds, wards)
    want = {"Reform UK": [7, 0], "Labour": [107, 0], "Conservative": [68, 0], "Liberal Democrats": [376, 0], "Green Party": [105, 0], "Others": [377, 382]}
    if err["whole_slate_right"] != 1425 or err["errors_assumed_not_stood_and_stood_not_assumed"] != want:
        stop("the standing rule does not reproduce V2027_SPEC.md")
    checks["standing_rule_2576"] = err

    # ---- frames
    polls = january_polls()
    anchor = prepare.poll_anchor(polls, date.fromisoformat(RUN_DATE), carry_forward=True)
    last_poll = max(d for d, _ in polls if d <= date.fromisoformat(RUN_DATE))
    window = [d for d, _ in polls if last_poll - timedelta(days=13) <= d <= last_poll]
    day, day_t = rule_frame(ds, wards, MAY26, None)
    jan, jan_t = rule_frame(ds, wards, RUN_DATE, anchor)
    if (jan.date.iloc[: jan_t[0]] >= RUN_DATE).any() or jan.loc[jan_t, [f"s_{k}" for k in KEYS]].notna().any().any():
        stop("the January frame holds something from after the run date")
    if not np.array_equal(day.loc[day_t, [f"stood_{k}" for k in KEYS]].to_numpy(), jan.loc[jan_t, [f"stood_{k}" for k in KEYS]].to_numpy()):
        stop("the rule gives different slates on the two dates")

    # The rebuilt inputs must be the stored ones wherever candidate lists play no part.
    Xf, Xd, Xj = matrix(full), matrix(day), matrix(jan)
    before = np.flatnonzero((full.date < MAY26).to_numpy())
    listed = {c for k in KEYS for c in (f"stood_{k}", f"nat_stand_{k}", f"cou_stand_{k}")} | {"n_standing"}
    free = [i for i, c in enumerate(COLS) if c not in listed]
    n_jan = int(jan_t[0])
    checks["inputs_largest_difference"] = {
        "training rows, polling day frame against stored": same(Xd[: day_t[0]], Xf[before]),
        "training rows, January frame against stored": same(Xj[:n_jan], Xf[np.flatnonzero((full.date < RUN_DATE).to_numpy())]),
        "2,576 wards, inputs with no list in them, polling day frame against stored": same(Xd[day_t][:, free], Xf[rows][:, free]),
    }
    if max(checks["inputs_largest_difference"].values()) > TOL:
        stop(f"rebuilt inputs differ from the stored ones: {checks['inputs_largest_difference']}")
    moved = np.zeros(len(ids), dtype=bool)
    for c in LAGS:
        a, b = jan.loc[jan_t, c].to_numpy(dtype=float), full.loc[rows, c].to_numpy(dtype=float)
        moved |= ~((a == b) | (np.isnan(a) & np.isnan(b)) | (np.abs(a - b) < TOL))
    checks["wards_whose_own_history_inputs_move_in_january"] = int(moved.sum())

    # ---- the same wards with their own history blanked
    blank = jan.loc[jan_t].copy()
    blank[[c for c in LAGS if c != "has_prev"] + PREV_NAT] = np.nan
    blank["has_prev"] = 0
    blank["stood_oth"] = False
    blank["n_standing"] = blank[[f"stood_{k}" for k in KEYS]].sum(axis=1)
    Xb = matrix(blank)

    # ---- fits: one job per lane for the stored model, one per lane and seed for January
    anch_f = full.anchor_kind.notna().to_numpy()
    anch_j = jan.anchor_kind.notna().to_numpy()
    jobs, tags, trained = [], [], {"polling_day": {}, "january": {}}
    for k in KEYS:
        st = full[f"stood_{k}"].to_numpy(dtype=bool)
        tr = np.flatnonzero(anch_f & (full.date < MAY26).to_numpy() & st)
        sd = day.loc[day_t, f"stood_{k}"].to_numpy(dtype=bool)
        trained["polling_day"][k] = int(len(tr))
        jobs.append(delayed(fit_lane)(params[k], SEED, Xf[tr], target(full, k)[tr], [Xf[rows[st[rows]]], Xd[day_t[sd]]]))
        tags.append(("day", k, SEED))
        sj = jan[f"stood_{k}"].to_numpy(dtype=bool)
        trj = np.flatnonzero(anch_j & (jan.date < RUN_DATE).to_numpy() & sj)
        trj = trj[trj < n_jan]
        trained["january"][k] = int(len(trj))
        if min(len(tr), len(trj)) < MIN_ROWS:
            stop(f"too few training rows for {k}")
        bl = blank[f"stood_{k}"].to_numpy(dtype=bool)
        for s in [SEED, *OTHER_SEEDS]:
            jobs.append(delayed(fit_lane)(params[k], s, Xj[trj], target(jan, k)[trj], [Xj[jan_t[sj[jan_t]]], Xb[bl] if s == SEED else Xb[:0]]))
            tags.append(("jan", k, s))
    t1 = time.time()
    done = dict(zip(tags, Parallel(n_jobs=args.jobs)(jobs)))
    fit_seconds = time.time() - t1

    def offsets(kind, seed, which, frame, t):
        off = {}
        for k in KEYS:
            v = np.full(len(t), np.nan)
            v[frame.loc[t, f"stood_{k}"].to_numpy(dtype=bool)] = done[(kind, k, seed)][which]
            off[k] = v
        return off

    # ---- the refit must be the stored forecast
    stored = pd.read_pickle(STORED).set_index("ballot_paper_id").loc[ids]
    off = offsets("day", SEED, 0, full, rows)
    lists = shares(full, rows, off)
    checks["refit_against_stored"] = {
        "largest_offset_difference": max(same(off[k], stored[f"off_c2_{k}"]) for k in KEYS),
        "largest_share_difference": max(same(lists[k], stored[f"c2_{k}"]) for k in KEYS),
    }
    if max(checks["refit_against_stored"].values()) > TOL:
        stop(f"the refit is not the stored C2 forecast: {checks['refit_against_stored']}")

    arms = {"lists": lists, "rule": shares(day, day_t, offsets("day", SEED, 1, day, day_t)),
            "jan": shares(jan, jan_t, offsets("jan", SEED, 0, jan, jan_t))}
    blank = blank.reset_index(drop=True)
    arms["blank"] = shares(blank, np.arange(len(blank)), offsets("jan", SEED, 1, blank, np.arange(len(blank))))
    seed_lead = {}
    for s in OTHER_SEEDS:
        sh = shares(jan, jan_t, offsets("jan", s, 0, jan, jan_t))
        seed_lead[s] = [KEYS[i] for i in np.column_stack([sh[k] for k in KEYS]).argmax(axis=1)]
    for a, sh in arms.items():
        m = np.column_stack([sh[k] for k in KEYS])
        if np.isnan(m).any() or np.abs(m.sum(axis=1) - 1).max() > 1e-9:
            stop(f"{a}: a ward has no forecast, or its shares do not sum to one")
        if (np.round(m, 6).argmax(axis=1) != m.argmax(axis=1)).any():
            stop(f"{a}: rounding to six decimals moves a leader")

    london = (wards.region == "London").to_numpy()
    path = OUT / "january_c2_wards.csv"
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["ballot_paper_id", "london", "earlier_contest"] + [f"{a}_{k}" for a in arms for k in KEYS] + [f"jan_seed_{s}" for s in OTHER_SEEDS])
        for i in np.argsort(ids):
            # London is written for the reproduction check only; the arms under test are left blank there.
            cells = [f"{arms[a][k][i]:.6f}".rstrip("0").rstrip(".") if a == "lists" or not london[i] else "" for a in arms for k in KEYS]
            w.writerow([ids[i], int(london[i]), int(jan.at[jan_t[i], "has_prev"])] + cells + ["" if london[i] else seed_lead[s][i] for s in OTHER_SEEDS])

    facts = {
        "spec": "JANUARY_SPEC.md", "scikit_learn": sklearn.__version__, "seed": SEED, "other_seeds": OTHER_SEEDS,
        "inputs_sha256": {p.name: h for p, h in HASHES.items()},
        "run_date": RUN_DATE,
        "january_anchor": {p: round(anchor[p], 4) for p in LANES},
        "january_polls": {"polls": len(window), "first_fieldwork_end": str(min(window)), "last_fieldwork_end": str(max(window))},
        "polling_day_anchor": {p: round(float(full.loc[rows[0], f"a_{LANE_KEY[p]}"]), 4) for p in LANES},
        "training_rows": trained,
        "contests_removed_by_the_run_date": int(((ds.date >= RUN_DATE) & (ds.date < MAY26)).sum()),
        "others_assumed_standing": {"all_2576": int(jan.loc[jan_t, "stood_oth"].sum()), "outside_london": int(jan.loc[jan_t[~london], "stood_oth"].sum())},
        "earlier_contest_outside_london": int(jan.loc[jan_t[~london], "has_prev"].sum()),
        "checks": checks,
        "lane_fits": len(jobs), "fit_seconds": round(fit_seconds),
    }
    (OUT / "january_fit.json").write_text(json.dumps(facts, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(facts, indent=1))
    print(f"wrote {len(ids)} wards, {int((~london).sum())} outside London, in {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
