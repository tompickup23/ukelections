"""Looked at after the scoring run of CHANCES_SPEC.md; decides nothing.

    uv run python chances_after.py

1. Recount of T1 and T2 by numerical integration, sharing only the loaded shares with the scorer.
2. T1 without the wards won by a lane the forecast had as not standing (they make log loss infinite).
3. Council resampling interval for rule 1's gap.
4. Council ranges on May 2023 and May 2025.
Output: results/chances_after.json
"""
import json

import numpy as np
import pandas as pd
from scipy.stats import norm

import chances_score as c
from common import OUT

R = json.loads((OUT / "chances_results.json").read_text())
D = c.load()
by = D.pop("by")
D["T2"] = by[by.date >= "2025-06-01"].reset_index(drop=True)
x = np.linspace(-12, 12, 4801)
out = {"recount": {}, "T1_lane_not_expected_to_stand": {}, "gap_interval": {}, "council_ranges": {}}


def exact(F):
    """Chance each lane is highest under N: integral of its density times the others' distribution functions."""
    P = np.zeros_like(F)
    for i, f in enumerate(F):
        on = np.flatnonzero(f > 0)
        mu = np.log(np.clip(f[on], .003, .997) / (1 - np.clip(f[on], .003, .997)))
        cdf = norm.cdf((x[:, None] - mu) / c.SD[on])
        pdf = norm.pdf((x[:, None] - mu) / c.SD[on]) / c.SD[on]
        for a, j in enumerate(on):
            P[i, j] = np.trapezoid(pdf[:, a] * np.prod(np.delete(cdf, a, axis=1), axis=1), x)
    return P


rng = np.random.default_rng(4)
for s in ("T1", "T2"):
    d = D[s]
    F, S, on = c.arrays(d)
    P, won, lead = exact(F), S.argmax(1), F.argmax(1)
    n = np.arange(len(d))
    out["recount"][s] = {"mean_chance": round(100 * float(P[n, lead].mean()), 1), "won": round(100 * float((lead == won).mean()), 1), "scorer": [R["sets"][s]["N"]["first_named_mean_chance"], R["sets"][s]["N"]["first_named_won"]]}
    for m in "NAK":
        K = R["K"][s]
        w = c.winners(F, d.council.to_numpy(), m, np.random.default_rng(8), 2000, *((K["scale"], (K["nat"], K["council"])) if m == "K" else (1.0, (0, 0))))
        p = c.chance(w)[n, lead]
        g = pd.DataFrame({"c": d.council, "gap": p - (lead == won), "n": 1}).groupby("c")[["gap", "n"]].sum().to_numpy()
        b = g[rng.integers(0, len(g), (5000, len(g)))].sum(1)
        out["gap_interval"][f"{m} {s}"] = [round(100 * float(v), 1) for v in (g[:, 0].sum() / len(d), *np.percentile(b[:, 0] / b[:, 1], [2.5, 97.5]))]
        if s == "T1":
            ok = on[n, won]
            base = K["past_success"]
            q = np.where(on, (1 - base) / (on.sum(1) - 1)[:, None], 0)
            q[n, lead] = base
            out["T1_lane_not_expected_to_stand"] |= {"wards": int((~ok).sum()), f"log_loss_without_them_{m}": round(c.logloss(c.chance(w)[ok], won[ok], on[ok], 2000), 4), "flat": round(float(-np.log(q[n, won][ok]).mean()), 4)}
for s in ("may2023", "may2025"):
    d = D[s]
    F = c.arrays(d)[0]
    fake = pd.DataFrame(1 / 6, index=d.ballot_paper_id, columns=range(6))
    for m in "NAK":
        K = R["K"][s]
        w = c.winners(F, d.council.to_numpy(), m, np.random.default_rng(8), 2000, *((K["scale"], (K["nat"], K["council"])) if m == "K" else (1.0, (0, 0))))
        q = c.score(d, w, .7, 100, fake)["councils"]
        out["council_ranges"][f"{m} {s}"] = {k: q[k] for k in ("cases", "range_holds", "majority_mean_chance", "majority_happened", "majority_bands")}
(OUT / "chances_after.json").write_text(json.dumps(out, indent=1) + "\n")
print(json.dumps(out))
