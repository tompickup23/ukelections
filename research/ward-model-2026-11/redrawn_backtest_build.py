"""Parts and weights for wards redrawn in May 2026 and May 2024 (REDRAWN_SPEC.md). Prints counts only.

    uv run python redrawn_backtest_build.py

Output: ~/ukelections-research-cache/redrawn-2026-12/backtest_parts.json, results/redrawn_backtest_build.json
"""
from __future__ import annotations

import collections
import csv
import json
from pathlib import Path

import pandas as pd
from pyproj import Transformer
from shapely.geometry import Point, shape
from shapely.strtree import STRtree

from bridge_build import ALIASES, norm
from common import CACHE, MAY26, OUT, REPO, UNIVERSE, read_json, sha256

STORE = Path.home() / "ukelections-research-cache/redrawn-2026-12"
D03 = Path.home() / "ukelections-research-cache/from-worktree-all-party-2026-11-28/drive03"
HIST12 = Path.home() / "ukelections-research-cache/ward-history-2026-12b"
BASE = CACHE / "rebuild/corrected/bridge_level_dataset.pkl"
BRIDGED = Path.home() / "ukelections-research-cache/from-worktree-all-party-2026-11-28/bridge.pkl"
AGED_BEFORE = "2022-11-08"
RUN_DATE = "2026-01-31"
MAY24 = "2024-05-02"


def lookup(path):
    with open(path, newline="") as f:
        return {r["lsoa21cd"]: (r["wardcd"], r["ladnm"]) for r in csv.DictReader(f)}


def past_results(ds):
    """The filled history, and for codes it does not hold the dataset's own ordinary contests."""
    h = pd.read_pickle(CACHE / "filled/history.pkl")
    x = ds[~ds.is_by.astype(bool) & ds.gss.notna() & (ds.gss != "") & ds.s_ref.notna() & ~ds.gss.isin(h.gss) & (ds.date < RUN_DATE)].copy()
    x["src"] = "dataset"
    x = x[list(h.columns)].copy()
    for c in h.columns:
        if c.startswith("s_"):
            x[c] = x[c].fillna(0.0)
    return pd.concat([h, x.drop_duplicates(["gss", "date"])], ignore_index=True)


