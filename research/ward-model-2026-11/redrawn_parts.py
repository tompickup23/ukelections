"""Rows for a redrawn ward made from its old parts (REDRAWN_SPEC.md). Used by the back-test and the 2027 inputs."""
from __future__ import annotations

import numpy as np
import pandas as pd

from bridge_level_fit import KEYS
from prepare import FEATURES_NUMERIC, REGIONS, fnum

HALF = 0.5


def features(parts, universe):
    """Weighted mean of the old wards' features, each over the old wards that have it; region of the largest part."""
    out = {}
    for c in FEATURES_NUMERIC:
        num = den = 0.0
        for p, w in parts.items():
            v = fnum(universe[p].get(c)) if p in universe else np.nan
            if not np.isnan(v):
                num, den = num + w * v, den + w
        out[c] = num / den if den > 0 else np.nan
    out["region"] = universe.get(max(parts, key=parts.get), {}).get("region_name")
    out["region_code"] = float(REGIONS.index(out["region"])) if out["region"] in REGIONS else np.nan
    return out


def latest(history, before):
    """Each old ward's last ordinary contest dated before `before`."""
    return history[history.date < before].sort_values("date").groupby("gss").tail(1).set_index("gss")


def notional(parts, last):
    """The weighted past result, or None where old wards holding under half the weight have one."""
    have = {p: w for p, w in parts.items() if p in last.index}
    cover = sum(have.values())
    if cover < HALF:
        return None
    s = {k: sum(w * float(last.at[p, f"s_{k}"]) for p, w in have.items()) / cover for k in KEYS}
    big = max(have, key=have.get)
    oth = sum(w for p, w in have.items() if bool(last.at[p, "stood_oth"])) / cover
    return {"shares": s, "date": last.at[big, "date"], "cover": cover, "others_stood": oth >= HALF}


def year_means(past):
    ref = past[past.gss.notna() & (past.gss != "") & past.s_ref.notna()]
    return {y: {k: float(g.loc[g[f"stood_{k}"].astype(bool), f"s_{k}"].mean()) for k in KEYS} for y, g in ref.groupby(ref.date.str[:4])}


def past_inputs(n, when, means, nat):
    """The model's inputs about the ward's own past; all blank where n is None."""
    out = {f"prev_rel_{k}": np.nan for k in KEYS} | {f"prev_nat_stand_{k}": np.nan for k in KEYS} | {"prev_gap_years": np.nan, "has_prev": 0}
    if n is None:
        return out
    ym = means.get(n["date"][:4], dict.fromkeys(KEYS, np.nan))
    for k in KEYS:
        out[f"prev_rel_{k}"] = n["shares"][k] - ym[k] if n["shares"][k] > 0 else np.nan
        out[f"prev_nat_stand_{k}"] = float(nat.at[n["date"], f"nat_stand_{k}"]) if n["date"] in nat.index else np.nan
    out["prev_gap_years"] = (pd.Timestamp(when) - pd.Timestamp(n["date"])).days / 365.25
    out["has_prev"] = 1
    return out
