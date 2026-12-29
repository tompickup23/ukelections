"""A fix for the small-piece fault, tested on past elections (SMALL_PIECE_SPEC.md). RESEARCH, UNPUBLISHED.

    uv run python small_piece.py count    # exposed wards only, no score
    uv run python small_piece.py fit      # forecasts, checks against the stored ones, no score
    uv run python small_piece.py score    # once
"""
import json
import sys
import time
from datetime import date

import numpy as np
import pandas as pd
from joblib import Parallel, delayed

import explore_near as en
import v2027_mixn as m
from bridge_level_fit import KEYS
from common import CACHE, LANE_KEY, LANES, OUT, UNIVERSE, read_json
from explore_fit import BASE, DATA, GE24, WORK
from explore_score import share
from january_fit import rule_frame
from redrawn_backtest_build import AGED_BEFORE, STORE
from redrawn_parts import features, latest, notional, past_inputs, year_means
from sealed_2024 import no_leak

DAYS = ["2022-05-05", "2023-05-04", "2024-05-02", "2025-05-01", "2026-05-07"]
PARTIES = [k for k in KEYS if k != "oth"]
ARMS = ("now", "A", "B")
LIBRARY = m.t3.LIBRARY
PRIVATE = WORK / "small-piece"
RESULT = OUT / "repaired" / "small_piece_results.json"
SEED = 20261228
S_, A_, REL, NAT = ([f"{p}{k}" for k in KEYS] for p in ("prev_s_", "prev_a_", "prev_rel_", "prev_nat_stand_"))


def covers(weights, shares):
    """Share of the ward, by weight, in old wards where each party stood. weights (n, parts), shares (n, parts, lanes)."""
    return (weights[..., None] * (shares > 0)).sum(1) / weights.sum(1)[:, None]


def mend(diluted, cover, arm):
    """The past shares each arm gives the model. Others is never touched."""
    named = np.array([k != "oth" for k in KEYS])
    out = diluted.copy()
    if arm == "now":
        return out
    out[(cover < 0.5) & named] = 0.0
    if arm == "B":
        part = (cover >= 0.5) & (cover < 1) & named
        out[part] = (diluted / np.where(cover > 0, cover, 1))[part]
    return out


def exposed(cover):
    return ((cover > 0) & (cover < 0.5))[:, [k != "oth" for k in KEYS]]


def drawn_covers():
    """Covers under half for the named parties in the 2027 redrawn wards."""
    lib = read_json(LIBRARY)
    h = pd.read_csv(LIBRARY.parent / "ordinary_checked.csv", low_memory=False)
    last = h[h.date < "2026-12-23"].sort_values("date").groupby("gss").tail(1).set_index("gss")
    out = []
    for i, w in lib["wards"].items():
        have = {c: p["weight"] for c, p in w["parts"].items() if c in last.index}
        if i in lib["scenarios"] or not have:
            continue
        c = covers(np.array([list(have.values())]), last.loc[list(have), [f"s_{k}" for k in KEYS]].to_numpy(float)[None])[0]
        out += [c[j] for j, k in enumerate(KEYS) if k != "oth" and 0 < c[j] < 0.5]
    return np.array(out)


def stored(day):
    o = pd.read_pickle((WORK / f"one-{day}" if day == "2024-05-02" else WORK) / "near.pkl")["jan", day]
    return no_leak(o, "jan", day)


