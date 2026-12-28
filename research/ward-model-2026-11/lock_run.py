"""The run that makes the May 2027 forecast to be locked (docs/preregistration-2027.md, addendum). RESEARCH.

    uv run python lock_run.py prove                                       # old polls, new script: must equal the tested run
    uv run python lock_run.py practice --date 2026-12-28 --polls FILE     # a full rehearsal; writes only to the private folder
    uv run python lock_run.py lock --date 2027-01-31 --polls FILE         # the real one; refuses to write twice

FILE is the live polling series. The copy in git is weeks old: take data/polling/timeseries.json from the checkout that the
nightly publisher uses. By-elections are read from the commit checked out here. Everything else must be in results/lock_files.json.

mixN and C2 go to separate files, because C2 is sealed. No win chances, seat totals or council control are worked out.
"""
import argparse
import contextlib
import io
import json
import shutil
import subprocess
from datetime import date, datetime, timedelta, timezone

import lock_files as lk

LOCK = lk.STORE / "lock-2027"
WARDS, COUNCILS = (lk.REPO / f"data/identity/{n}-2027.json" for n in ("wards", "councils"))
ALLOWED, READ = set(), {}  # chosen for this run, not in the record of fixed files


def stop(why):
    raise SystemExit(f"STOP: {why}")


def guard(n, path):
    h = lk.sha(path)
    files = json.loads(lk.RECORD.read_text())["files"]
    if n not in ALLOWED and (n not in files or files[n]["sha256"] != h):
        stop(f"{n} is {'changed' if n in files else 'not in the record'}")
    READ[n] = h


def check_polls(path, day):
    """The series must be the site's Great Britain series, and reach the last week before the run."""
    doc = json.loads(path.read_text())
    if "left_out_record" not in doc:
        stop("these polls are an old copy, from before United Kingdom samples were taken out")
    last = max(p["date"] for p in doc["polls"] if p["date"] <= day)
    if last < (date.fromisoformat(day) - timedelta(days=7)).isoformat() or doc["generated_at"][:10] < (date.fromisoformat(day) - timedelta(days=2)).isoformat():
        stop(f"these polls are stale: last poll {last}, file made {doc['generated_at'][:10]}, run {day}")
    return last


def check_contests(contests, day, may26):
    """Every English by-election since May 2026 and before the run must have its result."""
    late = [d["contest"]["ballot_paper_id"] for d in contests if (d.get("contest") or {}).get("territory") == "ENG" and may26 < (d["contest"].get("polling_day") or "") < day
            and not (d.get("status") == "concluded" and (d.get("result") or {}).get("shares"))]
    if late:
        stop(f"{len(late)} by-elections before the run have no result: {late[:5]}")


