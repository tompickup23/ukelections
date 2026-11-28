"""Score B1 once against R (PR 222's A2) under BYARM_SPEC.md; writes results/byarm_summary.json.

  uv run python byarm_score.py

First verifies R: the cached A2 run record (dataset and settings hashes, members, jobs, cuts,
exact C2 reproduction) and, rescored with averaging_score.score_set, A2's leaders, wards forecast
and share error in all nine sets of results/averaging_summary.json. Stops if either differs.

Then scores C2, R and B1 on R's 13,365 original rows (12,175 May wards and 1,190 by-elections),
by ballot id, with score.score_arm and score.Mapper as every earlier study; and B1 alone on its
added May 2023 and May 2026 rows.

Input (this folder's own research caches; not untrusted data):
  cache/averaging/corrected/averaging_predictions.pkl and averaging_predictions_run.json (R, C2)
  cache/byarm/byarm_predictions.pkl and byarm_run.json (B1)
  cache/rebuild/corrected/fit_meta.pkl (the lane spreads for the common mapper)
"""
from __future__ import annotations

import json
import sys

import numpy as np
import pandas as pd

from averaging_score import score_set
from bridge_level_fit import SCHEDULED
from common import CACHE, HERE, LANES, LANE_KEY
from rolling_score import arm_from
from score import Mapper, score_arm, top

A2_DIR = HERE / "cache" / "averaging" / "corrected"
B1_DIR = CACHE / "byarm"
CORRECTED_SHA = "3393cfdba3437f46ad2f2b8485e1621b8a38d4c5605ee33c4c4cd9be38de53a8"
FIT_META_SHA = "936d07ee4d9004d1cdd811796f60dbfb1b22a723e7575789b56292c287ac67ad"
ARMS = ["c2", "a2", "b1"]
NAME = {"c2": "C2", "a2": "R", "b1": "B1"}
YEAR = {d: d[:4] for d in SCHEDULED}
RECENT = ["2025H2", "2026H1", "2026H2"]
FROM_RECENT = "2025-07-01"
AFTER_MAY26 = "2026-05-07"


def half(date: str) -> str:
    return f"{date[:4]}{'H1' if date[5:7] <= '06' else 'H2'}"


def verify_r(mapper):
    run = json.loads((A2_DIR / "averaging_predictions_run.json").read_text())
    want = {"polls": "corrected", "members": 8, "lane_jobs": 490, "cuts": 91, "c2_reproduced_exactly": True}
    bad = {k: run.get(k) for k, v in want.items() if run.get(k) != v}
    if run["input_sha256"]["bridge_level_dataset.pkl"] != CORRECTED_SHA or run["input_sha256"]["fit_meta.pkl"] != FIT_META_SHA:
        bad["input_sha256"] = run["input_sha256"]
    if "a2" not in run["arms"]:
        bad["arms"] = run["arms"]
    # Our own cache, written by averaging_fit.py.
    df = pd.read_pickle(A2_DIR / "averaging_predictions.pkl").set_index("ballot_paper_id")
    scored, _, _ = score_set(df, ["c2", "a2"], mapper)
    summ = json.loads((HERE / "results/averaging_summary.json").read_text())["scores"]["corrected"]
    diffs = {}
    for s, v in summ.items():
        for a in ("c2", "a2"):
            mine = {k: scored[s]["arms"][a][k] for k in ("leader_correct", "wards", "wards_forecast", "share_mae_pp_all_lanes")}
            if mine != v["arms"][a]:
                diffs[f"{s}/{a}"] = {"rescored": mine, "summary": v["arms"][a]}
    out = {"run_record_ok": not bad, "run_record_differences": bad, "sets_checked": len(summ),
           "rescore_equals_summary": not diffs, "rescore_differences": diffs}
    print("R verification:", json.dumps(out), flush=True)
    if bad or diffs:
        sys.exit("STOP: R's cached forecasts do not verify; refit with averaging_fit.py --polls corrected (BYARM_SPEC.md)")
    return df, out


def lean(m):
    return {k: m[k] for k in ("wards", "wards_forecast", "leader_correct", "leader_accuracy", "share_mae_pp_all_lanes", "brier_common")}


