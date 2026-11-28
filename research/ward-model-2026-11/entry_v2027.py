"""Rerun PR 219's 2027 dry run with the arm ENTRY_SPEC.md's rules chose (ENTRY_SPEC.md, last section).

    uv run python entry_v2027.py

Runs v2027_forecast.main and v2027_aggregate.main unchanged except: the base dataset is the chosen arm's;
for H and E the ward lags and prev_nat_stand_* also look up the 2,681 lag contests; the single C2 fit is
replaced by the arm's 8 member council bag; for E the Reform UK lane reads prev_rel_ref_entry. Outputs go
to new files beside PR 219's:
  data/forecasts/research/wards-2027-dryrun-entry.json
  results/entry_v2027_coverage.json, results/entry_v2027_results.json, results/entry_v2027_compare.json
Unpublished dry run, not a prediction. Research only; no page reads any of it.
"""
from __future__ import annotations

import json
import sys
from collections import Counter

import numpy as np
import pandas as pd
from threadpoolctl import threadpool_limits

import common
from averaging_fit import MEMBERS, make
from common import CACHE, HERE, LANES, LANE_KEY, OUT, REPO, logit, read_json, sha256
from entry_build import GE24_MEAN, entry_column
from entry_common import BASE_DATA, ENTRY
from fit_predict import SEED

KEYS = [LANE_KEY[p] for p in LANES]
H_DATA = ENTRY / "H" / "bridge_level_dataset.pkl"
LAG_ROWS = ENTRY / "history_lag_rows.pkl"
NEW_FILE = REPO / "data/forecasts/research/wards-2027-dryrun-entry.json"


def lag_ward_lags(extra: pd.DataFrame):
    """live_forecast.ward_lags with the lag contests added to the per code lookup only (not the year means)."""
    def ward_lags(df: pd.DataFrame, idx) -> None:
        cols = ["gss", "d"] + [f"s_{k}" for k in KEYS] + [f"stood_{k}" for k in KEYS]
        hist = df[df["gss"].notna() & (df["gss"] != "") & df["s_ref"].notna()][cols].copy().sort_values("d")
        hist["year"] = hist["d"].dt.year
        look = pd.concat([hist, extra[cols].assign(year=extra["d"].dt.year)]).sort_values("d", kind="stable")
        by_gss = {g: grp for g, grp in look.groupby("gss")}
        ym_cache = {}

        def year_mean(year, before):
            key = (year, before if before.year == year else None)
            if key not in ym_cache:
                h = hist[(hist.year == year) & (hist.d < before)]
                ym_cache[key] = {k: float(h.loc[h[f"stood_{k}"].astype(bool), f"s_{k}"].mean()) if h[f"stood_{k}"].astype(bool).any() else np.nan for k in KEYS}
            return ym_cache[key]

        for i in idx:
            g, dd = df.at[i, "gss"], df.at[i, "d"]
            grp = by_gss.get(g)
            prev = None
            if grp is not None:
                earlier = grp[grp.d < dd]
                if len(earlier):
                    prev = earlier.iloc[-1]
            if prev is None:
                for k in KEYS:
                    df.at[i, f"prev_rel_{k}"] = np.nan
                df.at[i, "prev_gap_years"] = np.nan
                df.at[i, "has_prev"] = 0
                continue
            ym = year_mean(prev.d.year, dd)
            for k in KEYS:
                df.at[i, f"prev_rel_{k}"] = prev[f"s_{k}"] - ym[k] if prev[f"stood_{k}"] else np.nan
            df.at[i, "prev_gap_years"] = (dd - prev.d).days / 365.25
            df.at[i, "has_prev"] = 1
    return ward_lags


