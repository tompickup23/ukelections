"""C2 on redrawn wards made from their old parts (REDRAWN_SPEC.md). Prints no score.

    uv run python redrawn_backtest_fit.py [--jobs 4]

Output: results/redrawn_backtest_forecasts.csv, results/redrawn_backtest_fit.json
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
from common import CACHE, LANES, LANE_KEY, MAY26, OUT, UNIVERSE, sha256
from filled_history_fit import SEEDS, SEED
from redrawn_backtest_build import AGED_BEFORE, MAY24, RUN_DATE, STORE
from redrawn_parts import features, latest, notional, past_inputs, year_means

stop = jf.stop


def equal(parts):
    return {p: 1 / len(parts) for p in parts}


def largest(parts):
    return {max(parts, key=parts.get): 1.0}


def finish(rows):
    """Standing inputs that depend on the ward's own slate and its council's."""
    f = pd.DataFrame(rows)
    f["cou_stand_oth"] = f.groupby("council")["stood_oth"].transform(lambda s: s.astype(float).mean())
    f["n_standing"] = f[[f"stood_{k}" for k in KEYS]].astype(bool).sum(axis=1)
    return f


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--jobs", type=int, default=4)
    ap.add_argument("--residents-scale", type=float, default=1.0, help="rerun only: the feature file counts residents four times over")
    args = ap.parse_args()
    tag = "" if args.residents_scale == 1 else "_rescaled"
    t0 = time.time()
    for p in (jf.BASE, jf.FIT_META):
        if sha256(p) != jf.HASHES[p]:
            stop(f"{p.name} changed")
    build = json.loads((OUT / "redrawn_backtest_build.json").read_text())
    if sha256(STORE / "backtest_parts.json") != build["parts_sha256"] or sha256(STORE / "backtest_history.pkl") != build["history_sha256"]:
        stop("the parts or the history are not the ones checked")
    T = json.loads((STORE / "backtest_parts.json").read_text())
    # This folder's own caches, hash checked.
    ds = pd.read_pickle(jf.BASE).reset_index(drop=True)
    ds["is_by"] = ds["is_by"].astype(bool)
    hist = pd.read_pickle(STORE / "backtest_history.pkl")
    params = {LANE_KEY[p]: v["best_params"] for p, v in pd.read_pickle(jf.FIT_META)["lanes"].items()}
    universe = {u["gss"]: u for u in pd.read_csv(UNIVERSE, dtype=str, keep_default_na=False).to_dict("records")}

    # ---- test 1: the January frame of january_fit.py, whose training rows are used unchanged
    wards = ds[(ds.date == MAY26) & ~ds.is_by].copy()
    anchor = prepare.poll_anchor(jf.january_polls(), date.fromisoformat(jf.RUN_DATE), carry_forward=True)
    jan, jt = jf.rule_frame(ds, wards, jf.RUN_DATE, anchor)
    nj = int(jt[0])
    past = jan.iloc[:nj]
    day = {c: float(jan.loc[jt[0], c]) for k in KEYS for c in (f"nat_stand_{k}", f"a_{k}")}
    means, nat = year_means(past), past.groupby("date")[[f"nat_stand_{k}" for k in KEYS]].first()
    aged, any_ = latest(hist, AGED_BEFORE), latest(hist, RUN_DATE)
    if aged.date.max() >= AGED_BEFORE or any_.date.max() >= RUN_DATE:
        stop("a past result is too recent")

    def rows1(pick, last, residents):
        out = []
        for bid, w in T["test1"].items():
            parts = pick(w)
            n = notional(parts, last) if last is not None else None
            r = {"ballot_paper_id": bid, "gss": w["code"], "council": w["council"], "date": MAY26, "is_by": False, **features(parts, universe), **day,
                 **past_inputs(n, MAY26, means, nat), "used": n["date"] if n else ""}
            r["d_total_residents"] = w[residents] * args.residents_scale
            for k in KEYS:
                r[f"stood_{k}"] = True
                r[f"cou_stand_{k}"] = 1.0
            r["stood_oth"] = bool(n and n["others_stood"])
            out.append(r)
        return finish(out)

    own, whole = (lambda w: w["parts"]), (lambda w: w["council_parts"])
    a1 = {"parts": rows1(own, aged, "residents"), "council": rows1(whole, aged, "council_residents"),
          "largest": rows1(lambda w: largest(w["parts"]), aged, "residents"), "equal": rows1(lambda w: equal(w["parts"]), aged, "residents"),
          "nopast": rows1(own, None, "residents"), "partsany": rows1(own, any_, "residents"), "councilany": rows1(whole, any_, "council_residents")}

    # ---- test 2: May 2024 with that day's slates and polls; only the past result differs
    b = standing_inputs(ds[(ds.date < MAY24) | ((ds.date == MAY24) & ~ds.is_by)].reset_index(drop=True))
    b = pd.concat([b[b.date < MAY24], b[b.date == MAY24]], ignore_index=True)
    nb = int((b.date < MAY24).sum())
    past2 = b.iloc[:nb]
    means2, nat2, last2 = year_means(past2), past2.groupby("date")[[f"nat_stand_{k}" for k in KEYS]].first(), latest(hist, MAY24)
    base2 = b.iloc[nb:].set_index("ballot_paper_id").loc[list(T["test2"])].reset_index()
    if base2.anchor_kind.isna().any():
        stop("a May 2024 ward has no poll anchor")

    def rows2(pick):
        out = base2.copy().astype({"has_prev": float})
        used = []
        for i, (bid, w) in enumerate(T["test2"].items()):
            f = features({w["code"]: 1.0}, universe)
            n = notional(pick(w), last2) if pick else None
            for c, v in {**f, **past_inputs(n, MAY24, means2, nat2)}.items():
                out.at[i, c] = v
            used.append(n["date"] if n else "")
        out["used"] = used
        return out

    a2 = {"parts": rows2(own), "council": rows2(whole), "nopast": rows2(None)}

    jobs, tags, trained = [], [], {}
    for name, df, n, arms in (("1", jan, nj, a1), ("2", b, nb, a2)):
        X, anch = jf.matrix(df), df.anchor_kind.notna().to_numpy()
        for k in KEYS:
            tr = np.flatnonzero(anch & df[f"stood_{k}"].to_numpy(dtype=bool))
            tr = tr[tr < n]
            trained[f"{name} {k}"] = int(len(tr))
            if len(tr) < MIN_ROWS:
                trained[f"{name} {k} fitted"] = False
                continue
            y = jf.target(df, k)[tr]
            tests = [jf.matrix(a[a[f"stood_{k}"].astype(bool)]) for a in arms.values()]
            for s in SEEDS:
                jobs.append(delayed(jf.fit_lane)(params[k], s, X[tr], y, tests))
                tags.append((name, k, s))
    done = dict(zip(tags, Parallel(n_jobs=args.jobs)(jobs)))

    out = []
    for name, arms in (("1", a1), ("2", a2)):
        first = next(iter(arms.values()))
        o = pd.DataFrame({"test": name, "ballot_paper_id": first.ballot_paper_id, "council": first.council})
        for j, (arm, a) in enumerate(arms.items()):
            o[f"{arm}_past"] = a["used"]
            for s in SEEDS:
                off = {}
                for k in KEYS:
                    v = np.full(len(a), np.nan)
                    if (name, k, s) in done:
                        v[a[f"stood_{k}"].astype(bool).to_numpy()] = done[(name, k, s)][j]
                    off[k] = v
                sh = jf.shares(a, np.arange(len(a)), off)
                m = np.column_stack([sh[k] for k in KEYS])
                if np.isnan(m).any():
                    stop(f"test {name}, {arm}: a ward has no forecast")
                if s == SEED:
                    for q, k in enumerate(KEYS):
                        o[f"{arm}_{k}"] = np.round(m[:, q], 6)
                o[f"{arm}_lead_{s}"] = np.array(KEYS)[m.argmax(axis=1)]
        out.append(o)
    pd.concat(out, ignore_index=True).sort_values(["test", "ballot_paper_id"]).to_csv(OUT / f"redrawn_backtest_forecasts{tag}.csv", index=False, lineterminator="\n")
    facts = {"spec": "REDRAWN_SPEC.md", "seeds": SEEDS, "base_sha256": sha256(jf.BASE), "parts_sha256": build["parts_sha256"], "history_sha256": build["history_sha256"],
             "training_rows": trained, "lane_fits": len(jobs), "seconds": round(time.time() - t0),
             "past_result_used": {f"test {n} {arm}": a["used"].ne("").sum().item() for n, arms in (("1", a1), ("2", a2)) for arm, a in arms.items()},
             "latest_past_date": {arm: max(a["used"]) for arm, a in a1.items()}}
    (OUT / f"redrawn_backtest_fit{tag}.json").write_text(json.dumps(facts, indent=1) + "\n")
    print(json.dumps(facts, indent=1))


if __name__ == "__main__":
    main()
