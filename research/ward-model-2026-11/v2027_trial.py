"""Trial run of the May 2027 ward forecast with filled ward history. UNPUBLISHED, NOT VINTAGE 1.

    uv run python v2027_trial.py

v2027_forecast.py and v2027_aggregate.py unchanged, except:
  run date      26 December 2026
  polls         the site's own series of 26 December 2026 (Great Britain samples only)
  by-elections  contest files at the commit below
  ward list     data/identity/wards-2027.json as it stands (158 verified councils)
  history       a ward the model has no earlier contest for takes its latest ordinary result on the
                same ONS code, by the rule FILLED_SPEC.md tested. Training rows do not change.

The result comes from candidate votes (cache/filled/history.pkl) or, where newer, from the lane shares
in data/identity/wards-2027-baselines.json, which hold most of May 2023.

The run is made twice, without and with the fill. Checks fixed before it was first run:
  1. every training row's inputs are identical in both runs;
  2. a ward that already had history changes only through the national and council standing rates;
  3. no filled result is dated on or after 7 May 2026, and none replaces history the model holds;
  4. every ward's shares sum to one.
Outputs: data/forecasts/research/wards-2027-trial.json, results/v2027_trial.json
"""
from __future__ import annotations

import contextlib
import io
import json
import sys
from collections import Counter

import numpy as np
import pandas as pd

import v2027_aggregate as agg
import v2027_forecast as v
from common import CACHE, HERE, LANES, LANE_KEY, OUT, REPO, read_json, sha256
from entry_build import lane_of_label

KEYS = v.KEYS
HIST = CACHE / "filled/history.pkl"
OUTFILE = REPO / "data/forecasts/research/wards-2027-trial.json"
RESULTS = OUT / "v2027_trial.json"
RUN_DATE = "2026-12-26"
CONTESTS = "ac28f8d0d84b10d66cd7342c2dda18e49f3250ca"
POLLS = HERE / "live/inputs/timeseries-cff7a2f76fa7.json"
POLLS_SHA = "cff7a2f76fa76e07c81b160cd065618415fd1d8271aa0d7d2a156260b9b78200"
STANDS = {c for k in KEYS for c in (f"nat_stand_{k}", f"cou_stand_{k}")}
original_build = v.build
seen, filled_from = {}, {}


def stop(why):
    sys.exit(f"STOP: {why}")


def latest_results(wards):
    """{ward id: (date, lane shares, lanes that stood, source)} for the newest ordinary result before May 2026."""
    h = pd.read_pickle(HIST)
    h = h[h.date < v.MAY26].sort_values("date").groupby("gss").tail(1).set_index("gss")
    base, out = v.load_baselines(), {}
    for w in wards:
        g, best = w.get("gss_code"), None
        if g in h.index:
            r = h.loc[g]
            best = (r.date, {k: float(r[f"s_{k}"]) for k in KEYS}, {k: bool(r[f"stood_{k}"]) for k in KEYS}, r.src)
        b = base.get(w["id"]) or {}
        b = b.get("baseline") if b.get("method") == "same_ward" else None
        if g and b and b["date"] < v.MAY26 and (best is None or b["date"] > best[0]):
            s = dict.fromkeys(KEYS, 0.0)
            for label, x in b["shares"].items():
                s[LANE_KEY[lane_of_label(label)]] += float(x or 0)
            if abs(sum(s.values()) - 1) < 0.001:
                best = (b["date"], s, {k: s[k] > 0 for k in KEYS}, "baselines")
        if best:
            out[w["id"]] = best
    return out