def joined(day, small):
    """Each ward with its nearest neighbour as the smaller part. Returns rows by arm, the cover and the truth."""
    o = stored(day)
    g, t = o["g"], o["t"]
    S = g[S_].to_numpy(float)
    xy = np.array([m.WARD.get(c) or (np.nan, np.nan) for c in g.gss.fillna("")], float)
    ok = ((g.region != "London") & (g.has_prev == 1) & g.prev_date.notna()).to_numpy() & ~np.isnan(xy[:, 0]) & (np.nansum(S, 1) > 0.9)
    pick = np.full(len(g), -1)
    for _, ix in g[ok].groupby(["council", "prev_date"]).groups.items():
        ix = np.asarray(ix)
        if len(ix) > 1:
            d = m.km(xy[ix], xy[ix])
            np.fill_diagonal(d, np.inf)
            pick[ix] = ix[d.argmin(1)]
    big = np.flatnonzero(pick >= 0)
    lit = pick[big]
    w = np.random.default_rng([SEED, int(day[:4])]).choice(small, len(big))
    W, P = np.stack([1 - w, w], 1), np.nan_to_num(np.stack([S[big], S[lit]], 1))
    dil, cov = (W[..., None] * P).sum(1), covers(W, P)
    # the year mean used for each party's past, read back from the stored rows of the same past date
    ym = pd.DataFrame(np.where(S > 0, S - g[REL].to_numpy(float), np.nan), columns=KEYS).groupby(g.prev_date.str[:4])
    assert (ym.max() - ym.min()).max().max() < 1e-6
    means = g.prev_date.iloc[big].str[:4]
    Y = ym.mean().loc[means].to_numpy()
    nat = g[["prev_date", *NAT]].groupby("prev_date").max().loc[g.prev_date.iloc[big]].to_numpy(float)
    anc = g[["prev_date", *A_]].groupby("prev_date").max().loc[g.prev_date.iloc[big]].to_numpy(float)
    rows = g.iloc[big].reset_index(drop=True).copy()
    other = g.iloc[lit].reset_index(drop=True)
    skip = {*S_, *A_, *REL, *NAT, "region_code", "prev_gap_years", "has_prev"}
    for c in dict.fromkeys([*BASE, *GE24, *en.NEAR]):
        if c in skip or c.startswith(("stood_", "a_", "nat_stand", "cou_stand")):
            continue
        a, b = rows[c].astype(float).to_numpy(), other[c].astype(float).to_numpy()
        rows[c] = np.where(np.isnan(a), b, np.where(np.isnan(b), a, W[:, 0] * a + W[:, 1] * b))
    rows["stood_oth"] = cov[:, KEYS.index("oth")] >= 0.5
    rows["n_standing"] = rows[[f"stood_{k}" for k in KEYS]].astype(bool).sum(axis=1)
    arms = {}
    for arm in ARMS:
        s, r = mend(dil, cov, arm), rows.copy()
        r[S_], r[A_], r[NAT] = s, anc, nat
        r[REL] = np.where(s > 0, s - Y, np.nan)
        arms[arm] = r
    return arms, cov, (W[..., None] * np.stack([t[big], t[lit]], 1)).sum(1), g


def real(day, past, anch):
    """The redrawn wards of REDRAWN_SPEC.md, as January sees them."""
    T = json.loads((STORE / "backtest_parts.json").read_text())["test1" if day == "2026-05-07" else "test2"]
    before = AGED_BEFORE if day == "2026-05-07" else day[:4] + "-01-31"
    old = latest(pd.read_pickle(STORE / "backtest_history.pkl"), before)
    universe = {u["gss"]: u for u in pd.read_csv(UNIVERSE, dtype=str, keep_default_na=False).to_dict("records")}
    means, nat = year_means(past), past.groupby("date")[[f"nat_stand_{k}" for k in KEYS]].first()
    o = stored(day)
    g, idx = o["g"], {b: i for i, b in enumerate(o["g"].ballot_paper_id)}
    const = {c: float(g[c].iloc[0]) for k in KEYS for c in (f"nat_stand_{k}", f"a_{k}")}
    keep, recs, prev, cov = [], {a: [] for a in ARMS}, {a: [] for a in ARMS}, []
    for bid, w in T.items():
        n = notional(w["parts"], old)
        if not n or (day != "2026-05-07" and bid not in idx):
            continue
        have = {p: x for p, x in w["parts"].items() if p in old.index}
        c = covers(np.array([list(have.values())]), old.loc[list(have), [f"s_{k}" for k in KEYS]].to_numpy(float)[None])
        dil = np.array([[n["shares"][k] for k in KEYS]])
        keep.append(bid), cov.append(c[0])
        gss = f"RB:{bid}"
        if m.midpoint(w["parts"]):
            m.WARD[gss] = m.midpoint(w["parts"])
        for arm in ARMS:
            na = {**n, "shares": dict(zip(KEYS, map(float, mend(dil, c, arm)[0])))}
            pi = past_inputs(na, day, means, nat)
            if day == "2026-05-07":
                r = {"ballot_paper_id": bid, "gss": gss, "council": w["council"], "date": day, "is_by": False, **features(w["parts"], universe), **const, **pi}
                r["d_total_residents"] = w["residents"] * 4
                for k in KEYS:
                    r[f"stood_{k}"], r[f"cou_stand_{k}"] = True, 1.0
            else:
                r = {**g.iloc[idx[bid]].to_dict(), **features({w["code"]: 1.0}, universe), **pi, "gss": gss}
            r["stood_oth"] = bool(n["others_stood"])
            recs[arm].append(r)
            a = {k: float(anch.at[n["date"], f"a_{k}"]) if n["date"] in anch.index else np.nan for k in KEYS}
            prev[arm].append((na["shares"], a))
    out = {}
    for arm in ARMS:
        f = pd.DataFrame(recs[arm])
        if day == "2026-05-07":
            f["cou_stand_oth"] = f.groupby("council").stood_oth.transform(lambda s: s.astype(float).mean())
        f["n_standing"] = f[[f"stood_{k}" for k in KEYS]].astype(bool).sum(axis=1)
        out[arm] = m.near_rows(past, m.previous(f, prev[arm]), day[:4] + "-01-31", True)
    return out, np.array(cov), keep


