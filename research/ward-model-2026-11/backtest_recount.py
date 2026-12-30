"""Counts both back-tests again without the scoring code (BACKTEST_MIXN_SPEC.md). Raw votes in, no shared functions."""
import json
from pathlib import Path

import numpy as np
import pandas as pd

R = Path(__file__).resolve().parents[2]
HOME = Path.home() / "ukelections-research-cache"
OUT = Path(__file__).parent / "results"
PARTIES = ["Reform UK", "Labour", "Conservative", "Liberal Democrats", "Green Party", "Others"]
K = ["ref", "lab", "con", "ld", "grn", "oth"]
wards = json.loads((R / "data/identity/wards-may-2026.json").read_text())["by_ballot"]
votes = {b: r["candidates"] for b, r in json.loads((R / "data/results/may-2026/local-and-mayor.merged.json").read_text())["by_ballot"].items() if b.startswith("local.")}
old = set(votes)
votes |= {b: r["candidates"] for b, r in json.loads((OUT / "backtest_added_results.json").read_text())["results"].items()}
won = {}
for b, c in votes.items():
    t = dict.fromkeys(PARTIES, 0)
    for x in c:
        t[x["party_canonical"] if x["party_canonical"] in t else "Others"] += x["votes"] or 0
    won[b] = max(t, key=t.get)
polled = [b for b, w in wards.items() if b.startswith("local.") and ".by." not in b and not w["cancelled"]]
lists = {"A: 2,945 scheduled wards that voted": polled, "B: the published 2,897": sorted(old)}
said = json.loads((OUT / "backtest_mixn_may26.json").read_text())["lists"]
for name, ids in lists.items():
    for form in ("january", "april", "polling_day"):
        P = pd.read_pickle(HOME / f"backtest-2026-12-28/2026-05-07.pkl")
        lead = {b: PARTIES[int(np.argmax(s))] for n in ("main", "by_elections") for b, s in zip(P[form, n]["g"].ballot_paper_id, P[form, n]["F"]["mixN"])}
        n = sum(lead.get(b) == won[b] for b in ids)
        assert (n, len(ids)) == (said[name][f"mixN {form}"]["called"], said[name][f"mixN {form}"]["wards"]), (name, form, n)
        print(name, form, n, len(ids), "agrees")
d = pd.read_pickle(HOME / "lock-2027/bridge_level_dataset.pkl").set_index("ballot_paper_id")
for day, r in json.loads((OUT / "backtest_mixn_earlier.json").read_text())["mays"].items():
    P = pd.read_pickle(HOME / f"backtest-2026-12-28/{day}.pkl")
    for form, x in r.items():
        g = P[form, "main"]["g"].ballot_paper_id
        true = d.loc[g, [f"s_{k}" for k in K]].fillna(0).to_numpy(float)
        for m in ("mixN", "c2"):
            assert sum(int(np.argmax(a)) == int(np.argmax(b)) for a, b in zip(P[form, "main"]["F"][m], true)) == x[m]["called"], (day, form, m)
print("earlier Mays agree")