def main():
    # Frozen settings file from the rebuild cache (our own research output).
    fit_meta = pd.read_pickle(CACHE / "rebuild" / "corrected" / "fit_meta.pkl")
    mapper = Mapper({p: fit_meta["lanes"][p]["oof_logit_resid_sd"] for p in LANES})
    r_df, r_check = verify_r(mapper)

    # Our own cache, written by byarm_fit.py.
    b1 = pd.read_pickle(B1_DIR / "byarm_predictions.pkl").set_index("ballot_paper_id")
    b1_run = json.loads((B1_DIR / "byarm_run.json").read_text())
    assert b1.index.is_unique and r_df.index.is_unique
    missing = sorted(set(r_df.index) - set(b1.index))
    if missing:
        sys.exit(f"STOP: {len(missing)} of R's rows have no B1 row, for example {missing[:3]}")
    df = r_df.copy()
    for k in [LANE_KEY[p] for p in LANES]:
        df[f"b1_{k}"] = b1.loc[df.index, f"b1_{k}"]
        if not np.array_equal(b1.loc[df.index, f"s_{k}"].to_numpy(float), df[f"s_{k}"].to_numpy(float), equal_nan=True):
            sys.exit(f"STOP: B1 and R disagree on the actual {k} share of some original row")

    act = {i: {p: float(r[f"s_{LANE_KEY[p]}"]) for p in LANES} for i, r in df.iterrows()}
    lead = {i: top(act[i]) for i in df.index}
    called = {a: arm_from(df, a) for a in ARMS}
    sched, by = df[~df.is_by.astype(bool)], df[df.is_by.astype(bool)]
    sets = {f"may_{YEAR[d]}": list(sched[sched.date == d].index) for d in SCHEDULED}
    sets["may_pooled_six"] = list(sched[sched.date.isin(SCHEDULED)].index)
    sets["may_pooled_five_without_2026"] = list(sched[sched.date.isin(SCHEDULED[:-1])].index)
    sets["byelections_all"] = list(by.index)
    for h in sorted(set(by.date.map(half))):
        sets[f"byelections_{h}"] = list(by[by.date.map(half) == h].index)
    sets["byelections_from_2025-07-01"] = list(by[by.date >= FROM_RECENT].index)
    sets["byelections_after_2026-05-07"] = list(by[by.date > AFTER_MAY26].index)
    full = {s: {a: score_arm(ids, called[a], act, lead, mapper) for a in ARMS} for s, ids in sets.items()}
    scores = {s: {"rows": len(sets[s]), "arms": {NAME[a]: lean(full[s][a]) for a in ARMS}} for s in sets}

    def lc(s, a):
        return full[s][a]["leader_correct"]

    def mae(s, a):
        return full[s][a]["share_mae_pp_all_lanes"]

    # ---- pass rules, B1 against R
    B, P = "byelections_all", "byelections_from_2025-07-01"
    rule2 = {h: {"R": lc(f"byelections_{h}", "a2"), "B1": lc(f"byelections_{h}", "b1"), "rows": len(sets[f"byelections_{h}"]),
                 "holds": lc(f"byelections_{h}", "b1") >= lc(f"byelections_{h}", "a2") - 2} for h in RECENT}
    rules = {
        "rule_1_all_1190_beats_R_on_leaders_and_share_error": {
            "R": {"leaders": lc(B, "a2"), "share_error": mae(B, "a2")}, "B1": {"leaders": lc(B, "b1"), "share_error": mae(B, "b1")},
            "holds": lc(B, "b1") > lc(B, "a2") and mae(B, "b1") < mae(B, "a2")},
        "rule_2_each_half_year_from_2025H2_no_worse_than_R_by_more_than_2": {"per_half_year": rule2, "holds": all(v["holds"] for v in rule2.values())},
        "rule_3_from_2025-07-01_leaders_at_least_R_and_share_error_no_higher": {
            "rows": len(sets[P]), "R": {"leaders": lc(P, "a2"), "share_error": mae(P, "a2")}, "B1": {"leaders": lc(P, "b1"), "share_error": mae(P, "b1")},
            "holds": lc(P, "b1") >= lc(P, "a2") and mae(P, "b1") <= mae(P, "a2")},
    }
    passed = all(r["holds"] for r in rules.values())

    # ---- reported: called first against led, by lane, after 7 May 2026; Reform UK from July 2025
    def lanes_table(s):
        return {p: {"led": full[s]["c2"]["by_party"][p]["actual_leads"],
                    **{f"called_first_{NAME[a]}": full[s][a]["by_party"][p]["called_leads"] for a in ARMS},
                    **{f"signed_share_error_{NAME[a]}": full[s][a]["by_party"][p]["signed_bias_pp"] for a in ARMS}} for p in LANES}

    changed = {}
    for s in [k for k in sets if k.startswith("byelections_20")] + ["byelections_all"]:
        ids = sets[s]
        changed[s] = sum(1 for i in ids if called["a2"].get(i, {}).get("leader") != called["b1"].get(i, {}).get("leader"))

    # ---- B1 alone on its added May rows
    add = b1[~b1.index.isin(df.index) & ~b1.is_by.astype(bool)]
    act_b = {i: {p: float(r[f"s_{LANE_KEY[p]}"]) for p in LANES} for i, r in add.iterrows()}
    lead_b = {i: top(act_b[i]) for i in add.index}
    called_b = arm_from(add, "b1")
    added = {}
    for d in ("2023-05-04", "2026-05-07"):
        ids = list(add[add.date == d].index)
        added[f"may_{d[:4]}_added_rows"] = {"rows": len(ids), "B1": lean(score_arm(ids, called_b, act_b, lead_b, mapper))}

    out = {"spec": "BYARM_SPEC.md", "verdict": "pass" if passed else "fail", "rules": rules,
           "r_verification": r_check, "b1_run": b1_run,
           "scores": scores, "added_rows_b1_only": added,
           "lanes_after_2026-05-07": {"rows": len(sets["byelections_after_2026-05-07"]), "lanes": lanes_table("byelections_after_2026-05-07")},
           "lanes_from_2025-07-01": {"rows": len(sets[P]), "lanes": lanes_table(P)},
           "leaders_differing_R_vs_B1": changed}
    path = HERE / "results" / "byarm_summary.json"
    path.write_text(json.dumps(out, indent=1, default=float) + "\n")
    for s, v in scores.items():
        print(s, v["rows"], {a: (m["leader_correct"], m["share_mae_pp_all_lanes"]) for a, m in v["arms"].items()})
    print(json.dumps(rules, indent=1))
    print("verdict:", out["verdict"], "; wrote", path)


if __name__ == "__main__":
    main()
