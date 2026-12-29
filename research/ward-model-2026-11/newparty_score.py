"""Learn the correction, score NEWPARTY_SPEC.md once and apply its rules.

    uv run python newparty_score.py

Output: results/newparty_results.json
"""
from __future__ import annotations

import csv
import json

import numpy as np
import pandas as pd

import january_fit as jf
from bridge_level_fit import KEYS
from common import LANE_KEY, LANES, MAY26, OUT, expit, logit, sha256
from fit_predict import SEED
from newparty_fit import DIR, JAN_SEEDS

SHRINK, MIN_ROWS, START = 20, 50, "2024-07-05"
LANE = {LANE_KEY[p]: p for p in LANES}
ARMS = {"c2": ("c2", False), "s1": ("s1", False), "L": ("c2", True), "SL": ("s1", True)}


def learn(roll, a, before):
    r = roll[roll.new & (roll.date >= START) & (roll.date < before)]
    adj, n = {}, {}
    for k in KEYS:
        x = r[r[f"stood_{k}"].astype(bool) & r[f"{a}_{k}"].notna()]
        n[k] = len(x)
        e = np.asarray(logit(x[f"s_{k}"].to_numpy(dtype=float))) - np.asarray(logit(x[f"{a}_{k}"].to_numpy(dtype=float)))
        adj[k] = float(e.mean()) * len(x) / (len(x) + SHRINK) if len(x) >= MIN_ROWS else 0.0
    return adj, n


def correct(F, stood, new, adj):
    raw = np.where(stood, expit(np.asarray(logit(np.where(stood, F, 0.5))) + np.array([adj[k] for k in KEYS])), 0.0)
    return np.where(new[:, None], raw / raw.sum(axis=1, keepdims=True), F)


def grab(d, prefix):
    return d[[f"{prefix}{k}" for k in KEYS]].astype(float).fillna(0).to_numpy()


