"""How far the 124 inferred wards' forecasts move on the second reading's shares. Writes nothing outside a private folder.

    uv run python inferred_wards_effect.py <folder of blind readings> [id,id...]

Refits C2 and mixN exactly as v2027_mixn.run does, once with PR 294's shares (which must give the stored trial back)
and once with the second reading's, and prints the difference. No published or stored forecast is touched.
"""
import contextlib
import io
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

import v2027_mixn as m
from bridge_level_fit import KEYS
from common import LANE_KEY, LANES, REPO, UNIVERSE, read_json, sha256
from inferred_wards_review import REVIEWED, norm
from redrawn_parts import features, notional

rr, v, t3 = m.rr, m.v, m.t3


def second_reading(folder, only=None):
    lib = read_json(t3.LIBRARY)
    codes = {}
    for i, w in lib["wards"].items():
        for c, p in w["parts"].items():
            codes[i.split("/")[0], norm(p["ward"])] = c, p["ward"]
    for c, w in read_json(rr.STORE / "redrawn-2026-12/old_wards.json").items():
        codes.setdefault((w["council"].lower().replace(" ", "-"), norm(w["ward"])), (c, w["ward"]))
    hist = pd.read_csv(t3.LIBRARY.parent / "ordinary_checked.csv", low_memory=False)
    last = hist[hist.date < v.RUN_DATE].sort_values("date").groupby("gss").tail(1).set_index("gss")
    universe = {u["gss"]: u for u in pd.read_csv(UNIVERSE, dtype=str, keep_default_na=False).to_dict("records")}
    blind = {}
    for f in Path(folder).glob("*.json"):
        blind.update({i: b for i, b in read_json(f).items() if i in lib["wards"]})  # a reader left a helper file
    worst = 0
    for i, b in blind.items():
        w = lib["wards"][i]
        # the same recipe on PR 294's own shares must give PR 294's own past result
        old = notional({c: p["weight"] for c, p in w["parts"].items()}, last)
        worst = max(worst, max(abs(old["shares"][k] - w["past"]["shares"][k]) for k in KEYS))
        if only and i not in only:
            continue
        parts = {codes[i.split("/")[0], norm(n)]: x for n, x in b["parts"].items() if x >= .01}
        parts = {c: x / sum(parts.values()) for c, x in parts.items()}  # pieces under 1% are balancing figures, see the results
        size = w["features"]["d_total_residents"]
        w["parts"] = {c: {"weight": x, "ward": n} for (c, n), x in parts.items()}
        flat = {c: p["weight"] for c, p in w["parts"].items()}
        f = features(flat, universe)
        f["d_total_residents"] = size
        w["features"] = {k: None if isinstance(x, float) and np.isnan(x) else x for k, x in f.items()}
        w["past"] = {**w["past"], **notional(flat, last)}
    print("largest gap when PR 294's past results are rebuilt:", round(worst, 6))
    return lib


def fit(lib, tmp):
    tmp.mkdir(exist_ok=True)
    (tmp / "library.json").write_text(json.dumps(lib))
    t3.LIBRARY, t3.LIBRARY_SHA = tmp / "library.json", sha256(tmp / "library.json")
    t3.WORK, t3.OUTFILE, t3.RESULTS = tmp, tmp / "c2.json", tmp / "c2_results.json"
    got, build = {}, rr.build

    def keep(*a):
        got["out"] = build(*a)
        return got["out"]
    rr.build = keep
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            t3.main()
    finally:
        rr.build = build
    df, tgt, meta, prevs, _ = got["out"]
    df = df.reset_index(drop=True)
    mask = np.zeros(len(df), bool)
    mask[tgt] = True
    past, t = df[~mask].reset_index(drop=True), df[mask].copy()
    for i, r in rr.redrawn.items():
        p = m.midpoint({c: x["weight"] for c, x in r["parts"].items()})
        if p:
            m.WARD[rr.code(i)] = p
    rows = []
    for b in t.ballot_paper_id:
        p = prevs.get(b)
        rows.append(tuple({LANE_KEY[x]: p[y][x] for x in LANES} for y in "sa") if p and p["anchored"] else None)
    t = m.near_rows(past, m.previous(t, rows), v.RUN_DATE)
    F = m.forecast(m.en.add_near(past), {"t": t}, v.RUN_DATE)["t"]
    return {meta[b][0]["id"]: dict(zip(LANES, map(float, F[i]))) for i, b in enumerate(t.ballot_paper_id)}


def main(folder, which):
    tmp = Path(folder).parent / "effect"
    tmp.mkdir(exist_ok=True)
    (tmp / "may-2026-corrected.json").write_bytes(m.corrected_results())
    v.MAY26_ACTUALS = t3.agg.MAY26_ACTUALS = tmp / "may-2026-corrected.json"
    v.HASHES.pop(v.BASE)
    v.BASE = m.DATA
    v.HASHES[m.DATA] = m.NEW_SHA[m.DATA.name]
    # trial 3's guard stops at a move of over 5 points: keep it for every ward but the 124 changed here on purpose
    changed = set(read_json(t3.LIBRARY)["wards"]) - set(read_json(REVIEWED)["wards"])
    before = read_json(REPO / "data/forecasts/research/wards-2027-trial-3-repaired.json")
    before["wards"] = [w for w in before["wards"] if w["id"] not in changed]
    t3.SECOND = tmp / "unchanged.json"
    t3.SECOND.write_text(json.dumps(before))
    rel, files = v.rel, (v.WARDS, v.COUNCILS)
    v.rel = lambda p: p.name if str(p).startswith((str(rr.STORE), str(tmp))) else rel(p)
    lib = read_json(t3.LIBRARY) if which == "same" else second_reading(folder, which.split(",") if which != "all" else None)
    out = fit(lib, tmp / (which if which in ("same", "all") else "some"))
    name = tmp / f"{which if which in ('same', 'all') else 'some'}.json"
    name.write_text(json.dumps(out))
    stored = {w["id"]: w for w in read_json(REPO / "data/forecasts/research/wards-2027-trial-4.json")["wards"] if w["forecast"]}
    mine = [i for i in lib["wards"] if i not in lib["scenarios"] and i not in read_json(REVIEWED)["wards"]]
    gap = {i: max(abs(out[i][p] - w["forecast"]["mixN"]["shares"][p]) for p in LANES) for i, w in stored.items()}
    top = lambda s: max(s, key=s.get)
    flips = [i for i, w in stored.items() if top(out[i]) != w["forecast"]["mixN"]["leader"]]
    print(which, "| largest move, inferred wards", round(max(gap[i] for i in mine), 4), "median", round(float(np.median([gap[i] for i in mine])), 4),
          "| largest move elsewhere", round(max(g for i, g in gap.items() if i not in mine), 4), "| first party changes", len(flips), "of which inferred", sum(i in mine for i in flips))
    base = tmp.parent / "effect/all.json"  # the second reading itself, when this folder holds another version of it
    if base.exists() and tmp != base.parent:
        ref = json.loads(base.read_text())
        for i in mine:
            g = max(abs(ref[i][p] - out[i][p]) for p in LANES)
            if g > .001:
                print("  against the second reading", i, round(g, 4), "first party", top(ref[i]), "->", top(out[i]))
    for i in sorted(set(flips) | set(sorted(mine, key=gap.get)[-12:]) | {'somerset/burnham-on-sea-north-berrow-and-brean'}):
        print(i, i in mine, round(gap[i], 4), {p: (round(stored[i]["forecast"]["mixN"]["shares"][p], 3), round(out[i][p], 3)) for p in LANES if out[i][p] > .05})


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "all")
