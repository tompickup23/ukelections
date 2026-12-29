"""Redrawn 2027 wards whose past result for a party comes from only a small part of the ward (INFERRED_WARDS_RESULTS.md).

The model treats a party's past share above zero as a past contest. Where it stood in old wards holding a small part
of the new ward, the blended share is far below what it won there, and the model reads weakness, not absence.
"""
import json

import pandas as pd

from bridge_level_fit import KEYS
from common import LANES, LANE_KEY, REPO, read_json
from inferred_wards_review import LIBRARY, REVIEWED

lib = json.load(open(LIBRARY))
hist = pd.read_csv(LIBRARY.parent / "ordinary_checked.csv", low_memory=False)
last = hist[hist.date < "2026-12-23"].sort_values("date").groupby("gss").tail(1).set_index("gss")
reviewed = read_json(REVIEWED)["wards"]
fc = {w["id"]: w["forecast"]["mixN"] for w in read_json(REPO / "data/forecasts/research/wards-2027-trial-4.json")["wards"] if w["forecast"]}
rows = []
for i, w in lib["wards"].items():
    if i in lib["scenarios"]:
        continue
    have = {c: p["weight"] for c, p in w["parts"].items() if c in last.index}
    for k in KEYS:
        if k == "oth" or not w["past"] or not w["past"]["shares"][k] > 0:
            continue
        on = sum(x for c, x in have.items() if float(last.at[c, f"s_{k}"]) > 0) / sum(have.values())
        if on < .5:
            rows.append({"id": i, "party": k, "inferred": i not in reviewed, "cover": round(on, 4), "past": round(w["past"]["shares"][k], 4), "where_stood": round(w["past"]["shares"][k] / on, 4), "forecast": fc[i]["shares"][next(p for p in LANES if LANE_KEY[p] == k)], "leader": fc[i]["leader"]})
d = pd.DataFrame(rows).sort_values("cover")
print(len(d), "party and ward pairs in", d.id.nunique(), "wards;", d[d.inferred].id.nunique(), "inferred")
print(pd.crosstab(d.party, [pd.cut(d.cover, [0, .01, .05, .2, .5])]))
print(d.head(25).to_string())
print(d[d.party == "ref"].to_string())
