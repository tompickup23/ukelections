"""Second trial of the May 2027 ward forecast, on the ward list of 26 December 2026. UNPUBLISHED, NOT VINTAGE 1.

    uv run python v2027_rerun.py

The model, polls, run date, by-elections and fill rule are those of v2027_trial.py. What changes:
  ward list   194 verified councils, 4,405 wards (sha256 below)
  bridge      v2027_bridge.py rerun for that list: two more wards, the other 329 unchanged
  redrawn     115 wards take the inputs of REDRAWN_RESULTS.md; the other 323 stay blank
  history     county council results wrongly joined to district wards of the same name are dropped, and the
              12 results corrected in data/identity/wards-2027-corrections.json replace what was held
  residents   bridged wards' true counts are multiplied by 4, the scale the model was trained on (REDRAWN_RESULTS.md)

No correction for wards where Reform UK is new: it failed its test (NEWPARTY_RESULTS.md).

Checks fixed before the first run. Against the first trial's rules on the same wards:
  1. every training row's inputs are identical;
  2. outside the wards named above, a ward's inputs differ only in the national and council standing rates;
  3. no past result is dated on or after 7 May 2026, and none replaces history the model holds;
  4. every ward's shares sum to one, and exactly the 323 redrawn wards have no forecast.
Outputs: data/forecasts/research/wards-2027-trial-2.json, results/v2027_rerun.json
"""
from __future__ import annotations

import contextlib
import io
import json
from collections import Counter
from pathlib import Path

import numpy as np
import pandas as pd

import filled_history_build as fb
import v2027_aggregate as agg
import v2027_forecast as v
import v2027_trial as t1
from common import LANE_KEY, LANES, OUT, REPO, read_json, sha256
from redrawn_parts import past_inputs, year_means

KEYS, STORE = v.KEYS, Path.home() / "ukelections-research-cache"
WORK = STORE / "rerun-2027-2026-12-26"
OUTFILE = REPO / "data/forecasts/research/wards-2027-trial-2.json"
RESULTS = OUT / "v2027_rerun.json"
WARDS_SHA = "cf32bc51c6a90c71fb6dd73820de85dae916569e10d9b9ee70bd9b415d39da58"
REDRAWN = STORE / "redrawn-2026-12/redrawn_2027_inputs.json"
RESIDENTS = 4
BLANK = 323  # redrawn wards with no forecast; v2027_trial3.py sets its own
COUNTIES = set("cambridgeshire cumbria derbyshire devon dorset east-sussex essex gloucestershire hampshire hertfordshire kent lancashire leicestershire lincolnshire norfolk north-yorkshire northamptonshire nottinghamshire oxfordshire somerset staffordshire suffolk surrey warwickshire west-sussex worcestershire buckinghamshire".split())
UNITARY_FROM = {"north-yorkshire": "2022", "somerset": "2022", "dorset": "2019", "buckinghamshire": "2020"}

redrawn = read_json(REDRAWN)["wards"]
code = lambda i: f"R27:{i}"
first_routes, first_latest = v.routes, t1.latest_results
frames, used = {}, {}


def county_mixups():
    joined = json.loads((fb.SRC / "contests.json").read_text())
    return {tuple(k.split("|")) for k, m in joined.items() if not m["by"] and m["council"] in COUNTIES
            and k.startswith("E05") and k.split("|")[1][:4] < UNITARY_FROM.get(m["council"], "9")}


def routes(wards, universe, bridge):
    return {i: ("bridge", None) if i in redrawn else r for i, r in first_routes(wards, universe, bridge).items()}


def latest_results(wards):
    out = first_latest(wards)
    for c in read_json(REPO / "data/identity/wards-2027-corrections.json")["baselines"]:
        if c["id"] in out and out[c["id"]][0] <= c["date"]:
            s = dict.fromkeys(KEYS, 0.0)
            for label, votes in c["votes"].items():
                s[LANE_KEY[t1.lane_of_label(label)]] += sum(votes) / c["total_votes"]
            assert abs(sum(s.values()) - 1) < 1e-6, c["id"]
            out[c["id"]] = (c["date"], s, {k: s[k] > 0 for k in KEYS}, "corrected")
    return out


