"""mixN beside C2 on the 2027 wards, and expected rates for the draft addendum (V2027_MIXN_SPEC.md).

    uv run python v2027_mixn_compare.py     # after v2027_mixn.py check and run

The rates are arithmetic on May 2026 scores, as in addendum_evidence.mjs, whose C2 and U1 figures must be reproduced first.
"""
import json
from collections import Counter, defaultdict

import numpy as np
import pandas as pd

from common import LANES, OUT, REPO, read_json

R = OUT / "repaired"
LANCS = set("blackburn-with-darwen blackpool burnley chorley fylde hyndburn lancaster pendle preston ribble-valley rossendale south-ribble west-lancashire wyre".split())
TYPES, GROUPS, ARMS = ["metropolitan", "no_anchor", "anchored"], ["held", "filled", "none", "redrawn"], ["mixN", "c2", "u1"]


def compare(ws, name):
    first = lambda m: {p: sum(w["seats_up"] for w in ws if w["forecast"][m]["leader"] == p) for p in LANES}
    wards = lambda m: {p: sum(w["forecast"][m]["leader"] == p for w in ws) for p in LANES}
    mean = lambda m: {p: round(100 * float(np.mean([w["forecast"][m]["shares"][p] for w in ws])), 1) for p in LANES}
    return {"area": name, "wards": len(ws), "seats": sum(w["seats_up"] for w in ws),
            "leader_changed": sum(w["forecast"]["c2"]["leader"] != w["forecast"]["mixN"]["leader"] for w in ws),
            "seats_to_party_first": {m: first(m) for m in ("c2", "mixN")}, "wards_first": {m: wards(m) for m in ("c2", "mixN")}, "mean_share": {m: mean(m) for m in ("c2", "mixN")}}


def main():
    doc = read_json(REPO / "data/forecasts/research/wards-2027-trial-4.json")
    ver = [w for w in doc["wards"] if w["block"] == "verified"]
    fc = [w for w in ver if w["forecast"]]
    out = {"status": "RESEARCH, UNPUBLISHED", "all": compare(fc, "all"), "lancashire": compare([w for w in fc if w["council_slug"] in LANCS], "Lancashire"),
           "lancashire_by_council": {c: compare([w for w in fc if w["council_slug"] == c], c) for c in sorted(LANCS & {w["council_slug"] for w in fc})}}
    flips = Counter((w["forecast"]["c2"]["leader"], w["forecast"]["mixN"]["leader"]) for w in fc)
    out["leader_c2_to_mixN"] = {f"{a} to {b}": n for (a, b), n in flips.most_common() if a != b}
    gap = lambda w: (lambda s: s[-1] - s[-2])(sorted(w["forecast"]["c2"]["shares"].values()))
    ch = [w for w in fc if w["forecast"]["c2"]["leader"] != w["forecast"]["mixN"]["leader"]]
    out["median_c2_lead_points"] = {"changed": round(100 * float(np.median([gap(w) for w in ch])), 1), "all": round(100 * float(np.median([gap(w) for w in fc])), 1)}

    old = read_json(R / "addendum_evidence.json")
    chk = pd.read_csv(R / "v2027_mixn_check_wards.csv")
    u = pd.read_csv(OUT / "january_u1_wards.csv").set_index("ballot_paper_id")
    chk["type"], chk["council"] = u.council_type.reindex(chk.ballot_paper_id).to_numpy(), chk.ballot_paper_id.str.split(".").str[1]
    tab = defaultdict(lambda: [0, 0, 0, 0])
    for r in chk.itertuples():
        x = tab[r.type, r.council, r.group]
        x[0], x[1], x[2] = x[0] + 1, x[1] + r.mixn_right, x[2] + r.c2_right
    # U1's counts by type and group are the stored ones
    total = {(g, t): np.sum([v for (tt, _, gg), v in tab.items() if tt == t and gg == g] or [[0, 0, 0, 0]], axis=0) for g in GROUPS for t in TYPES}
    for g in GROUPS:
        for t in TYPES:
            s = old["by_type"].get(f"{g}|{t}", [0, 0, 0])
            assert s[:2] == [total[g, t][0], total[g, t][2]], (g, t, s, total[g, t])
    cells = {t: Counter() for t in TYPES}
    for t in TYPES:
        cells[t].update(old["cells_2027"][t])
    blank = sum(cells[t]["blank"] for t in TYPES)

    def rates(tot):
        s, n = np.zeros(2), 0
        for t in TYPES:
            for g in GROUPS:
                if cells[t][g]:
                    x = sum(tot[g, y] for y in TYPES) if g == "redrawn" else tot[g, t]
                    s, n = s + cells[t][g] * x[1:3] / x[0], n + cells[t][g]
        return np.concatenate([100 * s / n, 100 * s / (n + blank)])

    pt = rates(total)
    assert round(pt[1], 1) == old["covered_wards_pct"]["c2"] and round(pt[3], 1) == old["whole_list_pct"]["c2"], pt
    rng, by = np.random.default_rng(20261228), {t: sorted({c for tt, c, _ in tab if tt == t}) for t in TYPES}
    A = {(g, t): np.array([tab.get((t, c, g), [0, 0, 0, 0]) for c in by[t]], float) for g in GROUPS for t in TYPES}
    D = []
    for _ in range(10_000):
        w = {t: rng.multinomial(len(by[t]), np.full(len(by[t]), 1 / len(by[t]))) for t in TYPES}
        r = rates({(g, t): w[t] @ A[g, t] for g in GROUPS for t in TYPES})
        D.append(r[2] - r[3])
    out["expected_rates_pct"] = {"covered": {"mixN": round(pt[0], 1), "c2": round(pt[1], 1), "u1": old["covered_wards_pct"]["u1"]},
                                 "whole_list": {"mixN": round(pt[2], 1), "c2": round(pt[3], 1), "u1": old["whole_list_pct"]["u1"]},
                                 "mixN_less_c2_whole_list": [round(pt[2] - pt[3], 1), *[round(float(x), 1) for x in np.percentile(D, [2.5, 97.5])]]}
    (R / "v2027_trial4.json").write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n")
    print(json.dumps({k: x for k, x in out.items() if k != "lancashire_by_council"}, indent=0))
    for c, x in out["lancashire_by_council"].items():
        print(c, x["wards"], {m: {p[:6]: n for p, n in y.items() if n} for m, y in x["wards_first"].items()})


if __name__ == "__main__":
    main()