def truth_real(day, ids):
    if day != "2026-05-07":
        o = stored(day)
        return pd.DataFrame(o["t"], index=o["g"].ballot_paper_id).loc[ids].to_numpy(float)
    ds = pd.read_pickle(DATA).set_index("ballot_paper_id")[[f"s_{k}" for k in KEYS]].fillna(0)
    may = json.loads(m.corrected_results())["by_ballot"]
    get = lambda b: ds.loc[b].tolist() if b in ds.index else [sum(x or 0 for p, x in may[b]["vote_shares"].items() if LANE_KEY[m.pool_party(p)] == k) for k in KEYS]
    return np.array([get(b) for b in ids], float)


def frame(ds, day):
    """The January training rows, exactly as explore_near.fit makes them."""
    run = day[:4] + "-01-31"
    rows = ds[(ds.date == day) & ~ds.is_by].copy()
    jan, t = rule_frame(ds, rows, run, en.january_anchor(date.fromisoformat(run)))
    past = jan.drop(index=t).reset_index(drop=True)
    return en.add_near(past), run


def forecast(train, arms, day, run):
    late = day >= "2024-08-01"
    base = BASE + (GE24 if late else [])
    feats = base + en.NEAR
    sets = [("", list(range(len(base))), base), ("N", list(range(len(feats))), feats)]
    params = {LANE_KEY[p]: pd.read_pickle(CACHE / "fit_meta.pkl")["lanes"][p]["best_params"] for p in LANES}
    X = train[feats].astype(float).to_numpy()
    ok = train.anchor_kind.notna().to_numpy() & (train.date < run).to_numpy()
    age = (pd.Timestamp(run) - pd.to_datetime(train.date)).dt.days.to_numpy(float)
    T = pd.concat(arms.values(), ignore_index=True)
    tx, a = T[feats].astype(float).to_numpy(), T[[f"a_{k}" for k in KEYS]].to_numpy(float)
    jobs, kept = [], []
    for j, k in enumerate(KEYS):
        tr = np.flatnonzero(ok & train[f"stood_{k}"].to_numpy(bool) & train[f"a_{k}"].notna().to_numpy())
        te = T[f"stood_{k}"].to_numpy(bool) & ~np.isnan(a[:, j])
        if len(tr) >= 50 and te.any():
            y = m.L(train[f"s_{k}"].to_numpy(float)[tr]) - m.L(train[f"a_{k}"].to_numpy(float)[tr])
            jobs.append(delayed(en.job)(params[k], X[tr], y, age[tr], tx[te], sets))
            kept.append((j, te))
    Z = {n: np.full(a.shape, np.nan) for n in ("c2g", "w365gN", "etwN")}
    for (j, te), r in zip(kept, Parallel(n_jobs=6)(jobs)):
        for n in Z:
            Z[n][te, j] = m.L(a[te, j]) + r[n]
    ps, pa = T[S_].to_numpy(float), T[A_].to_numpy(float)
    good = (np.nan_to_num(ps) > 0) & ~np.isnan(pa) & ~np.isnan(a) & ~np.isnan(Z["c2g"])
    swing = np.where(good, m.L(np.where(good, ps, .5)) + m.L(np.where(good, a, .5)) - m.L(np.where(good, pa, .5)), Z["c2g"])
    F, out, i = {"mixN": share(np.mean([Z["w365gN"], Z["etwN"], swing], 0)), "c2": share(Z["c2g"])}, {}, 0
    for n, t in arms.items():
        out[n], i = {x: f[i:i + len(t)] for x, f in F.items()}, i + len(t)
    return out


