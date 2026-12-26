"""Fit K on earlier elections, score win chances once and apply the rules of CHANCES_SPEC.md.

    uv run python chances_score.py            # the scoring run
    uv run python chances_score.py --dry      # same code on made-up results drawn from known settings; prints what the fit and rules find

Output: results/chances_results.json
"""
from __future__ import annotations

import json
import sys

import numpy as np
import pandas as pd

import january_fit as jf
from bridge_level_fit import KEYS
from common import CACHE, LANE_KEY, LANES, MAY26, OUT, logit, sha256
from fit_predict import SEED

DRAWS, FIT_DRAWS = 4000, 600
GRID = np.round(np.arange(0.5, 2.501, 0.05), 2)
LANE = {LANE_KEY[p]: p for p in LANES}
SD = np.array([pd.read_pickle(CACHE / "fit_meta.pkl")["lanes"][LANE[k]]["oof_logit_resid_sd"] for k in KEYS])
MAJOR = np.array([k != "oth" for k in KEYS])
STORED = CACHE / "rebuild/corrected/bridge_level_predictions.pkl"


def frame(d, pre, actual=None):
    """One row a ward: forecast shares f_, actual shares s_ and who stood."""
    d = d.reset_index(drop=True)
    out = d[["ballot_paper_id", "date", "council", "is_by"]].copy()
    src = d if actual is None else actual.loc[d.ballot_paper_id].reset_index(drop=True)
    for k in KEYS:
        out[f"f_{k}"] = d[f"{pre}{k}"].astype(float).fillna(0)
        out[f"s_{k}"] = src[f"s_{k}"].astype(float).fillna(0)
    ok = (out[[f"f_{k}" for k in KEYS]].sum(axis=1).sub(1).abs() < 1e-3) & (out[[f"s_{k}" for k in KEYS]].sum(axis=1) > 0.9)
    return out[ok].reset_index(drop=True)


def load():
    st = pd.read_pickle(STORED).drop_duplicates("ballot_paper_id").reset_index(drop=True)
    st["is_by"] = st.is_by.astype(bool)
    st = st[st.c2_lab.notna() | st.c2_con.notna() | st.c2_ref.notna()]
    act = pd.concat([pd.read_pickle(jf.BASE), pd.read_pickle(CACHE / "history/bridge_level_dataset.pkl")]).drop_duplicates("ballot_paper_id").set_index("ballot_paper_id")
    ff = pd.read_csv(OUT / "filled_forecasts.csv", keep_default_na=False)
    b = ff[(ff.test == "B") & (ff.filled_from != "")].replace("", np.nan).assign(date="2023-05-04", is_by=False)
    roll = pd.read_pickle(CACHE / "newparty/rolling.pkl")
    jan = pd.read_pickle(CACHE / "newparty/january.pkl")
    jan = jan[jan.test == "T2"].assign(date=MAY26, is_by=False)
    return {"old": frame(st[(~st.is_by & (st.date < "2023")) | (st.is_by & (st.date < "2024-08-01"))], "c2_"), "may2023": frame(b, "filled_", act),
            "may2025": frame(roll[~roll.is_by & (roll.date == "2025-05-01")], "c2_"), "T1": frame(jan, f"c2_{SEED}_"), "by": frame(roll[roll.is_by], "c2_")}


def arrays(d):
    F, S = d[[f"f_{k}" for k in KEYS]].to_numpy(), d[[f"s_{k}" for k in KEYS]].to_numpy()
    return F, S, F > 0


def winners(F, council, method, rng, draws, scale=1.0, shared=(0.0, 0.0)):
    """draws x wards: the index of the lane that comes first."""
    n, on = len(F), F > 0
    names, at = np.unique(council, return_inverse=True)
    out = np.empty((draws, n), dtype=np.int8)
    L = np.where(on, np.asarray(logit(np.where(on, F, 0.5))), -np.inf)
    step = 250
    for a in range(0, draws, step):
        m = min(step, draws - a)
        z = lambda size: rng.standard_normal((m, size, 6))
        if method == "A":
            x = np.where(on, F, 0)[None] + z(1) * 0.02 * MAJOR + (z(len(names)) * 0.04)[:, at] + z(n) * np.hypot(0.055, 0.02)
            x = np.where(on[None], np.maximum(x, 0) + 1e-9 * rng.random((m, n, 6)), -1)
        else:
            nat, cou = shared
            e = z(n) * np.sqrt(max(0, 1 - nat - cou))
            if nat or cou:
                e = e + z(1) * np.sqrt(nat) + (z(len(names)) * np.sqrt(cou))[:, at]
            x = L[None] + e * SD * scale
        out[a:a + m] = x.argmax(axis=2)
    return out