def build(wards, route, bridge, polls, contests):
    ward2 = [{**w, "gss_code": code(w["id"])} if w["id"] in redrawn else w for w in wards]
    extra = {code(i): {"population": r["features"]["d_total_residents"] / RESIDENTS, "parents": {p: x["weight"] for p, x in r["parts"].items()}} for i, r in redrawn.items()}
    df, tgt, meta, prevs, facts = t1.build_with(True)(ward2, route, bridge | extra, polls, contests)
    df.loc[[i for i in tgt if meta[df.at[i, "ballot_paper_id"]][1]["route"] == "bridge"], "d_total_residents"] *= RESIDENTS
    past = df[df.s_ref.notna()]
    means, nat = year_means(past), df[~df._target].groupby("date")[[f"nat_stand_{k}" for k in KEYS]].first()
    anch = df[~df._target & df.anchor_kind.notna()].groupby("date")[[f"a_{k}" for k in KEYS]].first()
    for i in tgt:
        bid = df.at[i, "ballot_paper_id"]
        w, info = meta[bid]
        if w["id"] not in redrawn:
            continue
        r = redrawn[w["id"]]
        for c, x in r["features"].items():
            assert c == "region" or x is None or abs(float(df.at[i, c]) - x) < 1e-3 * max(1, abs(x)), (w["id"], c)
            df.at[i, c] = np.nan if x is None else x
        p = r["past"]
        for c, x in past_inputs(p, v.POLLING_DAY, means, nat).items():
            df.at[i, c] = x
        df.at[i, "stood_oth"] = bool(p and p["others_stood"])
        info["last_scheduled"] = p and p["date"]
        if p:
            ok = p["date"] in anch.index
            prevs[bid] = {"date": p["date"], "anchored": ok, "s": {q: p["shares"][LANE_KEY[q]] for q in LANES},
                          "a": {q: float(anch.at[p["date"], f"a_{LANE_KEY[q]}"]) if ok else np.nan for q in LANES}}
            used[w["id"]] = (p["date"], "old wards")
    st = df.loc[tgt, [f"stood_{k}" for k in KEYS]].astype(float)
    df.loc[tgt, "n_standing"] = st.sum(axis=1)
    for k in KEYS:
        df.loc[tgt, f"nat_stand_{k}"] = st[f"stood_{k}"].mean()
        df.loc[tgt, f"cou_stand_{k}"] = st[f"stood_{k}"].groupby(df.loc[tgt, "council"]).transform("mean")
    facts["nat_stand_2027"] = {v.LANE_OF[k]: float(df.at[tgt[0], f"nat_stand_{k}"]) for k in KEYS}
    frames["now"] = (df.copy(), list(tgt), meta)
    return df, tgt, meta, prevs, facts


