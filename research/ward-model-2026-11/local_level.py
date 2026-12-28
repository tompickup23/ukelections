"""Local correction for Reform UK's share (LOCAL_LEVEL_SPEC.md). Reads C2's
stored forecasts, refits nothing, writes results/repaired/local_level_results.json.

    uv run python local_level.py
"""
import json
import re
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

from common import LANES, LANE_KEY, OUT, REPO, expit, logit

PRED = Path.home() / "ukelections-research-cache/repaired-2026-12-27/bridge_level_predictions.pkl"
KEYS = [LANE_KEY[p] for p in LANES]  # Reform UK is lane 0
GEO = REPO / "data/geography"
M25, M26 = "2025-05-01", "2026-05-07"
SHRINK, KM, BOOT, SEED = 20.0, 25.0, 10_000, 20261228
LANCS = set("lancashire blackburn-with-darwen blackpool burnley chorley fylde hyndburn lancaster pendle preston "
            "ribble-valley rossendale south-ribble west-lancashire wyre".split())


def slug(s):
    return re.sub(r"[^a-z]+", "-", re.sub(r", (city|county) of", "", s.lower()).replace("'", "")).strip("-")


def midpoint(geom):
    """Area-weighted midpoint of the outer rings, longitude and latitude."""
    polys = [geom["coordinates"]] if geom["type"] == "Polygon" else geom["coordinates"]
    A = X = Y = 0.0
    for p in polys:
        r = np.array([c[:2] for c in p[0]], float)
        o = r[0]
        r = r - o
        x, y = r[:, 0], r[:, 1]
        cr = x[:-1] * y[1:] - x[1:] * y[:-1]
        a = cr.sum() / 2
        if a == 0:
            continue
        cx, cy = ((x[:-1] + x[1:]) * cr).sum() / 6 / a + o[0], ((y[:-1] + y[1:]) * cr).sum() / 6 / a + o[1]
        A, X, Y = A + abs(a), X + abs(a) * cx, Y + abs(a) * cy
    return X / A, Y / A


def places():
    ward, council, county = {}, {}, defaultdict(list)
    for f, key in (("wd25-bsc-raw", "WD25CD"), ("wd26-bgc", "WD26CD"), ("ced26-bgc", "CED26CD")):
        for x in json.loads((GEO / f"{f}.geojson").read_text())["features"]:
            if not x["geometry"]:
                continue
            ward[x["properties"][key]] = m = midpoint(x["geometry"])
            if f == "ced26-bgc":
                county[slug(x["properties"]["CTY25NM"])].append(m)
    for x in json.loads((GEO / "lad24-bgc.geojson").read_text())["features"]:
        council[slug(x["properties"]["LAD24NM"])] = midpoint(x["geometry"])
    return ward, {**{k: tuple(np.mean(v, 0)) for k, v in county.items()}, **council}


def locate(df, ward, council):
    return np.array([ward.get(g) or council.get(c) or (np.nan, np.nan) for g, c in zip(df.gss, df.council)], float)


def km(a, b):
    lat = np.radians((a[:, None, 1] + b[None, :, 1]) / 2)
    return np.hypot((a[:, None, 0] - b[None, :, 0]) * 111.32 * np.cos(lat), (a[:, None, 1] - b[None, :, 1]) * 110.57)


def shares(df, p):
    return df[[p + k for k in KEYS]].fillna(0.0).to_numpy(float)