def forecast(day, polls, commit, tmp):
    """({ward id: record}, {ward id: mixN shares}, facts). The fixed files, and the models, are those of LOCK_INPUTS.md."""
    import numpy as np
    import pandas as pd

    import v2027_mixn as m
    from common import LANE_KEY, LANES, MAY26, read_json
    rr, v, t1 = m.rr, m.v, m.t3.t1

    base, lib = LOCK / "bridge_level_dataset.pkl", read_json(LOCK / "redrawn.json")
    v.RUN_DATE, v.CONTEST_COMMIT, v.BRIDGE, v.POLLS_TS, v.WARDS, v.COUNCILS = day, commit, rr.WORK / "bridge.pkl", polls, WARDS, COUNCILS
    v.BASE, v.COVERAGE, v.OUTFILE = base, tmp / "coverage.json", tmp / "engine.json"
    v.HASHES = {p: lk.sha(p) for p in (base, v.FIT_META, polls, m.prepare.POLLS_2025, v.UNIVERSE, WARDS, COUNCILS)}  # the guard has checked them
    reviewed = {i: r["parts"] for i, r in rr.redrawn.items()}
    rr.redrawn = {i: r for i, r in lib["wards"].items() if i not in lib["scenarios"]}
    inferred = {i for i, r in rr.redrawn.items() if r["parts"] != reviewed.get(i)}
    bad, h = rr.county_mixups(), pd.read_pickle(t1.HIST)  # this folder's own cache, hash checked
    t1.HIST = tmp / "history.pkl"
    h[[(g, d) not in bad for g, d in zip(h.gss, h.date)]].to_pickle(t1.HIST)
    t1.latest_results, v.routes, got = rr.latest_results, rr.routes, {}
    contests, load = v.load_contests_at(commit), v.load_contests_at
    check_contests(contests, day, MAY26)
    v.load_contests_at = lambda c: contests

    def keep(*a):
        got["out"] = rr.build(*a)
        return got["out"]
    v.build, rel = keep, v.rel
    v.rel = lambda p: p.name if str(p).startswith(str(lk.STORE)) else rel(p)
    with contextlib.redirect_stdout(io.StringIO()):
        v.main([])
    v.load_contests_at = load
    doc = read_json(v.OUTFILE)

    df, tgt, meta, prevs, facts = got["out"]
    df = df.reset_index(drop=True)
    mask = np.zeros(len(df), bool)
    mask[tgt] = True
    past, t = df[~mask].reset_index(drop=True), df[mask].copy()
    if past.date.max() >= day or any(p["date"] >= day for p in prevs.values()):
        stop("a past result is dated on or after the run")
    for i, r in rr.redrawn.items():
        p = m.midpoint({c: x["weight"] for c, x in r["parts"].items()})
        if p:
            m.WARD[rr.code(i)] = p
    rows = []
    for b in t.ballot_paper_id:
        p = prevs.get(b)
        rows.append(tuple({LANE_KEY[x]: p[y][x] for x in LANES} for y in "sa") if p and p["anchored"] else None)
    F = m.forecast(m.en.add_near(past), {"t": m.near_rows(past, m.previous(t, rows), day)}, day)["t"]
    mix = {meta[b][0]["id"]: dict(zip(LANES, map(float, F[i]))) for i, b in enumerate(t.ballot_paper_id)}

    recs = {}
    for w in doc["wards"]:
        if w["block"] != "verified":
            continue
        w.pop("m50_benchmark", None)
        f = w.pop("forecast")
        w["c2"] = f and f["c2"]["shares"]
        if w["id"] in rr.redrawn:
            w["route"], w["redrawn_from"] = "redrawn", "inferred from documents" if w["id"] in inferred else "reviewed"
        recs[w["id"]] = w
    blank = {i for i, w in recs.items() if not w["c2"]}
    if blank != set(lib["scenarios"]) or set(mix) != set(recs) - blank:
        stop(f"{len(blank)} wards have no forecast; expected the {len(lib['scenarios'])} whose make-up would have to be assumed")
    if any(abs(sum(s.values()) - 1) > 1e-3 for s in [*mix.values(), *(w["c2"] for w in recs.values() if w["c2"])]):
        stop("a ward's shares do not sum to one")
    facts = {"anchor": doc["anchor"], "by_elections_added": doc["rebuilt_byelections_in_training"], "standing_rule": doc["standing_rule"], "code_commit": doc["inputs"]["code_commit"],
             "code_dirty": doc["inputs"]["code_dirty"], "training_contests": len(past), "last_past_result": past.date.max(), "inferred": len(inferred)}
    return recs, mix, facts


def documents(day, polls, commit, last, recs, mix, facts, practice):
    """One document for each model. Neither says anything about the other's figures."""
    inputs = {"code_commit": facts["code_commit"], "code_dirty": facts["code_dirty"], "by_elections_at_commit": commit,
              "polls": {"sha256": lk.sha(polls), "last_poll": last, "generated_at": json.loads(polls.read_text())["generated_at"]},
              "ward_list_sha256": lk.sha(WARDS), "council_list_sha256": lk.sha(COUNCILS), "fixed_files_record_sha256": lk.sha(lk.RECORD)}
    out = {}
    for name in ("mixN", "C2"):
        wards = []
        for i, w in recs.items():
            s = mix.get(i) if name == "mixN" else w["c2"]
            wards.append({**{k: x for k, x in w.items() if k != "c2"}, "forecast": s and {"shares": {p: round(x, 4) for p, x in s.items()}, "leader": max(s, key=s.get)}})
        out[name] = {"status": "REHEARSAL, NOT A FORECAST" if practice else "LOCKED FORECAST", "model": name, "model_version": f"ward-model-2026-11/{name}", "run_date": day,
                     "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "polling_day": "2027-05-06", "protocol": "docs/preregistration-2027.md",
                     "about": "Vote shares by ward. No win chance or seat total is given, because none passed its test. Shares are uncertain: see the known weaknesses in the protocol.",
                     "standing_rule": facts["standing_rule"], "anchor": facts["anchor"], "inputs": inputs, "wards": wards}
    return out