def chance(w):
    return np.stack([(w == j).mean(axis=0) for j in range(6)], axis=1)


def logloss(P, won, on, draws):
    q = (P * draws + 0.5 * on) / (draws + 0.5 * on.sum(axis=1, keepdims=True))
    return float(-np.log(q[np.arange(len(q)), won]).mean())


def fit(parts):
    d = pd.concat(parts, ignore_index=True)
    F, S, on = arrays(d)
    won = S.argmax(1)
    loss = []
    L = np.where(on, np.asarray(logit(np.where(on, F, 0.5))), -np.inf)
    E = np.random.default_rng(1).standard_normal((FIT_DRAWS, len(F), 6)).astype(np.float32) * SD.astype(np.float32)
    for g in GRID:
        P = chance(np.stack([(L + g * e).argmax(1) for e in E]))
        loss.append(logloss(P, won, on, FIT_DRAWS))
    scale = float(GRID[int(np.argmin(loss))])
    # shared parts: standardised residuals of the May elections, lane by lane
    m = d[~d.is_by.astype(bool)].reset_index(drop=True)
    F, S, on = arrays(m)
    r = np.where(on & (S > 0), (np.asarray(logit(np.where(S > 0, S, 0.5))) - np.asarray(logit(np.where(on, F, 0.5)))) / SD, np.nan)
    long = pd.concat([pd.DataFrame({"e": m.date.str[:4], "c": m.council, "k": j, "r": r[:, j]}) for j in range(6)]).dropna()
    total = float((long.r ** 2).mean())
    g = long.groupby(["e", "k", "c"]).r.agg(["mean", "var", "size"]).reset_index()
    g = g[g["size"] >= 5]
    within = float(np.average(g["var"], weights=g["size"] - 1))
    g = g[g.groupby(["e", "k"])["size"].transform("count") >= 5]
    ek = g.groupby(["e", "k"])
    between = float(np.average(ek["mean"].var(), weights=ek.size() - 1)) - within * float((1 / g["size"]).mean())
    nat = float((ek["mean"].mean() ** 2).mean()) - max(0, between) * float((1 / ek.size()).mean())
    return {"scale": scale, "nat": round(max(0, nat) / total, 4), "council": round(max(0, between) / total, 4), "contests": len(d), "past_success": float((d[[f"f_{k}" for k in KEYS]].to_numpy().argmax(1) == won).mean()),
            "log_loss_by_scale": {str(a): round(b, 4) for a, b in zip(GRID, loss)}}


