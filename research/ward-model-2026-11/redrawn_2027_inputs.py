"""Model inputs for the wards redrawn for 6 May 2027 that can be built today (REDRAWN_SPEC.md). Makes no forecast.

    uv run python redrawn_2027_inputs.py

Writes redrawn-2026-12/redrawn_2027_inputs.json, outside git because the councils' figures and the archive's results
carry their own terms (REDRAWN_SOURCES.md), and results/redrawn_2027_coverage.json, which says only how each of the
438 wards is treated. The file format is in REDRAWN_RESULTS.md.
"""
from __future__ import annotations

import collections
import json
import math

import pandas as pd

import redrawn_districts
import redrawn_ny
from bridge_level_fit import KEYS
from common import OUT, REPO, UNIVERSE, sha256
from prepare import FEATURES_NUMERIC, fnum
from redrawn_backtest_build import STORE
from redrawn_leap import norm
from redrawn_parts import features, notional

COVER = 0.8
NY = "North Yorkshire Council, Interim review 2026, initial proposals; https://www.northyorks.gov.uk/sites/default/files/2026-07/Interim%20review%202026%20initial%20proposals.pdf"
STOCKTON = "The Stockton-on-Tees (Electoral Changes) Order 2023, SI 2023/1342, which replaces SI 2022/966 with the same ward names and councillor numbers; its explanatory memorandum says the corrections concern the parishes. Maps not compared."
PROFORMA = "electors by polling district and existing ward from the council's electorate workbook for the Local Government Boundary Commission for England, checked against the Commission's electors by new ward"
DISTRICTS = {"cumberland": ("Cumberland", "Cumberland Council, Interim Polling District and Polling Place Review 2026, proposals; " + PROFORMA),
             "somerset": ("Somerset", "Somerset Council, polling district review 2026, consultation schedule; " + PROFORMA),
             "westmorland-and-furness": ("Westmorland and Furness", "Commission's final recommendations report, compositions confirmed by their totals; " + PROFORMA),
             "wirral": ("Wirral", "Wirral Council, Warding and Polling District Review 2026, proposed changes by ward")}
CREWE = "Local Government Boundary Commission for England, final recommendations for Cheshire East, paragraph 52: proposal to retain the existing boundaries of Crewe St Barnabas ward"


