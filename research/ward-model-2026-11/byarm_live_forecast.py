"""Live by-election forecasts from arm B1 (BYARM_LIVE_SPEC.md).

B1 failed rule 2 of BYARM_SPEC.md; the owner decided on 28 November 2026 to run
it live regardless as a second research arm beside C2. See BYARM_LIVE_SPEC.md.

Writes B1's forecast for every upcoming council by-election whose polls have not
opened, time-stamped, to live/live_forecasts_b1.json, with the same record shape,
freeze rule and inputs block as live/live_forecasts.json. It never reads or
writes the C2 file.

    uv run python byarm_live_forecast.py                      # contests and polls from origin/main
    uv run python byarm_live_forecast.py --polls=<file>       # a fresher data/polling/timeseries.json
    uv run python byarm_live_forecast.py --dry-run            # print, write nothing

Everything except the fit is live_forecast.py's, imported, not copied: contest
loading, row building, ward lags, standing rates, the anchor, the skip reasons,
the win chance draws and merge_records (the freeze rule). The fit is
byarm_fit.py's council bag on B1's inputs.

Research only. No forecast the site publishes reads this file.

Inputs (this folder's own gitignored research caches, hash checked):
  cache/byarm/data/bridge_level_dataset.pkl       the B1 dataset (byarm_build.py)
  cache/rebuild/corrected/bridge_level_dataset.pkl the corrected dataset: A2's council list
  cache/fit_meta.pkl                               lane settings and lane spreads
  cache/drive07/universe_features_v2.csv           ward features by GSS code
"""
from __future__ import annotations

import argparse
import json
import sys
from contextlib import contextmanager
from datetime import datetime, timezone

import numpy as np
import pandas as pd
from joblib import Parallel, delayed

import live_forecast as lf
from bridge_level_fit import MIN_ROWS
from byarm_fit import B1_FEATS_LATE, C2_FEATS, CORRECTED, CORRECTED_SHA, FIT_META_SHA, MEMBERS, S1_FROM, bag_job, bag_weights
from common import CACHE, LANES, LANE_KEY, REPO, UNIVERSE, logit, pool_party, sha256

MODEL_VERSION = "ward-model-2026-11/B1"
FORECASTER = "uk-elections-research-model-b1"
LIVE_FILE = lf.LIVE_DIR / "live_forecasts_b1.json"
B1_DATASET = CACHE / "byarm" / "data" / "bridge_level_dataset.pkl"
B1_DATASET_SHA = "966919d35b7c567021b3b1fff40f0ea82d8b7e0439e1df3da17d3cd849b30f3e"
A2_COUNCILS = 321
JOBS = 4


def check_inputs() -> list[str]:
    """The three hash checked caches, and A2's council list. Stops on any mismatch."""
    for path, want in ((B1_DATASET, B1_DATASET_SHA), (CORRECTED, CORRECTED_SHA), (lf.FIT_META, FIT_META_SHA)):
        if not path.exists():
            sys.exit(f"STOP: {path.relative_to(REPO)} is missing (see BYARM_LIVE_README.md)")
        if sha256(path) != want:
            sys.exit(f"STOP: {path.relative_to(REPO)} does not have sha256 {want[:12]}...")
    # Our own research cache (rebuild.py), hash checked just above.
    listed = sorted(set(pd.read_pickle(CORRECTED)["council"].astype(str)))
    if len(listed) != A2_COUNCILS:
        sys.exit(f"STOP: the corrected dataset has {len(listed)} councils, not {A2_COUNCILS}")
    return listed


def features_for(run_date: str) -> list[str]:
    return B1_FEATS_LATE if run_date >= S1_FROM else C2_FEATS


