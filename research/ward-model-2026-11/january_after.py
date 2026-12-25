"""Two descriptive figures worked out AFTER the scores of JANUARY_SPEC.md were seen.
Neither is part of the decision rule, and nothing is fitted.

1. C2 January and U1 on the common wards by the age of the ward's previous contest,
   because most 2027 wards last voted in May 2023, four years before.
2. The 2027 mix if the ward baselines already in data/identity/wards-2027-baselines.json
   were given to C2 as each ward's own history.

    uv run python january_after.py    # needs the cache for part 1

Output: results/january_after.json
"""
from __future__ import annotations

import json

import pandas as pd

from common import CACHE, LANES, LANE_KEY, OUT, REPO, read_json

K = [LANE_KEY[p] for p in LANES]
TYPES = ["metropolitan", "no_anchor", "anchored"]


def main():
    c2 = pd.read_csv(OUT / "january_c2_wards.csv").set_index("ballot_paper_id")
    u1 = pd.read_csv(OUT / "january_u1_wards.csv").set_index("ballot_paper_id")
    # This folder's own research cache; its hash is checked by january_fit.py.
    ds = pd.read_pickle(CACHE / "rebuild/corrected/bridge_level_dataset.pkl").set_index("ballot_paper_id")
    df = c2[c2.london == 0].join(u1)
    won = ds.loc[df.index, [f"s_{k}" for k in K]].to_numpy().argmax(1)
    df["jan"] = df[[f"jan_{k}" for k in K]].to_numpy().argmax(1) == won
    df["u1"] = df[[f"u1_{k}" for k in K]].to_numpy().argmax(1) == won
    df["gap"] = ds.loc[df.index, "prev_gap_years"]
    res = read_json(OUT / "january_results.json")
    if int(df.jan.sum()) != res["scores"]["jan"]["called"] or int(df.u1.sum()) != res["scores"]["u1"]["called"]:
        raise SystemExit("STOP: does not match january_results.json")

    def pair(d):
        return {"wards": len(d), "c2_january": int(d.jan.sum()), "u1": int(d.u1.sum()),
                "c2_january_pct": round(100 * d.jan.mean(), 1), "u1_pct": round(100 * d.u1.mean(), 1)}

    age = {"under 3.5 years": pair(df[df.gap < 3.5]), "3.5 years or more": pair(df[df.gap >= 3.5]), "no earlier contest": pair(df[df.gap.isna()])}

    base = {w["id"]: w["baseline"] for w in read_json(REPO / "data/identity/wards-2027-baselines.json")["wards"]}
    lacking = [w for w in read_json(REPO / "data/forecasts/research/wards-2027-dryrun.json")["wards"] if w["forecast"] and not w["previous_contest"]]
    have = pd.Series([(base.get(w["id"]) or {}).get("date", "none")[:4] for w in lacking]).value_counts().to_dict()

    cells, rate = res["mix_2027"]["cells"], res["mix_2027"]["success_rate_pct"]
    wards = {t: cells[t]["history"] + cells[t]["none"] for t in TYPES}
    covered, out = sum(wards.values()), sum(cells[t]["uncovered"] for t in TYPES)
    mix = {m: sum(wards[t] * rate[t]["with_history"][m] for t in TYPES) / covered for m in ("c2_january", "u1")}
    red = res["u1_outside_the_common_set"]["redrawn_wards"]
    doc = {
        "status": "Worked out after the scores were seen. Descriptive only; not part of the decision rule of JANUARY_SPEC.md.",
        "by_age_of_previous_contest": age,
        "covered_2027_wards_without_history_in_c2_by_year_of_baseline_in_the_repo": have,
        "mix_2027_if_every_covered_ward_had_history_pct": {
            "weighted": {k: round(v, 1) for k, v in mix.items()},
            "whole_list": {"c2_january": round(mix["c2_january"] * covered / (covered + out), 1),
                           "u1": round((mix["u1"] * covered + out * 100 * red["called"] / red["wards"]) / (covered + out), 1)},
            "note": "Rates on common wards with an earlier contest, weighted to all 3,258 covered wards. 21 of them have no baseline in the repo, so this is slightly generous."},
    }
    (OUT / "january_after.json").write_text(json.dumps(doc, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(doc, indent=1))


if __name__ == "__main__":
    main()
