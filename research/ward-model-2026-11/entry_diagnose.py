"""Reform UK entry wards: diagnosis from cached forecasts, no new fit (ENTRY_DIAGNOSIS.md).

"Entry" rows: May 2025 and May 2026 wards (and, reported apart, by-elections from 1 May 2025) where
Reform UK stood and the ward's previous contest in the model's own sense (latest earlier contest under
the same GSS code) had no Reform UK candidate. Tabulates Reform UK's actual share against the forecast of
PR 222's A2 (the reference bag) and of C2, and against descriptors known before polling day.

  uv run python entry_diagnose.py

Inputs (hash checked, this folder's own research caches): cache/rebuild/corrected/bridge_level_dataset.pkl,
cache/rebuild/corrected/fit_meta.pkl, cache/entry/reference/averaging_predictions.pkl (PR 222's A2 and C2);
cache/drive07/universe_features_v2.csv for each ward's local authority code (council type).
Output: results/entry_diagnosis.json. Research only; nothing on the site reads it.
"""
from __future__ import annotations

import json
import sys

import numpy as np
import pandas as pd

from backtest_b_fit import CLEAN
from bridge_level_fit import STAND
from common import LANES, OUT, UNIVERSE
from entry_common import (BASE_DATA, ENTRY_FROM, HASH, REF, REF_PRED, actuals, check_hashes, council_type,
                          entry_group, mapper, reform_block, verify_reference)
from rolling_score import arm_from

NUMERIC = {
    "prev_con_pp": "previous contest, Conservative share (points; 0 where it did not stand)",
    "prev_lab_pp": "previous contest, Labour share (points; 0 where it did not stand)",
    "prev_oth_pp": "previous contest, Others share (points; 0 where none stood)",
    "prev_ld_pp": "previous contest, Liberal Democrat share (points)",
    "prev_grn_pp": "previous contest, Green share (points)",
    "prev_gap_years": "years since the previous contest",
    "ge24_reform_pp": "ward's 4 July 2024 general election Reform UK share, bridged from constituency (points)",
}
CATEG = {"region": "region", "council_type": "council type (from the ward code and its local authority code)",
         "prev_year": "year of the previous contest"}


def bins(x: pd.Series, q=5):
    """Quintile labels of a numeric descriptor (ties kept together); NaN stays NaN."""
    ok = x.notna()
    lab = pd.Series(np.nan, index=x.index, dtype=object)
    if ok.sum() < q:
        return lab
    cuts = np.unique(np.nanquantile(x[ok], np.linspace(0, 1, q + 1)))
    b = pd.cut(x[ok], cuts, include_lowest=True, duplicates="drop")
    lab[ok] = [f"{iv.left:.1f} to {iv.right:.1f}" for iv in b]
    return lab


def table(fr: pd.DataFrame, by: pd.Series, order=None):
    out = []
    keys = order if order is not None else sorted(by.dropna().unique(), key=lambda s: float(str(s).split(" to ")[0]) if " to " in str(s) else str(s))
    for k in keys:
        g = fr[by == k]
        if not len(g):
            continue
        out.append({"bin": str(k), "rows": int(len(g)),
                    "actual_pp": round(float(g.act.mean()), 2), "a2_forecast_pp": round(float(g.a2.mean()), 2),
                    "c2_forecast_pp": round(float(g.c2.mean()), 2),
                    "a2_residual_pp": round(float((g.act - g.a2).mean()), 2),
                    "reform_won": int(g.won.sum()), "a2_called_first": int(g.a2_first.sum()),
                    "c2_called_first": int(g.c2_first.sum())})
    na = fr[by.isna()]
    if len(na):
        out.append({"bin": "missing", "rows": int(len(na)), "actual_pp": round(float(na.act.mean()), 2),
                    "a2_forecast_pp": round(float(na.a2.mean()), 2), "c2_forecast_pp": round(float(na.c2.mean()), 2),
                    "a2_residual_pp": round(float((na.act - na.a2).mean()), 2), "reform_won": int(na.won.sum()),
                    "a2_called_first": int(na.a2_first.sum()), "c2_called_first": int(na.c2_first.sum())})
    return out


