"""mixN on the 2027 wards, and its two safety checks (V2027_MIXN_SPEC.md). RESEARCH, UNPUBLISHED.

    uv run python v2027_mixn.py check
    uv run python v2027_mixn.py run
"""
import contextlib
import io
import json
import subprocess
import sys
from datetime import date

import numpy as np
import pandas as pd
from joblib import Parallel, delayed

import explore_near as en
import filled_history_fit as ff
import january_fit as jf
import prepare
import v2027_forecast as v
import v2027_rerun as rr
import v2027_trial3 as t3
from bridge_level_fit import KEYS
from common import CACHE, LANE_KEY, LANES, MAY26, OUT, MAY26_ACTUALS, REPO, UNIVERSE, logit, pool_party, read_json
from explore_fit import BASE, DATA, GE24, WORK
from explore_score import share, stat
from local_level import km, places
from redrawn_backtest_build import AGED_BEFORE, STORE
from redrawn_parts import features, latest, notional, past_inputs, year_means
from sealed_2024 import no_leak

WARD, COUNCIL = places()
FEATS = BASE + GE24 + en.NEAR
RESULTS_COMMIT = "0f4d3b75763df17c85cac217b2e8f215c26b40b5"  # main, after the May 2026 corrections of PR 296
DAY0 = date(1970, 1, 1)
NEW_SHA = {"bridge_level_dataset.pkl": "0093a3e0b951ef84883e60ac58956e2dbed749e8ab1ff597cd5a2b5533291465", "bridge_level_predictions.pkl": "523daf591e246f18a447a13996a0008081f0ea73a99ffac96d6906069ff28ded"}
L = lambda x: np.asarray(logit(x))


def corrected_results():
    return subprocess.run(["git", "show", f"{RESULTS_COMMIT}:{MAY26_ACTUALS.relative_to(REPO)}"], cwd=REPO, capture_output=True, check=True).stdout


def midpoint(parts):
    have = {p: w for p, w in parts.items() if p in WARD}
    return tuple(sum(w * np.array(WARD[p]) for p, w in have.items()) / sum(have.values())) if have else None


def near_rows(past, t, run, drop_council=False):
    """explore_near.add_near for rows t seen from `run`, with the option of hiding their own council's contests."""
    seen = (date.fromisoformat(run) - DAY0).days
    xy = lambda d: np.array([WARD.get(g) or (np.nan, np.nan) for g in d.gss.fillna("")], float)
    day = pd.to_datetime(past.date).to_numpy().astype("datetime64[D]").astype(int)
    S, A = (past[[f"{x}_{k}" for k in KEYS]].to_numpy(float) for x in "sa")
    on = past[[f"stood_{k}" for k in KEYS]].to_numpy(bool) & ~np.isnan(S) & ~np.isnan(A)
    V = np.where(on, L(np.where(on, S, 0.5)) - L(np.where(on, A, 0.5)), 0.0)
    use = (day < seen) & (day > seen - 1461) & on.any(1)
    P, Q = xy(past), xy(t)
    wide = lambda d, o: np.where(np.isnan(o), np.array([COUNCIL.get(c) or (np.nan, np.nan) for c in d.council], float), o)
    rec, out = 0.5 ** ((seen - day[use]) / 365.0), np.full((len(t), len(en.NEAR)), np.nan)
    hide = (t.council.to_numpy()[:, None] == past.council.to_numpy()[use][None, :]) if drop_council else 0
    for h, q, p, c0 in ((en.KMS[0], Q, P, 0), (en.KMS[1], wide(t, Q), wide(past, P), len(KEYS) + 1)):
        W = np.nan_to_num(np.exp(-(km(q, p[use]) / h) ** 2 / 2)) * rec * (1 - hide)
        n = W @ on[use].astype(float)
        out[:, c0:c0 + len(KEYS)] = np.where(n > 0.05, (W @ V[use]) / np.where(n > 0, n, 1), np.nan)
        out[:, c0 + len(KEYS)] = np.log1p(W.sum(1))
    t = t.drop(columns=en.NEAR, errors="ignore").reset_index(drop=True)
    return pd.concat([t, pd.DataFrame(out, columns=en.NEAR)], axis=1)


