"""Build the input sets of arms H and E (ENTRY_SPEC.md), with checks. No fit.

    uv run python entry_build.py

H: the corrected rebuild's final dataset with the ward lags (prev_rel_*, prev_gap_years, has_prev)
recomputed so that the 2023 contests of PR 221's set A count as earlier contests. Those contests are
lag sources only: they are not added as rows, so they are neither training nor test rows, and no
anchor, standing rate, feature or target of any existing row changes. Year means for prev_rel_* are
taken over the dataset's own rows, as before, so a row whose previous contest is unchanged keeps
its lags exactly. PR 221's code reissue relabelling (its set C) and its bridged May 2026 rows (set B)
are left out.

E: H plus one Reform UK column, prev_rel_ref_entry, used by the Reform UK lane only in place of
prev_rel_ref: equal to prev_rel_ref, except on rows dated after 4 July 2024 that have a previous
contest in which Reform UK did not stand, where it is the ward's GE2024 Reform UK share minus
GE24_MEAN (the mean of ge24_reform over the feature file's 8,175 rows).

Inputs (this folder's own research caches, hash checked): cache/rebuild/corrected/{dataset,
bridge_level_dataset}.pkl; data/identity/wards-2027-baselines.json; cache/drive07/universe_features_v2.csv.
Outputs: cache/entry/H/bridge_level_dataset.pkl, cache/entry/history_lag_rows.pkl,
results/entry_build_manifest.json. Research only; nothing on the site reads any of it.
"""
from __future__ import annotations

import json
import sys
from collections import Counter

import numpy as np
import pandas as pd

from common import HERE, LANES, LANE_KEY, REPO, UNIVERSE, read_json, sha256
from entry_common import BASE_DATA, BASE_STAGE1, ENTRY, HASH, check_hashes, entry_group
from history_build import BASELINES, lane_of_label

KEYS = [LANE_KEY[p] for p in LANES]
LAG_COLS = [f"prev_rel_{k}" for k in KEYS] + ["prev_gap_years", "has_prev"]
GE24_DAY = "2024-07-04"
GE24_MEAN = 0.16147668216104508  # mean of ge24_reform over the 8,175 rows of universe_features_v2.csv
H_DIR = ENTRY / "H"
LAG_ROWS = ENTRY / "history_lag_rows.pkl"
EXTRA_HASH = {BASELINES: "414b844f34ca30c592d974342f0a7b9ea58062a3bd0687ce24ce150742399534",
              UNIVERSE: "592a5e96f447a719c61db231c93e14babacbc9d0a344c83041cf1a03b3f97404"}


def ward_lags(df: pd.DataFrame, extra: pd.DataFrame | None = None) -> pd.DataFrame:
    """prepare.py's ward lag block (as copied in history_build.ward_lags), with one change: the
    contests in `extra` join the per code history used to find the latest earlier contest, but not the
    year means. With extra None this is the block exactly."""
    cols = ["gss", "d"] + [f"s_{k}" for k in KEYS] + [f"stood_{k}" for k in KEYS]
    hist = df[df["gss"].notna() & (df["gss"] != "")][cols].copy()
    hist = hist.sort_values("d")
    hist["year"] = hist["d"].dt.year
    look = hist if extra is None else pd.concat([hist, extra[cols].assign(year=extra["d"].dt.year)]).sort_values("d", kind="stable")
    by_gss = {g: grp for g, grp in look.groupby("gss")}
    ym_cache = {}

    def year_mean(year: int, before: pd.Timestamp):
        key = (year, before if before.year == year else None)
        if key not in ym_cache:
            h = hist[(hist.year == year) & (hist.d < before)]
            ym_cache[key] = {k: float(h.loc[h[f"stood_{k}"], f"s_{k}"].mean()) if h[f"stood_{k}"].any() else np.nan for k in KEYS}
        return ym_cache[key]

    lag = {f"prev_rel_{k}": [] for k in KEYS}
    gap, has_prev = [], []
    for g, dd in zip(df["gss"], df["d"]):
        grp = by_gss.get(g)
        prev = None
        if grp is not None:
            earlier = grp[grp.d < dd]
            if len(earlier):
                prev = earlier.iloc[-1]
        if prev is None:
            for k in KEYS:
                lag[f"prev_rel_{k}"].append(np.nan)
            gap.append(np.nan)
            has_prev.append(0)
            continue
        ym = year_mean(prev.d.year, dd)
        for k in KEYS:
            lag[f"prev_rel_{k}"].append(prev[f"s_{k}"] - ym[k] if prev[f"stood_{k}"] else np.nan)
        gap.append((dd - prev.d).days / 365.25)
        has_prev.append(1)
    out = df.copy()
    for c, v in lag.items():
        out[c] = v
    out["prev_gap_years"] = gap
    out["has_prev"] = has_prev
    return out


