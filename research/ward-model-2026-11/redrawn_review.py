"""Independent checks of the inputs for redrawn wards. Changes nothing.

    uv run --with shapely python redrawn_review.py

Reads redrawn-2026-12/redrawn_2027_inputs.json and the current ward and division boundaries already in this repository
(ONS, May 2025). Shares no code with the builders. The new wards' boundaries are not used.
  1. weights: every ward's parts sum to one, none negative
  2. council: every old ward belongs to the same council
  3. touching: a new ward is one piece of ground, so its old parts must join up
  4. past result: weighted mean of the old wards' results, recomputed
Writes results/redrawn_review.json (counts and the wards that fail).
"""
import json
from pathlib import Path

from shapely.geometry import shape
from shapely.ops import unary_union

HERE = Path(__file__).parent
STORE = Path.home() / "ukelections-research-cache/redrawn-2026-12"
W = json.loads((STORE / "redrawn_2027_inputs.json").read_text())["wards"]
OLD = json.loads((STORE / "old_wards.json").read_text()) | json.loads((STORE / "stockton_2023.json").read_text())
need = {g for w in W.values() for g in w["parts"]}
geo, seen = {}, {}
for name in ("wd25-bsc-raw.geojson", "ced26-bgc.geojson", "wd26-bgc.geojson"):
    for f in json.loads((HERE / "../../data/geography" / name).read_text())["features"]:
        for v in f["properties"].values():
            if v in need and v not in geo:
                geo[v] = shape(f["geometry"]).buffer(0)
                seen[v] = name
TOL = 0.003                                                                    # about 250 metres: the layers are simplified
out = {"wards": len(W), "old_wards": len(need), "old_wards_without_a_boundary": sorted(need - set(geo)), "weights_wrong": [], "other_council": [], "parts_that_do_not_join": [], "past_result_differs": []}
slug = lambda c: c.lower().replace(" & ", "-and-").replace(" ", "-")
for i, w in W.items():
    p = {g: x["weight"] for g, x in w["parts"].items()}
    if abs(sum(p.values()) - 1) > 1e-4 or min(p.values()) < 0:
        out["weights_wrong"].append(i)
    if any(g in OLD and slug(OLD[g]["council"]) != w["council"] for g in p):
        out["other_council"].append(i)
    if len(p) > 1 and set(p) <= set(geo):
        g = {k: geo[k].buffer(TOL) for k in p}
        joined, left = [max(p, key=p.get)], set(p)
        left -= set(joined)
        while True:
            add = [k for k in left if any(g[k].intersects(g[j]) for j in joined)]
            if not add:
                break
            joined += add
            left -= set(add)
        if left:
            out["parts_that_do_not_join"].append({"ward": i, "apart": {OLD[k]["ward"]: round(p[k], 3) for k in left}, "main": OLD[joined[0]]["ward"]})
    if w["past"]:
        have = {g: x for g, x in p.items() if g in OLD and OLD[g]["shares"]}
        t = sum(have.values())
        m = {k: sum(x * OLD[g]["shares"][k] for g, x in have.items()) / t for k in w["past"]["shares"]}
        if max(abs(m[k] - w["past"]["shares"][k]) for k in m) > 1e-4:
            out["past_result_differs"].append(i)
(HERE / "results/redrawn_review.json").write_text(json.dumps(out, indent=1) + "\n")
print(json.dumps(out, indent=1))
