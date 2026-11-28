"""Shared pieces of the Reform UK entry study (ENTRY_DIAGNOSIS.md, ENTRY_SPEC.md).

Research only; nothing on the site reads anything this folder writes.
"""
from __future__ import annotations

import json
import sys

import numpy as np
import pandas as pd

from bridge_level_fit import SCHEDULED
from common import CACHE, HERE, LANES, LANE_KEY, sha256
from rolling_score import arm_from
from score import Mapper, score_arm, top

REF = "Reform UK"
KEYS = [LANE_KEY[p] for p in LANES]
BASE = CACHE / "rebuild" / "corrected"
BASE_DATA = BASE / "bridge_level_dataset.pkl"
BASE_STAGE1 = BASE / "dataset.pkl"
META = BASE / "fit_meta.pkl"
ENTRY = CACHE / "entry"
# A copy of PR 222's A2 forecasts (cache/averaging/corrected/averaging_predictions.pkl of that session),
# copied byte for byte into cache/entry/reference/.
REF_PRED = ENTRY / "reference" / "averaging_predictions.pkl"
HASH = {
    BASE_DATA: "3393cfdba3437f46ad2f2b8485e1621b8a38d4c5605ee33c4c4cd9be38de53a8",
    BASE_STAGE1: "c2fa5e5272b0fcb68d8679eeb97188e576ea8b791998a2daf072905190f2408b",
    META: "936d07ee4d9004d1cdd811796f60dbfb1b22a723e7575789b56292c287ac67ad",
    REF_PRED: "d7aa1737b54989198b4ff057eb4816db229f34a60aa088b808b0e479842bcc0b",
}
YEAR = {d: d[:4] for d in SCHEDULED}
ENTRY_FROM = "2025-05-01"


def check_hashes(paths=None):
    for p in (paths or HASH):
        if sha256(p) != HASH[p]:
            sys.exit(f"STOP: {p} does not match its hash")


def mapper():
    # Our own frozen settings file (research cache), hash checked.
    fm = pd.read_pickle(META)
    return Mapper({p: fm["lanes"][p]["oof_logit_resid_sd"] for p in LANES})


def actuals(df):
    act = {i: {p: float(r[f"s_{LANE_KEY[p]}"]) for p in LANES} for i, r in df.iterrows()}
    return act, {i: top(act[i]) for i in df.index}


def sets_of(df):
    sched, by = df[~df.is_by], df[df.is_by]
    s = {f"scheduled_{YEAR[d]}": list(sched[sched.date == d].index) for d in SCHEDULED}
    s["scheduled_pooled_six"] = list(sched[sched.date.isin(SCHEDULED)].index)
    s["scheduled_pooled_five_without_2026"] = list(sched[sched.date.isin(SCHEDULED[:-1])].index)
    s["byelections_all"] = list(by.index)
    return s


def verify_reference(pred: pd.DataFrame, m: Mapper):
    """A2's cached forecasts must give every figure of results/averaging_summary.json for a2 on the corrected inputs."""
    want = json.loads((HERE / "results" / "averaging_summary.json").read_text())["scores"]["corrected"]
    act, lead = actuals(pred)
    arm = arm_from(pred, "a2")
    got = {}
    for s, ids in sets_of(pred).items():
        sc = score_arm(ids, arm, act, lead, m)
        w = want[s]["arms"]["a2"]
        got[s] = (sc["leader_correct"], sc["share_mae_pp_all_lanes"])
        if sc["leader_correct"] != w["leader_correct"] or sc["share_mae_pp_all_lanes"] != w["share_mae_pp_all_lanes"] \
                or sc["wards_forecast"] != w["wards_forecast"] or len(ids) != want[s]["rows"]:
            return False, got
    return True, got


def entry_group(df: pd.DataFrame) -> pd.Series:
    """PR 220's groups, by the model's own rule: the latest earlier contest under the same GSS code.

    reform_prev: Reform UK stood and has a previous result there; entry: Reform UK stood, the ward had an
    earlier contest and Reform UK did not stand in it; no_prev: Reform UK stood, no earlier contest;
    not_standing: Reform UK did not stand."""
    st = df.stood_ref.astype(bool)
    prev = df.prev_rel_ref.notna()
    hp = df.has_prev.fillna(0).astype(bool)
    return pd.Series(np.select([st & prev, st & ~prev & hp, st & ~prev & ~hp],
                               ["reform_prev", "entry", "no_prev"], "not_standing"), index=df.index)


def reform_block(ids, arm, act, lead):
    """Reform UK's spread on one set of rows, as spread_diagnose.reform_block (PR 220)."""
    st = [i for i in ids if arm.get(i) and arm[i]["shares"].get(REF, 0) > 0]
    f = np.array([arm[i]["shares"][REF] for i in st])
    s = np.array([act[i][REF] for i in st])
    won = [i for i in ids if lead[i] == REF]
    called = [i for i in ids if arm.get(i) and arm[i]["leader"] == REF]
    r = {"rows_reform_stood_forecast": len(st), "wards_won": len(won), "wards_called_first": len(called),
         "called_first_and_won": len(set(won) & set(called))}
    if len(st):
        r["signed_error_pp"] = round(100 * float(np.mean(f - s)), 2)
        r["mae_pp"] = round(100 * float(np.mean(np.abs(f - s))), 2)
        r["mean_forecast_pp"] = round(100 * float(np.mean(f)), 2)
        r["mean_actual_pp"] = round(100 * float(np.mean(s)), 2)
    if len(st) > 10 and np.std(f) > 0:
        r["calibration_slope"] = round(float(np.polyfit(f, s, 1)[0]), 3)
    return r


def council_type(gss: str, lad_cd: str | None) -> str:
    if isinstance(gss, str) and gss.startswith("E58"):
        return "county division"
    p = (lad_cd or "")[:3]
    return {"E06": "unitary", "E07": "district", "E08": "metropolitan borough", "E09": "London borough"}.get(p, "other or unknown")
