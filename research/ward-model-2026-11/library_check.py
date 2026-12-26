"""Build the trial's target rows from the archive, without fitting or predicting."""
from collections import Counter
import json
import sqlite3
from pathlib import Path
import sys

import pandas as pd

import v2027_rerun as run
from common import UNIVERSE, read_json, sha256
from v2027_rerun import v, t1


def check(folder):
    history = folder / "history.pkl"
    redrawn = folder / "redrawn.json"
    pins = {history: read_json(folder / "coverage.json")["history_sha256"],
            redrawn: read_json(folder / "redrawn-check.json")["sha256"],
            t1.POLLS: t1.POLLS_SHA, v.BASE: v.HASHES[v.BASE], UNIVERSE: v.HASHES[UNIVERSE]}
    for path, digest in pins.items():
        if sha256(path) != digest:
            raise ValueError(path)
    v.RUN_DATE = t1.RUN_DATE
    t1.HIST, t1.latest_results = history, run.latest_results
    run.redrawn = read_json(redrawn)["wards"]
    wards = [w for w in read_json(v.WARDS)["wards"] if w["block"] == "verified"]
    bridge = pd.read_pickle(run.WORK / "bridge.pkl")
    routes = run.routes(wards, set(pd.read_csv(UNIVERSE, usecols=["gss"]).gss), bridge)
    df, target, meta, prevs, facts = run.build(wards, routes, bridge, v.lf.load_polls(t1.POLLS), v.load_contests_at(t1.CONTESTS))
    ids = [meta[df.at[i, "ballot_paper_id"]][0]["id"] for i in target]
    covered = set(ids)
    blank = sorted(w["id"] for w in wards if w["id"] not in covered)
    if set(blank) != {w["id"] for w in wards if not w["gss_code"]} - set(run.redrawn) or len(set(ids)) != len(ids):
        raise ValueError("Unexpected coverage")
    if any(x[0] >= v.MAY26 for x in [*t1.filled_from.values(), *run.used.values()]):
        raise ValueError("A history fill reached the holdout")
    out = df.loc[target, list(dict.fromkeys(v.lf.FEATURES))].copy()
    out.insert(0, "ward", ids)
    out.to_csv(folder / "model_inputs.csv", index=False)
    inferred = read_json(redrawn)["inferred_pairs"]
    notes = []
    for idx in target:
        bid = df.at[idx, "ballot_paper_id"]
        w, info = meta[bid]
        i = w["id"]
        source = "direct" if i not in run.redrawn else "reviewed redraw"
        if i in inferred:
            source = "inferred single predecessor"
        elif i not in run.redrawn:
            source = info["route"]
        notes.append({"id": i, "route": source, "previous": (prevs.get(bid) or {}).get("date"),
                      "fill_source": (t1.filled_from.get(i) or run.used.get(i) or (None, None))[1]})
    audit = pd.DataFrame(notes + [{"id": i, "route": "unmapped"} for i in blank])
    audit.to_csv(folder / "ward_coverage.csv", index=False)
    with sqlite3.connect(folder / "elections.sqlite") as db:
        audit.to_sql("input_coverage", db, index=False, if_exists="replace")
        out.to_sql("model_inputs", db, index=False, if_exists="replace")
        db.execute("CREATE UNIQUE INDEX model_id ON model_inputs(ward)")
    rep = {"verified": len(wards), "ready": len(ids), "redrawn": len(run.redrawn), "unmapped": len(blank),
           "filled_from": dict(Counter(x[1] for x in t1.filled_from.values())),
           "without_previous": sorted(out.loc[out.has_prev != 1, "ward"].tolist())}
    rep["verified_seats"] = sum(w["seats_up"] for w in wards)
    rep["ready_seats"] = sum(w["seats_up"] for w in wards if w["id"] in covered)
    with sqlite3.connect(folder / "elections.sqlite") as db:
        if db.execute("PRAGMA integrity_check").fetchone() != ("ok",) or db.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError("Database check failed")
        for name in ("input_coverage", "model_inputs"):
            if db.execute(f"SELECT count(*) FROM {name}").fetchone()[0] != rep["verified" if name == "input_coverage" else "ready"]:
                raise ValueError(name)
        if db.execute("SELECT count(*) FROM redrawn_2027 r JOIN ward_list w USING(id) WHERE w.seats != json_extract(r.record, '$.seats_up')").fetchone()[0]:
            raise ValueError("Redrawn seat counts disagree")
    (folder / "input-check.json").write_text(json.dumps(rep, indent=2)+"\n")
    print(rep)


if __name__ == "__main__":
    check(Path(sys.argv[1]))
