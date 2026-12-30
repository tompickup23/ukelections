"""Two back-tests of mixN (BACKTEST_MIXN_SPEC.md).

    uv run python backtest_mixn.py check
    uv run python backtest_mixn.py run 2023-05-04     # one May, three forms; saves ward forecasts, prints no score
    uv run python backtest_mixn.py score              # after all seven
"""
import json
import sys
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
from joblib import Parallel, delayed

import explore_near as en
import january_fit as jf
import v2027_mixn as m
from bridge_level_fit import KEYS
from common import CACHE, LANES, LANE_KEY, MAY26, OUT, REPO, UNIVERSE, pool_party, sha256
from explore_fit import BASE, DATA, GE24, WORK
from explore_score import share, stat
from redrawn_backtest_build import STORE
from redrawn_parts import features, latest, notional, past_inputs, year_means
from sealed_2024 import no_leak, parts

LOCK = Path.home() / "ukelections-research-cache/lock-2027/bridge_level_dataset.pkl"
LOCK_SHA = "6ecd6d46"
PLACE = Path.home() / "ukelections-research-cache/backtest-2026-12-28"
MAYS = ["2019-05-02", "2021-05-06", "2022-05-05", "2023-05-04", "2024-05-02", "2025-05-01", "2026-05-07"]
FORMS = {"january": "-01-31", "april": "-04-26", "polling_day": None}
S, A = [f"s_{k}" for k in KEYS], [f"a_{k}" for k in KEYS]
PS, PA = [f"prev_{x}" for x in S], [f"prev_{x}" for x in A]


def load(path):
    ds = pd.read_pickle(path).reset_index(drop=True)
    ds["is_by"] = ds.is_by.astype(bool)
    return ds


def drop_late(t, run):
    t = t.copy()
    t.loc[(t.prev_date.fillna("") >= run).to_numpy(), PS] = np.nan
    return t


def forecast(past, targets, run):
    """{name: {mixN, c2}} on the fits of explore_near.fit: one fit per party, all rows dated before run."""
    late = run >= "2024-08-01"
    base = BASE + (GE24 if late else [])
    feats = base + en.NEAR
    sets = [("", list(range(len(base))), base), ("N", list(range(len(feats))), feats)]
    params = {LANE_KEY[p]: pd.read_pickle(CACHE / "fit_meta.pkl")["lanes"][p]["best_params"] for p in LANES}
    train = en.add_near(past)
    T = pd.concat(targets.values(), ignore_index=True)
    X, B = train[feats].astype(float).to_numpy(), T[feats].astype(float).to_numpy()
    ok = train.anchor_kind.notna().to_numpy() & (train.date < run).to_numpy()
    assert (train.date < run).all()
    age = (pd.Timestamp(run) - pd.to_datetime(train.date)).dt.days.to_numpy(float)
    jobs, where = [], []
    for j, k in enumerate(KEYS):
        tr = np.flatnonzero(ok & train[f"stood_{k}"].to_numpy(bool) & train[f"a_{k}"].notna().to_numpy())
        te = np.flatnonzero(T[f"stood_{k}"].to_numpy(bool) & T[f"a_{k}"].notna().to_numpy())
        if len(tr) >= 50 and len(te):
            y = m.L(train[f"s_{k}"].to_numpy(float)[tr]) - m.L(train[f"a_{k}"].to_numpy(float)[tr])
            jobs.append(delayed(en.job)(params[k], X[tr], y, age[tr], B[te], sets)), where.append((j, te))
    off = {n: np.full((len(T), len(KEYS)), np.nan) for n in ("c2g", "w365g", "etw", "c2gN", "w365gN", "etwN")}
    for (j, te), r in zip(where, Parallel(n_jobs=6)(jobs)):
        for n in off:
            off[n][te, j] = r[n]
    F, out, i = en.shares_of({"g": T, "off": off}), {}, 0
    for n, t in targets.items():
        out[n], i = {x: F[y][i:i + len(t)] for x, y in (("mixN", "mixN"), ("c2", "c2g"))}, i + len(t)
    return out


def ordinary(ds, wards, day, form):
    """(past rows, target rows, run date) under the standing rule."""
    run = day if FORMS[form] is None else day[:4] + FORMS[form]
    anchor = None if FORMS[form] is None else en.january_anchor(date.fromisoformat(run))
    f, t = jf.rule_frame(ds, wards, run, anchor)
    return f.iloc[:t[0]].copy(), drop_late(f.loc[t], run), run