def lag_rows(stage1: pd.DataFrame):
    """PR 221's set A (history_build.new_rows, block A), as lag sources: gss, date and lane shares only."""
    uni = set(pd.read_csv(UNIVERSE, dtype=str, keep_default_na=False).gss)
    base_ids = set(stage1.ballot_paper_id)
    rep = Counter()
    rows = []
    for w in read_json(BASELINES)["wards"]:
        b = w.get("baseline")
        if not b or w["method"] != "same_ward" or b.get("source") != "dc2027":
            continue
        if b["ballot_paper_id"] in base_ids:
            rep["already_in_dataset"] += 1
            continue
        g = w.get("gss_code")
        if g not in uni:
            rep["left_out_code_without_feature_row"] += 1
            continue
        lanes = {p: 0.0 for p in LANES}
        for lab, v in b["shares"].items():
            lanes[lane_of_label(lab)] += float(v or 0)
        if abs(sum(lanes.values()) - 1) > 0.001:
            rep["left_out_shares_do_not_sum_to_one"] += 1
            continue
        r = {"ballot_paper_id": b["ballot_paper_id"], "date": b["date"], "gss": g, "council": w["council_slug"], "is_by": False}
        for p in LANES:
            r[f"s_{LANE_KEY[p]}"] = lanes[p]
            r[f"stood_{LANE_KEY[p]}"] = lanes[p] > 0
        rows.append(r)
        rep[f"added_{b['date']}"] += 1
    out = pd.DataFrame(rows)
    out["d"] = pd.to_datetime(out["date"])
    return out, dict(rep)


def entry_column(df: pd.DataFrame) -> pd.Series:
    """E's Reform UK lane input (ENTRY_SPEC.md)."""
    fill = (df["date"] > GE24_DAY) & (df["has_prev"] == 1) & df["prev_rel_ref"].isna() & df["ge24_reform"].notna()
    return pd.Series(np.where(fill, df["ge24_reform"].astype(float) - GE24_MEAN, df["prev_rel_ref"]), index=df.index), fill


def same(a: pd.Series, b: pd.Series) -> np.ndarray:
    return ((a == b) | (a.isna() & b.isna())).to_numpy()