def forecast(train, arms, run):
    """{arm: raw logits of mixN}, each arm's rows carrying prev_s_*, prev_a_* and nearby inputs."""
    params = {LANE_KEY[p]: pd.read_pickle(CACHE / "fit_meta.pkl")["lanes"][p]["best_params"] for p in LANES}
    n0 = len(BASE + GE24)
    sets = [("", list(range(n0)), BASE + GE24), ("N", list(range(len(FEATS))), FEATS)]
    X = train[FEATS].astype(float).to_numpy()
    ok = train.anchor_kind.notna().to_numpy() & (train.date < run).to_numpy()
    age = (pd.Timestamp(run) - pd.to_datetime(train.date)).dt.days.to_numpy(float)
    T = pd.concat(arms.values(), ignore_index=True)
    tx, jobs = T[FEATS].astype(float).to_numpy(), []
    for k in KEYS:
        tr = np.flatnonzero(ok & train[f"stood_{k}"].to_numpy(bool) & train[f"a_{k}"].notna().to_numpy())
        if len(tr) < 50:  # no model for a party with too few past contests, as in every earlier test
            jobs.append(delayed(lambda n: {x: np.full(n, np.nan) for x in ("c2g", "w365gN", "etwN")})(int(T[f"stood_{k}"].sum())))
            continue
        y = L(train[f"s_{k}"].to_numpy(float)[tr]) - L(train[f"a_{k}"].to_numpy(float)[tr])
        jobs.append(delayed(en.job)(params[k], X[tr], y, age[tr], tx[T[f"stood_{k}"].to_numpy(bool)], sets))
    res = Parallel(n_jobs=6)(jobs)
    a = T[[f"a_{k}" for k in KEYS]].to_numpy(float)
    Z = {n: np.full(a.shape, np.nan) for n in ("c2g", "w365gN", "etwN")}
    for j, k in enumerate(KEYS):
        s = T[f"stood_{k}"].to_numpy(bool)
        for n in Z:
            Z[n][s, j] = L(a[s, j]) + res[j][n]
    ps, pa = (T[[f"prev_{x}_{k}" for k in KEYS]].to_numpy(float) for x in "sa")
    good = (np.nan_to_num(ps) > 0) & ~np.isnan(pa) & ~np.isnan(Z["c2g"])
    swing = np.where(good, L(np.where(good, ps, .5)) + L(a) - L(np.where(good, pa, .5)), Z["c2g"])
    z, out, i = np.mean([Z["w365gN"], Z["etwN"], swing], 0), {}, 0
    for n, t in arms.items():
        out[n], i = share(z[i:i + len(t)]), i + len(t)
        assert np.abs(out[n].sum(1) - 1).max() < 1e-9
    return out


def previous(t, rows):
    """Attach prev_s/prev_a from [(shares by lane, anchor by lane) or None]."""
    t = t.copy()
    for j, x in enumerate(("s", "a")):
        for k in KEYS:
            t[f"prev_{x}_{k}"] = [np.nan if r is None else r[j][k] for r in rows]
    return t