def added_rows(ds, day=MAY26):
    """The 68 wards: the ward's own latest row, dated 7 May 2026, with its latest result as the previous one."""
    got = json.loads((OUT / "backtest_added_results.json").read_text())["results"]
    code = json.loads((REPO / "data/identity/wards-may-2026.json").read_text())["by_ballot"]
    poll = ds[(ds.date == day) & ~ds.is_by][A + ["anchor_kind"]].iloc[0]
    rows = []
    for b in got:
        own = ds[(ds.gss == code[b]["gss_code"]) & (ds.date < day) & ds.s_ref.notna()].sort_values("date")
        r = own.iloc[-1].copy()
        r[PS], r[PA], r["prev_date"] = r[S].to_numpy(), r[A].to_numpy(), r["date"]
        r["ballot_paper_id"], r["date"], r["d"], r["is_by"] = b, day, pd.Timestamp(day), False
        r[A + ["anchor_kind"]] = poll
        r["council"] = b.split(".")[1]
        rows.append(r)
    return pd.DataFrame(rows)


def redrawn_rows(past, t, run):
    """The 459 redrawn wards from their old wards, as v2027_mixn.check, with results up to the run date."""
    T = json.loads((STORE / "backtest_parts.json").read_text())["test1"]
    universe = {u["gss"]: u for u in pd.read_csv(UNIVERSE, dtype=str, keep_default_na=False).to_dict("records")}
    old, means = latest(pd.read_pickle(STORE / "backtest_history.pkl"), run), year_means(past)
    nat = past.groupby("date")[[f"nat_stand_{k}" for k in KEYS]].first()
    anch = past[past.anchor_kind.notna()].groupby("date")[A].first()
    same = {c: t.iloc[0][c] for k in KEYS for c in (f"nat_stand_{k}", f"a_{k}")}
    rows = []
    for b, w in T.items():
        n = notional(w["parts"], old)
        r = {"ballot_paper_id": b, "gss": f"RB:{b}", "council": w["council"], "date": MAY26, "is_by": False, **features(w["parts"], universe), **same, **past_inputs(n, MAY26, means, nat)}
        r["d_total_residents"] = w["residents"] * 4  # the scale the model was trained on (REDRAWN_RESULTS.md)
        for k in KEYS:
            r[f"stood_{k}"], r[f"cou_stand_{k}"] = True, 1.0
            r[f"prev_s_{k}"] = n["shares"][k] if n else np.nan
            r[f"prev_a_{k}"] = float(anch.at[n["date"], f"a_{k}"]) if n and n["date"] in anch.index else np.nan
        r["stood_oth"], r["prev_date"] = bool(n and n["others_stood"]), n["date"] if n else None
        assert not n or n["date"] < run
        if m.midpoint(w["parts"]):
            m.WARD[r["gss"]] = m.midpoint(w["parts"])
        rows.append(r)
    return pd.DataFrame(rows)


def run_one(day):
    assert sha256(LOCK).startswith(LOCK_SHA)
    ds = load(LOCK)
    PLACE.mkdir(exist_ok=True)
    out = {}
    for form in FORMS:
        w = ds[(ds.date == day) & ~ds.is_by].copy()
        if day != MAY26:
            past, t, run = ordinary(ds, w, day, form)
            targets = {"main": m.near_rows(past, t, run)}
        else:
            past, t, run = ordinary(ds, pd.concat([w, added_rows(ds)], ignore_index=True), day, form)
            new = redrawn_rows(past, t, run)
            by_name = t[t.ballot_paper_id.isin(new.ballot_paper_id)]
            a = pd.concat([t.drop(by_name.index), new], ignore_index=True)
            a["cou_stand_oth"] = a.groupby("council").stood_oth.transform(lambda s: s.astype(float).mean())
            a["n_standing"] = a[[f"stood_{k}" for k in KEYS]].astype(bool).sum(axis=1)
            _, by, _ = ordinary(ds, ds[(ds.date == day) & ds.is_by].copy(), day, form)
            targets = {n: m.near_rows(past, x, run) for n, x in (("main", a), ("by_name", by_name), ("by_elections", by))}
        F = forecast(past, targets, run)
        for n, x in targets.items():
            for f in F[n].values():
                assert np.abs(f.sum(1) - 1).max() < 1e-9
            out[form, n] = {"g": x[["ballot_paper_id", "council", "region", *PS, "prev_date"]].reset_index(drop=True), "F": F[n], "run": run, "last_training_date": past.date.max()}
        print(day, form, {n: len(x) for n, x in targets.items()}, "trained to", past.date.max(), flush=True)
    pd.to_pickle(out, PLACE / f"{day}.pkl")


