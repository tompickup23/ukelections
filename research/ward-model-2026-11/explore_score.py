"""Score EXPLORE_PLAN.md. Writes results/repaired/explore_results.json."""
import hashlib
import json

import numpy as np
import pandas as pd

from bridge_level_fit import KEYS, SCHEDULED
from common import OUT, expit, logit
from explore_fit import WORK

L = lambda x: np.asarray(logit(x))


def raw_logits(d, off):
    """Each variant's share on the logit scale before rescaling, NaN where a lane does not stand."""
    a = d[[f"a_{k}" for k in KEYS]].to_numpy(float)
    Z = {n: L(a) + o for n, o in off.items() if n != "pts"}
    Z["pts"] = np.where(np.isnan(off["pts"]), np.nan, L(np.nan_to_num(a + off["pts"], nan=0.5)))
    ps, pa = d[[f"prev_s_{k}" for k in KEYS]].to_numpy(float), d[[f"prev_a_{k}" for k in KEYS]].to_numpy(float)
    ok = (np.nan_to_num(ps) > 0) & ~np.isnan(pa) & ~np.isnan(a)
    sw = L(np.where(ok, ps, 0.5)) + L(np.where(ok, a, 0.5)) - L(np.where(ok, pa, 0.5))
    Z["swing"] = np.where(ok & ~np.isnan(Z["c2"]), sw, Z["c2"])
    mean = lambda *n: np.mean([Z[x] for x in n], 0)
    for n in ("pts", "w365", "w730", "c2_g", "ridge", "et", "swing"):
        Z["c2+" + n] = mean("c2", n)
    Z["mix4"] = mean("c2", "ridge", "et", "swing")
    Z["mix4g"] = mean("c2_g", "ridge_g", "et_g", "swing")
    Z["mix5"] = mean("c2_g", "ridge_g", "et_g", "swing", "w365_g")
    return Z


def share(z):
    r = np.nan_to_num(expit(z))
    t = r.sum(1, keepdims=True)
    return np.where(t > 0, r / np.where(t > 0, t, 1), 0)


def stat(f, t):
    has = f.sum(1) > 0
    live = has[:, None] & ((f != 0) | (t != 0))
    return {"called": int((has & (f.argmax(1) == t.argmax(1))).sum()), "error": round(float((np.abs(f - t) * live).sum() / max(live.sum(), 1) * 100), 3),
            "reform_first": int((has & (f.argmax(1) == 0)).sum())}


def main():
    o = pd.read_pickle(WORK / "fits.pkl")
    d = o["d"]
    keep = (d.cut != "").to_numpy()
    d, off = d[keep].reset_index(drop=True), {n: v[keep] for n, v in o["off"].items()}
    F = {n: share(z) for n, z in raw_logits(d, off).items()}
    t = d[[f"s_{k}" for k in KEYS]].fillna(0).to_numpy(float)
    side = np.array([int(hashlib.sha256(c.encode()).hexdigest()[0], 16) < 8 for c in d.council])
    by = d.is_by.to_numpy()
    sets = {x: (~by & (d.date == x)).to_numpy() for x in SCHEDULED}
    sets |= {"six": ~by, "six_explore": ~by & side, "six_confirm": ~by & ~side,
             "five": ~by & (d.date < "2026-01-01").to_numpy(), "by_all": by, "by_to_Apr25": by & (d.date < "2025-05-01").to_numpy(),
             "by_May25_on": by & (d.date >= "2025-05-01").to_numpy(), "by_after_May26": by & (d.date > "2026-05-07").to_numpy()}
    res = {s: {"rows": int(m.sum()), "reform_led": int((t[m].argmax(1) == 0).sum()), **{n: stat(f[m], t[m]) for n, f in F.items()}} for s, m in sets.items()}
    names = sorted(F, key=lambda n: -res["six_explore"][n]["called"])
    (OUT / "repaired" / "explore_results.json").write_text(json.dumps({"ranked_on_explore": names, "sets": res}, indent=1) + "\n")
    print("rows", {s: (r["rows"], r["reform_led"]) for s, r in res.items()})
    print("variant".ljust(10), *[s[-11:].rjust(12) for s in res])
    for n in names:
        print(n.ljust(10), *[f"{r[n]['called']}/{r[n]['error']:.2f}".rjust(12) for r in res.values()], res["2026-05-07"][n]["reform_first"])


if __name__ == "__main__":
    main()