def corrections(fit, new):
    ok = fit.stood_ref.astype(bool).to_numpy() & (shares(fit, "c2_").sum(1) > 0)
    fit = fit[ok]
    miss = np.asarray(logit(fit.s_ref)) - np.asarray(logit(fit.c2_ref))
    nat = miss.mean()
    reg = {r: (g.mean() - nat) * len(g) / (len(g) + SHRINK) for r, g in pd.Series(miss).groupby(fit.region.to_numpy())}
    R = nat + new.region.map(reg).fillna(0.0).to_numpy(float)
    placed = ~np.isnan(fit.xy_x.to_numpy())
    D = km(new[["xy_x", "xy_y"]].to_numpy(), fit[["xy_x", "xy_y"]].to_numpy()[placed])
    W = np.nan_to_num(np.exp(-(D / KM) ** 2 / 2))
    w = W.sum(1)
    near = (W @ miss[placed]) / np.where(w > 0, w, 1)
    L = nat + np.where(w > 0, (near - nat) * w / (w + SHRINK), 0.0)
    return {"N": np.full(len(new), nat), "R": R, "L": L}, float(nat), {k: round(float(v), 3) for k, v in reg.items()}


def lift(df, add):
    f = shares(df, "c2_")
    r = f[:, 0]
    on = df.stood_ref.astype(bool).to_numpy() & (r > 0) & (r < 1)
    new = np.where(on, expit(logit(r) + add), r)
    out = f * np.where(on, (1 - new) / np.where(on, 1 - r, 1), 1)[:, None]
    out[:, 0] = new
    return out


def rows(f, t):
    has = f.sum(1) > 0
    live = has[:, None] & ((f != 0) | (t != 0))
    return (has & (f.argmax(1) == t.argmax(1))).astype(float), (np.abs(f - t) * live).sum(1) * 100, live.sum(1).astype(float), has


def summary(F, t, sel):
    out = {"wards": int(sel.sum()), "reform_led": int((t[sel].argmax(1) == 0).sum())}
    for a, f in F.items():
        c, e, n, has = rows(f[sel], t[sel])
        on = has & ((f[sel][:, 0] > 0) | (t[sel][:, 0] > 0))
        out[a] = {"called": int(c.sum()), "error": round(e.sum() / n.sum(), 3), "error_raw": e.sum() / n.sum(),
                  "reform_first": int((has & (f[sel].argmax(1) == 0)).sum()), "reform_bias": round(float((f[sel] - t[sel])[on, 0].mean() * 100), 2)}
    return out


def interval(F, t, groups, a, b):
    ca, ea, na, _ = rows(F[a], t)
    cb, eb, nb, _ = rows(F[b], t)
    g, u = pd.factorize(groups)
    agg = lambda v: np.bincount(g, v, len(u))
    pick = np.random.default_rng(SEED).multinomial(len(u), np.full(len(u), 1 / len(u)), BOOT)
    d = pick @ agg(ca - cb)
    e = pick @ agg(ea) / (pick @ agg(na)) - pick @ agg(eb) / (pick @ agg(nb))
    return {"called": int((ca - cb).sum()), "called_95": [float(x) for x in np.percentile(d, [2.5, 97.5])],
            "error_95": [round(float(x), 3) for x in np.percentile(e, [2.5, 97.5])]}


