"""Ward results used only as a forecast ward's own previous contest (FILLED_SPEC.md). Prints no score.

    uv run python filled_history_build.py

Reads the joined raw contest records of 26 December 2026 (outside git) and writes
cache/filled/history.pkl: one row per ward code and ordinary election day, with each
lane's share of all votes cast for candidates, summed over every candidate, which is
how the model's dataset counts them. results/filled_build.json holds the checks.
"""
from __future__ import annotations

import collections
import json
from pathlib import Path

import numpy as np
import pandas as pd

from common import CACHE, LANES, LANE_KEY, OUT, sha256

SRC = Path.home() / "ukelections-research-cache/ward-history-2026-12"
BASE = CACHE / "rebuild/corrected/bridge_level_dataset.pkl"
KEYS = [LANE_KEY[p] for p in LANES]
CODE = {"Con": "con", "Lab": "lab", "LD": "ld", "Grn": "grn", "Ref": "ref"}
RANK = ["dc", "may26", "leap19", "leap", "doge"]


def shares(rec):
    """Slate shares by lane, or None where any candidate's votes are missing or nobody was opposed."""
    c = rec["c"]
    if len(c) < 2 or any(v is None for _, v, _ in c) or sum(v for _, v, _ in c) <= 0:
        return None
    votes, stood = dict.fromkeys(KEYS, 0.0), dict.fromkeys(KEYS, False)
    for p, v, _ in c:
        # The archive extract filed UKIP as Reform UK; no party of that name stood before 2019.
        k = "oth" if p == "Ref" and rec["date"] < "2019" else CODE.get(p, "oth")
        votes[k] += v
        stood[k] = True
    t = sum(votes.values())
    return {k: votes[k] / t for k in KEYS}, stood


def main():
    raw = json.loads((SRC / "raw_contests.json").read_text())["rec"]
    joined = json.loads((SRC / "contests.json").read_text())
    named, coded = collections.defaultdict(list), collections.defaultdict(list)
    for r in raw:
        if r["by"] or r["src"] not in RANK:
            continue
        named[r["council"], r["ward"], r["date"]].append(r)
        if r["code"]:
            coded[r["code"], r["date"]].append(r)
    rows, left = [], collections.Counter()
    for key, m in joined.items():
        g, d = key.split("|")
        if m["by"]:
            left["by-election"] += 1
            continue
        recs = {id(r): r for r in coded[g, d] + named[m["council"], m["ward"], d]}.values()
        for r in sorted(recs, key=lambda r: RANK.index(r["src"])):
            s = shares(r)
            if s:
                rows.append({"gss": g, "date": d, "src": r["src"], **{f"s_{k}": s[0][k] for k in KEYS}, **{f"stood_{k}": s[1][k] for k in KEYS}})
                break
        else:
            left["no record with every candidate's votes"] += 1
    h = pd.DataFrame(rows).sort_values(["gss", "date"]).reset_index(drop=True)
    assert not h.duplicated(["gss", "date"]).any()
    (CACHE / "filled").mkdir(exist_ok=True)
    out = CACHE / "filled/history.pkl"
    h.to_pickle(out)

    ds = pd.read_pickle(BASE)
    ds = ds[~ds.is_by.astype(bool) & ds.s_ref.notna()]
    j = ds.merge(h, on=["gss", "date"], suffixes=("", "_h"))
    err = np.max([np.abs(j[f"s_{k}"].fillna(0) - j[f"s_{k}_h"]) for k in KEYS], axis=0)
    y = j.date.str[:4]
    rep = {
        "inputs_sha256": {p.name: sha256(p) for p in (SRC / "raw_contests.json", SRC / "contests.json", BASE)},
        "history_sha256": sha256(out),
        "rows": len(h), "rows_by_year": h.date.str[:4].value_counts().sort_index().to_dict(),
        "rows_by_source": h.src.value_counts().to_dict(), "left_out": dict(left),
        "agreement_with_the_dataset": {k: {"contests": int((y == k).sum()), "largest_lane_gap_under_1_point": round(float((err[y == k] < .01).mean()), 4),
                                           "same_leader": round(float((j[y == k][[f"s_{x}" for x in KEYS]].fillna(0).to_numpy().argmax(1) == j[y == k][[f"s_{x}_h" for x in KEYS]].to_numpy().argmax(1)).mean()), 4)} for k in sorted(y.unique())},
    }
    (OUT / "filled_build.json").write_text(json.dumps(rep, indent=1) + "\n")
    print(json.dumps(rep, indent=1))


if __name__ == "__main__":
    main()