def main():
    pins = {t1.POLLS: t1.POLLS_SHA, t1.HIST: read_json(OUT / "filled_build.json")["history_sha256"], v.WARDS: WARDS_SHA,
            REDRAWN: read_json(OUT / "redrawn_2027_coverage.json")["inputs_sha256"]}
    for p, h in pins.items():
        if sha256(p) != h:
            t1.stop(f"{p} is not the file named")
    v.RUN_DATE, v.CONTEST_COMMIT, v.BRIDGE = t1.RUN_DATE, t1.CONTESTS, WORK / "bridge.pkl"
    v.HASHES = {p: h for p, h in v.HASHES.items() if p not in (v.POLLS_TS, v.WARDS, v.COUNCILS)}
    v.POLLS_TS = t1.POLLS
    v.HASHES.update({t1.POLLS: t1.POLLS_SHA, v.WARDS: WARDS_SHA, v.COUNCILS: sha256(v.COUNCILS)})

    # the first trial's rules on this ward list, for the comparison only
    wards = [w for w in read_json(v.WARDS)["wards"] if w["block"] == "verified"]
    universe = set(pd.read_csv(v.UNIVERSE, usecols=["gss"]).gss)
    bridge = pd.read_pickle(v.BRIDGE)
    a, ta, ma, _, _ = t1.build_with(True)(wards, first_routes(wards, universe, bridge), bridge, v.lf.load_polls(t1.POLLS), v.load_contests_at(t1.CONTESTS))
    held_before = {ma[a.at[i, "ballot_paper_id"]][0]["id"] for i in ta} - set(t1.filled_from)
    old_fill = dict(t1.filled_from)
    t1.filled_from.clear()

    bad = county_mixups()
    h = pd.read_pickle(t1.HIST)
    clean = h[[(g, d) not in bad for g, d in zip(h.gss, h.date)]]
    clean.to_pickle(WORK / "history.pkl")
    t1.HIST, t1.latest_results = WORK / "history.pkl", latest_results
    v.routes, v.build = routes, build
    v.COVERAGE, v.OUTFILE, agg.OUTFILE, agg.RESULTS = WORK / "coverage.json", OUTFILE, OUTFILE, WORK / "aggregate.json"
    with contextlib.redirect_stdout(io.StringIO()):
        v.main([])
        agg.main()
    after, res = read_json(OUTFILE), read_json(agg.RESULTS)
    fill = t1.filled_from

    b, tb, mb = frames["now"]
    cols = list(dict.fromkeys(v.lf.FEATURES))
    A, B = a.set_index("ballot_paper_id")[cols].astype(float), b.set_index("ballot_paper_id")[cols].astype(float)
    differs = lambda x, y: ~((x == y) | (x.isna() & y.isna()))
    tra, trb = A[~a._target.to_numpy()], B[~b._target.to_numpy()]
    if len(tra) != len(trb) or differs(tra.reset_index(drop=True), trb.reset_index(drop=True)).to_numpy().any():
        t1.stop("a training row changed")
    changed_fill = {i for i in set(fill) | set(old_fill) if i not in redrawn and fill.get(i) != old_fill.get(i)}
    ids = {k: m[0]["id"] for k, m in mb.items()}
    both = [k for k in ids if k in A.index]
    other = [c for c in cols if c not in t1.STANDS]
    d = differs(A.loc[both, other], B.loc[both, other])
    bridged = {k for k in both if mb[k][1]["route"] == "bridge"}
    bad_rows = [k for k in both if ids[k] not in changed_fill and (d.loc[k].drop("d_total_residents").any() or (d.at[k, "d_total_residents"] and k not in bridged))]
    if bad_rows:
        t1.stop(f"{len(bad_rows)} wards changed beyond what was intended: {[ids[k] for k in bad_rows[:5]]}")
    if any(x[0] >= v.MAY26 for x in [*fill.values(), *used.values()]) or set(fill) & held_before:
        t1.stop("a fill is too late, or replaced history the model holds")
    ver = [w for w in after["wards"] if w["block"] == "verified"]
    fc = [w for w in ver if w["forecast"]]
    none = [w for w in ver if not w["forecast"]]
    if len(none) != BLANK or any(w["gss_code"] for w in none) or any(abs(sum(w["forecast"]["c2"]["shares"].values()) - 1) > 0.001 for w in fc):
        t1.stop(f"{len(none)} wards have no forecast, or a ward's shares do not sum to one")

    for w in after["wards"]:
        src = used.get(w["id"]) or fill.get(w["id"])
        if src:
            w["history_filled"] = {"date": src[0], "source": src[1]}
        if w["id"] in redrawn:
            w["route"], w["redrawn_method"] = "redrawn", redrawn[w["id"]]["method"]
        for arm in (w["forecast"] or {}).values():
            arm.pop("win_chance", None)  # not calibrated; not kept
    after["status"] = "RESEARCH, UNPUBLISHED, TRIAL"
    after["about"] = ("Research only, unpublished, a second trial. Not a prediction of the 6 May 2027 elections and not vintage 1 of the pre-registered "
                      "forecast (docs/preregistration-2027.md). No page reads this file. Method: V2027_SPEC.md with the filled history of FILLED_SPEC.md "
                      "and the redrawn wards of REDRAWN_SPEC.md, run on polls to 23 December 2026. Coverage is incomplete: see V2027_RERUN.md.")
    after["inputs"]["redrawn"] = {"file": "outside git, see REDRAWN_SOURCES.md", "sha256": sha256(REDRAWN)}
    after["inputs"]["bridge"] = {"file": "outside git, written by v2027_bridge.py for this ward list", "sha256": sha256(v.BRIDGE)}
    OUTFILE.write_text(json.dumps(after, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")

    lead = lambda w: w["forecast"]["c2"]["leader"]
    one = {w["id"]: w for w in read_json(t1.OUTFILE)["wards"] if w["forecast"]}
    now = {w["id"]: w for w in fc}
    same = [i for i in now if i in one and one[i]["seats_up"] is not None and now[i]["seats_up"] == one[i]["seats_up"]]
    seats = lambda x, keep: dict(Counter({p: sum(x[i]["seats_up"] for i in keep if lead(x[i]) == p) for p in LANES}))
    for arm in res["seats"]["arms"].values():
        arm.pop("expected", None)
    rep = {"status": after["status"], "run_date": t1.RUN_DATE, "anchor": after["anchor"], "forecast_wards": len(fc), "no_forecast": len(none),
           "councils": len({w["council_slug"] for w in ver}), "redrawn_forecast": sum(w["id"] in redrawn for w in fc),
           "history": {"held": len([i for i in now if i not in fill and i not in redrawn and now[i]["previous_contest"]]), "filled": len(fill), "old_wards": len(used),
                       "none": sorted(i for i in now if not now[i]["previous_contest"])},
           "filled_by_year": dict(sorted(Counter(x[0][:4] for x in fill.values()).items())),
           "county_results_dropped": len(h) - len(clean), "wards_with_a_changed_past_result": sorted(changed_fill),
           "against_first_trial": {"wards_in_both": len(set(now) & set(one)), "leader_changed": sorted(i for i in now if i in one and lead(now[i]) != lead(one[i])),
                                   "wards_with_same_seats": len(same), "seats_first": seats(one, same), "seats_now": seats(now, same)},
           "seats": res["seats"], "control": res["control"], "inputs": after["inputs"]}
    RESULTS.write_text(json.dumps(rep, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    c = rep["control"]
    print(json.dumps({**{k: x for k, x in rep.items() if k not in ("seats", "control", "inputs")}, "seats": {k: x for k, x in rep["seats"].items() if k != "m0_by_council_type"},
                      "control": {k: x for k, x in c.items() if k not in ("councils", "not_callable_by_council")}}, indent=1))


if __name__ == "__main__":
    main()