def main():
    fit = json.loads((OUT / "newparty_fit.json").read_text())
    for n, h in fit["sha256"].items():
        if sha256(DIR / n) != h:
            jf.stop(f"{n} changed since the fit")
    roll, jan = pd.read_pickle(DIR / "rolling.pkl"), pd.read_pickle(DIR / "january.pkl")
    with open(OUT / "january_u1_wards.csv", encoding="utf-8") as fh:
        ctype = {r["ballot_paper_id"]: r["council_type"] for r in csv.DictReader(fh)}

    def block(A, F):
        lead, won = F.argmax(axis=1), A.argmax(axis=1)
        named = {LANE[k]: [int((lead == j).sum()), int((won == j).sum())] for j, k in enumerate(KEYS)}
        return {"wards": len(A), "called": int((lead == won).sum()), "share_error": round(float(np.abs(F - A).mean() * 100), 3),
                "mean_error_pp": {LANE[k]: round(float((F - A)[:, j].mean() * 100), 2) for j, k in enumerate(KEYS)}, "named_first_and_won": named,
                "gap_all_lanes": sum(abs(a - b) for a, b in named.values())}

    def interval(councils, A, F, G):
        w = A.argmax(axis=1)
        diff = pd.Series((F.argmax(axis=1) == w).astype(int) - (G.argmax(axis=1) == w).astype(int)).groupby(np.asarray(councils)).sum().to_numpy()
        rng = np.random.default_rng(SEED)
        tot = diff[rng.integers(0, len(diff), (10000, len(diff)))].sum(axis=1)
        return [int(diff.sum()), *[int(round(x)) for x in np.percentile(tot, [2.5, 97.5])]]

    R = {"spec": "NEWPARTY_SPEC.md", "corrections": {}, "tests": {}}
    fc = {}
    for t, mask in (("T1", (jan.test == "T1") & jan.new), ("T2", jan.test == "T2")):
        d = jan[mask].reset_index(drop=True)
        A, st = grab(d, "s_"), d[[f"stood_{k}" for k in KEYS]].to_numpy(dtype=bool)
        arms = {}
        for name, (a, on) in ARMS.items():
            adj, n = learn(roll, a, jf.RUN_DATE)
            if on:
                R["corrections"][f"{name}, before {jf.RUN_DATE}"] = {"logit": {LANE[k]: round(adj[k], 3) for k in KEYS}, "contests": {LANE[k]: n[k] for k in KEYS}}
            arms[name] = {s: correct(grab(d, f"{a}_{s}_"), st, d.new.to_numpy(), adj) if on else grab(d, f"{a}_{s}_") for s in JAN_SEEDS}
        fc[t] = (d, A, arms)
        R["tests"][t] = {}
        for name in ARMS:
            r = block(A, arms[name][SEED])
            if name != "c2":
                r["against_c2"] = interval(d.council, A, arms[name][SEED], arms["c2"][SEED])
                r["seeds"] = [int((arms[name][s].argmax(1) == A.argmax(1)).sum() - (arms["c2"][s].argmax(1) == A.argmax(1)).sum()) for s in JAN_SEEDS]
                ty = d.ballot_paper_id.map(ctype)
                r["by_type"] = {q: interval(d.council[ty == q], A[ty == q], arms[name][SEED][ty == q], arms["c2"][SEED][ty == q]) for q in sorted(ty.unique())}
            R["tests"][t][name] = r
    for t, lo, hi in (("T3", "2026-05-08", "2027-01-01"), ("T4", "2025-06-01", MAY26)):
        d = roll[roll.new & roll.is_by & (roll.date >= lo) & (roll.date < hi)].reset_index(drop=True)
        A, st = grab(d, "s_"), d[[f"stood_{k}" for k in KEYS]].to_numpy(dtype=bool)
        R["tests"][t] = {}
        for name, (a, on) in ARMS.items():
            F = grab(d, f"{a}_")
            if on:
                for c in sorted(set(d.cut)):
                    m = (d.cut == c).to_numpy()
                    adj, _ = learn(roll, a, c)
                    F[m] = correct(F[m], st[m], np.ones(m.sum(), dtype=bool), adj)
            R["tests"][t][name] = block(A, F)
    for name in ("L", "SL"):
        adj, n = learn(roll, ARMS[name][0], "2027-01-01")
        R["corrections"][f"{name}, all contests to 17 December 2026"] = {"logit": {LANE[k]: round(adj[k], 3) for k in KEYS}, "contests": {LANE[k]: n[k] for k in KEYS}}

    T = R["tests"]
    gap = lambda r, p: abs(r["named_first_and_won"][p][0] - r["named_first_and_won"][p][1])
    ok = lambda t, x: T[t][x]["called"] >= T[t]["c2"]["called"] and T[t][x]["share_error"] <= T[t]["c2"]["share_error"]
    R["rules"] = {x: {
        "1 T1 calls and error": T["T1"][x]["against_c2"][1] > 0 and T["T1"][x]["share_error"] < T["T1"]["c2"]["share_error"],
        "2 T1 lean": all(gap(T["T1"][x], p) < gap(T["T1"]["c2"], p) for p in ("Reform UK", "Liberal Democrats")) and T["T1"][x]["gap_all_lanes"] < T["T1"]["c2"]["gap_all_lanes"],
        "3 T2": ok("T2", x) and all(i[2] >= 0 for i in T["T2"][x]["by_type"].values()),
        "4 T3": ok("T3", x), "5 T4": ok("T4", x), "6 seeds": min(T["T1"][x]["seeds"]) > 0} for x in ("L", "SL")}
    R["passes"] = {x: all(r.values()) for x, r in R["rules"].items()}
    (OUT / "newparty_results.json").write_text(json.dumps(R, indent=1) + "\n")
    print(json.dumps(R, indent=1))


if __name__ == "__main__":
    main()