def bag_fit_and_predict(arm: str, r_councils: list[str], report: dict):
    """live_forecast.fit_and_predict with the 8 member council bag of ENTRY_SPEC.md in place of the single fit."""
    import live_forecast as lf
    n = len(r_councils)
    pos = {c: i for i, c in enumerate(r_councils)}
    counts = [np.bincount(np.random.default_rng([SEED, b]).integers(0, n, n), minlength=n) for b in range(MEMBERS)]

    def fit_and_predict(df: pd.DataFrame, tgt: list, run_date: str):
        params = {p: pd.read_pickle(lf.FIT_META)["lanes"][p]["best_params"] for p in LANES}
        cols = list(dict.fromkeys(lf.FEATURES))
        X = df[cols].astype(float).to_numpy()
        Xref = X
        if arm == "E":
            col, fill = entry_column(df)
            Xref = X.copy()
            Xref[:, cols.index("prev_rel_ref")] = col.astype(float).to_numpy()
            report["e_rows_filled_2027_targets"] = int(fill.to_numpy()[np.asarray(tgt, dtype=int)].sum())
            report["e_rows_filled_all"] = int(fill.sum())
        anch = df["anchor_kind"].notna().to_numpy()
        before = anch & (df["date"] < run_date).to_numpy()
        tgt = np.asarray(tgt, dtype=int)
        cpos = df["council"].astype(str).map(pos)
        report["training_rows_council_outside_r_list"] = int((before & cpos.isna().to_numpy()).sum())
        w_all = [np.where(cpos.isna(), 1.0, c[cpos.fillna(0).astype(int).to_numpy()]).astype(float) for c in counts]
        off, n_train = {}, {}
        skipped = 0
        for p in LANES:
            k = LANE_KEY[p]
            Xk = Xref if k == "ref" else X
            stood = df[f"stood_{k}"].to_numpy().astype(bool)
            tr = np.flatnonzero(before & stood)
            n_train[k] = int(len(tr))
            v = np.full(len(tgt), np.nan)
            te = stood[tgt]
            if len(tr) >= lf.MIN_ROWS and te.any():
                y = np.asarray(logit(df[f"s_{k}"].to_numpy()[tr])) - np.asarray(logit(df[f"a_{k}"].to_numpy()[tr]))
                Xt = Xk[tr].copy()
                Xt[:, np.isnan(Xt).all(axis=0)] = 0.0
                Xp = Xk[tgt[te]]
                preds = []
                with threadpool_limits(1):
                    for b in range(MEMBERS):
                        w = w_all[b][tr]
                        keep = w > 0
                        if keep.sum() < lf.MIN_ROWS:
                            skipped += 1
                            continue
                        Xb = Xt[keep].copy()
                        Xb[:, np.isnan(Xb).all(axis=0)] = 0.0
                        preds.append(make(params[p], SEED + b).fit(Xb, y[keep], sample_weight=w[keep]).predict(Xp))
                    v[te] = np.mean(preds, axis=0) if preds else make(params[p], SEED).fit(Xt, y).predict(Xp)
            off[k] = v
        report["council_bag_members_skipped"] = skipped
        return off, n_train
    return fit_and_predict


