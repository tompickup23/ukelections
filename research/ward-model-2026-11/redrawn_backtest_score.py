"""Score REDRAWN_SPEC.md once and apply its rules.

    uv run python redrawn_backtest_score.py

Reads results/redrawn_backtest_forecasts.csv, results/january_u1_wards.csv, results/filled_forecasts.csv
and the actual shares. Output: results/redrawn_backtest_results.json
"""
from __future__ import annotations

import collections
import json
import sys

import numpy as np
import pandas as pd

import january_fit as jf
from bridge_level_fit import KEYS
from common import LANES, LANE_KEY, MAY26, MAY26_ACTUALS, OUT, pool_party, read_json, sha256
from filled_history_fit import SEED, SEEDS
from redrawn_backtest_build import MAY24, STORE

RESAMPLES = 10000
LANE = np.array(KEYS)


def main():
    tag = "_rescaled" if "--rescaled" in sys.argv else ""  # the one rerun; see REDRAWN_RESULTS.md
    if sha256(STORE / "backtest_parts.json") != json.loads((OUT / f"redrawn_backtest_fit{tag}.json").read_text())["parts_sha256"]:
        jf.stop("the parts changed")
    T = json.loads((STORE / "backtest_parts.json").read_text())
    f = pd.read_csv(OUT / f"redrawn_backtest_forecasts{tag}.csv", dtype={"test": str}, keep_default_na=False)
    ds = pd.read_pickle(jf.BASE)  # this folder's own cache
    may = read_json(MAY26_ACTUALS)["by_ballot"]

    def actual26(bid):
        v = collections.defaultdict(float)
        for party, s in (may[bid].get("vote_shares") or {}).items():
            v[LANE_KEY[pool_party(party)]] += s or 0
        return [v[k] for k in KEYS]

    ds = ds[ds.date.isin([MAY24, MAY26])].set_index("ballot_paper_id")
    cols = [f"s_{k}" for k in KEYS]
    A = np.array([actual26(b) if t == "1" else ds.loc[b, cols].fillna(0).to_list() for t, b in zip(f.test, f.ballot_paper_id)], dtype=float)
    both = [i for i, (t, b) in enumerate(zip(f.test, f.ballot_paper_id)) if t == "1" and b in ds.index]
    gap = np.abs(A[both] - ds.loc[f.ballot_paper_id.iloc[both], cols].fillna(0).to_numpy(dtype=float)).max()
    if gap > 0.002 or np.abs(A.sum(axis=1) - 1).max() > 0.01:
        jf.stop(f"actual shares disagree by {gap}, or do not sum to one")
    f["won"] = LANE[A.argmax(axis=1)]
    actual = pd.DataFrame(A, index=f.index, columns=KEYS)

    one, two = f[f.test == "1"].copy(), f[f.test == "2"].copy()
    u1 = pd.read_csv(OUT / "january_u1_wards.csv").set_index("ballot_paper_id")
    if not one.ballot_paper_id.isin(u1.index).all():
        jf.stop("U1 lacks a ward")
    for k in KEYS:
        one[f"u1_{k}"] = u1.loc[one.ballot_paper_id, f"u1_{k}"].to_numpy(dtype=float)
    lead = LANE[one[[f"u1_{k}" for k in KEYS]].fillna(0).to_numpy(dtype=float).argmax(axis=1)]
    for s in SEEDS:
        one[f"u1_lead_{s}"] = lead
    one["type"] = u1.loc[one.ballot_paper_id, "council_type"].to_numpy()
    one["n"] = [len(T["test1"][b]["parts"]) for b in one.ballot_paper_id]
    one["top"] = [max(T["test1"][b]["parts"].values()) for b in one.ballot_paper_id]
    one["group"] = [T["test1"][b]["group"] for b in one.ballot_paper_id]

    def right(d, arm, s=SEED):
        return (d[f"{arm}_lead_{s}"] == d.won).to_numpy()

    def score(d, arm):
        e = np.abs(d[[f"{arm}_{k}" for k in KEYS]].astype(float).fillna(0).to_numpy() - actual.loc[d.index].to_numpy()) * 100
        return {"called": int(right(d, arm).sum()), "pct": round(100 * float(right(d, arm).mean()), 1), "share_error": round(float(e.mean()), 3)}

    def interval(d, a, b):
        diff = pd.Series(right(d, a).astype(int) - right(d, b).astype(int)).groupby(d.council.to_numpy()).sum().to_numpy()
        rng = np.random.default_rng(SEED)
        tot = diff[rng.integers(0, len(diff), (RESAMPLES, len(diff)))].sum(axis=1)
        return [int(diff.sum()), *[int(round(x)) for x in np.percentile(tot, [2.5, 97.5])]]

    def better(d, a, b):
        x, y, iv = score(d, a), score(d, b), interval(d, a, b)
        return {"gain_and_95_interval": iv, "share_error": [x["share_error"], y["share_error"]], "holds": iv[1] > 0 and x["share_error"] < y["share_error"]}

    arms1, arms2 = ["parts", "council", "largest", "equal", "nopast", "partsany", "councilany", "u1"], ["parts", "council", "nopast"]
    # Rule 3's yardstick: wards of A2 that are not in test 1.
    a2 = pd.read_csv(OUT / "filled_forecasts.csv", keep_default_na=False)
    a2 = a2[(a2.test == "A") & (a2.aged_from != "") & ~a2.ballot_paper_id.isin(one.ballot_paper_id)]
    won = LANE[ds.loc[a2.ballot_paper_id, cols].fillna(0).to_numpy(dtype=float).argmax(axis=1)]
    ok = pd.Series((a2[f"aged_lead_{SEED}"].to_numpy() == won).astype(float)).groupby(u1.loc[a2.ballot_paper_id, "council_type"].to_numpy())
    rate, count = ok.mean().to_dict(), ok.size().to_dict()
    ordinary = 100 * float(np.mean([rate[t] for t in one.type]))

    groups = {**{f"type {t}": one[one.type == t] for t in sorted(one.type.unique())}, "one part": one[one.n == 1], "several parts": one[one.n > 1]}
    split = {**groups, "two parts": one[one.n == 2], "three or more parts": one[one.n > 2], "largest part under 60%": one[one.top < .6], "largest part 60% to 80%": one[(one.top >= .6) & (one.top < .8)],
             "largest part 80% or more, several parts": one[(one.top >= .8) & (one.n > 1)], **{g: one[one.group == g] for g in sorted(one.group.unique())}}
    R = {"spec": "REDRAWN_SPEC.md", "largest_gap_between_two_records_of_the_result": round(float(gap), 6),
         "test1": {"wards": len(one), "councils": int(one.council.nunique()), "scores": {a: score(one, a) for a in arms1},
                   "parts_against_council": better(one, "parts", "council"), "parts_against_u1": better(one, "parts", "u1"), "parts_against_no_past": better(one, "parts", "nopast"),
                   "weaker_arms_against_u1": {a: better(one, a, "u1") for a in ("equal", "largest", "council")},
                   "called_by_seed": {a: [int(right(one, a, s).sum()) for s in SEEDS] for a in arms1},
                   "ordinary_wards": {"by_type": {t: [count[t], round(100 * rate[t], 1)] for t in rate}, "weighted_pct": round(ordinary, 1)},
                   "groups": {g: {"wards": len(d), **{a: score(d, a) for a in ("parts", "council", "largest", "equal", "u1")}, "parts_less_council": interval(d, "parts", "council")} for g, d in split.items()},
                   "by_council": {c: {"wards": len(d), **{a: int(right(d, a).sum()) for a in ("parts", "council", "u1")}} for c, d in one.groupby("council")},
                   "named_first_against_won": {k: {**{a: int((one[f"{a}_lead_{SEED}"] == k).sum()) for a in ("parts", "council", "u1")}, "won": int((one.won == k).sum())} for k in KEYS}},
         "test2": {"wards": len(two), "councils": int(two.council.nunique()), "scores": {a: score(two, a) for a in arms2},
                   "parts_against_council": better(two, "parts", "council"), "parts_against_no_past": better(two, "parts", "nopast")}}
    p = 100 * float(right(one, "parts").mean())
    R["rules"] = {"1 beats the fallback": R["test1"]["parts_against_council"]["holds"], "2 beats U1": R["test1"]["parts_against_u1"]["holds"],
                  "3 near an ordinary ward": p >= ordinary - 5, "4 no group harmed": all(interval(d, "parts", "council")[2] >= 0 for d in groups.values()),
                  "5 every seed": all(right(one, "parts", s).sum() > right(one, "council", s).sum() for s in SEEDS), "6 May 2024 agrees": R["test2"]["parts_against_council"]["holds"]}
    R["passes"] = all(R["rules"].values())
    R["weaker_arms_usable"] = {a: bool(R["passes"] and v["holds"]) for a, v in R["test1"]["weaker_arms_against_u1"].items()}
    (OUT / f"redrawn_backtest_results{tag}.json").write_text(json.dumps(R, indent=1) + "\n")
    print(json.dumps(R, indent=None))


if __name__ == "__main__":
    main()