def main():
    check_hashes([BASE_DATA, BASE_STAGE1])
    for p, h in EXTRA_HASH.items():
        if sha256(p) != h:
            sys.exit(f"STOP: {p} does not match its hash")
    uni = pd.to_numeric(pd.read_csv(UNIVERSE, dtype=str, keep_default_na=False).ge24_reform, errors="coerce")
    if abs(float(uni.mean()) - GE24_MEAN) > 1e-15 or len(uni) != 8175:
        sys.exit("STOP: GE24_MEAN does not match the feature file")
    man = {"spec": "ENTRY_SPEC.md", "checks": {}}
    # Our own research caches (rebuild.py output), hash checked above.
    stage1 = pd.read_pickle(BASE_STAGE1)
    base = pd.read_pickle(BASE_DATA)
    assert (stage1.ballot_paper_id.values == base.ballot_paper_id.values).all()

    # ---- H0: the lag function with nothing extra reproduces the base lags on every row
    h0 = ward_lags(stage1)
    diff0 = {c: int((~same(h0[c], base[c])).sum()) for c in LAG_COLS}
    man["checks"]["H0_lag_block_reproduces_base"] = {"ok": all(v == 0 for v in diff0.values()), "rows_differing": diff0}
    if not man["checks"]["H0_lag_block_reproduces_base"]["ok"]:
        sys.exit(f"STOP: H0 {diff0}")

    # ---- H
    extra, rep = lag_rows(stage1)
    man["lag_rows"] = {"report": rep, "rows": int(len(extra)), "by_date": {k: int(v) for k, v in extra.date.value_counts().sort_index().items()},
                       "reform_uk_stood": int(extra.stood_ref.sum())}
    hl = ward_lags(stage1, extra)
    H = base.copy()
    for c in LAG_COLS:
        H[c] = hl[c].to_numpy()
    changed = np.zeros(len(H), dtype=bool)
    for c in LAG_COLS:
        changed |= ~same(H[c], base[c])
    other = [c for c in base.columns if c not in LAG_COLS and not same(H[c], base[c]).all()]
    man["checks"]["H1_only_lag_columns_change"] = {"ok": not other, "other_columns_changed": other}
    # every changed row must now take a lag contest from the extra rows: previous contest dated in 2023 and its code in extra
    ex_g = set(extra.gss)
    bad = int((changed & ~(H.gss.isin(ex_g) & (H.d > pd.Timestamp("2023-05-04")))).sum())
    man["checks"]["H2_changed_rows_are_later_rows_of_lag_codes"] = {"ok": bad == 0, "rows_outside": bad}
    gained = (base.has_prev == 0) & (H.has_prev == 1)
    lost = (base.has_prev == 1) & (H.has_prev == 0)
    man["checks"]["H3_no_row_loses_a_previous_contest"] = {"ok": int(lost.sum()) == 0, "rows": int(lost.sum())}
    yt = lambda m: {f"{y} {'by-election' if b else 'May'}": int(n) for (y, b), n in H[m].groupby([H.date.str[:4], H.is_by.astype(bool)]).size().items()}
    man["H"] = {"rows_with_changed_lags": int(changed.sum()), "by_year_and_type": yt(changed),
                "rows_gaining_a_previous_contest": int(gained.sum()), "gaining_by_year_and_type": yt(gained),
                "anchored_rows_with_changed_lags": int((changed & base.anchor_kind.notna()).sum())}
    gb, gh = entry_group(base), entry_group(H)
    man["H"]["reform_groups_from_2025-05-01"] = {
        "base": {k: int(v) for k, v in gb[(base.date >= "2025-05-01")].value_counts().items()},
        "H": {k: int(v) for k, v in gh[(H.date >= "2025-05-01")].value_counts().items()}}

    # ---- E
    col, fill = entry_column(H)
    H["prev_rel_ref_entry"] = col.to_numpy()
    man["E"] = {"ge24_mean": GE24_MEAN, "rows_filled": int(fill.sum()),
                "filled_by_year_and_type": yt(fill),
                "filled_where_reform_uk_stood": int((fill & H.stood_ref.astype(bool)).sum()),
                "filled_anchored_reform_uk_stood_by_year_and_type": yt(fill & H.stood_ref.astype(bool) & H.anchor_kind.notna()),
                "rows_after_ge24_with_previous_contest_reform_absent_but_no_ge24_share": int(((H.date > GE24_DAY) & (H.has_prev == 1) & H.prev_rel_ref.isna() & H.ge24_reform.isna()).sum())}
    same_elsewhere = same(H.prev_rel_ref_entry[~fill], H.prev_rel_ref[~fill]).all()
    man["checks"]["E1_column_equals_prev_rel_ref_off_the_fill"] = {"ok": bool(same_elsewhere)}

    H_DIR.mkdir(parents=True, exist_ok=True)
    H.to_pickle(H_DIR / "bridge_level_dataset.pkl")
    extra.to_pickle(LAG_ROWS)
    man["inputs"] = {str(p.name): h for p, h in list(HASH.items())[:2]} | {str(p.name): h for p, h in EXTRA_HASH.items()}
    man["outputs"] = {"cache/entry/H/bridge_level_dataset.pkl": sha256(H_DIR / "bridge_level_dataset.pkl"),
                      "cache/entry/history_lag_rows.pkl": sha256(LAG_ROWS)}
    man["failed"] = [k for k, v in man["checks"].items() if not v["ok"]]
    (HERE / "results" / "entry_build_manifest.json").write_text(json.dumps(man, indent=1) + "\n")
    print(json.dumps(man, indent=1))
    if man["failed"]:
        sys.exit("STOP: checks failed: " + ", ".join(man["failed"]))


if __name__ == "__main__":
    main()