def main():
    res = read_json(HERE / "results/entry_results.json")
    arm = res["dry_run_arm"]
    import live_forecast as lf
    import v2027_aggregate as va
    import v2027_forecast as vf
    from entry_fit import prev_sched_with_lag_rows
    from history_v2027 import file_counts, reform_groups

    # PR 219's groups and counts, on its own base, before anything is patched.
    g_old, _, ids_old = reform_groups(vf, BASE_DATA)
    vf.BASE = BASE_DATA

    r_councils = sorted(set(pd.read_pickle(BASE_DATA)["council"].astype(str)))  # our own research cache
    report = {"arm": arm}
    if arm in ("H", "E"):
        man = read_json(HERE / "results/entry_build_manifest.json")
        if sha256(H_DATA) != man["outputs"]["cache/entry/H/bridge_level_dataset.pkl"] or sha256(LAG_ROWS) != man["outputs"]["cache/entry/history_lag_rows.pkl"]:
            sys.exit("STOP: H inputs differ from entry_build_manifest.json")
        # entry_build.py's own output, hash checked just above.
        extra = pd.read_pickle(LAG_ROWS)
        vf.HASHES[H_DATA] = man["outputs"]["cache/entry/H/bridge_level_dataset.pkl"]
        vf.BASE = H_DATA
        lf.ward_lags = lag_ward_lags(extra)
        orig_si = vf.standing_inputs
        vf.standing_inputs = lambda df: prev_sched_with_lag_rows(orig_si(df), extra)
    lf.fit_and_predict = bag_fit_and_predict(arm, r_councils, report)
    vf.OUTFILE = NEW_FILE
    vf.COVERAGE = OUT / "entry_v2027_coverage.json"
    captured = {}
    orig_build = vf.build

    def build(*a, **k):
        r = orig_build(*a, **k)
        captured["r"] = r
        return r

    vf.build = build
    vf.main([])
    doc = read_json(NEW_FILE)
    ds = H_DATA if arm in ("H", "E") else BASE_DATA
    doc["inputs"]["dataset"] = {"file": "research/ward-model-2026-11/cache/" + str(ds.relative_to(CACHE)), "sha256": sha256(ds),
                                "built_by": "entry_build.py (ENTRY_SPEC.md)" if arm in ("H", "E") else "rebuild.py --polls corrected"}
    doc["inputs"]["specification"] = "research/ward-model-2026-11/ENTRY_SPEC.md (with V2027_SPEC.md)"
    doc["model_version"] = {"c2": f"ward-model-2026-11/entry arm {arm}: 8 member council bag of C2 (ENTRY_SPEC.md); the key keeps PR 219's name",
                            "m50": "the swing blend of SWINGBLEND_SPEC.md (w = 0.5) applied to that arm"}
    doc["about"] += (f" This copy is the rerun of ENTRY_SPEC.md with arm {arm}: the 'c2' key holds arm {arm}'s forecast, "
                     "the 'm50' key the swing blend applied to it. See research/ward-model-2026-11/ENTRY_RESULTS.md.")
    NEW_FILE.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")

    va.BASE = ds
    va.OUTFILE = NEW_FILE
    va.RESULTS = OUT / "entry_v2027_results.json"
    va.main()
    r = read_json(va.RESULTS)
    r["source"]["dry_run"] = "data/forecasts/research/wards-2027-dryrun-entry.json"
    r["source"]["sha256"] = sha256(NEW_FILE)
    va.RESULTS.write_text(json.dumps(r, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")

    df, tgt, meta, prevs, _ = captured["r"]
    ids_new = {}
    for i in tgt:
        w, _ = meta[df.at[i, "ballot_paper_id"]]
        ids_new[w["id"]] = ("previous_with_reform_uk" if pd.notna(df.at[i, "prev_rel_ref"]) else "previous_without_reform_uk") \
            if int(df.at[i, "has_prev"]) == 1 else "no_previous"
    verified = [w for w in read_json(vf.WARDS)["wards"] if w["block"] == "verified"]
    g_new = Counter(ids_new.get(w["id"], "no_previous") for w in verified)

    old = read_json(OUT / "v2027_results.json")
    ctl_old, ctl_new = old["control"]["councils"], r["control"]["councils"]
    changed = {c: {"pr219_c2": ctl_old[c]["c2"]["control"], f"arm_{arm}": ctl_new[c]["c2"]["control"]}
               for c in sorted(set(ctl_old) & set(ctl_new)) if ctl_old[c]["c2"]["control"] != ctl_new[c]["c2"]["control"]}
    out = {"spec": "ENTRY_SPEC.md", "arm": arm, "fit_report": report,
           "dry_run_files": {"pr219": file_counts(REPO / "data/forecasts/research/wards-2027-dryrun.json"), "entry": file_counts(NEW_FILE)},
           "reform_uk_groups_verified_3696": {"pr219": g_old, f"arm_{arm}": dict(g_new),
                                              "moves": dict(Counter(f"{ids_old.get(w['id'], 'no_previous')} -> {ids_new.get(w['id'], 'no_previous')}" for w in verified))},
           "seats_m0": {"pr219_c2": old["seats"]["arms"]["c2"]["m0"], f"arm_{arm}": r["seats"]["arms"]["c2"]["m0"]},
           "seats_counted": {"pr219": old["seats"]["seats_counted"], "entry": r["seats"]["seats_counted"]},
           "seats_up_not_covered": {"pr219": old["seats"]["seats_up_not_covered"], "entry": r["seats"]["seats_up_not_covered"]},
           "councils_callable": {"pr219": old["control"]["callable"], "entry": r["control"]["callable"]},
           "control_counts": {"pr219_c2": old["control"]["control_counts"]["c2"], f"arm_{arm}": r["control"]["control_counts"]["c2"]},
           "control_calls_changed": changed,
           "councils_callable_in_one_only": sorted(set(ctl_old) ^ set(ctl_new))}
    (OUT / "entry_v2027_compare.json").write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    main()