def main():
    if not json.loads((OUT / "redrawn_backtest_results.json").read_text())["passes"]:
        raise SystemExit("STOP: the method did not pass")
    d = json.loads((REPO / "data/identity/wards-2027.json").read_text())
    wards = [w for w in d["wards"] if not w.get("gss_code")]
    universe = {u["gss"]: u for u in pd.read_csv(UNIVERSE, dtype=str, keep_default_na=False).to_dict("records")}
    byname = {(u["council"], norm(u["name"])): g for g, u in universe.items() if u.get("layer") == "ward"}
    old = json.loads((STORE / "old_wards.json").read_text()) | json.loads((STORE / "stockton_2023.json").read_text())
    last = pd.DataFrame([{"gss": g, "date": v["date"], **{f"s_{k}": v["shares"][k] for k in KEYS}, **{f"stood_{k}": v["stood"][k] for k in KEYS}} for g, v in old.items() if v["shares"]]).set_index("gss")
    ny = {norm(k): v for k, v in redrawn_ny.main().items()}
    ny_old = [g for g, v in old.items() if v["council"] == "North Yorkshire"]
    per_elector = sum(fnum(universe[g]["d_total_residents"]) for g in ny_old) / sum(v["electors"] for v in ny.values())

    byname["Somerset", norm("Wellington & Rockwell Green")] = byname["Somerset", norm("Wellington")]
    byname["Somerset", norm("Highbridge & Burnham-on-Sea South")] = byname["Somerset", norm("Highbridge & Burnham South")]
    more, rate = redrawn_districts.main(), {}
    for slug, (council, _) in DISTRICTS.items():
        more[slug] = {norm(k): v for k, v in more[slug].items()}
        rate[slug] = sum(fnum(universe[g]["d_total_residents"]) for g, v in old.items() if v["council"] == council) / sum(v["electors"] for v in more[slug].values())

    out, cov = {}, {}
    for w in wards:
        c, name, r = w["council_slug"], norm(w["ward_name"]), None
        if c == "north-yorkshire":
            v = ny[name]
            cover = sum(v["parts"].values()) / v["electors"]
            if cover >= COVER:
                t = sum(v["parts"].values())
                r = {"method": "parts", "parts": {g: n / t for g, n in v["parts"].items()}}
            else:
                r = {"method": "equal", "parts": {g: 1 / len(v["old"]) for g in v["old"]}}
            r |= {"cover": cover, "residents": v["electors"] * per_elector, "source": NY}
        elif c == "stockton-on-tees" or (c, w["ward_name"]) == ("cheshire-east", "Crewe St Barnabas"):
            g = byname["Stockton-on-Tees" if c[0] == "s" else "Cheshire East", name]
            r = {"method": "unchanged", "parts": {g: 1.0}, "cover": 1.0, "residents": fnum(universe[g]["d_total_residents"]), "source": STOCKTON if c[0] == "s" else CREWE}
        elif c in DISTRICTS and more[c][name]["cover"] >= COVER:
            council, source = DISTRICTS[c]
            v = more[c][name]
            t = sum(v["placed"].values())
            parts = collections.Counter()
            for o, n in v["placed"].items():
                if n:
                    parts[byname[council, norm(o)]] += n / t
            r = {"method": "parts", "parts": dict(parts), "cover": v["cover"], "residents": v["electors"] * rate[c], "source": source}
        elif c in DISTRICTS:
            cov[w["id"]] = "blank: the sources place under 80% of its electors in a named old ward"
            continue
        if r is None:
            cov[w["id"]] = "blank: old wards and electors not yet read from an open source"
            continue
        assert abs(sum(r["parts"].values()) - 1) < 1e-9 and set(r["parts"]) <= set(universe)
        f = features(r["parts"], universe)
        f["d_total_residents"] = r.pop("residents")
        n = notional(r["parts"], last)
        big = max(r["parts"].values())
        r["precision"] = {"unchanged": "whole old ward"}.get(r["method"]) or ("which old wards, not how much of each" if r["method"] == "equal" else "one old ward" if len(r["parts"]) == 1 else f"counted electors, largest part {big:.0%}")
        r["parts"] = {g: {"ward": universe[g]["name"], "weight": round(x, 6)} for g, x in sorted(r["parts"].items(), key=lambda i: -i[1])}
        r["features"] = {k: (None if isinstance(f[k], float) and math.isnan(f[k]) else f[k]) for k in [*FEATURES_NUMERIC, "region", "region_code"]}
        r["past"] = n and {"date": n["date"], "cover": round(n["cover"], 4), "others_stood": bool(n["others_stood"]), "shares": n["shares"], "sources": sorted({old[g]["url"] for g in r["parts"] if g in last.index})}
        out[w["id"]] = {"council": c, "ward": w["ward_name"], "seats_up": w["seats_up"], **r}
        cov[w["id"]] = r["method"]
    assert len(cov) == 438
    p = STORE / "redrawn_2027_inputs.json"
    p.write_text(json.dumps({"spec": "REDRAWN_SPEC.md", "made": "2026-12-26", "lanes": KEYS, "wards": out}, indent=1))
    seats = {w["id"]: w["seats_up"] for w in wards}
    tab = collections.defaultdict(collections.Counter)
    for i, m in cov.items():
        for row in (i.split("/")[0], "all"):
            tab[row][m.split(":")[0]] += 1
            tab[row]["seats_" + ("blank" if m.startswith("blank") else "built")] += seats[i] or 0
    rep = {"spec": "REDRAWN_SPEC.md", "inputs_sha256": sha256(p), "built": len(out), "no_past_result": sorted(i for i, r in out.items() if not r["past"]),
           "missing_a_feature": sum(any(v is None for v in r["features"].values()) for r in out.values()), "councils": {k: dict(v) for k, v in tab.items()}, "wards": cov}
    (OUT / "redrawn_2027_coverage.json").write_text(json.dumps(rep, indent=1) + "\n")
    print(json.dumps({k: v for k, v in rep.items() if k != "wards"}, indent=1))


if __name__ == "__main__":
    main()