def check():
    jf.HASHES = {**jf.HASHES}
    ds = pd.read_pickle(DATA).reset_index(drop=True)
    ds["is_by"] = ds.is_by.astype(bool)
    run = jf.RUN_DATE
    anchor = prepare.poll_anchor(jf.january_polls(), date.fromisoformat(run), carry_forward=True)
    jan, jt = jf.rule_frame(ds, ds[(ds.date == MAY26) & ~ds.is_by].copy(), run, anchor)
    past = jan.iloc[:jt[0]].copy()
    train = en.add_near(past)
    anch = past[past.anchor_kind.notna()].groupby("date")[[f"a_{k}" for k in KEYS]].first()
    pair = lambda s, d: (s, {k: float(anch.at[d, f"a_{k}"]) if d in anch.index else np.nan for k in KEYS})
    native = jan.loc[jt]
    native = native[native.region != "London"].reset_index(drop=True)

    # the shortcut for nearby results must equal round three's own code
    see = pd.to_datetime(jan.date).to_numpy().astype("datetime64[D]").astype(int)
    see[jt] = (date.fromisoformat(run) - DAY0).days
    full = en.add_near(jan, see).iloc[jt][en.NEAR].to_numpy()
    assert np.allclose(full, near_rows(past, jan.loc[jt], run)[en.NEAR].to_numpy(), equal_nan=True)

    hist = pd.read_pickle(ff.HIST)
    blank = ff.blanked(native, True)
    aged, used = ff.filled(blank, past, hist, AGED_BEFORE, True)
    last = hist[hist.date < AGED_BEFORE].sort_values("date").groupby("gss").tail(1).set_index("gss")
    aged = previous(aged, [pair({k: float(last.at[g, f"s_{k}"]) for k in KEYS}, d) if d else None for g, d in zip(aged.gss, used)])[[bool(d) for d in used]]
    blank = previous(blank, [None] * len(blank))

    T = json.loads((STORE / "backtest_parts.json").read_text())["test1"]
    universe = {u["gss"]: u for u in pd.read_csv(UNIVERSE, dtype=str, keep_default_na=False).to_dict("records")}
    old, means = latest(pd.read_pickle(STORE / "backtest_history.pkl"), AGED_BEFORE), year_means(past)
    nat = past.groupby("date")[[f"nat_stand_{k}" for k in KEYS]].first()
    day = {c: float(jan.loc[jt[0], c]) for k in KEYS for c in (f"nat_stand_{k}", f"a_{k}")}
    rows, prev = [], []
    for bid, w in T.items():
        n = notional(w["parts"], old)
        r = {"ballot_paper_id": bid, "gss": f"RB:{bid}", "council": w["council"], "date": MAY26, "is_by": False, **features(w["parts"], universe), **day, **past_inputs(n, MAY26, means, nat)}
        r["d_total_residents"] = w["residents"] * 4  # the scale the model was trained on (REDRAWN_RESULTS.md)
        for k in KEYS:
            r[f"stood_{k}"], r[f"cou_stand_{k}"] = True, 1.0
        r["stood_oth"] = bool(n and n["others_stood"])
        if midpoint(w["parts"]):
            WARD[r["gss"]] = midpoint(w["parts"])
        rows.append(r), prev.append(pair(n["shares"], n["date"]) if n else None)
    redrawn = pd.DataFrame(rows)
    redrawn["cou_stand_oth"] = redrawn.groupby("council").stood_oth.transform(lambda s: s.astype(float).mean())
    redrawn["n_standing"] = redrawn[[f"stood_{k}" for k in KEYS]].astype(bool).sum(axis=1)
    redrawn = previous(redrawn, prev)
    print("redrawn wards placed by old wards:", sum(f"RB:{b}" in WARD for b in T), "of", len(T))

    arms = {n: near_rows(past, t, run, True) for n, t in (("filled", aged), ("redrawn", redrawn), ("none", blank))}
    F = forecast(train, arms, run)
    o = no_leak(pd.read_pickle(WORK / "near.pkl")["jan", MAY26], "jan", MAY26)
    keep = ((o["g"].region != "London") & (o["g"].has_prev == 1)).to_numpy()
    arms["held"], F["held"] = o["g"][keep].reset_index(drop=True), en.shares_of(o)["mixN"][keep]

    truth = ds.set_index("ballot_paper_id")[[f"s_{k}" for k in KEYS]].fillna(0)
    may = json.loads(corrected_results())["by_ballot"]
    extra = pd.DataFrame({b: {f"s_{k}": sum(x or 0 for p, x in may[b]["vote_shares"].items() if LANE_KEY[pool_party(p)] == k) for k in KEYS} for b in T if b not in truth.index}).T
    truth = pd.concat([truth, extra])
    R = OUT / "repaired"
    f1, f2, j1 = pd.read_csv(R / "filled_forecasts.csv", keep_default_na=False), pd.read_csv(R / "redrawn_backtest_forecasts.csv", dtype={"test": str}, keep_default_na=False), pd.read_csv(R / "january_c2_wards.csv")
    c2 = {"filled": f1[f1.test == "A"].set_index("ballot_paper_id")[[f"aged_{k}" for k in KEYS]], "redrawn": f2[f2.test == "1"].set_index("ballot_paper_id")[[f"parts_{k}" for k in KEYS]],
          "none": j1.set_index("ballot_paper_id")[[f"blank_{k}" for k in KEYS]], "held": j1.set_index("ballot_paper_id")[[f"jan_{k}" for k in KEYS]]}
    out, recs = {"spec": "V2027_MIXN_SPEC.md"}, []
    for n, t in arms.items():
        ids = t.ballot_paper_id.tolist()
        tr, cc = truth.loc[ids].to_numpy(float), c2[n].loc[ids].astype(float).to_numpy()
        a, b = stat(cc, tr), stat(F[n], tr)
        out[n] = {"wards": len(ids), "c2": a, "mixN": b, "passes": b["error"] < a["error"] and b["called"] >= a["called"] - 0.01 * len(ids)}
        print(n, out[n])
        for i, x in enumerate(ids):
            recs.append({"ballot_paper_id": x, "group": n, "c2_right": int(cc[i].argmax() == tr[i].argmax()), "mixn_right": int(F[n][i].argmax() == tr[i].argmax())})
    pd.DataFrame(recs).to_csv(R / "v2027_mixn_check_wards.csv", index=False, lineterminator="\n")
    (R / "v2027_mixn_check.json").write_text(json.dumps(out, indent=1) + "\n")


