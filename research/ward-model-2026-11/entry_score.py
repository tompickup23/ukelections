"""Score arms R, H and E of ENTRY_SPEC.md once; write results/entry_results.json.

  uv run python entry_score.py

Inputs (this folder's own research caches): cache/entry/reference/averaging_predictions.pkl (R, hash
checked and rescored against results/averaging_summary.json first), cache/entry/{H,E}/predictions.pkl
(entry_fit.py), cache/rebuild/corrected/bridge_level_dataset.pkl (entry rows by R's dataset),
cache/entry/H/bridge_level_dataset.pkl (the 268 rows H changed). Research only.
"""
from __future__ import annotations

import json
import sys

import pandas as pd

from bridge_level_fit import SCHEDULED
from common import HERE, LANE_KEY, LANES, sha256
from entry_common import (BASE_DATA, ENTRY, ENTRY_FROM, REF_PRED, YEAR, actuals, check_hashes, entry_group, mapper,
                          reform_block, sets_of, verify_reference)
from rolling_score import arm_from
from score import score_arm

YEARS = [YEAR[d] for d in SCHEDULED]
P, P5, B = "scheduled_pooled_six", "scheduled_pooled_five_without_2026", "byelections_all"


def frame_for(path, prefix):
    # Our own research cache, written by entry_fit.py.
    d = pd.read_pickle(path).set_index("ballot_paper_id")
    return d.rename(columns={f"{prefix}_{k}": f"x_{k}" for k in (LANE_KEY[p] for p in LANES)})


def rules(sc, a, b, rows):
    """ENTRY_SPEC.md rules 1 to 6, arm a against benchmark b."""
    lc = lambda s, x: sc[s][x]["leader_correct"]
    mae = lambda s, x: sc[s][x]["share_mae_pp_all_lanes"]
    per = {y: {"wards": rows[f"scheduled_{y}"], b: lc(f"scheduled_{y}", b), a: lc(f"scheduled_{y}", a),
               "difference": lc(f"scheduled_{y}", a) - lc(f"scheduled_{y}", b),
               f"{b}_mae": mae(f"scheduled_{y}", b), f"{a}_mae": mae(f"scheduled_{y}", a)} for y in YEARS}
    at_least = [y for y in YEARS if per[y]["difference"] >= 0]
    worse = [y for y in YEARS if -per[y]["difference"] > 0.01 * per[y]["wards"]]
    r = {"per_year": per,
         "rule_1_pooled_more_leaders": lc(P, a) > lc(P, b),
         "rule_2_pooled_mae_no_higher": mae(P, a) <= mae(P, b),
         "rule_3_four_of_six_years": len(at_least) >= 4,
         "rule_4_no_year_worse_than_1pct": not worse,
         "rule_5_five_mays_more_leaders_and_mae_no_higher": lc(P5, a) > lc(P5, b) and mae(P5, a) <= mae(P5, b),
         "rule_6_byelections_leaders_and_mae_no_worse": lc(B, a) >= lc(B, b) and mae(B, a) <= mae(B, b),
         "years_at_least_as_many": at_least, "years_worse_by_more_than_1pct": worse,
         "pooled_leaders": {b: lc(P, b), a: lc(P, a)}, "pooled_mae": {b: mae(P, b), a: mae(P, a)},
         "five_mays_leaders": {b: lc(P5, b), a: lc(P5, a)}, "five_mays_mae": {b: mae(P5, b), a: mae(P5, a)},
         "byelection_leaders": {b: lc(B, b), a: lc(B, a)}, "byelection_mae": {b: mae(B, b), a: mae(B, a)}}
    r["general_rules_pass"] = all(v for k, v in r.items() if k.startswith("rule_"))
    return r