def make_fit(listed: list[str], facts: dict, jobs: int = JOBS):
    """A fit_and_predict with live_forecast's signature that fits B1's council bag."""

    def fit_and_predict(df: pd.DataFrame, tgt: list, run_date: str):
        params = {p: pd.read_pickle(lf.FIT_META)["lanes"][p]["best_params"] for p in LANES}
        feats = features_for(run_date)
        X = df[feats].astype(float).to_numpy()
        anch = df["anchor_kind"].notna().to_numpy()
        before = anch & (df["date"] < run_date).to_numpy()
        tgt_a = np.asarray(tgt, dtype=int)
        weights = bag_weights(df["council"].astype(str).to_numpy(), listed, MEMBERS)
        off, n_train, work = {}, {}, []
        for p in LANES:
            k = LANE_KEY[p]
            stood = df[f"stood_{k}"].to_numpy().astype(bool)
            tr = np.flatnonzero(before & stood)
            n_train[k] = int(len(tr))
            te = stood[tgt_a]
            off[k] = np.full(len(tgt_a), np.nan)
            if len(tr) >= MIN_ROWS and te.any():
                y = np.asarray(logit(df[f"s_{k}"].to_numpy())) - np.asarray(logit(df[f"a_{k}"].to_numpy()))
                work.append((k, te, delayed(bag_job)(params[p], feats, X, y, tr, tgt_a[te], weights)))
        res = Parallel(n_jobs=jobs, verbose=0)([w[2] for w in work])
        skipped = {}
        for (k, te, _), (pred, sk) in zip(work, res):
            off[k][te] = pred
            skipped[lf.LANE_OF_KEY[k]] = int(sk)
        facts.update({"inputs_used": len(feats), "members": MEMBERS, "council_bag_members_skipped_by_lane": skipped,
                      "councils_outside_a2_list_weight_1": sorted(set(df["council"].astype(str)) - set(listed))})
        return off, n_train

    return fit_and_predict


@contextmanager
def b1_model(listed: list[str], facts: dict, jobs: int = JOBS):
    """live_forecast with B1's dataset and B1's fit swapped in, restored afterwards."""
    saved = lf.BASE_DATASET, lf.fit_and_predict
    lf.BASE_DATASET, lf.fit_and_predict = B1_DATASET, make_fit(listed, facts, jobs)
    try:
        yield
    finally:
        lf.BASE_DATASET, lf.fit_and_predict = saved


