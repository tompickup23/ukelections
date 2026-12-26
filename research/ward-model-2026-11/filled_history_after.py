"""Checks added after FILLED_SPEC.md was scored. Not part of its rules.

    uv run python filled_history_after.py

1. The B seeds: the May 2023 fits have under 10,000 rows, where the seed changes nothing. So the
   training councils are resampled instead, 8 times, and both arms forecast from each fit.
2. "Same party as last time" beside the filled model, with intervals.
3. The 2027 mix with the filled rates.
Output: results/filled_after.json
"""
from __future__ import annotations

import json

import numpy as np
import pandas as pd
from joblib import Parallel, delayed

import january_fit as jf
from bridge_level_fit import KEYS, standing_inputs
from common import LANE_KEY, OUT
from filled_history_fit import EXT, HIST, MAY23, SEED, blanked, filled


def main():
    f = pd.read_csv(OUT / "filled_forecasts.csv", keep_default_na=False)
    R = json.loads((OUT / "filled_results.json").read_text())
    ds = pd.read_pickle(jf.BASE).reset_index(drop=True)
    ds["is_by"] = ds["is_by"].astype(bool)
    ext = pd.read_pickle(EXT)
    ext["is_by"] = ext["is_by"].astype(bool)
    hist = pd.read_pickle(HIST)
    params = {LANE_KEY[p]: v["best_params"] for p, v in pd.read_pickle(jf.FIT_META)["lanes"].items()}

    past = ds[ds.date < MAY23]
    n = len(past)
    b = standing_inputs(pd.concat([past, ext[(ext.date == MAY23) & ~ext.is_by]], ignore_index=True))
    t = b.iloc[n:]
    t = t[t.source == "history_baselines_dc2027"].reset_index(drop=True)
    bl = blanked(t, False)
    fi, used = filled(bl, b.iloc[:n], hist, MAY23, False)
    keep = np.array(used) != ""
    bl, fi = bl[keep].reset_index(drop=True), fi[keep].reset_index(drop=True)
    won = t.loc[keep, [f"s_{k}" for k in KEYS]].fillna(0).to_numpy(dtype=float).argmax(axis=1)
    X, anch = jf.matrix(b), b.anchor_kind.notna().to_numpy()
    groups = {c: np.asarray(i) for c, i in b.iloc[:n].groupby("council").indices.items()}
    names = sorted(groups)
    rng = np.random.default_rng(SEED)
    jobs, tags = [], []
    for r in range(8):
        rows = np.concatenate([groups[names[i]] for i in rng.integers(0, len(names), len(names))])
        for k in KEYS:
            tr = rows[anch[rows] & b[f"stood_{k}"].to_numpy(dtype=bool)[rows]]
            jobs.append(delayed(jf.fit_lane)(params[k], SEED, X[tr], jf.target(b, k)[tr], [jf.matrix(a[a[f"stood_{k}"].astype(bool)]) for a in (bl, fi)]))
            tags.append((r, k))
    done = dict(zip(tags, Parallel(n_jobs=4)(jobs)))
    bags = []
    for r in range(8):
        got = []
        for j, a in enumerate((bl, fi)):
            off = {}
            for k in KEYS:
                v = np.full(len(a), np.nan)
                v[a[f"stood_{k}"].astype(bool).to_numpy()] = done[(r, k)][j]
                off[k] = v
            sh = jf.shares(a, np.arange(len(a)), off)
            got.append(int((np.column_stack([sh[k] for k in KEYS]).argmax(axis=1) == won).sum()))
        bags.append({"blank": got[0], "filled": got[1], "gain": got[1] - got[0]})

    h = hist.set_index(["gss", "date"])[[f"s_{k}" for k in KEYS]]
    act = pd.concat([ds, ext[ext.date == MAY23]]).drop_duplicates("ballot_paper_id").set_index("ballot_paper_id")

    def against_last(d, arm, col):
        w = np.array(KEYS)[act.loc[d.ballot_paper_id, [f"s_{k}" for k in KEYS]].fillna(0).to_numpy(dtype=float).argmax(axis=1)]
        last = np.array(KEYS)[h.loc[list(zip(d.gss, d[col]))].to_numpy().argmax(axis=1)] == w
        mod = (d[f"{arm}_lead_{SEED}"] == w).to_numpy()
        diff = pd.Series(mod.astype(int) - last.astype(int)).groupby(d.council.to_numpy()).sum().to_numpy()
        g = np.random.default_rng(SEED)
        tot = diff[g.integers(0, len(diff), (10000, len(diff)))].sum(axis=1)
        return {"wards": len(d), "same_party": int(last.sum()), "model": int(mod.sum()), "gain_and_95_interval": [int(diff.sum()), *[int(round(x)) for x in np.percentile(tot, [2.5, 97.5])]]}

    A, B = f[f.test == "A"], f[f.test == "B"]
    mix = {"metropolitan": (605, 59, 22), "no_anchor": (436, 862, 392), "anchored": (356, 940, 24)}  # January's 2027 cells: history, none, uncovered
    native = {"metropolitan": 71.8, "no_anchor": 68.2, "anchored": 73.1}  # JANUARY_RESULTS.md, section 4
    right = sum(native[c] * a + R["A2"]["by_type"][c]["aged"] * z for c, (a, z, _) in mix.items()) / 100
    gap = A[(A.filled_from != "") & (A.dataset_history == 0)]
    out = {
        "training_councils_resampled_B": bags,
        "same_party_as_last_time": {"A2": against_last(A[A.aged_from != ""], "aged", "aged_from"), "B": against_last(B[B.filled_from != ""], "filled", "filled_from")},
        "mix_2027_if_all_1861_filled": {"covered_3258": round(100 * right / 3258, 1), "all_3696": round(100 * right / 3696, 1)},
        "wards_without_dataset_history": {"councils": gap.council.value_counts().head(12).to_dict(), "filled_from": gap.filled_from.str[:4].value_counts().to_dict()},
    }
    (OUT / "filled_after.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