def main():
    check_hashes()
    m = mapper()
    # Our own research caches, hash checked.
    R = pd.read_pickle(REF_PRED).set_index("ballot_paper_id")
    R["is_by"] = R.is_by.astype(bool)
    ok, got = verify_reference(R, m)
    if not ok:
        sys.exit(f"STOP: R does not reproduce results/averaging_summary.json: {got}")
    runs = {a: json.loads((ENTRY / a / "run.json").read_text()) for a in ("H", "E")}
    for a in ("H", "E"):
        if sha256(ENTRY / a / "predictions.pkl") != runs[a]["output_sha256"]:
            sys.exit(f"STOP: {a} predictions differ from their run record")
    H = frame_for(ENTRY / "H" / "predictions.pkl", "h")
    E = frame_for(ENTRY / "E" / "predictions.pkl", "e")
    assert sorted(H.index) == sorted(R.index) == sorted(E.index)
    H, E = H.loc[R.index], E.loc[R.index]
    act, lead = actuals(R)
    arms = {"R": arm_from(R, "a2"), "H": arm_from(H, "x"), "E": arm_from(E, "x")}
    sets = sets_of(R)

    base = pd.read_pickle(BASE_DATA).set_index("ballot_paper_id")
    hdata = pd.read_pickle(ENTRY / "H" / "bridge_level_dataset.pkl").set_index("ballot_paper_id")
    grp = entry_group(base.loc[R.index])
    changed = [i for i in R.index if int(hdata.at[i, "has_prev"]) != int(base.at[i, "has_prev"])]
    may25_26 = list(R.index[(~R.is_by) & R.date.isin(["2025-05-01", "2026-05-07"])])
    by25 = list(R.index[R.is_by & (R.date >= ENTRY_FROM)])
    sets["byelections_with_inputs_changed_by_H"] = changed
    for g in ("reform_prev", "entry", "no_prev"):
        sets[f"mays_2025_2026_{g}"] = [i for i in may25_26 if grp[i] == g]
        sets[f"byelections_from_2025-05-01_{g}"] = [i for i in by25 if grp[i] == g]
    sets["entry_pooled_from_2025-05-01"] = sets["mays_2025_2026_entry"] + sets["byelections_from_2025-05-01_entry"]
    for d in ("2025-05-01", "2026-05-07"):
        sets[f"scheduled_{d[:4]}_for_party_counts"] = sets[f"scheduled_{d[:4]}"]

    sc = {s: {a: score_arm(ids, arms[a], act, lead, m) for a in arms} for s, ids in sets.items()}
    rows = {s: len(ids) for s, ids in sets.items()}
    reform = {s: {a: reform_block(sets[s], arms[a], act, lead) for a in arms}
              for s in sets if s.startswith(("mays_2025_2026_", "byelections_from_2025-05-01_", "entry_pooled", "byelections_with"))}

    rH = rules(sc, "H", "R", rows)
    rE = rules(sc, "E", "H", rows)
    rER = rules(sc, "E", "R", rows)
    eH, eE = reform["entry_pooled_from_2025-05-01"]["H"], reform["entry_pooled_from_2025-05-01"]["E"]
    gap = lambda r: abs(r["wards_called_first"] - r["wards_won"])
    rE["rule_7a_entry_called_first_closer_to_won"] = gap(eE) < gap(eH)
    rE["rule_7b_entry_slope_closer_to_1"] = abs(eE["calibration_slope"] - 1) < abs(eH["calibration_slope"] - 1)
    rE["entry_pooled"] = {"H": eH, "E": eE}
    rE["passes"] = rE["general_rules_pass"] and rE["rule_7a_entry_called_first_closer_to_won"] and rE["rule_7b_entry_slope_closer_to_1"]
    rH["passes"] = rH["general_rules_pass"]
    if rE["passes"] and rER["general_rules_pass"]:
        chosen = "E"
    elif rH["passes"]:
        chosen = "H"
    else:
        chosen = "R"

    party = {}
    for y in ("2025", "2026"):
        ids = sets[f"scheduled_{y}"]
        party[y] = {"won": {p: sum(1 for i in ids if lead[i] == p) for p in LANES},
                    **{a: {p: sum(1 for i in ids if arms[a].get(i, {}).get("leader") == p) for p in LANES} for a in arms}}

    out = {"spec": "ENTRY_SPEC.md", "runs": runs, "reference_check": {s: list(v) for s, v in got.items()},
           "rows": rows,
           "scores": {s: {a: {k: v[a][k] for k in ("leader_correct", "wards", "wards_forecast", "share_mae_pp_all_lanes")} for a in arms} for s, v in sc.items()},
           "reform": reform, "party_called_first_vs_won": party,
           "rules_H_vs_R": rH, "rules_E_vs_H": rE, "rules_E_vs_R_general": rER, "dry_run_arm": chosen}
    path = HERE / "results" / "entry_results.json"
    path.write_text(json.dumps(out, indent=1, default=float) + "\n")
    for s in sets:
        print(f"{s:45s} {rows[s]:6d}", {a: (sc[s][a]["leader_correct"], sc[s][a]["share_mae_pp_all_lanes"]) for a in arms})
    for s, v in reform.items():
        print(s, {a: (r.get("calibration_slope"), r["wards_called_first"], r["wards_won"], r.get("signed_error_pp")) for a, r in v.items()})
    for n, r in (("H vs R", rH), ("E vs H", rE), ("E vs R", rER)):
        print(n, {k: v for k, v in r.items() if k.startswith("rule_") or k in ("passes", "general_rules_pass")})
    print("dry run arm:", chosen, "; wrote", path)


if __name__ == "__main__":
    main()
