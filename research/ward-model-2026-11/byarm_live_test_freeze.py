"""The freeze rule of LIVE_SPEC.md, applied to arm B1's live file (BYARM_LIVE_SPEC.md).

live_test_freeze.py tests merge_records on toy records; this file checks that the
B1 runner uses that same function, writes its own file, refuses to write with
uncommitted code, and that every record in the committed live/live_forecasts_b1.json
obeys the rule. Run: uv run python -m pytest byarm_live_test_freeze.py
(or uv run python byarm_live_test_freeze.py)."""
import json
from datetime import datetime, timedelta, timezone

import byarm_live_forecast as b1
import live_forecast as lf
from live_forecast import merge_records, polls_open_at
from live_test_freeze import raises


def utc(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def b1_doc():
    return json.loads(b1.LIVE_FILE.read_text(encoding="utf-8")) if b1.LIVE_FILE.exists() else None


def test_b1_uses_the_c2_freeze_rule_and_its_own_file():
    assert b1.lf.merge_records is merge_records
    assert b1.LIVE_FILE != lf.LIVE_FILE
    assert b1.LIVE_FILE.name == "live_forecasts_b1.json" and b1.LIVE_FILE.parent == lf.LIVE_DIR
    assert b1.MODEL_VERSION == "ward-model-2026-11/B1" != lf.MODEL_VERSION


def test_b1_swap_is_restored():
    saved = lf.BASE_DATASET, lf.fit_and_predict
    with b1.b1_model(["x"], {}):
        assert lf.BASE_DATASET == b1.B1_DATASET and lf.fit_and_predict is not saved[1]
    assert (lf.BASE_DATASET, lf.fit_and_predict) == saved


def test_b1_inputs_switch_on_s1_date():
    assert b1.features_for("2026-11-28") == b1.B1_FEATS_LATE
    assert b1.features_for("2024-07-31") == b1.C2_FEATS
    assert set(b1.B1_FEATS_LATE) - set(b1.C2_FEATS) == {"ge24_reform", "ge24_labour", "ge24_con", "nb_ge24_reform"}


def test_b1_refuses_to_write_with_uncommitted_code():
    saved = lf.code_state
    lf.code_state = lambda: ("abc", True)
    try:
        try:
            b1.main([])
        except SystemExit as e:
            assert "Uncommitted changes" in str(e)
        else:
            raise AssertionError("main wrote with dirty code")
    finally:
        lf.code_state = saved


def test_b1_file_records_obey_the_freeze_rule():
    doc = b1_doc()
    if doc is None:
        return  # no live run yet
    assert doc["model_version"] == b1.MODEL_VERSION and doc["forecaster"] == b1.FORECASTER
    for bid, r in doc["records"].items():
        assert r["ballot_paper_id"] == bid
        assert r["model_version"] == b1.MODEL_VERSION and r["forecaster"] == b1.FORECASTER
        assert r["code_dirty"] is False, bid
        assert r["polls_open_at"] == polls_open_at(r["polling_day"]).isoformat().replace("+00:00", "Z")
        # Written before its polls opened, or merge_records would have refused it.
        assert utc(r["captured_at"]) < utc(r["polls_open_at"]), bid
        if r["status"] == "forecast":
            assert r["called_leader"] == max(r["shares"], key=r["shares"].get)
            assert set(r["inputs"]) >= {"contest_files", "polls", "ward_features", "base_dataset", "fit_meta"}
            assert r["inputs"]["base_dataset"]["sha256"] == b1.B1_DATASET_SHA
        else:
            assert r["reason"] in lf.REASON_TEXT and r["shares"] is None


def test_b1_file_records_cannot_change_once_polls_open():
    doc = b1_doc()
    if doc is None:
        return
    recs = doc["records"]
    for bid, r in recs.items():
        opened = utc(r["polls_open_at"])
        changed = dict(r, called_leader="Others", captured_at=r["polls_open_at"])
        assert raises(lambda: merge_records(recs, {bid: changed}, opened)), bid
        assert merge_records(recs, {bid: dict(r)}, opened + timedelta(days=30)) == recs
        # One second before polls open a later capture may still replace it.
        early = opened - timedelta(seconds=1)
        later = dict(r, captured_at=early.isoformat().replace("+00:00", "Z"))
        assert merge_records({bid: r}, {bid: later}, early)[bid] == later


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