def build_with(fill):
    def build(wards, route, bridge, polls, contests):
        df, tgt, meta, prevs, facts = original_build(wards, route, bridge, polls, contests)
        t = np.asarray(tgt)
        if fill:
            past = df[df.s_ref.notna() & df.gss.notna() & (df.gss != "")]
            year = past.d.dt.year
            mean = {y: {k: float(g.loc[g[f"stood_{k}"].astype(bool), f"s_{k}"].mean()) for k in KEYS} for y, g in past.groupby(year)}
            nat = df[~df._target].groupby("date")[[f"nat_stand_{k}" for k in KEYS]].first()
            anch = df[~df._target & df.anchor_kind.notna()].groupby("date")[[f"a_{k}" for k in KEYS]].first()
            new = latest_results(wards)
            for i in tgt:
                w, info = meta[df.at[i, "ballot_paper_id"]]
                if df.at[i, "has_prev"] == 1 or w["id"] not in new:
                    continue
                day, s, stood, src = new[w["id"]]
                ym = mean.get(int(day[:4]), dict.fromkeys(KEYS, np.nan))
                for k in KEYS:
                    df.at[i, f"prev_rel_{k}"] = s[k] - ym[k] if stood[k] else np.nan
                    df.at[i, f"prev_nat_stand_{k}"] = float(nat.at[day, f"nat_stand_{k}"]) if day in nat.index else np.nan
                df.at[i, "prev_gap_years"] = (df.at[i, "d"] - pd.Timestamp(day)).days / 365.25
                df.at[i, "has_prev"] = 1
                df.at[i, "stood_oth"] = stood["oth"]
                info["last_scheduled"] = day
                ok = day in anch.index
                prevs[df.at[i, "ballot_paper_id"]] = {"date": day, "anchored": ok, "s": {p: s[LANE_KEY[p]] for p in LANES},
                                                     "a": {p: float(anch.at[day, f"a_{LANE_KEY[p]}"]) if ok else np.nan for p in LANES}}
                filled_from[w["id"]] = (day, src)
            st = df.loc[t, [f"stood_{k}" for k in KEYS]].astype(float)
            df.loc[t, "n_standing"] = st.sum(axis=1)
            for k in KEYS:
                df.loc[t, f"nat_stand_{k}"] = st[f"stood_{k}"].mean()
                df.loc[t, f"cou_stand_{k}"] = st[f"stood_{k}"].groupby(df.loc[t, "council"]).transform("mean")
            facts["nat_stand_2027"] = {v.LANE_OF[k]: float(df.at[tgt[0], f"nat_stand_{k}"]) for k in KEYS}
        seen[fill] = (df, tgt, meta)
        return df, tgt, meta, prevs, facts
    return build


def run(fill, path):
    v.build, v.OUTFILE, agg.OUTFILE, agg.RESULTS = build_with(fill), path, path, path.with_suffix(".results.json")
    with contextlib.redirect_stdout(io.StringIO()):
        v.main([])
        agg.main()
    return read_json(path), read_json(agg.RESULTS)