def check():
    ds, old = load(DATA), pd.read_pickle(WORK / "near.pkl")
    for day, form in (("2023-05-04", "january"), ("2023-05-04", "polling_day"), (MAY26, "january")):
        past, t, run = ordinary(ds, ds[(ds.date == day) & ~ds.is_by].copy(), day, form)
        truth = ds[(ds.date == day) & ~ds.is_by][S].fillna(0).to_numpy(float)
        f = forecast(past, {"t": m.near_rows(past, t, run)}, run)["t"]["mixN"]
        got = stat(f, truth)
        if form == "january":
            g = en.shares_of(no_leak(old["jan", day], "jan", day))["mixN"]
            want = stat(g, truth)
            print(day, form, "largest difference in any share", np.abs(f - g).max())
        else:
            want = json.loads((WORK / f"lists-{day}.json").read_text())["rule"]
        assert (got["called"], got["error"]) == (want["called"], want["error"]), (day, form, got, want)
        print(day, form, "equals the stored count")


def score():
    res = {"spec": "BACKTEST_MIXN_SPEC.md", "dataset_sha256": sha256(LOCK), "mays": {}}
    ds = load(LOCK)
    keep = {}
    for day in MAYS:
        P, r = pd.read_pickle(PLACE / f"{day}.pkl"), {}
        for form in FORMS:
            o = P[form, "main"]
            g, F = o["g"], o["F"]
            if day == MAY26:
                keep[form] = {b: f for n in ("main", "by_elections") for b, f in zip(P[form, n]["g"].ballot_paper_id, P[form, n]["F"]["mixN"])}
                keep[form, "c2"] = {b: f for n in ("main", "by_elections") for b, f in zip(P[form, n]["g"].ballot_paper_id, P[form, n]["F"]["c2"])}
                keep[form, "by_name"] = {**keep[form], **dict(zip(P[form, "by_name"]["g"].ballot_paper_id, P[form, "by_name"]["F"]["mixN"]))}
                continue
            t = ds.set_index("ballot_paper_id").loc[g.ballot_paper_id, S].fillna(0).to_numpy(float)
            c, u = pd.factorize(g.council)
            pick = np.random.default_rng(20261228).multinomial(len(u), np.full(len(u), 1 / len(u)), 10_000)
            B = lambda v: pick @ np.bincount(c, v, len(u))
            x = {n: parts(F[n], t) for n in F}
            last = np.nan_to_num(g[PS].to_numpy(float))
            seen = last.sum(1) > 0
            h = x["mixN"][0]
            r[form] = {"stop": o["run"], "wards": len(t), **{n: {"called": int(v[0].sum()), "pct": round(100 * v[0].mean(), 1), "error": round(v[1].sum() / v[2].sum(), 2)} for n, v in x.items()},
                       "mixN_pct_95": [round(100 * float(q), 1) for q in np.percentile(B(h) / B(np.ones(len(t))), [2.5, 97.5])],
                       "mixN_less_c2_95": [float(q) for q in np.percentile(B(h - x["c2"][0]), [2.5, 97.5])],
                       "last_winner": {"wards": int(seen.sum()), "called": int((last.argmax(1) == t.argmax(1))[seen].sum()), "mixN_same_wards": int(h[seen].sum())}}
        if r:
            res["mays"][day] = r
    (OUT / "backtest_mixn_earlier.json").write_text(json.dumps(res, indent=1) + "\n")
    names = dict(zip(KEYS, LANES))
    for f, w in keep.items():
        tag = f if isinstance(f, str) else "_".join(f)
        (PLACE / f"may26_{tag}.json").write_text(json.dumps({"predictions": {b: {"prediction": {names[k]: {"pct": float(v)} for k, v in zip(KEYS, s) if v > 0}} for b, s in w.items()}}))
    for d, r in res["mays"].items():
        print(d, {f: (x["wards"], x["mixN"], x["c2"]["called"], x["mixN_pct_95"], x["last_winner"]) for f, x in r.items()})


if __name__ == "__main__":
    {"check": check, "score": score}[sys.argv[1]]() if len(sys.argv) == 2 else run_one(sys.argv[2])
