"""The data and ward fixes to make before the May 2027 forecast is locked (section B3 and D of the addendum in
docs/preregistration-2027.md). RESEARCH. Prints what changes; publishes no forecast.

    uv run python lock_inputs.py build                 # writes the private lock inputs, and results/lock_inputs.json
    uv run python lock_inputs.py refit stored|data|all # private refit: neither fix, the results only, or both

Private folder: ~/ukelections-research-cache/lock-2027. The redrawn library and the second reading of the 124 inferred
wards stay outside git, because most of the council documents behind them state no open licence.
"""
import json
import subprocess
import sys
from pathlib import Path

import numpy as np
import pandas as pd

import inferred_wards_effect as ie
import v2027_mixn as m
from bridge_level_fit import KEYS
from common import LANE_KEY, LANES, OUT, REPO, pool_party, read_json, sha256
from repair_labels import lagged, same

LOCK = m.rr.STORE / "lock-2027"
READING = m.rr.STORE / "inferred-wards-review-2026-12-28"
RESULTS = REPO / "data/results/may-2026/local-and-mayor.merged.json"
CORRECTIONS = REPO / "data/results/may-2026/council-corrections.json"
SUMMARY = OUT / "lock_inputs.json"
LISTS_AT = "2b279db"  # main when the fourth trial's ward list was still in place; only the refit reads it

# Electors by polling district, December 2023: Cheshire East Council's workbook for the Commission.
CE = {"Wilmslow Dean Row": {"8EB1": 1621, "8EC1": 1089, "8ED1": 1352}, "Handforth": {"8EE1": 1638}, "Wilmslow East": {"8FA1": 1130, "8FE1": 859, "8FF1": 1296},
      "Wilmslow West and Chorley": {"8FB1": 1160, "8FBR": 1440, "8FC1": 1319, "8FG1": 1564, "8FH1": 770, "8FHR": 1201, "8FJ1": 178}}
# The Commission's electors in the new wards: Cheshire East final report, Appendix A, rows 43 and 45; Somerset, row 18.
EAST, WEST, SOUTH = 8460, 8156, 5232
# Somerset Council's workbook: electors of the old division that are certainly in the new one. Highbridge South takes Highbridge 2
# (3,046), Alstone (190) and so 591 of Highbridge 1's 1,913, to reach the Commission's 3,827 in row 44.
SOUTH_OLD = 2268 + 782 + (1913 - (3827 - 3046 - 190))


def splits():
    """The three wards whose make-up is set here, as shares of the new ward's electors."""
    e = {(o, d): n for o, x in CE.items() for d, n in x.items()}
    whole_east = [("Wilmslow Dean Row", d) for d in CE["Wilmslow Dean Row"]] + [("Handforth", "8EE1"), ("Wilmslow East", "8FE1"), ("Wilmslow East", "8FF1")]
    part = EAST - sum(e[k] for k in whole_east)  # the part of 8FC1 that moves east
    west = {"Wilmslow East": e["Wilmslow East", "8FA1"], "Wilmslow West and Chorley": sum(CE["Wilmslow West and Chorley"].values()) - part}
    assert 0 < part < 1319 and abs(sum(west.values()) - WEST) <= 1, (part, west)
    east = {"Wilmslow West and Chorley": part}
    for o, d in whole_east:
        east[o] = east.get(o, 0) + e[o, d]
    south = {"Highbridge & Burnham South": SOUTH_OLD, "Burnham on Sea North": SOUTH - SOUTH_OLD}
    share = lambda x: {k: n / sum(x.values()) for k, n in x.items()}
    return {"cheshire-east/wilmslow-east-and-dean-row": (share(east), east), "cheshire-east/wilmslow-west": (share(west), west),
            "somerset/burnham-on-sea-south-and-highbridge-north": (share(south), south)}


def lanes(candidates):
    out = dict.fromkeys(LANES, 0)
    for c in candidates:
        out[pool_party(c["party_canonical"])] += c["votes"]
    n = sum(out.values())
    stood = {pool_party(c["party_canonical"]) for c in candidates}
    return {p: v / n for p, v in out.items()}, {p: p in stood for p in LANES}