def run(day, polls, practice):
    lk.check()
    last = check_polls(polls, day)
    commit = subprocess.run(["git", "rev-parse", "HEAD"], cwd=lk.REPO, capture_output=True, text=True, check=True).stdout.strip()
    tmp = LOCK / f"{'practice' if practice else 'lock'}-{day}"
    public = lk.REPO / f"data/forecasts/may-2027/wards-{day}-mixn.json"
    if not practice:
        if day != date.today().isoformat():
            stop("the lock is run on its own date")
        if (tmp / "report.json").exists() or public.exists():  # a run that failed part way may be repeated
            stop("this lock has already been run")
        if subprocess.run(["git", "status", "--porcelain"], cwd=lk.REPO, capture_output=True, text=True, check=True).stdout.strip():
            stop("the checkout has changes that are not committed")
    tmp.mkdir(exist_ok=True)
    copy = tmp / "polls.json"
    shutil.copyfile(polls, copy)
    ALLOWED.update(map(lk.name, (copy, WARDS, COUNCILS, lk.RECORD)))
    lk.watch(guard)
    recs, mix, facts = forecast(day, copy, commit, tmp)
    docs = documents(day, copy, commit, last, recs, mix, facts, practice)
    out = {"mixN": tmp / "mixn.json" if practice else public, "C2": tmp / "c2-sealed.json"}
    for name, d in docs.items():
        text = json.dumps(d, indent=1, ensure_ascii=False) + "\n"
        if "/Users/" in text or lk.STORE.name in text:
            stop("a private path would be written")
        out[name].parent.mkdir(parents=True, exist_ok=True)
        out[name].write_text(text, encoding="utf-8")
    report = {"run_date": day, "last_poll": last, "polls_sha256": lk.sha(copy), "by_elections_at_commit": commit, "wards": len(recs), "forecast": len(mix), "councils": len({w["council_slug"] for w in recs.values()}),
              "seats_up": sum(w["seats_up"] for w in recs.values()), "blank": sorted(set(recs) - set(mix)), **{k: x for k, x in facts.items() if k != "standing_rule"},
              "files_read": len(READ), "sha256": {n: lk.sha(p) for n, p in out.items()}}
    (tmp / "report.json").write_text(json.dumps(report, indent=1) + "\n")
    print(json.dumps(report, indent=1))
    if not practice:
        print(f"Next, on the owner's yes: node scripts/preregister-sealed.mjs --vintage=2027-v1 --published={out['mixN'].relative_to(lk.REPO)} --sealed=C2={out['C2']} "
              f"--inputs={lk.RECORD.relative_to(lk.REPO)},{WARDS.relative_to(lk.REPO)},{COUNCILS.relative_to(lk.REPO)}")


def prove():
    """The tested refit's polls, date and by-elections, through this script and today's ward list: every share must be the same."""
    lk.check()
    want = {n: json.loads((LOCK / f"refit-all/{n.lower()}.json").read_text()) for n in ("mixN", "C2")}
    tmp = LOCK / "prove"
    tmp.mkdir(exist_ok=True)
    ALLOWED.update(map(lk.name, (WARDS, COUNCILS)))
    lk.watch(guard)
    recs, mix, _ = forecast("2026-12-26", lk.HERE / "live/inputs/timeseries-cff7a2f76fa7.json", "ac28f8d0d84b10d66cd7342c2dda18e49f3250ca", tmp)
    for n, got in (("mixN", mix), ("C2", {i: w["c2"] for i, w in recs.items() if w["c2"]})):
        if set(got) != set(want[n]):
            stop(f"{n}: not the same wards")
        gap = max(abs(got[i][p] - s) for i, x in want[n].items() for p, s in x.items())
        print(n, len(got), "wards, largest difference", gap)
        if gap > 1e-9:
            stop("the script does not give the tested run back")
    print("seats up", sum(w["seats_up"] for w in recs.values()))


if __name__ == "__main__":
    from pathlib import Path
    ap = argparse.ArgumentParser()
    ap.add_argument("job", choices=("prove", "practice", "lock"))
    ap.add_argument("--date")
    ap.add_argument("--polls", type=Path)
    a = ap.parse_args()
    if a.job != "prove" and not (a.date and a.polls):
        ap.error("--date and --polls are needed")
    prove() if a.job == "prove" else run(a.date, a.polls.resolve(), a.job == "practice")
