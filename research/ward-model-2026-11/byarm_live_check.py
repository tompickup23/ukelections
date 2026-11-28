"""Reproduction check for the B1 live runner, as live_check.py is for C2.

Runs byarm_live_forecast.forecast as of 00:00 UTC on the first of October and of
November 2026 for the by-elections polling in that month, with two anchors:
  polling_day  each contest anchored on its own polling day, as the cached B1
               back-test was; should come close to cache/byarm/byarm_predictions.pkl
  run_date     the live rule: every contest anchored on the run date
and compares both with the cached B1 back-test forecast for the same contests.

Differences are expected to be small, not zero: the live runner rebuilds the
post-May by-elections from today's contest files (the back-test read the 107 rows
built on 27 November) and recomputes their ward lags and standing rates.

Past-dated runs are a check of the code path only. They are written to
results/byarm_live_check.json, never to live/, and are never offered as live.

    uv run python byarm_live_check.py [--polls=<timeseries file>]
"""
from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from byarm_live_forecast import check_inputs, forecast
from common import CACHE, LANES, LANE_KEY, OUT, REPO
from live_forecast import load_contests, load_polls

MONTHS = ["2026-10-01", "2026-11-01"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ref", default="origin/main")
    ap.add_argument("--polls", default=str(REPO / "data/polling/timeseries.json"))
    args = ap.parse_args()
    listed = check_inputs()
    contests, commit = load_contests(args.ref)
    polls = load_polls(Path(args.polls))
    # This folder's own cache, written by byarm_fit.py (our research output, not untrusted data).
    cached = pd.read_pickle(CACHE / "byarm" / "byarm_predictions.pkl")
    cached = cached[cached["is_by"].astype(bool) & cached["unforecastable"].isna()].set_index("ballot_paper_id")

    report = {"contest_files_commit": commit, "polls_file": args.polls, "months": {}}
    for m in MONTHS:
        as_of = datetime.fromisoformat(m).replace(tzinfo=timezone.utc)
        want = [b for b in cached.index if str(cached.at[b, "date"]).startswith(m[:7])]
        rep = {"cached_contests": len(want)}
        for mode in ("polling_day_check", "run_date"):
            preds, skipped, facts = forecast(contests, polls, as_of, anchor_mode=mode, listed=listed)
            rows, diffs, same_leader = [], [], 0
            for b in want:
                c = cached.loc[b]
                if b not in preds:
                    rows.append({"ballot": b, "live": None, "reason": skipped.get(b, ("not built",))[0]})
                    continue
                cs = {p: (0.0 if np.isnan(c[f"b1_{LANE_KEY[p]}"]) else float(c[f"b1_{LANE_KEY[p]}"])) for p in LANES}
                ls = preds[b]["shares"]
                d = max(abs(cs[p] - ls[p]) for p in LANES) * 100
                cl, ll = max(cs, key=cs.get), max(ls, key=ls.get)
                same_leader += cl == ll
                diffs.append(d)
                actual = {p: float(c[f"s_{LANE_KEY[p]}"]) for p in LANES}
                rows.append({"ballot": b, "max_lane_diff_pp": round(d, 3), "cached_leader": cl, "live_leader": ll,
                             "actual_leader": max(actual, key=actual.get)})
            got = [r for r in rows if r.get("live_leader")]
            rep[mode] = {
                "compared": len(diffs), "same_leader": same_leader,
                "max_lane_diff_pp": round(max(diffs), 3) if diffs else None,
                "median_max_lane_diff_pp": round(float(np.median(diffs)), 3) if diffs else None,
                "identical_to_4dp": int(sum(d < 0.005 for d in diffs)),
                "live_called_right": int(sum(r["live_leader"] == r["actual_leader"] for r in got)),
                "cached_called_right": int(sum(r["cached_leader"] == r["actual_leader"] for r in got)),
                "training_rows_by_lane": facts["training_rows_by_lane"],
                "council_bag_members_skipped_by_lane": facts.get("council_bag_members_skipped_by_lane"),
                "run_date_anchor": facts["anchor"],
                "rows": rows,
            }
            print(f"{m} {mode}: {len(diffs)} compared, same leader {same_leader}, max lane diff {rep[mode]['max_lane_diff_pp']}pp, "
                  f"median {rep[mode]['median_max_lane_diff_pp']}pp, identical {rep[mode]['identical_to_4dp']}, "
                  f"right live {rep[mode]['live_called_right']} cached {rep[mode]['cached_called_right']}", flush=True)
        report["months"][m] = rep
    OUT.mkdir(exist_ok=True)
    (OUT / "byarm_live_check.json").write_text(json.dumps(report, indent=1, default=float) + "\n", encoding="utf-8")
    print("wrote results/byarm_live_check.json")


if __name__ == "__main__":
    main()