def score(d, w, base, min_pairs, seats=None):
    F, S, on = arrays(d)
    won, lead, P = S.argmax(1), F.argmax(1), chance(w)
    n = np.arange(len(d))
    pl, right = P[n, lead], lead == won
    pairs = P[on]
    hit = (won[:, None] == np.arange(6))[on]
    band = np.minimum((pairs * 10).astype(int), 9)
    bands = [{"band": f"{b / 10:.1f} to {(b + 1) / 10:.1f}", "pairs": int((band == b).sum()), "mean_chance": round(100 * float(pairs[band == b].mean()), 1), "won": round(100 * float(hit[band == b].mean()), 1)} for b in range(10) if (band == b).any()]
    lb = np.minimum((pl * 10).astype(int), 9)
    q = np.where(on, (1 - base) / np.maximum(on.sum(1) - 1, 1)[:, None], 0)
    q[n, lead] = base
    big = [x for x in bands if x["pairs"] >= min_pairs]
    ece = float(sum(x["pairs"] * abs(x["mean_chance"] - x["won"]) for x in bands) / len(pairs))
    r = {"wards": len(d), "right": int(right.sum()), "first_named_mean_chance": round(100 * float(pl.mean()), 1), "first_named_won": round(100 * float(right.mean()), 1),
         "log_loss": round(logloss(P, won, on, len(w)), 4), "log_loss_flat": round(float(-np.log(q[n, won]).mean()), 4), "bands": bands, "average_gap": round(ece, 2),
         "worst_band_gap": round(max(abs(x["mean_chance"] - x["won"]) for x in big), 1),
         "first_named_bands": [{"band": f"{b / 10:.1f} to {(b + 1) / 10:.1f}", "wards": int((lb == b).sum()), "mean_chance": round(100 * float(pl[lb == b].mean()), 1), "won": round(100 * float(right[lb == b].mean()), 1)} for b in range(10) if (lb == b).any()],
         "wards_by_lane": {LANE[k]: [round(float(P[:, j].sum()), 1), int((won == j).sum())] for j, k in enumerate(KEYS)}}
    r["rules"] = {"1": abs(r["first_named_mean_chance"] - r["first_named_won"]) <= 4, "2": r["worst_band_gap"] <= (10 if min_pairs == 100 else 15) and ece <= 3, "3": r["log_loss"] < r["log_loss_flat"]}
    if seats is None:
        return r
    cases = []
    for c, idx in d.groupby("council").indices.items():
        if len(idx) < 8:
            continue
        for j in range(6):
            t = (w[:, idx] == j).sum(axis=1)
            if not 1 <= t.mean() <= len(idx) - 1:
                continue
            real, (lo, hi) = int((won[idx] == j).sum()), np.percentile(t, [10, 90], method="nearest")
            cases.append((lo <= real <= hi, real < lo, real > hi, float((t > len(idx) / 2).mean()), real > len(idx) / 2, hi - lo))
    x = np.array(cases, dtype=float)
    r["councils"] = {"cases": len(x), "range_holds": round(100 * x[:, 0].mean(), 1), "below": int(x[:, 1].sum()), "above": int(x[:, 2].sum()), "mean_width": round(x[:, 5].mean(), 2),
                     "majority_mean_chance": round(100 * x[:, 3].mean(), 1), "majority_happened": round(100 * x[:, 4].mean(), 1),
                     "majority_bands": [{"band": f"{a:.1f} to {b:.1f}", "cases": int(m.sum()), "mean_chance": round(100 * x[m, 3].mean(), 1), "happened": round(100 * x[m, 4].mean(), 1)} for a, b in ((0, .2), (.2, .4), (.4, .6), (.6, .8), (.8, 1.01)) if (m := (x[:, 3] >= a) & (x[:, 3] < b)).any()]}
    r["rules"] |= {"4": 75 <= r["councils"]["range_holds"] <= 93, "5": abs(r["councils"]["majority_mean_chance"] - r["councils"]["majority_happened"]) <= 5}
    won_s = seats.reindex(d.ballot_paper_id).to_numpy(float)
    have = ~np.isnan(won_s).any(axis=1)
    m = won_s[have].sum(axis=1)
    ex, first, real = (P[have] * m[:, None]).sum(0), np.bincount(lead[have], weights=m, minlength=6), won_s[have].sum(0)
    tot = np.stack([(w[:, have] == j) @ m for j in range(6)], axis=1)
    lo, hi = np.percentile(tot, [0.5, 99.5], axis=0)
    r["seats"] = {"wards": int(have.sum()), "left_out": int((~have).sum()), "seats": int(m.sum()), "by_lane": {LANE[k]: {"expected": round(float(ex[j]), 1), "first_place": int(first[j]), "won": int(real[j]), "range_99": [int(lo[j]), int(hi[j])]} for j, k in enumerate(KEYS)},
                  "gap_expected": round(float(np.abs(ex - real).sum()), 1), "gap_first_place": round(float(np.abs(first - real).sum()), 1)}
    r["rules"]["6"] = bool(((lo <= real) & (real <= hi))[:5].all() and np.abs(ex - real).sum() < np.abs(first - real).sum())
    return r