def dataset():
    """The repaired dataset with the last corrected results brought into line, its ward lags worked out again."""
    if sha256(m.DATA) != m.NEW_SHA[m.DATA.name]:
        raise SystemExit("STOP: the dataset is not the repaired one")
    ds = pd.read_pickle(m.DATA)  # this folder's own cache, hash checked
    again, _ = lagged(ds)
    if [c for c in ds.columns if not same(ds[c], again[c])]:
        raise SystemExit("STOP: the steps do not return the present dataset")
    may, fixed = read_json(RESULTS)["by_ballot"], read_json(CORRECTIONS)["corrections"]
    at = {b: i for i, b in enumerate(ds.ballot_paper_id)}
    df, rows, absent = ds.copy(), {}, []
    for b in sorted(fixed):
        if b not in at:
            absent.append(b)
            continue
        share, stood = lanes(may[b]["candidates"])
        old = {p: float(np.nan_to_num(ds.at[at[b], f"s_{LANE_KEY[p]}"])) for p in LANES}
        if max(abs(old[p] - share[p]) for p in LANES) < 1e-6:
            continue
        for p in LANES:
            df.at[at[b], f"s_{LANE_KEY[p]}"], df.at[at[b], f"stood_{LANE_KEY[p]}"] = share[p], stood[p]
        df.at[at[b], "n_standing"] = sum(stood.values())
        rows[b] = {"before": {p: round(100 * old[p], 2) for p in LANES}, "after": {p: round(100 * share[p], 2) for p in LANES}}
    df, prev = lagged(df)
    ids, later = {at[b] for b in rows}, []
    for n, p in prev.items():
        if p.name in ids:
            later.append(df.at[n, "ballot_paper_id"])
            for k in KEYS:
                df.at[n, f"prev_s_{k}"] = p[f"s_{k}"]
    allowed = {f"{a}_{k}" for a in ("s", "stood", "prev_rel", "prev_s") for k in KEYS} | {"n_standing"}
    if extra := {c for c in ds.columns if not same(ds[c], df[c])} - allowed:
        raise SystemExit(f"STOP: columns moved that should not: {extra}")
    return df, rows, absent, later


def build():
    LOCK.mkdir(exist_ok=True)
    df, rows, absent, later = dataset()
    df.to_pickle(LOCK / "bridge_level_dataset.pkl")
    folder = LOCK / "reading"
    folder.mkdir(exist_ok=True)
    three = splits()
    for f in sorted(READING.glob("*.json")):
        j = read_json(f)
        for i, (share, _) in three.items():
            if i in j:
                j[i]["parts"] = share
        (folder / f.name).write_text(json.dumps(j))
    burnham = "somerset/burnham-on-sea-south-and-highbridge-north"
    (folder / "one-of-the-306.json").write_text(json.dumps({burnham: {"parts": three[burnham][0]}}))
    lib = ie.second_reading(folder)
    path = LOCK / "redrawn.json"
    path.write_text(json.dumps(lib, sort_keys=True))
    r = {"status": "RESEARCH, UNPUBLISHED. Inputs for the lock, not a forecast.", "spec": "docs/preregistration-2027.md, addendum, B3 and D",
         "results_brought_into_line": rows, "corrected_but_not_in_the_dataset": absent, "later_contests_whose_previous_result_changes": later,
         "splits": {i: {"electors": n, "shares": {k: round(x, 4) for k, x in s.items()}} for i, (s, n) in three.items()},
         "sha256": {"dataset before": m.NEW_SHA[m.DATA.name], "dataset after": sha256(LOCK / "bridge_level_dataset.pkl"),
                    "redrawn library before": m.t3.LIBRARY_SHA, "redrawn library after": sha256(path)}}
    SUMMARY.write_text(json.dumps(r, indent=1) + "\n")
    print(json.dumps(r, indent=1))