def main():
    d = pd.read_pickle(PRED)
    d["is_by"] = d.is_by.astype(bool)
    d = d[d.date >= M25].reset_index(drop=True)
    xy = locate(d, *places())
    d["xy_x"], d["xy_y"] = xy[:, 0], xy[:, 1]
    may = {m: d[(d.date == m) & ~d.is_by] for m in (M25, M26)}
    tests = {"T1": (M25, may[M26]), "T2": (M25, d[d.is_by & (d.date > M25) & (d.date < M26)]), "T3": (M26, d[d.is_by & (d.date > M26)])}
    out = {"spec": "LOCAL_LEVEL_SPEC.md", "unplaced": int(np.isnan(xy[:, 0]).sum())}
    keep = {}
    for name, (m, new) in tests.items():
        add, nat, reg = corrections(may[m], new)
        add["R_half"], add["L_half"] = add["R"] / 2, add["L"] / 2
        add["L_local_only"] = add["L"] - nat
        F = {"C2": shares(new, "c2_"), **{a: lift(new, v) for a, v in add.items()}}
        t = shares(new, "s_")
        if name == "T1" and int(rows(F["C2"], t)[0].sum()) != 1672:
            raise SystemExit("STOP: C2 does not reproduce 1,672")
        keep[name] = (new, F, t, add)
        out[name] = {"learned_from": m, "national_logit": round(nat, 3), "regional_part_logit": reg, "all": summary(F, t, np.ones(len(new), bool))}
    new, F, t, add = keep["T1"]
    nw = (new.region == "North West").to_numpy()
    out["T1"]["without_north_west"] = summary(F, t, ~nw)
    out["T1"]["north_west"] = summary(F, t, nw)
    out["T1"]["lancashire"] = summary(F, t, new.council.isin(LANCS).to_numpy())
    out["T1"]["intervals"] = {f"{a}-{b}": interval(F, t, new.council, a, b) for a in ("R", "L") for b in ("C2", "N")}
    out["T1"]["by_region"] = {r: {a: s[a] for a in ("C2", "N", "R", "L")} | {"wards": s["wards"], "reform_led": s["reform_led"]}
                              for r in sorted(new.region.dropna().unique()) for s in [summary(F, t, (new.region == r).to_numpy())]}
    on = new.stood_ref.astype(bool).to_numpy() & (F["C2"].sum(1) > 0)
    miss = np.asarray(logit(new.s_ref.fillna(0))) - np.asarray(logit(new.c2_ref.fillna(0)))
    c = pd.DataFrame({"c": new.council, "nw": nw, "miss": miss, "local": add["L"] - add["N"]})[on].groupby("c").mean()
    out["persistence_by_council"] = {"all": round(float(c.miss.corr(c.local)), 3), "councils": len(c),
                                     "without_north_west": round(float(c[c.nw == 0].miss.corr(c[c.nw == 0].local)), 3), "councils_without": int((c.nw == 0).sum())}
    A, W, B, C = out["T1"]["all"], out["T1"]["without_north_west"], out["T2"]["all"], out["T3"]["all"]
    beats = lambda s, a, b: s[a]["called"] >= s[b]["called"] and s[a]["error_raw"] <= s[b]["error_raw"]
    out["rules"] = {}
    for a in ("R", "L"):
        r = {k: bool(v) for k, v in {"1_beats_C2": out["T1"]["intervals"][f"{a}-C2"]["called_95"][0] > 0 and beats(A, a, "C2"),
             "2_beats_national": A[a]["called"] > A["N"]["called"] and beats(A, a, "N"),
             "3_without_north_west": beats(W, a, "C2") and beats(W, a, "N"),
             "4_no_overshoot": abs(A[a]["reform_first"] - A["reform_led"]) < abs(A["C2"]["reform_first"] - A["reform_led"]) and abs(A[a]["reform_bias"]) < abs(A["C2"]["reform_bias"]),
             "5_byelections_before": beats(B, a, "C2"), "6_byelections_after": beats(C, a, "C2")}.items()}
        out["rules"][a] = r | {"passes": all(r.values())}
    (OUT / "repaired" / "local_level_results.json").write_text(json.dumps(out, indent=1, default=float) + "\n")
    for k, s in (("T1", A), ("T1 no NW", W), ("T1 NW", out["T1"]["north_west"]), ("T1 Lancs", out["T1"]["lancashire"]), ("T2", B), ("T3", C)):
        print(k, s["wards"], "led", s["reform_led"], {a: (v["called"], v["error"], v["reform_first"], v["reform_bias"]) for a, v in s.items() if isinstance(v, dict)})
    for k in ("rules", "persistence_by_council", "unplaced"):
        print(k, out[k])
    print(out["T1"]["intervals"], {n: (out[n]["national_logit"], out[n]["regional_part_logit"]) for n in tests})
    for r, s in out["T1"]["by_region"].items():
        print(r, s["wards"], s["reform_led"], {a: (s[a]["called"], s[a]["error"], s[a]["reform_bias"]) for a in ("C2", "N", "R", "L")})


if __name__ == "__main__":
    main()
