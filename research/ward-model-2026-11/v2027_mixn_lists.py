"""mixN with real candidate lists against the standing rule, polling day polls (V2027_MIXN_SPEC.md, last section)."""
import json
import sys

import numpy as np
import pandas as pd

import explore_near as en
import january_fit as jf
from bridge_level_fit import KEYS, SCHEDULED, standing_inputs
from common import OUT
from explore_fit import DATA, GE24, WORK
from explore_score import stat
from v2027_mixn import forecast, near_rows


def one(c):
    ds = pd.read_pickle(DATA).reset_index(drop=True)
    ds["is_by"] = ds.is_by.astype(bool)
    full = standing_inputs(ds.copy())
    lists = full[(full.date == c) & ~full.is_by].reset_index(drop=True)
    truth = lists[[f"s_{k}" for k in KEYS]].fillna(0).to_numpy(float)
    rule, t = jf.rule_frame(ds, ds[(ds.date == c) & ~ds.is_by].copy(), c, None)
    past, rule = full[full.date < c].reset_index(drop=True), rule.loc[t].reset_index(drop=True)
    assert (rule.ballot_paper_id == lists.ballot_paper_id).all()
    if c < "2024-08-01":
        for d in (past, lists, rule):
            d[GE24] = np.nan
    arms = {"lists": lists, "rule": rule}
    if c == "2026-05-07":
        arms["lists_lab_958"] = lists.assign(nat_stand_lab=0.958)
    F = forecast(en.add_near(past), {n: near_rows(past, a, c) for n, a in arms.items()}, c)
    o = pd.read_pickle(WORK / "near.pkl")["day", c]
    r = {n: {**stat(f, truth), "lanes": int(((f != 0) | (truth != 0)).sum())} for n, f in F.items()}
    r |= {"wards": len(truth), "round_three_day_called": stat(en.shares_of(o)["mixN"], truth)["called"], "nat_stand_lab": round(float(lists.nat_stand_lab.iloc[0]), 4)}
    if "lists_lab_958" in F:
        r["wards_moved_by_the_rate"] = int((F["lists"].argmax(1) != F["lists_lab_958"].argmax(1)).sum())
    (WORK / f"lists-{c}.json").write_text(json.dumps(r))


def main():
    R = {c: json.loads((WORK / f"lists-{c}.json").read_text()) for c in SCHEDULED}
    pool = {n: round(sum(x[n]["error"] * x[n]["lanes"] for x in R.values()) / sum(x[n]["lanes"] for x in R.values()), 3) for n in ("lists", "rule")}
    m = R["2026-05-07"]
    rules = {"share_error_lower": pool["lists"] < pool["rule"], "may_2026_called": m["lists"]["called"] >= m["rule"]["called"] - 0.01 * m["wards"], "steady": m["wards_moved_by_the_rate"] <= 0.02 * m["wards"]}
    out = {"spec": "V2027_MIXN_SPEC.md", "by_election": R, "six_share_error": pool, "six_called": {n: sum(x[n]["called"] for x in R.values()) for n in pool}, "rules": rules | {"give_lists": all(rules.values())}}
    (OUT / "repaired" / "v2027_mixn_lists.json").write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out))


if __name__ == "__main__":
    one(sys.argv[1]) if len(sys.argv) > 1 else main()