def main():
    STORE.mkdir(exist_ok=True)
    # This folder's own research caches.
    ds = pd.read_pickle(BASE)
    wd26 = {f["properties"]["WD26CD"]: f for f in read_json(REPO / "data/geography/wd26-bgc.geojson")["features"]}
    by_name = collections.defaultdict(list)
    for c, f in wd26.items():
        by_name[norm(f["properties"]["LAD26NM"]), norm(f["properties"]["WD26NM"])].append(c)
    ced26 = {f["properties"]["CED26CD"]: f for f in read_json(REPO / "data/geography/ced26-bgc.geojson")["features"]}
    look25 = lookup(D03 / "lsoa21_to_ward_wd25.csv")
    wd25 = {w for w, _ in look25.values()}
    with open(D03 / "population_lsoa21_total_latest.csv", newline="") as f:
        pop = {r["GEOGRAPHY_CODE"]: float(r["OBS_VALUE"]) for r in csv.DictReader(f)}
    with open(D03 / "ward25_to_ced25_lookup.csv", newline="") as f:
        ced_of = {r["WD25CD"]: r["CED25CD"] for r in csv.DictReader(f)}
    with open(UNIVERSE, newline="") as f:
        universe = {u["gss"] for u in csv.DictReader(f)}
    names = read_json(REPO / "data/identity/wards-may-2026.json")["by_ballot"]

    # ---- the wards of test 1
    new, left = {}, collections.Counter()
    for bid, b in pd.read_pickle(BRIDGED).items():
        new[bid] = {"group": "no row in the dataset", "layer": b["layer"], "code": b["code"], "council": b["council"]}
    may = ds[(ds.date == MAY26) & ~ds.is_by.astype(bool) & (ds.region != "London")]
    for r in may[may.gss.isin(wd25) & ~may.gss.isin(wd26)].itertuples():
        w = names[r.ballot_paper_id]
        nm = norm(w["ward_name"])
        hit = by_name[norm(w["council_name"]), ALIASES.get(w["council_name"], {}).get(nm, nm)]
        if len(hit) != 1:
            left["no single boundary of that name"] += 1
        elif hit[0] in wd25:
            left["the boundary is not new"] += 1
        else:
            new[r.ballot_paper_id] = {"group": "matched to the old ward by name", "layer": "ward", "code": hit[0], "council": r.council}
    geom = {b: shape((wd26 if n["layer"] == "ward" else ced26)[n["code"]]["geometry"]) for b, n in new.items()}

    # ---- small areas to new wards
    tr = Transformer.from_crs(27700, 4326, always_xy=True)
    keys = list(geom)
    tree = STRtree([geom[k] for k in keys])
    inside, points = collections.defaultdict(list), {}
    with open(D03 / "lsoa21_population_weighted_centroids.csv", newline="") as f:
        for r in csv.DictReader(f):
            pt = points[r["LSOA21CD"]] = Point(*tr.transform(float(r["x_bng"]), float(r["y_bng"])))
            for j in tree.query(pt):
                if geom[keys[j]].contains(pt):
                    inside[keys[j]].append(r["LSOA21CD"])
                    break
    nearest = 0
    for k in keys:
        if not inside[k]:
            inside[k] = [min(points, key=lambda c: geom[k].distance(points[c]))]
            nearest += 1

    def weigh(lsoas, old):
        w = collections.defaultdict(float)
        for l in lsoas:
            if old(l):
                w[old(l)] += pop.get(l, 0.0)
        t = sum(w.values())
        return {p: x / t for p, x in sorted(w.items())}, t

    council_of = collections.defaultdict(list)
    for k in keys:
        council_of[new[k]["council"]] += inside[k]
    t1 = {}
    for k in keys:
        old = (lambda l: ced_of.get(look25[l][0])) if new[k]["layer"] == "county_division" else (lambda l: look25[l][0])
        parts, people = weigh(inside[k], old)
        whole, everyone = weigh(set(council_of[new[k]["council"]]), old)
        t1[k] = {**new[k], "parts": parts, "residents": people, "council_parts": whole,
                 "council_residents": everyone / sum(new[x]["council"] == new[k]["council"] for x in keys)}

    # ---- test 2: councils redrawn wholly for May 2024
    pair = read_json(REPO / "data/identity/wards-2027-baselines.json")["notional_validation"]["pairs"][0]
    look23, look24 = lookup(HIST12 / "wd23.csv"), lookup(HIST12 / "wd24.csv")
    lad = {norm(n).replace(" ", "-"): n for _, n in look24.values()}
    m24 = ds[(ds.date == MAY24) & ~ds.is_by.astype(bool) & ds.council.isin(pair["councils_redrawn"])]
    t2 = {}
    named24 = collections.defaultdict(set)
    with open(HIST12 / "wd24.csv", newline="") as f:
        for r in csv.DictReader(f):
            named24[norm(r["ladnm"]).replace(" ", "-"), norm(r["wardnm"]).replace(" and ", " ")].add(r["wardcd"])
    for r in m24.itertuples():
        hit = named24[r.council, norm(r.ballot_paper_id.split(".")[2]).replace(" and ", " ")]
        if len(hit) != 1 or not hit <= universe:
            left["May 2024 ward with no single 2024 code of that name"] += 1
            continue
        code = next(iter(hit))
        ls = [l for l, (w, _) in look24.items() if w == code]
        parts, people = weigh(ls, lambda l: look23[l][0])
        whole, _ = weigh([l for l, (_, n) in look24.items() if n == lad[r.council]], lambda l: look23[l][0])
        t2[r.ballot_paper_id] = {"council": r.council, "code": code, "code_changed": code != r.gss, "parts": parts, "council_parts": whole}

    h = past_results(ds)
    h.to_pickle(STORE / "backtest_history.pkl")
    dates = h.groupby("gss").date.apply(list).to_dict()

    def cover(parts, before):
        return sum(w for p, w in parts.items() if any(d < before for d in dates.get(p, [])))

    out = STORE / "backtest_parts.json"
    out.write_text(json.dumps({"test1": t1, "test2": t2}, indent=0) + "\n")
    c = collections.Counter
    rep = {
        "inputs_sha256": {p.name: sha256(p) for p in (BASE, BRIDGED, UNIVERSE, CACHE / "filled/history.pkl", D03 / "lsoa21_to_ward_wd25.csv")},
        "parts_sha256": sha256(out), "history_sha256": sha256(STORE / "backtest_history.pkl"), "left_out": dict(left), "given_the_nearest_small_area": nearest,
        "test1": {"wards": len(t1), "by_group": dict(c(v["group"] for v in t1.values())), "by_layer": dict(c(v["layer"] for v in t1.values())),
                  "by_council": dict(c(v["council"] for v in t1.values())), "one_part": sum(len(v["parts"]) == 1 for v in t1.values()),
                  "largest_part_under_80_percent": sum(max(v["parts"].values()) < .8 for v in t1.values()),
                  "every_part_in_the_feature_file": sum(set(v["parts"]) <= universe for v in t1.values()),
                  "past_result_for_half": {"aged": sum(cover(v["parts"], AGED_BEFORE) >= .5 for v in t1.values()), "any": sum(cover(v["parts"], RUN_DATE) >= .5 for v in t1.values())}},
        "test2": {"wards": len(t2), "by_council": dict(c(v["council"] for v in t2.values())), "past_result_for_half": sum(cover(v["parts"], MAY24) >= .5 for v in t2.values())},
    }
    (OUT / "redrawn_backtest_build.json").write_text(json.dumps(rep, indent=1) + "\n")
    print(json.dumps(rep, indent=1))


if __name__ == "__main__":
    main()
