"""The one-off May 2024 test (SEALED_2024_SPEC.md).

    uv run python sealed_2024.py check    # May 2023 must match round three; January figures without the leak
    uv run python sealed_2024.py score    # fits and scores 2 May 2024, once
"""
import json
import sys

import numpy as np
import pandas as pd

import explore_near as en
from bridge_level_fit import KEYS, SCHEDULED
from common import OUT
from explore_fit import WORK

DAY = "2024-05-02"
RESULT = OUT / "repaired" / "sealed_2024_results.json"
ARMS = ["c2g", "mixN", "mix", "etw"]  # c2g is C2 itself before August 2024


def no_leak(o, form, day):
    """Drop a ward's previous result from the swing part if it is dated on or after the January run date."""
    if form == "jan":
        g = o["g"].copy()
        late = (g.prev_date.fillna("") >= day[:4] + "-01-31").to_numpy()
        g.loc[late, [f"prev_s_{k}" for k in KEYS]] = np.nan
        o = {**o, "g": g}
    return o


def fit(day):
    place = WORK / f"one-{day}"
    place.mkdir(exist_ok=True)
    en.SCHEDULED, en.WORK, en.SEALED = [day], place, None
    en.fit()
    return pd.read_pickle(place / "near.pkl")


def parts(f, t):
    live = (f != 0) | (t != 0)
    return (f.argmax(1) == t.argmax(1)).astype(float), (np.abs(f - t) * live).sum(1) * 100, live.sum(1).astype(float)


def main(mode):
    old = pd.read_pickle(WORK / "near.pkl")
    if mode == "check":
        new = fit("2023-05-04")
        for form in ("day", "jan"):
            a, b = new[form, "2023-05-04"], old[form, "2023-05-04"]
            print(form, "largest difference from round three", max(np.nanmax(np.abs(a["off"][n] - b["off"][n])) for n in a["off"]))
        for n in ARMS:
            c = [0, 0.0, 0.0]
            for d in SCHEDULED:
                h, e, l = parts(en.shares_of(no_leak(old["jan", d], "jan", d))[n], old["jan", d]["t"])
                c = [c[0] + int(h.sum()), c[1] + e.sum(), c[2] + l.sum()]
            print("January, six Mays, leak closed:", n, c[0], round(c[1] / c[2], 3))
        return
    if RESULT.exists():
        raise SystemExit("STOP: May 2024 has already been scored")
    P, out, ok = fit(DAY), {"spec": "SEALED_2024_SPEC.md"}, {}
    for form in ("jan", "day"):
        o = no_leak(P[form, DAY], form, DAY)
        F, t = en.shares_of(o), o["t"]
        assert len(t) == 1901
        g, u = pd.factorize(o["g"].council)
        pick = np.random.default_rng(20261228).multinomial(len(u), np.full(len(u), 1 / len(u)), 10_000)
        B = lambda v: pick @ np.bincount(g, v, len(u))
        base = parts(F["c2g"], t)
        r = {"wards": len(t), "councils": len(u)}
        for n in ARMS:
            h, e, l = parts(F[n], t)
            on = (F[n] > 0) | (t > 0)
            r[n] = {"called": int(h.sum()), "error": round(e.sum() / l.sum(), 3),
                    "miss": {k: round(float(((F[n] - t)[:, j][on[:, j]]).mean() * 100), 2) for j, k in enumerate(KEYS)}}
            if n != "c2g":
                d = B(e) / B(l) - B(base[1]) / B(base[2])
                r[n] |= {"called_gain": int((h - base[0]).sum()), "called_95": [float(x) for x in np.percentile(B(h - base[0]), [2.5, 97.5])],
                         "error_gain": round(float(e.sum() / l.sum() - base[1].sum() / base[2].sum()), 3), "error_95": [round(float(x), 3) for x in np.percentile(d, [2.5, 97.5])]}
        out[form] = r
        m = r["mixN"]
        ok[f"error_{form}"] = m["error_gain"] < 0 and m["error_95"][1] < 0
        ok[f"called_{form}"] = m["called_gain"] >= -19
        ok[f"party_miss_{form}"] = all(abs(m["miss"][k]) <= abs(r["c2g"]["miss"][k]) + 1 for k in KEYS)
    out["rules"] = ok | {"passes": all(ok.values())}
    RESULT.write_text(json.dumps(out, indent=1, default=float) + "\n")
    print(json.dumps(out, indent=1, default=float))


if __name__ == "__main__":
    main(sys.argv[1])
