"""Build B1's dataset (BYARM_SPEC.md, part 1): PR 221's extended dataset without rule C.

    uv run python byarm_build.py

Reuses history_build.py unchanged: new_rows() adds rows A and B and applies rule C; this
script then puts the 35 rule C rows back on their original code, features and region
(from the corrected stage 1 dataset) before history_build.run_stages recomputes the ward
lags and reruns both anchor stages on the corrected build's polling files. Then checks
K1 to K6 and writes results/byarm_build_manifest.json, stopping on any failure.

Inputs: those of history_build.py (hash checked by its HASHES), plus
cache/history/bridge_level_dataset.pkl (PR 221's extended dataset, for K2 and K4).
Output: cache/byarm/data/{dataset,backtest_b_dataset,bridge_level_dataset}.pkl, fit_meta.pkl,
and results/byarm_build_manifest.json. Research only; nothing on the site reads any of it.
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

import numpy as np
import pandas as pd

import common
import history_build as hb
from common import HERE, REPO, sha256

OUT = common.CACHE / "byarm" / "data"
HIST_DATASET = common.CACHE / "history" / "bridge_level_dataset.pkl"


def cell_diff(a: pd.Series, b: pd.Series) -> np.ndarray:
    """True where two aligned columns differ; blank equals blank."""
    if pd.api.types.is_numeric_dtype(a) and pd.api.types.is_numeric_dtype(b) and a.dtype != bool and b.dtype != bool:
        x, y = a.astype(float).to_numpy(), b.astype(float).to_numpy()
        both_nan = np.isnan(x) & np.isnan(y)
        return ~both_nan & ~(x == y)
    sa = a.astype(object).where(a.notna(), "<blank>").astype(str).to_numpy()
    sb = b.astype(object).where(b.notna(), "<blank>").astype(str).to_numpy()
    return sa != sb


def main():
    from prepare import FEATURES_NUMERIC
    from rebuild import Checks
    checks = Checks()
    man = {"spec": "BYARM_SPEC.md", "output_dir": "cache/byarm/data", "built_with": "history_build.new_rows and run_stages, rule C undone"}

    # ---- K1: inputs, as history_build.main checks them
    missing = [str(p) for p in list(hb.HASHES) + [HIST_DATASET] if not Path(p).exists()]
    bad = {str(Path(p).name): sha256(p) for p, want in hb.HASHES.items() if Path(p).exists() and sha256(p) != want}
    files_b, files_l, files_all, corrected_bytes = hb.polls_used()
    poll_bad = {f.name: "differs from the corrected build" for f in files_all
                if "rebuild/corrected/polls" not in str(f) and f.name in corrected_bytes and sha256(f) != corrected_bytes[f.name]}
    hist_man = json.loads((HERE / "results/history_manifest.json").read_text())
    hist_ok = HIST_DATASET.exists() and sha256(HIST_DATASET) == hist_man["outputs"]["bridge_level_dataset.pkl"]
    checks.record("K1_inputs_present_and_match", not missing and not bad and not poll_bad and hist_ok,
                  {"missing": missing, "hash_mismatches": bad, "polling_mismatches": poll_bad, "pr221_dataset_matches_its_manifest": hist_ok})
    if checks.failed():
        sys.exit("STOP: K1 failed")
    man["inputs"] = {str(p.relative_to(REPO)) if str(p).startswith(str(REPO)) else str(p): want for p, want in hb.HASHES.items()}
    man["inputs"]["cache/history/bridge_level_dataset.pkl"] = hist_man["outputs"]["bridge_level_dataset.pkl"]
    man["polling_files"] = {f.name: sha256(f) for f in files_all}

    # Our own research caches (written by rebuild.py and history_build.py), hash checked above.
    stage1 = pd.read_pickle(hb.SRC / "dataset.pkl")
    base = pd.read_pickle(hb.SRC / "bridge_level_dataset.pkl")
    hist = pd.read_pickle(HIST_DATASET)

    # ---- rows A and B, rule C applied by history_build, then undone here
    ext1, rep, relabelled = hb.new_rows(stage1)
    if len(relabelled) != 35:
        sys.exit(f"STOP: rule C relabelled {len(relabelled)} rows, not the 35 of HISTORY_RESULTS.md")
    s1 = stage1.set_index("ballot_paper_id")
    pos = {b: i for i, b in enumerate(ext1.ballot_paper_id)}
    moved_codes = set()
    for bid in sorted(relabelled):
        i = pos[bid]
        moved_codes |= {ext1.at[i, "gss"], s1.at[bid, "gss"]}
        ext1.at[i, "gss"] = s1.at[bid, "gss"]
        for c in FEATURES_NUMERIC:
            ext1.at[i, c] = s1.at[bid, c]
        ext1.at[i, "region"] = s1.at[bid, "region"]
    from prepare import REGIONS
    ext1["region_code"] = ext1["region"].map({r: i for i, r in enumerate(REGIONS)}).astype(float)
    rep["C"]["undone_for_byarm"] = True
    man["rows_added"] = rep
    man["rule_c_rows_restored"] = sorted(relabelled)
    man["rule_c_codes"] = sorted(moved_codes)

    _, ext = hb.run_stages(ext1, OUT, files_b, files_l)
    shutil.copy2(common.CACHE / "fit_meta.pkl", OUT / "fit_meta.pkl")

    # ---- K2: same rows as PR 221's dataset, same order
    k2 = list(ext.ballot_paper_id) == list(hist.ballot_paper_id) and len(ext) == len(base) + 2778
    checks.record("K2_same_rows_as_pr221", k2, {"rows": len(ext), "pr221_rows": len(hist), "corrected_rows": len(base)})

    # ---- K3: rule C rows keep the corrected dataset's code, features and region
    b = base.set_index("ballot_paper_id")
    e = ext.set_index("ballot_paper_id")
    k3_bad = []
    for bid in relabelled:
        for c in ["gss", "region"] + list(FEATURES_NUMERIC):
            x, y = e.at[bid, c], b.at[bid, c]
            if not ((pd.isna(x) and pd.isna(y)) or x == y):
                k3_bad.append((bid, c))
    checks.record("K3_rule_c_rows_restored", not k3_bad, {"differences": k3_bad[:20]})

    # ---- K4: against PR 221, only allowed columns, only on allowed rows
    allowed_all = set(hb.LAG_COLS) | set(hb.STAGE_B_PREV)
    allowed_c = {"gss", "region", "region_code"} | set(FEATURES_NUMERIC)
    if k2:
        rel = ext.ballot_paper_id.isin(relabelled).to_numpy()
        allowed_rows = rel | ext.gss.isin(moved_codes).to_numpy() | hist.gss.isin(moved_codes).to_numpy()
        diff_cols, outside_cols, outside_rows = {}, {}, {}
        for c in hist.columns:
            if c not in ext.columns:
                outside_cols[c] = "missing"
                continue
            m = cell_diff(ext[c], hist[c])
            if not m.any():
                continue
            diff_cols[c] = int(m.sum())
            if c in allowed_all:
                pass
            elif c in allowed_c:
                if (m & ~rel).any():
                    outside_cols[c] = int((m & ~rel).sum())
            else:
                outside_cols[c] = int(m.sum())
            if (m & ~allowed_rows).any():
                outside_rows[c] = int((m & ~allowed_rows).sum())
        anchors_same = not any(c in diff_cols for c in hb.ANCHOR_COLS)
        checks.record("K4_only_rule_c_effects_against_pr221", not outside_cols and not outside_rows and anchors_same,
                      {"differing_columns": diff_cols, "outside_allowed_columns": outside_cols,
                       "outside_allowed_rows": outside_rows, "anchor_columns_identical": anchors_same})
    else:
        checks.record("K4_only_rule_c_effects_against_pr221", False, {"skipped": "K2 failed"})

    # ---- K5: against the corrected dataset, on its rows
    sub = e.loc[base.ballot_paper_id].reset_index()[base.columns]
    k5_cols = {}
    for c in base.columns:
        m = cell_diff(sub[c], base[c])
        if m.any():
            k5_cols[c] = int(m.sum())
    k5_out = {c: n for c, n in k5_cols.items() if c not in allowed_all}
    checks.record("K5_only_lags_change_against_corrected", not k5_out,
                  {"differing_columns": k5_cols, "outside_allowed": k5_out,
                   "anchor_columns_identical": not any(c in k5_cols for c in hb.ANCHOR_COLS)})

    # ---- K6
    keys = hb.KEYS
    s = ext[[f"s_{k}" for k in keys]].sum(axis=1)
    pv = ext[ext.prev_date.notna()]
    checks.record("K6_shares_and_previous_dates", int(((s - 1).abs() > 0.001).sum()) == 0 and int((pv.prev_date >= pv.date).sum()) == 0,
                  {"max_abs_share_deviation": float((s - 1).abs().max()), "rows_with_previous": int(len(pv)),
                   "previous_not_earlier": int((pv.prev_date >= pv.date).sum())})

    man["councils"] = {"corrected": int(base.council.nunique()), "byarm": int(ext.council.nunique()),
                       "only_in_byarm": sorted(set(ext.council.astype(str)) - set(base.council.astype(str)))}
    man["has_prev_by_year"] = {"corrected": {k: int(v) for k, v in base.groupby(base.date.str[:4]).has_prev.sum().items()},
                               "pr221": {k: int(v) for k, v in hist.groupby(hist.date.str[:4]).has_prev.sum().items()},
                               "byarm": {k: int(v) for k, v in ext.groupby(ext.date.str[:4]).has_prev.sum().items()}}
    man["outputs"] = {f.name: sha256(f) for f in sorted(OUT.iterdir()) if f.suffix in (".pkl", ".json")}
    man["checks"] = checks.results
    man["failed"] = checks.failed()
    (HERE / "results/byarm_build_manifest.json").write_text(json.dumps(man, indent=1, default=str) + "\n")
    if man["failed"]:
        sys.exit("STOP: checks failed: " + ", ".join(man["failed"]))
    print("all checks passed; results/byarm_build_manifest.json")


if __name__ == "__main__":
    main()