def forecast(contests, polls, as_of: datetime, anchor_mode: str = "run_date", listed: list[str] | None = None, jobs: int = JOBS):
    """live_forecast.forecast with B1's model. Same returns, plus the bag facts in run facts."""
    listed = listed or check_inputs()
    extra: dict = {}
    with b1_model(listed, extra, jobs):
        preds, skipped, facts = lf.forecast(contests, polls, as_of, anchor_mode)
    facts.update(extra)
    return preds, skipped, facts


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    ap.add_argument("--ref", default="origin/main", help="git ref holding the contest files (default origin/main)")
    ap.add_argument("--polls", default=None, help="a data/polling/timeseries.json to use instead of the one at --ref")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--allow-dirty", action="store_true", help="run with uncommitted code changes (records them as dirty)")
    ap.add_argument("--jobs", type=int, default=JOBS)
    args = ap.parse_args(argv)

    now = datetime.now(timezone.utc).replace(microsecond=0)
    captured_at = now.isoformat().replace("+00:00", "Z")
    commit, dirty = lf.code_state()
    if dirty and not args.allow_dirty and not args.dry_run:
        sys.exit("Uncommitted changes in research/ward-model-2026-11 (outside live/). Commit them first so the record names the code that ran.")
    listed = check_inputs()

    contests, contest_commit = lf.load_contests(args.ref)
    ts = lf.polls_file(args.ref, args.polls)
    polls = lf.load_polls(ts)
    preds, skipped, facts = forecast(contests, polls, now, listed=listed, jobs=args.jobs)
    by_ballot_contest = {d["contest"]["ballot_paper_id"]: d for d in contests if d.get("contest")}

    rel = lambda p: str(p.relative_to(REPO))  # noqa: E731
    inputs = {
        "contest_files": {"git_ref": args.ref, "commit": contest_commit},
        "polls": lf.polls_provenance(ts),
        "ward_features": {"file": rel(UNIVERSE), "sha256": sha256(UNIVERSE)},
        "base_dataset": {"file": rel(B1_DATASET), "sha256": sha256(B1_DATASET)},
        "fit_meta": {"file": rel(lf.FIT_META), "sha256": sha256(lf.FIT_META)},
        "council_list": {"file": rel(CORRECTED), "sha256": sha256(CORRECTED), "councils": len(listed)},
    }

    def common_fields(d):
        c = d["contest"]
        return {
            "ballot_paper_id": c["ballot_paper_id"], "contest": d["slug"], "polling_day": c["polling_day"],
            "polls_open_at": lf.polls_open_at(c["polling_day"]).isoformat().replace("+00:00", "Z"),
            "council": c.get("council_name"), "ward": c.get("ward_name"),
            "captured_at": captured_at, "forecaster": FORECASTER, "model_version": MODEL_VERSION,
            "code_commit": commit, "code_dirty": dirty, "contest_file": d["_file"],
            "contest_file_generated_at": d.get("generated_at"),
        }

    r4 = lf.r4
    new = {}
    for bid, p in preds.items():
        d = by_ballot_contest[bid]
        new[bid] = {
            **common_fields(d), "status": "forecast",
            "shares": {k: r4(v) for k, v in p["shares"].items()},
            "called_leader": p["called_leader"],
            "win_chance": {k: r4(v) for k, v in p["win_chance"].items()},
            "standing_lanes": p["standing"],
            "candidates": [{"party": c.get("party"), "lane": pool_party(c.get("party") or "")} for c in d["field"]["candidates"]],
            "anchor": {k: r4(v) for k, v in p["anchor"].items()},
            "ward_has_earlier_contest": bool(p["has_prev"]),
            "inputs": inputs,
            "reason": None,
        }
    for bid, (reason, d) in skipped.items():
        d = d or by_ballot_contest[bid]
        new[bid] = {**common_fields(d), "status": "skipped", "shares": None, "called_leader": None, "win_chance": None,
                    "reason": reason, "reason_text": lf.REASON_TEXT[reason], "inputs": inputs}

    doc = json.loads(LIVE_FILE.read_text(encoding="utf-8")) if LIVE_FILE.exists() else {"records": {}}
    records = lf.merge_records(doc.get("records", {}), new, now)
    out = {
        "about": ("Research only. Arm B1's forecasts for upcoming council by-elections, written before polls open and frozen "
                  "once they do (07:00 UK time on polling day). B1 failed one of the three rules of its back-test "
                  "(research/ward-model-2026-11/BYARM_SPEC.md, rule 2); the owner decided on 28 November 2026 to run it live "
                  "regardless, so that only its live record counts. Specification: research/ward-model-2026-11/BYARM_LIVE_SPEC.md. "
                  "Shares are full slate shares over six lanes; parties outside the five main lanes are pooled as Others. "
                  "Win chances come from fixed lane spreads and are not calibrated."),
        "forecaster": FORECASTER,
        "model_version": MODEL_VERSION,
        "last_run": {"captured_at": captured_at, "code_commit": commit, "code_dirty": dirty, **facts,
                     "anchor": {k: r4(v) for k, v in (facts["anchor"] or {}).items()} or None,
                     "forecast": sorted(preds), "skipped": {b: r for b, (r, _) in sorted(skipped.items())}, "inputs": inputs},
        "records": dict(sorted(records.items(), key=lambda kv: (kv[1]["polling_day"], kv[0]))),
    }
    print(f"B1 run {captured_at}: {len(preds)} forecast, {len(skipped)} skipped; anchor on {facts['run_date']}: "
          + (", ".join(f"{k} {v:.3f}" for k, v in facts["anchor"].items()) if facts["anchor"] else "none"))
    for bid in sorted(new, key=lambda b: (new[b]["polling_day"], b)):
        r = new[bid]
        if r["status"] == "forecast":
            top = sorted(r["shares"].items(), key=lambda kv: -kv[1])[:3]
            print(f"  {r['polling_day']} {bid}: {r['called_leader']} ({r['win_chance'][r['called_leader']]:.0%}); "
                  + ", ".join(f"{k} {v:.1%}" for k, v in top))
        else:
            print(f"  {r['polling_day']} {bid}: skipped, {r['reason']}")
    if args.dry_run:
        return out
    lf.LIVE_DIR.mkdir(exist_ok=True)
    LIVE_FILE.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {LIVE_FILE.relative_to(REPO)}")
    return out


if __name__ == "__main__":
    main()
