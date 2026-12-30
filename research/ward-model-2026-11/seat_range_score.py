"""Test council seat ranges from mixN (SEAT_RANGE_SPEC.md).

    uv run python seat_range_score.py --dry   # made-up results only
    uv run python seat_range_score.py         # the scoring run, once
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from joblib import Parallel, delayed

import chances_score as cs
from bridge_level_fit import KEYS
from common import OUT, sha256

PLACE = Path.home() / "ukelections-research-cache/backtest-2026-12-28"
LOCK = Path.home() / "ukelections-research-cache/lock-2027/bridge_level_dataset.pkl"
RESULT = OUT / "seat_range_results.json"
MAYS = ["2019-05-02", "2021-05-06", "2022-05-05", "2023-05-04", "2024-05-02", "2025-05-01", "2026-05-07"]
SCORED, DECIDE = ["2022-05-05", "2023-05-04", "2025-05-01", "2026-05-07"], ["2023-05-04", "2025-05-01", "2026-05-07"]
DRAWS, SEED = 4000, 20261230
F_, S_, W_ = ([f"{x}_{k}" for k in KEYS] for x in ("f", "s", "won"))
CUTS = np.array([0.05, 0.10, 0.20])


def load():
    ds = pd.read_pickle(LOCK).drop_duplicates("ballot_paper_id").set_index("ballot_paper_id")
    seats = pd.read_csv(OUT / "seats_actual_wards.csv").drop_duplicates("ballot_paper_id").set_index("ballot_paper_id")
    out = {}
    for day in MAYS:
        o = pd.read_pickle(PLACE / f"{day}.pkl")["january", "main"]
        assert o["run"] == day[:4] + "-01-31" and o["last_training_date"] < o["run"]
        d = o["g"][["ballot_paper_id", "council"]].copy()
        d["date"], d["is_by"] = day, False
        d[F_] = o["F"]["mixN"]
        d[S_] = ds[S_].reindex(d.ballot_paper_id).fillna(0).to_numpy(float)
        d["up"] = seats.seats_up.reindex(d.ballot_paper_id).to_numpy(float)
        d[W_] = seats[W_].reindex(d.ballot_paper_id).to_numpy(float)
        ok = (d[S_].sum(axis=1) > 0.9) & (d[F_].sum(axis=1).sub(1).abs() < 1e-3)
        if day != "2024-05-02":
            ok &= d.up.notna() & (d[W_].sum(axis=1) == d.up)
        d.attrs["left_out"] = int((~ok).sum())
        out[day] = d[ok].reset_index(drop=True)
    return out


def top_two(S):
    o = np.argsort(-S, axis=-1, kind="stable")
    a, b = o[..., 0], o[..., 1]
    lead = np.take_along_axis(S, a[..., None], -1)[..., 0] - np.take_along_axis(S, b[..., None], -1)[..., 0]
    return a, b, np.searchsorted(CUTS, lead, side="right")


def splits(parts):
    """{(seats up, lead band): chance that the first party takes 0, 1, ... m of them}, from earlier Mays."""
    d = pd.concat([p[p.up.notna()] for p in parts], ignore_index=True)
    a, _, band = top_two(d[S_].to_numpy(float))
    got, up = d[W_].to_numpy(float)[np.arange(len(d)), a].astype(int), d.up.astype(int).to_numpy()
    out = {}
    for m in (2, 3):
        for b in range(4):
            x = got[(up == m) & (band == b)]
            assert len(x) >= 10, (m, b, len(x))
            out[m, b] = np.bincount(x, minlength=m + 1) / len(x)
    return out


def simulate(d, K, table, rng, draws=DRAWS):
    """draws x wards x parties: seats, with split wards; and draws x wards: the first party."""
    F, up = d[F_].to_numpy(float), d.up.astype(int).to_numpy()
    on = F > 0
    names, at = np.unique(d.council, return_inverse=True)
    L = np.where(on, np.asarray(cs.logit(np.where(on, F, 0.5))), -np.inf)
    n, seats, first = len(F), np.zeros((draws, len(F), 6), np.int8), np.empty((draws, len(F)), np.int8)
    for i in range(draws):
        z = rng.standard_normal
        e = z((n, 6)) * np.sqrt(max(0, 1 - K["nat"] - K["council"])) + z((1, 6)) * np.sqrt(K["nat"]) + z((len(names), 6))[at] * np.sqrt(K["council"])
        x = np.where(on, 1 / (1 + np.exp(-(L + e * cs.SD * K["scale"]))), 0)
        x /= x.sum(1, keepdims=True)
        a, b, band = top_two(x)
        take, u = up.copy(), rng.random(n)
        for (m, q), p in table.items():
            w = (up == m) & (band == q)
            take[w] = np.minimum(np.searchsorted(np.cumsum(p), u[w], side="right"), m)
        r = np.arange(n)
        seats[i, r, a] += take.astype(np.int8)
        seats[i, r, b] += (up - take).astype(np.int8)
        first[i] = a
    return seats, first


def cases(d, seats, first, day):
    up, real, rows = d.up.to_numpy(float), d[W_].to_numpy(float), []
    for c, idx in d.groupby("council").indices.items():
        if len(idx) < 8:
            continue
        total = up[idx].sum()
        for j, k in enumerate(KEYS):
            r = {"day": day, "council": c, "party": k, "wards": len(idx), "up": total, "won": real[idx, j].sum()}
            for name, t in (("S", seats[:, idx, j].sum(1).astype(int)), ("L", ((first[:, idx] == j) * up[idx]).sum(1))):
                r[f"{name}_mean"], (r[f"{name}_lo"], r[f"{name}_hi"]) = t.mean(), np.percentile(t, [10, 90], method="nearest")
                r[f"{name}_holds"] = r[f"{name}_lo"] <= r["won"] <= r[f"{name}_hi"]
                r[f"{name}_case"] = 1 <= t.mean() <= total - 1
            rows.append(r)
    return pd.DataFrame(rows)


def summary(x, m):
    y = x[x[f"{m}_case"]]
    lo, hi, h = y[f"{m}_lo"], y[f"{m}_hi"], y[f"{m}_holds"]
    return {"cases": len(y), "holds": round(100 * h.mean(), 1), "won_fewer": int((y.won < lo).sum()), "won_more": int((y.won > hi).sum()), "mean_width": round((hi - lo).mean(), 2), "width_share_of_seats": round(((hi - lo) / y.up).mean(), 3)}


def winnable(d):
    """Without the wards won by a party that had no forecast share: see the correction in the specification."""
    F = d[F_].to_numpy(float)
    return d[F[np.arange(len(d)), d[S_].to_numpy(float).argmax(1)] > 0].reset_index(drop=True)


def one(D, i, day):
    early = [D[x] for x in MAYS if x < day]
    K, T = cs.fit([winnable(x) for x in early]), splits(early)
    assert cs.GRID[0] < K["scale"] < cs.GRID[-1], K["scale"]
    fit = {k: K[k] for k in ("scale", "nat", "council", "contests")} | {"fitted_on": [x for x in MAYS if x < day], "splits": {f"{m} seats, band {b}": [round(float(v), 3) for v in p] for (m, b), p in T.items()}}
    return fit, cases(D[day], *simulate(D[day], K, T, np.random.default_rng(SEED + i)), day)


def main():
    dry = "--dry" in sys.argv
    if RESULT.exists() and not dry:
        raise SystemExit("STOP: already scored")
    D = load()
    if dry:  # shares from K (scale 1, national 0.05, council 0.15); seats split 70/30 at every lead
        rng = np.random.default_rng(9)
        for day, d in D.items():
            if day == "2024-05-02":
                cs.make_up(d, rng)
                continue
            # shares are drawn first and seats follow them
            cs.make_up(d, rng)
            a, b, _ = top_two(d[S_].to_numpy(float))
            up = d.up.astype(int).to_numpy()
            take = np.where(up > 1, up - (rng.random(len(d)) < 0.3), up)
            w = np.zeros((len(d), 6))
            w[np.arange(len(d)), a] += take
            w[np.arange(len(d)), b] += up - take
            d[W_] = w
    got = Parallel(n_jobs=4)(delayed(one)(D, i, day) for i, day in enumerate(SCORED))
    fits, table = {d: g[0] for d, g in zip(SCORED, got)}, [g[1] for g in got]
    x = pd.concat(table, ignore_index=True)
    z = x[x.day.isin(DECIDE)]
    big = z[z.up / z.wards >= 1.5]
    R = {"spec": "SEAT_RANGE_SPEC.md", "dry": dry, "inputs_sha256": {p.name: sha256(p) for p in [LOCK, OUT / "seats_actual_wards.csv", *[PLACE / f"{d}.pkl" for d in MAYS]]},
         "wards": {d: len(v) for d, v in D.items()}, "left_out": {d: v.attrs["left_out"] for d, v in D.items()}, "fits": fits, "methods": {}}
    for m in "SL":
        r = {"by_may": {d: summary(x[x.day == d], m) for d in SCORED}, "deciding_together": summary(z, m), "by_party": {k: summary(z[z.party == k], m) for k in KEYS}, "councils_1_5_seats_a_ward": summary(big, m)}
        may = [r["by_may"][d]["holds"] for d in DECIDE]
        r["rules"] = {"1": 75 <= float(np.mean(may)) <= 93, "2": min(may) >= 70, "3": all(p["holds"] >= 65 for p in r["by_party"].values() if p["cases"] >= 40),
                      "4": r["councils_1_5_seats_a_ward"]["holds"] >= 70, "5": r["deciding_together"]["width_share_of_seats"] <= 0.5}
        r["passes"] = all(r["rules"].values())
        R["methods"][m] = r
    print(json.dumps({"fits": {d: {k: f[k] for k in ("scale", "nat", "council")} for d, f in fits.items()}, "left_out": R["left_out"], **R["methods"]}, indent=1, default=lambda v: v.item()))
    if not dry:
        RESULT.write_text(json.dumps(R, indent=1, default=lambda v: v.item()) + "\n")
        x.to_csv(PLACE / "seat_range_cases.csv", index=False)


if __name__ == "__main__":
    main()