def main():
    if sha256(POLLS) != POLLS_SHA or sha256(HIST) != read_json(OUT / "filled_build.json")["history_sha256"]:
        stop("the polls or the filled history are not the ones named")
    v.RUN_DATE, v.CONTEST_COMMIT = RUN_DATE, CONTESTS
    v.HASHES = {p: h for p, h in v.HASHES.items() if p not in (v.POLLS_TS, v.WARDS, v.COUNCILS)}
    v.POLLS_TS = POLLS
    v.HASHES.update({POLLS: POLLS_SHA, v.WARDS: sha256(v.WARDS), v.COUNCILS: sha256(v.COUNCILS)})
    tmp = CACHE.resolve().parent / "trial-2027-2026-12-26"
    tmp.mkdir(exist_ok=True)
    v.COVERAGE = tmp / "coverage.json"
    before, r0 = run(False, tmp / "without.json")
    after, r1 = run(True, tmp / "with.json")

    cols = list(dict.fromkeys(v.lf.FEATURES))
    (a, t, meta), (b, _, _) = seen[False], seen[True]
    same = lambda x, y: ((x == y) | (x.isna() & y.isna())).to_numpy()
    train = ~a._target
    if not same(a.loc[train, cols].astype(float), b.loc[train, cols].astype(float)).all():
        stop("a training row changed")
    ids = {i: meta[a.at[i, "ballot_paper_id"]][0]["id"] for i in t}
    held = [i for i in t if ids[i] not in filled_from]
    if not same(a.loc[held, [c for c in cols if c not in STANDS]].astype(float), b.loc[held, [c for c in cols if c not in STANDS]].astype(float)).all():
        stop("a ward that was not filled changed beyond the standing rates")
    if any(d >= v.MAY26 for d, _ in filled_from.values()) or any(a.at[i, "has_prev"] == 1 for i in t if ids[i] in filled_from):
        stop("a fill is too late, or replaced history the model holds")

    old = {w["id"]: w for w in before["wards"]}
    nov = {w["id"]: w for w in read_json(REPO / "data/forecasts/research/wards-2027-dryrun.json")["wards"]}
    lead = lambda w: w["forecast"]["c2"]["leader"]
    fc = [w for w in after["wards"] if w["forecast"]]
    if any(abs(sum(w["forecast"]["c2"]["shares"].values()) - 1) > 0.001 for w in fc):
        stop("a ward's shares do not sum to one")
    for w in after["wards"]:
        if w["id"] in filled_from:
            w["history_filled"] = {"date": filled_from[w["id"]][0], "source": filled_from[w["id"]][1]}
        for arm in (w["forecast"] or {}).values():
            arm.pop("win_chance", None)  # not calibrated; not kept
    after["status"] = "RESEARCH, UNPUBLISHED, TRIAL"
    after["about"] = ("Research only, unpublished, a trial. Not a prediction of the 6 May 2027 elections and not vintage 1 of the pre-registered "
                      "forecast (docs/preregistration-2027.md). No page reads this file. Method: research/ward-model-2026-11/V2027_SPEC.md with the "
                      "filled history of FILLED_SPEC.md, run on polls to 23 December 2026. Coverage is incomplete: see V2027_TRIAL.md.")
    OUTFILE.write_text(json.dumps(after, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    keep = lambda r: {"seats": r["seats"], "control": r["control"], "plausibility": {k: x for k, x in r["plausibility"].items() if k != "top_ten_councils_arms_disagree"}}
    moved = [w for w in fc if lead(w) != lead(old[w["id"]])]
    rep = {
        "status": after["status"], "run_date": RUN_DATE, "anchor": after["anchor"], "inputs": after["inputs"],
        "forecast_wards": len(fc), "history_held": len(held), "history_filled": len(filled_from), "history_none": sum(1 for i in t if b.at[i, "has_prev"] != 1),
        "filled_by_year": dict(sorted(Counter(d[:4] for d, _ in filled_from.values()).items())), "filled_by_source": dict(Counter(s for _, s in filled_from.values())),
        "leader_changed_by_the_fill": {"filled_wards": sum(w["id"] in filled_from for w in moved), "other_wards": sum(w["id"] not in filled_from for w in moved),
                                       "from_to": {f"{x} to {y}": n for (x, y), n in Counter((lead(old[w["id"]]), lead(w)) for w in moved).most_common()}},
        "leader_differs_from_november_dry_run": sum(lead(w) != lead(nov[w["id"]]) for w in fc if nov[w["id"]]["forecast"]),
        "without_fill": keep(r0), "with_fill": keep(r1),
    }
    RESULTS.write_text(json.dumps(rep, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    show = {k: x for k, x in rep.items() if k not in ("inputs", "with_fill", "without_fill")}
    show["seats"] = {n: r["seats"]["arms"]["c2"] for n, r in (("without", r0), ("with", r1))}
    show["control"] = {n: (r["control"]["callable"], r["control"]["control_counts"]["c2"]) for n, r in (("without", r0), ("with", r1))}
    show["plausibility"] = {k: x for k, x in rep["with_fill"]["plausibility"].items()}
    print(json.dumps(show, indent=1))


if __name__ == "__main__":
    main()