def count():
    small = drawn_covers()
    print(len(small), "2027 covers under half; quartiles", np.round(np.percentile(small, [25, 50, 75]), 3))
    for day in DAYS:
        arms, cov, _, _ = joined(day, small)
        e = exposed(cov)
        print(day, "joined", len(cov), "exposed", int(e.any(1).sum()), dict(zip(PARTIES, map(int, e.sum(0)))))


def fit():
    PRIVATE.mkdir(exist_ok=True)
    ds = pd.read_pickle(DATA).reset_index(drop=True)
    ds["is_by"] = ds.is_by.astype(bool)
    small = drawn_covers()
    for day in DAYS:
        t0 = time.time()
        train, run = frame(ds, day)
        J, cov, truth, g = joined(day, small)
        arms = {f"joined {a}": x for a, x in J.items()} | {"stored": g}
        out = {"joined": {"cover": cov, "truth": truth, "council": J["now"].council.tolist()}}
        if day in ("2024-05-02", "2026-05-07"):
            anch = train[train.anchor_kind.notna()].groupby("date")[[f"a_{k}" for k in KEYS]].first()
            R, rc, ids = real(day, train, anch)
            arms |= {f"real {a}": x for a, x in R.items()}
            out["real"] = {"cover": rc, "ids": ids, "council": R["now"].council.tolist()}
        F = forecast(train, arms, day, run)
        gap = float(np.abs(F["stored"]["mixN"] - en.shares_of(stored(day))["mixN"]).max())
        assert gap < 1e-6, (day, "the stored January forecast does not come back", gap)
        still = {}
        for kind in ("joined", "real"):
            if kind in out:
                c = out[kind]["cover"]
                plain, whole = ~exposed(c).any(1), ((c == 0) | (c > 1 - 1e-9))[:, [k != "oth" for k in KEYS]].all(1)
                for a in ARMS:
                    out[kind][a] = F[f"{kind} {a}"]
                x = out[kind]
                assert np.allclose(x["A"]["mixN"][plain], x["now"]["mixN"][plain]) and np.allclose(x["B"]["mixN"][whole], x["now"]["mixN"][whole])
                still[kind] = (len(c), int((~plain).sum()))
        pd.to_pickle(out, PRIVATE / f"{day}.pkl")
        print(day, "stored forecast back within", f"{gap:.1e}", still, round(time.time() - t0), "s", flush=True)


def tally(x, arm, model, on):
    f, t = x[arm][model][on], x["truth"][on]
    live = (f != 0) | (t != 0)
    return (f.argmax(1) == t.argmax(1)).astype(float), (np.abs(f - t) * live).sum(1) * 100, live.sum(1).astype(float), f, t


def compare(x, new, ref, model, on, council):
    a, b = tally(x, new, model, on), tally(x, ref, model, on)
    g, u = pd.factorize(np.asarray(council)[on])
    pick = np.random.default_rng(SEED).multinomial(len(u), np.full(len(u), 1 / len(u)), 10_000)
    B = lambda v: pick @ np.bincount(g, v, len(u))
    with np.errstate(all="ignore"):
        d = B(a[1]) / B(a[2]) - B(b[1]) / B(b[2])
    err = lambda z: float(z[1].sum() / z[2].sum())
    return {"wards": int(on.sum()), "councils": len(u), "called": [int(a[0].sum()), int(b[0].sum())], "error": [round(err(a), 3), round(err(b), 3)],
            "gain": round(err(a) - err(b), 3), "gain_95": [round(float(v), 3) for v in np.nanpercentile(d, [2.5, 97.5])]}


