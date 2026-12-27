"""How C2's calls depend on the national rate at which Labour stands (REPAIR.md, a check made after the scores).

    uv run python cliff.py      # eight seeds, the 2,576 wards of 7 May 2026, about a minute
"""
import json
import numpy as np
import pandas as pd
from joblib import Parallel, delayed
import january_fit as jf
from bridge_level_fit import standing_inputs
from common import CACHE, LANE_KEY, MAY26, OUT

K, BEFORE = jf.KEYS, 0.9576271186440678  # the rate before the repair
ds = pd.read_pickle(jf.BASE).reset_index(drop=True)  # this folder's own cache
ds["is_by"] = ds.is_by.astype(bool)
f = standing_inputs(ds)
day = (f.date == MAY26) & ~f.is_by
rows, train = np.flatnonzero(day), f.anchor_kind.notna().to_numpy() & (f.date < MAY26).to_numpy()
par = {LANE_KEY[p]: v["best_params"] for p, v in pd.read_pickle(jf.FIT_META)["lanes"].items()}
frames = {"repaired": f, "old Labour rate": f.copy()}
frames["old Labour rate"].loc[f.date == MAY26, "nat_stand_lab"] = BEFORE
X = [jf.matrix(g) for g in frames.values()]
stood = {k: f[f"stood_{k}"].to_numpy(bool) for k in K}
job = lambda k, s: jf.fit_lane(par[k], s, X[0][train & stood[k]], jf.target(f, k)[train & stood[k]], [x[rows[stood[k][rows]]] for x in X])
tags = [(k, s) for s in (jf.SEED, *jf.OTHER_SEEDS) for k in K]
done = dict(zip(tags, Parallel(n_jobs=6)(delayed(job)(*t) for t in tags)))
won = f.loc[rows, [f"s_{k}" for k in K]].fillna(0).to_numpy().argmax(1)
out = {"labour_rate": {"before": BEFORE, "repaired": float(f.loc[rows[0], "nat_stand_lab"])}, "wards": len(rows), "called": {}}
for j, n in enumerate(frames):
    out["called"][n] = []
    for s in (jf.SEED, *jf.OTHER_SEEDS):
        off = {k: np.full(len(rows), np.nan) for k in K}
        for k in K:
            off[k][stood[k][rows]] = done[k, s][j]
        sh = jf.shares(f, rows, off)
        out["called"][n].append(int((np.column_stack([sh[k] for k in K]).argmax(1) == won).sum()))
(OUT / "cliff.json").write_text(json.dumps(out, indent=1) + "\n")
print(json.dumps(out))