def run():
    # the third trial on repaired data, rerun in a private folder; only file names and hashes differ (repaired_guards.patch)
    tmp = rr.STORE / "trial4-2027-2026-12-28"
    tmp.mkdir(exist_ok=True)
    (tmp / "may-2026-corrected.json").write_bytes(corrected_results())  # two Kirklees wards start from it
    v.MAY26_ACTUALS = t3.agg.MAY26_ACTUALS = tmp / "may-2026-corrected.json"
    v.HASHES.pop(v.BASE)
    v.BASE = DATA
    v.HASHES[DATA] = NEW_SHA[DATA.name]
    stored = REPO / "data/forecasts/research/wards-2027-trial-3-repaired.json"
    t3.WORK, t3.SECOND, t3.OUTFILE, t3.RESULTS = tmp, stored, tmp / "c2.json", tmp / "c2_results.json"
    rel, build, got = v.rel, rr.build, {}
    v.rel = lambda p: p.name if str(p).startswith(str(rr.STORE)) else rel(p)

    def keep(*a):
        got["out"] = build(*a)
        return got["out"]
    rr.build = keep
    with contextlib.redirect_stdout(io.StringIO()):
        t3.main()
    want, new = read_json(stored), read_json(t3.OUTFILE)
    for a, b in zip(want["wards"], new["wards"], strict=True):
        assert a["id"] == b["id"] and a["forecast"] == b["forecast"], a["id"]
    print("C2 refitted: every ward equals the stored repaired trial")

    df, tgt, meta, prevs, facts = got["out"]
    df = df.reset_index(drop=True)
    mask = np.zeros(len(df), bool)
    mask[tgt] = True
    past, t = df[~mask].reset_index(drop=True), df[mask].copy()
    for i, r in rr.redrawn.items():
        m = midpoint({p: x["weight"] for p, x in r["parts"].items()})
        if m:
            WARD[rr.code(i)] = m
    rows = []
    for b in t.ballot_paper_id:
        p = prevs.get(b)
        rows.append(({LANE_KEY[x]: p["s"][x] for x in LANES}, {LANE_KEY[x]: p["a"][x] for x in LANES}) if p and p["anchored"] else None)
        assert not p or p["date"] < v.RUN_DATE
    t = near_rows(past, previous(t, rows), v.RUN_DATE)
    F = forecast(en.add_near(past), {"t": t}, v.RUN_DATE)["t"]
    by = {meta[b][0]["id"]: i for i, b in enumerate(t.ballot_paper_id)}
    for w in new["wards"]:
        if w["forecast"]:
            f = F[by[w["id"]]]
            w["forecast"] = {"mixN": {"shares": {p: round(float(x), 4) for p, x in zip(LANES, f)}, "leader": LANES[int(f.argmax())]}, "c2": w["forecast"]["c2"]}
        w.pop("m50_benchmark", None)
    new["about"] = ("Research only, unpublished, a fourth trial. Not a prediction of the 6 May 2027 elections and not vintage 1 of the pre-registered forecast "
                    "(docs/preregistration-2027.md). No page reads this file. mixN (V2027_MIXN_SPEC.md) beside C2, whose figures are those of wards-2027-trial-3-repaired.json. Coverage is incomplete: see V2027_TRIAL4.md.")
    new["model_version"] = {"mixN": "ward-model-2026-11/mixN", "c2": "ward-model-2026-11/C2"}
    text = json.dumps(new, indent=1, ensure_ascii=False) + "\n"
    assert str(rr.STORE) not in text and "/Users/" not in text
    (REPO / "data/forecasts/research/wards-2027-trial-4.json").write_text(text, encoding="utf-8")
    ok = [w for w in new["wards"] if w["forecast"]]
    t.to_pickle(tmp / "targets.pkl"), pd.to_pickle(F, tmp / "mixn.pkl")
    print(len(ok), "wards;", "own location", int(t.gss.isin(WARD).sum()), "; swing used", sum(r is not None for r in rows), "; nearby within 3 km", int((np.expm1(t.near3_weight) > 0.05).sum()), "; leader changed", sum(w["forecast"]["c2"]["leader"] != w["forecast"]["mixN"]["leader"] for w in ok))


if __name__ == "__main__":
    {"check": check, "run": run}[sys.argv[1]]()