def pool(P, kind, days):
    xs = [P[d][kind] for d in days]
    out = {"cover": np.vstack([x["cover"] for x in xs]), "truth": np.vstack([x["truth"] for x in xs]), "council": sum((list(x["council"]) for x in xs), [])}
    for a in ARMS:
        out[a] = {n: np.vstack([x[a][n] for x in xs]) for n in ("mixN", "c2")}
    return out


def score():
    if RESULT.exists():
        raise SystemExit("STOP: already scored")
    P = {d: pd.read_pickle(PRIVATE / f"{d}.pkl") for d in DAYS}
    for d in DAYS:
        if "real" in P[d]:
            P[d]["real"]["truth"] = truth_real(d, P[d]["real"]["ids"])
    J, R = pool(P, "joined", DAYS), pool(P, "real", ["2024-05-02", "2026-05-07"])
    ej, er = exposed(J["cover"]), exposed(R["cover"])
    out = {"spec": "SMALL_PIECE_SPEC.md"}
    idx = [KEYS.index(k) for k in PARTIES]
    for arm in ("A", "B"):
        r = {"joined": compare(J, arm, "now", "mixN", ej.any(1), J["council"]), "real": compare(R, arm, "now", "mixN", er.any(1), R["council"]),
             "joined_c2": compare(J, arm, "now", "c2", ej.any(1), J["council"]), "real_c2": compare(R, arm, "now", "c2", er.any(1), R["council"]), "by_year": {}, "party": {}}
        for d in DAYS:
            x = P[d]["joined"]
            r["by_year"][d] = compare(x, arm, "now", "mixN", exposed(x["cover"]).any(1), x["council"])
        for d in ("2024-05-02", "2026-05-07"):
            x = P[d]["real"]
            r[f"real_{d[:4]}"] = compare(x, arm, "now", "mixN", exposed(x["cover"]).any(1), x["council"])
        for name, X, e in (("joined", J, ej), ("real", R, er)):
            r["party"][name] = {}
            for q, (k, j) in enumerate(zip(PARTIES, idx)):
                on = e[:, q]
                if on.any():
                    miss = lambda a: (X[a]["mixN"][on, j] - X["truth"][on, j]) * 100
                    r["party"][name][k] = {"wards": int(on.sum()), "miss": [round(float(miss(a).mean()), 2) for a in (arm, "now")], "abs": [round(float(np.abs(miss(a)).mean()), 2) for a in (arm, "now")]}
        tiny = ((J["cover"] > 0) & (J["cover"] < .05))[:, idx].any(1)
        r["joined_under_5pc"] = compare(J, arm, "now", "mixN", tiny, J["council"])
        n = r["joined"]
        ok = {"1 joined error lower": n["gain_95"][1] < 0, "2 four of five years": sum(y["gain"] < 0 for y in r["by_year"].values()) >= 4, "3 real error no higher": r["real"]["gain"] <= 0,
              "4 first place": n["called"][0] >= n["called"][1] - .01 * n["wards"] and r["real"]["called"][0] >= r["real"]["called"][1] - 2,
              "5 no party harmed": all(abs(p["miss"][0]) <= abs(p["miss"][1]) + 1 for p in r["party"]["joined"].values())}
        r["rules"] = ok | {"passes": all(ok.values())}
        out[arm] = r
    c = J["cover"][:, idx]
    out["B_against_A"] = compare(J, "B", "A", "mixN", ((c >= .5) & (c < 1 - 1e-9)).any(1), J["council"])
    RESULT.write_text(json.dumps(out, indent=1) + "\n")
    print(json.dumps(out, indent=1))


if __name__ == "__main__":
    {"count": count, "fit": fit, "score": score}[sys.argv[1]]()
