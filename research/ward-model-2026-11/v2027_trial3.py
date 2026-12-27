"""Third trial of the May 2027 ward forecast: 306 redrawn wards instead of 115. UNPUBLISHED, NOT VINTAGE 1.

    uv run python v2027_trial3.py

v2027_rerun.py with two changes, so that any difference from the second trial comes from them:
  redrawn   the 306 wards reviewed in REDRAWN_RESULTS.md; the other 132 stay blank
  Wirral    Hoylake & Meols elects two councillors, not three, and the council has 65 seats, not 66
            (The Wirral (Electoral Changes) Order 2026, SI 2026/1045, article 3(4)). Changed in private
            copies of the two lists; the lists in data/identity are not edited here.
Model, polls, run date, by-elections, ward history and bridge are the second trial's.

Checks fixed before the first run: the four in v2027_rerun.py, with 132 blank wards, and
  5. every ward the second trial forecast is forecast again, with the same past result;
  6. where a ward keeps its inputs, no party's share moves by more than 5 points (only standing rates change);
  7. 4,273 wards are forecast and 6,998 seats are listed.
Outputs: data/forecasts/research/wards-2027-trial-3.json, results/v2027_trial3.json
"""
from __future__ import annotations

import json
import shutil
from collections import Counter

import v2027_aggregate as agg
import v2027_forecast as v
import v2027_rerun as rr
import v2027_trial as t1
from common import LANES, OUT, REPO, read_json, sha256

ORDER = "SI 2026/1045, article 3(4)"
SECOND, OUTFILE, RESULTS = rr.OUTFILE, REPO / "data/forecasts/research/wards-2027-trial-3.json", OUT / "v2027_trial3.json"
WORK = rr.STORE / "trial3-2027-2026-12-27"


def main():
    if sha256(v.WARDS) != rr.WARDS_SHA:
        t1.stop("the ward list is not the second trial's")
    WORK.mkdir(exist_ok=True)
    shutil.copyfile(rr.WORK / "bridge.pkl", WORK / "bridge.pkl")
    wj, cj = read_json(v.WARDS), read_json(v.COUNCILS)
    w = next(x for x in wj["wards"] if x["id"] == "wirral/hoylake-and-meols")
    c = next(x for x in cj["councils"] if x["slug"] == "wirral")
    if w["seats_up"] != 3 or c["total_seats"]["value"] != 66:
        t1.stop("Wirral is not as expected")
    w["seats_up"], c["total_seats"]["value"] = 2, 65
    for p in (v.WARDS, v.COUNCILS):
        v.HASHES.pop(p)
    v.WARDS, v.COUNCILS = WORK / "wards-2027.json", WORK / "councils-2027.json"
    v.WARDS.write_text(json.dumps(wj, ensure_ascii=False)), v.COUNCILS.write_text(json.dumps(cj, ensure_ascii=False))
    agg.WARDS, agg.COUNCILS = v.WARDS, v.COUNCILS
    rr.WARDS_SHA, rr.WORK, rr.OUTFILE, rr.RESULTS, rr.BLANK = sha256(v.WARDS), WORK, OUTFILE, RESULTS, 132
    rr.main()

    new, rep = read_json(OUTFILE), read_json(RESULTS)
    new["about"] = new["about"].replace("a second trial", "a third trial").replace("V2027_RERUN.md", "V2027_TRIAL3.md")
    for doc in (new, rep):
        for k, p in (("wards", "wards-2027.json"), ("councils", "councils-2027.json")):
            if k in doc["inputs"]:
                doc["inputs"][k]["file"] = f"data/identity/{p}, with Wirral's seats corrected ({ORDER})"
    text = json.dumps(new, ensure_ascii=False) + json.dumps(rep, ensure_ascii=False)
    if str(rr.STORE) in text:
        t1.stop("a private path would be written")
    a = {x["id"]: x for x in read_json(SECOND)["wards"] if x["forecast"]}
    b = {x["id"]: x for x in new["wards"] if x["forecast"] and x["block"] == "verified"}
    lead = lambda x: x["forecast"]["c2"]["leader"]
    if set(a) - set(b) or any(a[i]["previous_contest"] != b[i]["previous_contest"] for i in a):
        t1.stop("a ward of the second trial is missing, or its past result changed")
    move = {i: max(abs(a[i]["forecast"]["c2"]["shares"][p] - b[i]["forecast"]["c2"]["shares"][p]) for p in a[i]["forecast"]["c2"]["shares"]) for i in a}
    if max(move.values()) > 0.05:
        t1.stop(f"{sum(m > .05 for m in move.values())} shares moved by more than 5 points, the most {max(move.values()):.3f}")
    listed = sum(x["seats_up"] for x in new["wards"] if x["block"] == "verified")
    if len(b) != 4273 or listed != 6998:
        t1.stop(f"{len(b)} wards, {listed} seats")
    count = lambda ids: {p: n for p, n in ((p, sum(b[i]["seats_up"] for i in ids if lead(b[i]) == p)) for p in LANES)}
    rep["against_second_trial"] = {"wards_in_both": len(a), "leader_changed": sorted(i for i in a if lead(a[i]) != lead(b[i])), "largest_share_move": round(max(move.values()), 4),
                                   "seats_second": {p: sum(a[i]["seats_up"] for i in a if lead(a[i]) == p) for p in LANES}, "same_wards_now": count(a),
                                   "new_wards": len(b) - len(a), "seats_new_wards": count(set(b) - set(a)), "new_wards_by_council": dict(Counter(b[i]["council_slug"] for i in set(b) - set(a)))}
    OUTFILE.write_text(json.dumps(new, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    RESULTS.write_text(json.dumps(rep, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print("AGAINST SECOND", json.dumps(rep["against_second_trial"], indent=1))


if __name__ == "__main__":
    main()