def demean(fr, col, grp):
    return fr[col] - fr.groupby(grp)[col].transform("mean")


def within(fr: pd.DataFrame):
    """Within council and polling day: how each descriptor relates to actual, forecast and residual."""
    g = fr.council + "|" + fr.date
    keep = g.map(g.value_counts()) >= 3
    f = fr[keep].copy()
    gk = g[keep]
    out = {"rows_in_councils_with_3_or_more_entry_wards": int(len(f)), "councils_and_days": int(gk.nunique()),
           "sd_actual_within_pp": round(float(demean(f, "act", gk).std()), 2),
           "sd_a2_forecast_within_pp": round(float(demean(f, "a2", gk).std()), 2),
           "slope_actual_on_a2_within": round(float(np.polyfit(demean(f, "a2", gk), demean(f, "act", gk), 1)[0]), 3),
           "correlations": {}}
    res = demean(f.assign(r=f.act - f.a2), "r", gk)
    for c in NUMERIC:
        ok = f[c].notna()
        x = demean(f[ok], c, gk[ok])
        if x.std() == 0 or ok.sum() < 30:
            continue
        out["correlations"][c] = {
            "rows": int(ok.sum()),
            "with_actual": round(float(np.corrcoef(x, demean(f[ok], "act", gk[ok]))[0, 1]), 3),
            "with_a2_forecast": round(float(np.corrcoef(x, demean(f[ok], "a2", gk[ok]))[0, 1]), 3),
            "with_a2_residual": round(float(np.corrcoef(x, res[ok])[0, 1]), 3),
            "residual_change_per_10pp_or_year": round(float(np.polyfit(x, res[ok], 1)[0]) * (10 if c.endswith("_pp") else 1), 2),
        }
    return out


def beyond_forecast(fr: pd.DataFrame):
    """What a descriptor adds beyond the forecast itself. Within council and day: least squares of the
    residual on the forecast and the descriptor, both demeaned; between councils: the same on council
    and day means (councils with 3 or more entry wards). Coefficients in points per 10 points (per year
    for years since the previous contest)."""
    g = fr.council + "|" + fr.date
    f = fr[g.map(g.value_counts()) >= 3].copy()
    g = f.council + "|" + f.date
    f["r"] = f.act - f.a2
    out = {"within": {}, "between": {}}
    cm = f.groupby(g)[["r", "a2", "act"] + list(NUMERIC)].mean()
    out["between_slope_actual_on_a2_council_means"] = round(float(np.polyfit(cm.a2, cm.act, 1)[0]), 3)
    out["councils"] = int(len(cm))
    for c in NUMERIC:
        ok = f[c].notna()
        if ok.sum() < 30:
            continue
        x = demean(f[ok], c, g[ok]).to_numpy()
        fa = demean(f[ok], "a2", g[ok]).to_numpy()
        r = demean(f[ok], "r", g[ok]).to_numpy()
        X = np.column_stack([fa, x])
        b, *_ = np.linalg.lstsq(X, r, rcond=None)
        # partial correlation of residual and descriptor given the forecast
        rx = x - fa * (fa @ x) / (fa @ fa)
        rr = r - fa * (fa @ r) / (fa @ fa)
        unit = 10 if c.endswith("_pp") else 1
        out["within"][c] = {"rows": int(ok.sum()), "coef_forecast": round(float(b[0]), 3),
                            "coef_descriptor_per_unit": round(float(b[1]) * unit, 2),
                            "partial_correlation": round(float(np.corrcoef(rx, rr)[0, 1]), 3)}
        cmc = cm[[c, "a2", "r"]].dropna()
        Xb = np.column_stack([np.ones(len(cmc)), cmc.a2 - cmc.a2.mean(), cmc[c] - cmc[c].mean()])
        bb, *_ = np.linalg.lstsq(Xb, cmc.r.to_numpy(), rcond=None)
        out["between"][c] = {"councils": int(len(cmc)), "coef_forecast": round(float(bb[1]), 3),
                             "coef_descriptor_per_unit": round(float(bb[2]) * unit, 2)}
    return out


