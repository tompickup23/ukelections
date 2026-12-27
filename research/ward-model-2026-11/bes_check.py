"""Two checks on bes_test.py, written after its scores. Neither is a rule.

    uv run python bes_check.py

1. control: with the survey answers replaced by the real May 2026 shares, plus the noise of the same sample sizes, the
   test must find an improvement. If not, the method, not the data, would be at fault.
2. link: at constituency level, by separate arithmetic, how the survey's gap from C2 goes with C2's actual miss.
Output: results/bes_check.json
"""
import json
from collections import defaultdict

import numpy as np
import pandas as pd

import bes_test as b
from common import OUT, REPO, read_json

real_read = read_json
c2 = pd.read_csv(OUT / "january_c2_wards.csv").query("london == 0").reset_index(drop=True)
A, _ = b.actual_shares(c2.ballot_paper_id)
F = c2[[f"jan_{k}" for k in b.KEYS]].fillna(0).to_numpy()
st = pd.read_pickle(b.CACHE / "rebuild/corrected/bridge_level_predictions.pkl").drop_duplicates("ballot_paper_id").set_index("ballot_paper_id").gss
where = b.ward_constituencies()
home = [max(w, key=w.get) if (w := where.get(st[i], {})) else None for i in c2.ballot_paper_id]
A5, F5 = b.five(A[:, b.FIVE] + 1e-9), b.five(F[:, b.FIVE])
doc = real_read(REPO / "data/features/pcon-mrp-priors.json")
pr = {c: v for c, v in doc["priors"].items() if c >= "E14001063" and c[0] == "E"}
rows = defaultdict(list)
for i, h in enumerate(home):
    if h in pr:
        rows[h].append(i)
rows = {c: i for c, i in rows.items() if len(i) >= 3}

# link: raw share gaps, each less its regional mean, weighted by respondents
reg = np.array([pr[c]["region"] for c in rows])
gap = np.array([[pr[c]["shares"][p] for p in b.BES] - F5[i].mean(0) for c, i in rows.items()])
miss = np.array([A5[i].mean(0) - F5[i].mean(0) for i in rows.values()])
for r in set(reg):
    gap[reg == r] -= gap[reg == r].mean(0)
    miss[reg == r] -= miss[reg == r].mean(0)
link = {p: round(float(np.corrcoef(gap[:, j], miss[:, j])[0, 1]), 2) for j, p in enumerate(b.BES)}

rng = np.random.default_rng(b.SEED)
fake = json.loads(json.dumps(doc))
region = {r: A5[[i for i, h in enumerate(home) if h in pr and pr[h]["region"] == r]].mean(0) for r in set(reg)}
for c, i in rows.items():
    n, r = pr[c]["n_respondents"], pr[c]["region"]
    raw = rng.multinomial(n, A5[i].mean(0) / A5[i].mean(0).sum()) / n
    s = n / (n + b.KAPPA) * raw + b.KAPPA / (n + b.KAPPA) * region[r]
    fake["priors"][c]["shares"] = dict(zip(b.BES, s.tolist()))
for r, v in region.items():
    fake["regions"][r] = dict(zip(b.BES, v.tolist()))
b.read_json = lambda p: fake if str(p).endswith("pcon-mrp-priors.json") else real_read(p)
b.SHUFFLES = 40
import tempfile, pathlib, shutil, contextlib, io
tmp = pathlib.Path(tempfile.mkdtemp())
for f in ("january_c2_wards.csv", "bes_actuals.csv"):
    shutil.copy(OUT / f, tmp / f)
b.OUT = tmp
with contextlib.redirect_stdout(io.StringIO()):
    b.main()
m = json.loads((tmp / "bes_test.json").read_text())["arms"]["M"]
out = {"constituencies_with_3_wards": len(rows), "link_between_survey_gap_and_c2_miss": link,
       "control": {k: m[k] for k in ("k_all", "called", "share_error", "shuffled_runs_beaten_pct")}}
(OUT / "bes_check.json").write_text(json.dumps(out, indent=1) + "\n")
print(json.dumps(out, indent=1))
