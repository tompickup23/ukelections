"""Intervals for round three of EXPLORE_PLAN.md, councils resampled within each election. Adds to results."""
import json

import numpy as np
import pandas as pd

from bridge_level_fit import SCHEDULED
from common import OUT
from explore_fit import WORK
from explore_near import shares_of

P = pd.read_pickle(WORK / "near.pkl")
out = {}
for form in ("day", "jan"):
    S = {c: shares_of(P[form, c]) for c in SCHEDULED}
    for name in ("mix", "mixN", "etw", "treesN"):
        D = np.zeros(4000)
        E = np.zeros((4000, 3))
        C, e0, wins = 0, np.zeros(3), {}
        rng = np.random.default_rng(20261228)
        for c in SCHEDULED:
            t = P[form, c]["t"]
            r = []
            for f in (S[c][name], S[c]["c2g"]):
                live = (f != 0) | (t != 0)
                r.append(((f.argmax(1) == t.argmax(1)).astype(float), (np.abs(f - t) * live).sum(1) * 100, live.sum(1).astype(float)))
            g, u = pd.factorize(P[form, c]["g"].council)
            B = lambda v: np.bincount(g, v, len(u))
            pick = rng.multinomial(len(u), np.full(len(u), 1 / len(u)), 4000)
            D += pick @ B(r[0][0] - r[1][0])
            C += (r[0][0] - r[1][0]).sum()
            v = [r[0][1], r[1][1], r[0][2]]
            E += np.column_stack([pick @ B(x) for x in v])
            e0 += [x.sum() for x in v]
            wins[c[:4]] = round((v[0].sum() - v[1].sum()) / v[2].sum(), 3)
        out[f"{form} {name}"] = {"called": int(C), "called_95": [int(x) for x in np.percentile(D, [2.5, 97.5])], "error": round((e0[0] - e0[1]) / e0[2], 3),
                                 "error_95": [round(float(x), 3) for x in np.percentile((E[:, 0] - E[:, 1]) / E[:, 2], [2.5, 97.5])], "error_by_year": wins}
        print(form, name, out[f"{form} {name}"])
p = OUT / "repaired" / "explore_results.json"
j = json.loads(p.read_text())
j["round_three_gain_over_c2g_95"] = out
p.write_text(json.dumps(j, indent=1) + "\n")