def ols_within(train: pd.DataFrame, test: pd.DataFrame, cols):
    """Descriptive only: least squares of the within council residual on the descriptors in one set,
    applied to another set; reports how much within council residual variance it removes there."""
    def prep(fr):
        fr = fr.dropna(subset=cols).copy()
        g = fr.council + "|" + fr.date
        fr = fr[g.map(g.value_counts()) >= 3]
        g = fr.council + "|" + fr.date
        X = np.column_stack([demean(fr, c, g) for c in cols])
        y = demean(fr.assign(r=fr.act - fr.a2), "r", g).to_numpy()
        return X, y
    Xa, ya = prep(train)
    Xb, yb = prep(test)
    beta = np.linalg.lstsq(Xa, ya, rcond=None)[0]
    r2 = lambda X, y: 1 - float(np.sum((y - X @ beta) ** 2) / np.sum(y ** 2))
    return {"inputs": cols, "train_rows": int(len(ya)), "test_rows": int(len(yb)),
            "coefficients_pp_per_unit": {c: round(float(b), 3) for c, b in zip(cols, beta)},
            "share_of_within_residual_variance_removed_train": round(r2(Xa, ya), 3),
            "share_of_within_residual_variance_removed_test": round(r2(Xb, yb), 3)}


def main():
    check_hashes()
    m = mapper()
    # Our own research caches, hash checked above.
    pred = pd.read_pickle(REF_PRED).set_index("ballot_paper_id")
    pred["is_by"] = pred.is_by.astype(bool)
    ok, got = verify_reference(pred, m)
    if not ok:
        sys.exit(f"STOP: A2 cache does not reproduce results/averaging_summary.json: {got}")
    data = pd.read_pickle(BASE_DATA).set_index("ballot_paper_id")
    uni = pd.read_csv(UNIVERSE, dtype=str, keep_default_na=False).set_index("gss")["lad_cd"].to_dict()

    df = pred.join(data[["gss", "region", "has_prev", "prev_rel_ref", "prev_date", "prev_gap_years", "ge24_reform"]
                        + [f"prev_s_{k}" for k in ("con", "lab", "oth", "ld", "grn", "ref")]])
    grp = entry_group(df)
    act, lead = actuals(df)
    arms = {"a2": arm_from(df, "a2"), "c2": arm_from(df, "c2")}

    sched = (~df.is_by) & df.date.isin(["2025-05-01", "2026-05-07"])
    byl = df.is_by & (df.date >= ENTRY_FROM)
    res = {"inputs": {str(p.name): h for p, h in HASH.items()}, "reference_check": {s: list(v) for s, v in got.items()},
           "definition": "entry = Reform UK stood, the ward's latest earlier contest under the same GSS code exists and had no Reform UK candidate (prev_rel_ref blank, has_prev 1)"}

    # ---- the groups, Reform UK block (cf. PR 220, there for C2 only)
    res["groups"] = {}
    for name, mask in {"may_2025": (~df.is_by) & (df.date == "2025-05-01"), "may_2026": (~df.is_by) & (df.date == "2026-05-07"),
                       "mays_2025_2026": sched, "byelections_from_2025-05-01": byl}.items():
        res["groups"][name] = {g: {"rows": int((mask & (grp == g)).sum()),
                                   **{a: reform_block(list(df.index[mask & (grp == g)]), arms[a], act, lead) for a in arms}}
                               for g in ["reform_prev", "entry", "no_prev"]}

    # ---- entry frame: forecastable rows where Reform UK stood
    def frame(mask):
        ids = [i for i in df.index[mask & (grp == "entry")] if i in arms["a2"] and i in arms["c2"]]
        f = df.loc[ids].copy()
        f["act"] = [100 * act[i][REF] for i in ids]
        f["a2"] = [100 * arms["a2"][i]["shares"][REF] for i in ids]
        f["c2"] = [100 * arms["c2"][i]["shares"][REF] for i in ids]
        f["won"] = [lead[i] == REF for i in ids]
        f["a2_first"] = [arms["a2"][i]["leader"] == REF for i in ids]
        f["c2_first"] = [arms["c2"][i]["leader"] == REF for i in ids]
        for k in ("con", "lab", "oth", "ld", "grn"):
            f[f"prev_{k}_pp"] = 100 * f[f"prev_s_{k}"].astype(float)
        f["ge24_reform_pp"] = 100 * f.ge24_reform.astype(float)
        f["council_type"] = [council_type(g, uni.get(g)) for g in f.gss]
        f["prev_year"] = f.prev_date.astype(str).str[:4]
        return f

    frames = {"mays_2025_2026": frame(sched), "may_2025": frame((~df.is_by) & (df.date == "2025-05-01")),
              "may_2026": frame((~df.is_by) & (df.date == "2026-05-07")), "byelections_from_2025-05-01": frame(byl)}
    res["entry_rows_forecast"] = {k: int(len(v)) for k, v in frames.items()}
    res["missing_previous_shares"] = {k: int(v.prev_s_con.isna().sum()) for k, v in frames.items()}

    res["tables"] = {}
    for name, f in frames.items():
        t = {}
        for c in NUMERIC:
            t[c] = table(f, bins(f[c]))
        for c in CATEG:
            t[c] = table(f, f[c])
        res["tables"][name] = t

    res["within_council"] = {k: within(f) for k, f in frames.items() if len(f) > 50}
    res["beyond_forecast"] = {k: beyond_forecast(f) for k, f in frames.items() if k != "byelections_from_2025-05-01"}
    cols = ["prev_con_pp", "prev_lab_pp", "prev_oth_pp", "prev_gap_years", "ge24_reform_pp"]
    res["out_of_time_descriptive"] = {
        "may_2025_to_may_2026": ols_within(frames["may_2025"], frames["may_2026"], cols),
        "may_2026_to_may_2025": ols_within(frames["may_2026"], frames["may_2025"], cols),
        "may_2025_to_may_2026_ge24_only": ols_within(frames["may_2025"], frames["may_2026"], ["ge24_reform_pp"]),
        "may_2025_to_may_2026_previous_contest_only": ols_within(frames["may_2025"], frames["may_2026"], ["prev_con_pp", "prev_lab_pp", "prev_oth_pp"]),
    }
    feats = list(dict.fromkeys(CLEAN + STAND))
    res["what_c2_already_uses"] = {
        "inputs": len(feats),
        "previous_contest_inputs": [f for f in feats if f.startswith("prev_") or f == "has_prev"],
        "ge24_inputs_in_c2": [f for f in feats if f.startswith("ge24") or f.startswith("nb_ge24")],
        "region_code_in_c2": "region_code" in feats,
        "council_type_input": "none (no input names the council's tier)",
    }
    OUT.mkdir(exist_ok=True)
    (OUT / "entry_diagnosis.json").write_text(json.dumps(res, indent=1, default=float) + "\n")

    print("reference A2 reproduced:", got["scheduled_pooled_six"], got["byelections_all"])
    for n, g in res["groups"].items():
        for k, v in g.items():
            print(n, k, v["rows"], {a: (v[a].get("calibration_slope"), v[a]["wards_called_first"], v[a]["wards_won"], v[a].get("signed_error_pp")) for a in arms})
    print(json.dumps(res["entry_rows_forecast"]), json.dumps(res["missing_previous_shares"]))
    for n, w in res["within_council"].items():
        print(n, json.dumps(w))
    print(json.dumps(res["out_of_time_descriptive"]))
    print(json.dumps(res["beyond_forecast"], indent=1))
    for c in list(NUMERIC) + list(CATEG):
        print("==", c)
        for r in res["tables"]["mays_2025_2026"][c]:
            print("  ", r)


if __name__ == "__main__":
    main()