def refit(which):
    tmp = LOCK / f"refit-{which}"
    tmp.mkdir(exist_ok=True)
    rr, v, t3 = m.rr, m.v, m.t3
    (tmp / "may-2026-corrected.json").write_bytes(m.corrected_results())
    v.MAY26_ACTUALS = t3.agg.MAY26_ACTUALS = tmp / "may-2026-corrected.json"
    show = lambda p: subprocess.run(["git", "show", f"{LISTS_AT}:data/identity/{p}"], cwd=REPO, capture_output=True, check=True).stdout
    lists = {}
    for name in ("WARDS", "COUNCILS"):
        old = getattr(v, name)
        lists[name] = tmp / f"then-{old.name}"
        lists[name].write_bytes(show(old.name))
        v.HASHES.pop(old, None)
        setattr(v, name, lists[name])
        v.HASHES[lists[name]] = sha256(lists[name])
    v.HASHES.pop(v.BASE)
    v.BASE = m.DATA if which == "stored" else LOCK / "bridge_level_dataset.pkl"
    v.HASHES[v.BASE] = sha256(v.BASE)
    lib = read_json(LOCK / "redrawn.json" if which == "all" else t3.LIBRARY)
    original = read_json(t3.LIBRARY)["wards"]
    changed = set(original) - set(read_json(ie.REVIEWED)["wards"])
    if which == "all":
        for i in rr.redrawn:  # the one reviewed ward set here on purpose
            if lib["wards"][i]["parts"] != original[i]["parts"]:
                rr.redrawn[i] = lib["wards"][i]
                changed.add(i)
    before = read_json(REPO / "data/forecasts/research/wards-2027-trial-3-repaired.json")
    before["wards"] = [w for w in before["wards"] if w["id"] not in changed]
    if which != "stored":
        # trial 3 stops when any ward moves over 5 points. That guard is for a rerun in which nothing should move; here
        # the moves are what is being measured, and are printed below, so it is left one ward to look at.
        before["wards"] = [w for w in before["wards"] if w["forecast"]][:1]
    t3.SECOND = tmp / "unchanged.json"
    t3.SECOND.write_text(json.dumps(before))
    rel = v.rel
    v.rel = lambda p: p.name if str(p).startswith(str(rr.STORE)) else rel(p)
    out = ie.fit(lib, tmp / "fit")
    (tmp / "mixn.json").write_text(json.dumps(out))
    c2 = {w["id"]: w["forecast"]["c2"]["shares"] for w in read_json(tmp / "fit/c2.json")["wards"] if w["forecast"]}
    (tmp / "c2.json").write_text(json.dumps(c2))
    stored = {w["id"]: w["forecast"] for w in read_json(REPO / "data/forecasts/research/wards-2027-trial-4.json")["wards"] if w["forecast"]}
    report = {}
    for name, new, key in (("mixN", out, "mixN"), ("C2", c2, "c2")):
        old = {i: s[key]["shares"] for i, s in stored.items()} if which == "stored" else read_json(LOCK / f"refit-stored/{name.lower()}.json")
        gap = {i: max(abs(new[i][p] - s[p]) for p in LANES) for i, s in old.items()}
        top = lambda s: max(s, key=s.get)
        lead = lambda s: sorted(s.values())[-1] - sorted(s.values())[-2]
        flip = [i for i, s in old.items() if top(new[i]) != top(s)]
        pct = lambda i: {p: [round(100 * s, 1), round(100 * new[i][p], 1)] for p, s in old[i].items() if max(s, new[i][p]) > .05}
        report[name] = {"against": "the stored fourth trial" if which == "stored" else "the same code with neither fix", "wards": len(old), "first_party_changes": len(flip), "of_which_in_the_125_wards": sum(i in changed for i in flip),
                        "largest_lead_among_them": round(100 * max([lead(old[i]) for i in flip], default=0), 1), "moves": {"median": round(100 * float(np.median(list(gap.values()))), 2), "largest": round(100 * max(gap.values()), 2), "over_2_points": sum(g > .02 for g in gap.values()), "over_5_points": sum(g > .05 for g in gap.values())},
                        "mean_share": {p: [round(100 * float(np.mean([x[i][p] for i in old])), 2) for x in (old, new)] for p in LANES}, "furthest": {i: pct(i) for i in sorted(gap, key=gap.get)[-5:]}, "set_here": {i: pct(i) for i in splits()}}
    r = read_json(SUMMARY)
    r.setdefault("refit", {})[which] = report
    SUMMARY.write_text(json.dumps(r, indent=1) + "\n")
    print(json.dumps(report, indent=1))


if __name__ == "__main__":
    build() if sys.argv[1] == "build" else refit(sys.argv[2])
