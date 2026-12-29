"""Score FILLED_SPEC.md once and apply its rules.

    uv run python filled_history_score.py

Reads results/filled_forecasts.csv and the actual shares. Output: results/filled_results.json
"""
from __future__ import annotations

import csv
import json

import numpy as np
import pandas as pd

import january_fit as jf
from bridge_level_fit import KEYS
from common import OUT, sha256
from filled_history_fit import EXT, HIST, MAY23, SEED, SEEDS

RESAMPLES = 10000


def main():
    f = pd.read_csv(OUT / "filled_forecasts.csv", keep_default_na=False, dtype={"ballot_paper_id": str})
    if sha256(EXT) != json.loads((OUT / "filled_fit.json").read_text())["extended_sha256"]:
        jf.stop("the May 2023 results changed")
    act = pd.concat([pd.read_pickle(jf.BASE), pd.read_pickle(EXT).query("date == @MAY23")]).drop_duplicates("ballot_paper_id").set_index("ballot_paper_id")
    A = act.loc[f.ballot_paper_id, [f"s_{k}" for k in KEYS]].fillna(0).to_numpy(dtype=float)
    f["won"] = np.array(KEYS)[A.argmax(axis=1)]
    actual = pd.DataFrame(A, index=f.index, columns=KEYS)
    # Council types as January scored them; the May 2023 wards by region.
    with open(OUT / "january_u1_wards.csv", encoding="utf-8") as fh:
        jtype = {r["ballot_paper_id"]: r["council_type"] for r in csv.DictReader(fh)}
    f["type"] = [jtype.get(i) if t == "A" else r for i, t, r in zip(f.ballot_paper_id, f.test, f.region)]

    def right(d, arm, s=SEED):
        return (d[f"{arm}_lead_{s}"] == d.won).to_numpy()

    def one(d, arm):
        e = np.abs(d[[f"{arm}_{k}" for k in KEYS]].astype(float).to_numpy() - actual.loc[d.index].to_numpy()) * 100
        return {"called": int(right(d, arm).sum()), "pct": round(100 * right(d, arm).mean(), 1), "share_error": round(float(e.mean()), 3)}

    def interval(d, a, b):
        diff = pd.Series(right(d, a).astype(int) - right(d, b).astype(int)).groupby(d.council.to_numpy()).sum().to_numpy()
        rng = np.random.default_rng(SEED)
        tot = diff[rng.integers(0, len(diff), (RESAMPLES, len(diff)))].sum(axis=1)
        return [int(diff.sum()), *[int(round(x)) for x in np.percentile(tot, [2.5, 97.5])]]

    def compare(d, a, b="blank"):
        r = {"wards": len(d), "councils": int(d.council.nunique()), b: one(d, b), a: one(d, a), "gain_and_95_interval": interval(d, a, b)}
        r["seeds"] = [int(right(d, a, s).sum() - right(d, b, s).sum()) for s in SEEDS]
        r["by_type"] = {t: {"wards": len(g), b: one(g, b)["pct"], a: one(g, a)["pct"], "gain_and_95_interval": interval(g, a, b)} for t, g in d.groupby("type")}
        r["named_first_against_won"] = {k: [int((d[f"{b}_lead_{SEED}"] == k).sum()), int((d[f"{a}_lead_{SEED}"] == k).sum()), int((d.won == k).sum())] for k in KEYS}
        return r

    fa, fb = f[f.test == "A"], f[f.test == "B"]
    known = {"native": int(right(fa, "native").sum()), "blank": int(right(fa, "blank").sum())}
    if known != {"native": 1359, "blank": 1139}:
        jf.stop(f"January's scores are not reproduced: {known}")
    a1 = fa[(fa.filled_from != "") & (fa.dataset_history == 1)]
    a2 = fa[fa.aged_from != ""]
    b = fb[fb.filled_from != ""]
    R = {"spec": "FILLED_SPEC.md", "reproduced": known,
         "B_all_2677_without_history": one(fb, "blank"),
         "A1": {**compare(a1, "filled"), "native": one(a1, "native"), "filled_less_native": interval(a1, "filled", "native")},
         "A2": compare(a2, "aged"), "B": compare(b, "filled")}
    gap = fa[(fa.filled_from != "") & (fa.dataset_history == 0)]
    R["A_wards_the_dataset_has_no_history_for"] = {"wards": len(gap), "blank": one(gap, "blank"), "filled": one(gap, "filled")}
    h = pd.read_pickle(HIST).set_index(["gss", "date"])[[f"s_{k}" for k in KEYS]]
    last = np.array(KEYS)[h.loc[list(zip(b.gss, b.filled_from))].to_numpy().argmax(axis=1)]
    R["B"]["same_party_as_last_time"] = int((last == b.won.to_numpy()).sum())

    def helps(r, a):
        return r["gain_and_95_interval"][1] > 0 and r[a]["share_error"] < r["blank"]["share_error"]
    unharmed = all(t["gain_and_95_interval"][2] >= 0 for x in ("A2", "B") for t in R[x]["by_type"].values())
    R["rules"] = {"1 recovery": R["A1"]["filled"]["called"] >= R["A1"]["native"]["called"] - 0.01 * len(a1), "2 old history, 2026": helps(R["A2"], "aged"),
                  "3 May 2023": helps(R["B"], "filled"), "4 no type harmed": unharmed, "5 every seed": min(R["A2"]["seeds"] + R["B"]["seeds"]) > 0}
    R["passes"] = all(R["rules"].values())
    (OUT / "filled_results.json").write_text(json.dumps(R, indent=1) + "\n")
    print(json.dumps(R, indent=1))


if __name__ == "__main__":
    main()
