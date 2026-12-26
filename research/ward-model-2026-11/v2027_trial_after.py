"""Is the trial's shift between parties believable? Checks made after the trial was run (V2027_TRIAL.md).

    uv run python v2027_trial_after.py

Nothing is fitted. Reads the committed outputs of the filled history test and the trial.
Output: results/v2027_trial_after.json
"""
import json
from collections import Counter

import numpy as np
import pandas as pd

import january_fit as jf
from bridge_level_fit import KEYS
from common import CACHE, LANES, LANE_KEY, MAY26, OUT, REPO, read_json
from fit_predict import SEED
from v2027_trial import latest_results

LANE = {LANE_KEY[p]: p for p in LANES}


def main():
    f = pd.read_csv(OUT / "filled_forecasts.csv", keep_default_na=False)
    ds = pd.read_pickle(jf.BASE).drop_duplicates("ballot_paper_id").set_index("ballot_paper_id")
    h = pd.read_pickle(CACHE / "filled/history.pkl").set_index(["gss", "date"])
    a = f[(f.test == "A") & (f.aged_from != "")].reset_index(drop=True)
    act = ds.loc[a.ballot_paper_id, [f"s_{k}" for k in KEYS]].fillna(0).to_numpy(dtype=float)
    won = np.array(KEYS)[act.argmax(axis=1)]
    ref_before = np.array([bool(h.at[(g, d), "stood_ref"]) for g, d in zip(a.gss, a.aged_from)])

    def bias(mask, arm):
        sh = a.loc[mask, [f"{arm}_{k}" for k in KEYS]].astype(float).to_numpy()
        lead = a.loc[mask, f"{arm}_lead_{SEED}"].to_numpy()
        return {"wards": int(mask.sum()), "called": int((lead == won[mask]).sum()),
                "lanes": {LANE[k]: {"named_first": int((lead == k).sum()), "won": int((won[mask] == k).sum()),
                                     "right_when_named": round(float((won[mask][lead == k] == k).mean()), 3) if (lead == k).any() else None,
                                     "mean_forecast_less_actual_pp": round(100 * float((sh[:, j] - act[mask][:, j]).mean()), 2)} for j, k in enumerate(KEYS)}}

    t = read_json(REPO / "data/forecasts/research/wards-2027-trial.json")
    w = [x for x in t["wards"] if x["forecast"]]
    fw = [x for x in w if x.get("history_filled")]
    raw = {x["id"]: x for x in read_json(REPO / "data/identity/wards-2027.json")["wards"]}
    last = latest_results([raw[x["id"]] for x in fw])
    lead = lambda x: x["forecast"]["c2"]["leader"]
    prev = {x["id"]: LANE[max(last[x["id"]][1], key=last[x["id"]][1].get)] for x in fw}
    out = {
        "may_2026_history_3_5_years_or_older": {
            "reform_uk_did_not_stand_last_time": {arm: bias(~ref_before, arm) for arm in ("blank", "aged")},
            "reform_uk_stood_last_time": {arm: bias(ref_before, arm) for arm in ("blank", "aged")}},
        "trial_filled_wards": {
            "wards": len(fw), "reform_uk_stood_last_time": sum(last[x["id"]][2]["ref"] for x in fw),
            "last_winner": dict(Counter(prev.values())), "named_first": dict(Counter(lead(x) for x in fw)),
            "same_party_as_last_time": sum(lead(x) == prev[x["id"]] for x in fw),
            "mean_share_last_time": {p: round(float(np.mean([last[x["id"]][1][LANE_KEY[p]] for x in fw])), 4) for p in LANES},
            "mean_share_forecast": {p: round(float(np.mean([x["forecast"]["c2"]["shares"][p] for x in fw])), 4) for p in LANES},
            "reform_uk_second": sum(sorted(x["forecast"]["c2"]["shares"], key=x["forecast"]["c2"]["shares"].get)[-2] == "Reform UK" for x in fw),
            "lead_under_5_points": sum((lambda s: s[-1] - s[-2] < .05)(sorted(x["forecast"]["c2"]["shares"].values())) for x in fw)},
        "trial_wards_with_history": {"wards": len(w) - len(fw), "named_first": dict(Counter(lead(x) for x in w if not x.get("history_filled")))},
    }
    seats = Counter()
    for x in w:
        if x["seats_up"] is not None:
            seats[lead(x)] += x["seats_up"]
    out["seats_recounted"] = dict(seats)
    (OUT / "v2027_trial_after.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
