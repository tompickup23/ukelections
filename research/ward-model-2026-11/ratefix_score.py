"""Score RATEFIX_SPEC.md: the checks, the stress test and the pass rules.

    uv run python ratefix_score.py     # reads cache/ratefix/, writes results/repaired/ratefix_results.json
"""
import json
import numpy as np
import pandas as pd
from bridge_level_fit import KEYS, SCHEDULED
from common import OUT
from ratefix_fit import SEEDS, WORK

ARMS = ["C0", "C2", "A", "B", "C"]
RES = OUT / "repaired"
EARLIER = SCHEDULED[:-1]


def table(sh):
    return np.nan_to_num(np.column_stack([sh[k] for k in KEYS]), nan=0.0)


def score(sh, actual):
    f, t = table(sh), table(actual)
    has = f.sum(1) > 0
    lead = np.where(has, f.argmax(1), -1)
    live = has[:, None] & ((f != 0) | (t != 0))
    ref = live[:, 0]
    return {"called": int((lead == t.argmax(1)).sum()), "err": float(np.abs(f - t)[live].sum() * 100), "n": int(live.sum()),
            "reform_first": int((lead == 0).sum()), "reform_bias": float((f - t)[:, 0][ref].mean() * 100) if ref.any() else None}, lead


def main():
    P = pd.read_pickle(WORK / "scheduled.pkl")  # written by ratefix_fit.py
    old = json.loads((RES / "bridge_level_summary.json").read_text())["sets"]
    wards = {d: len(P[d]["ids"]) for d in SCHEDULED}
    tab, lead = {}, {}
    london = np.array([r == "London" for r in P["jan"]["region"]])
    for key in [*SCHEDULED, "jan"]:
        o = P[key]
        for arm in ARMS:
            runs = []
            for s in SEEDS:
                sh, act = o["arms"][arm, s], o["actual"]
                if key == "jan":
                    sh, act = {k: v[~london] for k, v in sh.items()}, {k: v[~london] for k, v in act.items()}
                r, l = score(sh, act)
                runs.append(r)
                if s == SEEDS[0]:
                    lead[key, arm] = l
            tab[key, arm] = {"called_by_seed": [r["called"] for r in runs], "called": int(np.median([r["called"] for r in runs])),
                             "err": float(np.mean([r["err"] for r in runs])), "n": runs[0]["n"], "share_error": round(float(np.mean([r["err"] / r["n"] for r in runs])), 3),
                             "reform_first": runs[0]["reform_first"], "reform_bias": runs[0]["reform_bias"]}
    # ---- checks, before anything is printed
    for d in SCHEDULED:
        for arm, a in (("C0", "c0"), ("C2", "c2")):
            want = old[f"scheduled_{d[:4]}"]["arms"][a]["leader_correct"]
            if tab[d, arm]["called_by_seed"][0] != want:
                raise SystemExit(f"STOP: {arm} {d} gives {tab[d, arm]['called_by_seed'][0]}, stored {want}")
    if tab["jan", "C2"]["called_by_seed"][0] != 1345 or int((~london).sum()) != 1940:
        raise SystemExit(f"STOP: January C2 {tab['jan', 'C2']['called_by_seed']}, wards {int((~london).sum())}")
    print("checks passed")

    stress = {}
    for d in SCHEDULED:
        for (arm, name), (sh, changed) in P[d]["stress"].items():
            f = table(sh)
            new = np.where(f.sum(1) > 0, f.argmax(1), -1)
            keep = ~changed
            act = table(P[d]["actual"]).argmax(1)
            stress.setdefault(arm, {}).setdefault(d, {})[name] = {
                "moved": int((new != lead[d, arm])[keep].sum()), "of": int(keep.sum()),
                "called_change": int((new == act)[keep].sum() - (lead[d, arm] == act)[keep].sum())}

    six = {a: sum(tab[d, a]["called"] for d in SCHEDULED) for a in ARMS}
    five = {a: sum(tab[d, a]["called"] for d in EARLIER) for a in ARMS}
    mae6 = {a: sum(tab[d, a]["err"] for d in SCHEDULED) / sum(tab[d, a]["n"] for d in SCHEDULED) for a in ARMS}
    n5 = sum(wards[d] for d in EARLIER)
    rules = {}
    for a in ("C2", "A", "B", "C"):
        diff0 = {d: tab[d, a]["called"] - tab[d, "C0"]["called"] for d in SCHEDULED}
        worst = max(((c["moved"] / c["of"], d, n) for d, cs in stress[a].items() for n, c in cs.items()))
        r = {"1_steady": worst[0] <= 0.01,
             "2_earlier": five[a] >= five["C2"] - 0.005 * n5,
             "3_no_bad_year": all(tab[d, a]["called"] >= tab[d, "C2"]["called"] - 0.01 * wards[d] for d in EARLIER),
             "4_against_C0": six[a] > six["C0"] and mae6[a] <= mae6["C0"] and sum(v >= 0 for v in diff0.values()) >= 4 and all(v >= -0.01 * wards[d] for d, v in diff0.items()),
             "5_january": tab["jan", a]["called"] >= tab["jan", "C2"]["called"] - 19.4}
        by = WORK / f"byelections_{a}.pkl"
        if a != "C2" and by.exists():
            b = pd.read_pickle(by)
            s, _ = score(b["shares"], b["actual"])
            e2 = old["byelections_all"]["arms"]["c2"]
            r["byelections"] = {"called": s["called"], "of": len(b["ids"]), "share_error": round(s["err"] / s["n"], 3), "c2_called": e2["leader_correct"], "c2_share_error": e2["share_mae_pp_all_lanes"]}
            r["6_byelections_called"] = s["called"] >= e2["leader_correct"] - 11.9
            r["7_byelections_error"] = s["err"] / s["n"] <= e2["share_mae_pp_all_lanes"] + 0.05
        r["worst_stress"] = {"share_of_wards": round(worst[0], 4), "election": worst[1], "case": worst[2]}
        flags = [v for k, v in r.items() if k[0].isdigit()]
        r["passes"] = len(flags) == 7 and all(flags)
        rules[a] = r
    out = {"spec": "RATEFIX_SPEC.md", "seeds": SEEDS, "wards": wards, "january_wards": 1940,
           "scores": {f"{k}": {a: {x: v for x, v in tab[k, a].items() if x not in ("err", "n")} for a in ARMS} for k in [*SCHEDULED, "jan"]},
           "six": six, "earlier_five": five, "share_error_six": {a: round(v, 3) for a, v in mae6.items()}, "rules": rules, "stress": stress}
    (RES / "ratefix_results.json").write_text(json.dumps(out, indent=1, default=float) + "\n")
    for k in [*SCHEDULED, "jan"]:
        print(k, {a: (tab[k, a]["called_by_seed"], tab[k, a]["share_error"]) for a in ARMS})
    print("six", six, "five", five, "err", {a: round(v, 3) for a, v in mae6.items()})
    for a, r in rules.items():
        print(a, json.dumps(r))


if __name__ == "__main__":
    main()