def make_up(d, rng, nat=0.05, cou=0.15):
    """Replace actual shares by draws from K with scale 1 and the shared parts named."""
    F, _, on = arrays(d)
    at = np.unique(np.where(d.is_by.astype(bool), d.date, d.date.str[:4]), return_inverse=True)[1]
    ac = np.unique(d.date.str[:4] + d.council, return_inverse=True)[1]
    z = rng.standard_normal
    e = z(F.shape) * np.sqrt(1 - nat - cou) + z((at.max() + 1, 6))[at] * np.sqrt(nat) + z((ac.max() + 1, 6))[ac] * np.sqrt(cou)
    x = np.where(on, 1 / (1 + np.exp(-(np.asarray(logit(np.where(on, F, .5))) + e * SD))), 0)
    x /= x.sum(1, keepdims=True)
    for j, k in enumerate(KEYS):
        d[f"s_{k}"] = x[:, j]


def main():
    dry = "--dry" in sys.argv
    assert KEYS[-1] == "oth"
    D = load()
    by = D.pop("by")
    D["T2"] = by[(by.date >= "2025-06-01")].reset_index(drop=True)
    early = by[by.date < "2025-06-01"].reset_index(drop=True)
    mid = by[by.date < jf.RUN_DATE].reset_index(drop=True)
    if dry:  # made-up results from K with scale 1, national 0.05, council 0.15: the fit should find those
        rng = np.random.default_rng(9)
        for d in [*D.values(), early, mid]:
            make_up(d, rng)
    sw = pd.read_csv(OUT / "seats_actual_wards.csv")
    seats = sw.drop_duplicates("ballot_paper_id").set_index("ballot_paper_id")[[f"won_{k}" for k in KEYS]]
    if dry:  # the made-up winner takes every seat
        t = D["T1"].set_index("ballot_paper_id")
        up = seats.sum(axis=1).reindex(t.index).fillna(1)
        seats = pd.DataFrame(np.eye(6)[t[[f"s_{k}" for k in KEYS]].to_numpy().argmax(1)] * up.to_numpy()[:, None], index=t.index)
    train = {"may2023": [D["old"][D["old"].date < "2023-05-04"]], "may2025": [D["old"], D["may2023"], by[by.date < "2025-05-01"]] if not dry else [D["old"], D["may2023"]],
             "T1": [D["old"], D["may2023"], D["may2025"], mid], "T2": [D["old"], D["may2023"], D["may2025"], early]}
    R = {"spec": "CHANCES_SPEC.md", "dry": dry, "inputs_sha256": {p.name: sha256(p) for p in (STORED, CACHE / "newparty/rolling.pkl", CACHE / "newparty/january.pkl", OUT / "filled_forecasts.csv", OUT / "seats_actual_wards.csv")}, "K": {}, "sets": {}}
    for i, name in enumerate(("may2023", "may2025", "T1", "T2")):
        d, K = D[name], fit(train[name])
        R["K"][name] = K
        F = arrays(d)[0]
        cs = d.council.to_numpy()
        R["sets"][name] = {}
        for method in "NAK":
            w = winners(F, cs, method, np.random.default_rng(SEED + i), DRAWS, *((K["scale"], (K["nat"], K["council"])) if method == "K" else (1.0, (0, 0))))
            R["sets"][name][method] = score(d, w, K["past_success"], 50 if name == "T2" else 100, seats if name == "T1" else None)
    v = {}
    for m in "NAK":
        a, b = R["sets"]["T1"][m]["rules"], R["sets"]["T2"][m]["rules"]
        ward = all(a[x] and b[x] for x in "123")
        v[m] = {"ward_chances": ward, "council_ranges": ward and a["4"] and a["5"], "seat_totals": ward and a["6"]}
    R["reliable"] = v
    if dry:
        print(json.dumps({"scale": {k: x["scale"] for k, x in R["K"].items()}, "shared": {k: (x["nat"], x["council"]) for k, x in R["K"].items()}, "rules": {m + " " + s: R["sets"][s][m]["rules"] for m in "NAK" for s in ("T1", "T2")}, "range_holds": {m: R["sets"]["T1"][m]["councils"]["range_holds"] for m in "NAK"}, "wards": {k: len(x) for k, x in D.items()}, "seats_left_out": R["sets"]["T1"]["N"]["seats"]["left_out"]}, default=lambda x: x.item()))
        return
    (OUT / "chances_results.json").write_text(json.dumps(R, indent=1, default=lambda x: x.item()) + "\n")
    print("written")


if __name__ == "__main__":
    main()
