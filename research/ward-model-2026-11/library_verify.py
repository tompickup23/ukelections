"""Independent checks for the December research release and its predecessor."""
from collections import Counter
import csv
import hashlib
import io
import json
from pathlib import Path
import sqlite3
import sys
from zipfile import ZipFile


def verify(folder):
    def rows(name):
        with archive.open(name+".csv") as raw:
            return list(csv.DictReader(io.TextIOWrapper(raw, encoding="utf8", newline="")))

    with ZipFile(folder / "UK-Elections-research.zip") as archive:
        assert archive.testzip() is None
        hashes = {n: s for s, n in (line.split("  ") for line in archive.read("SHA256SUMS").decode().splitlines())}
        assert set(hashes) == set(archive.namelist()) - {"SHA256SUMS", "README.md"}
        for name, digest in hashes.items():
            with archive.open(name) as raw, (folder / name).open("rb") as f:
                assert hashlib.file_digest(raw, "sha256").hexdigest() == digest
                assert hashlib.file_digest(f, "sha256").hexdigest() == digest
        assert archive.read("README.md") == Path(__file__).with_name("ELECTION_LIBRARY.md").read_bytes()
        wards = rows("ward_coverage")
        assert len(wards) == len(set(x["id"] for x in wards)) == 4405
        latest = {x["id"]: x for x in rows("latest_2027")}
        current = {x["ward"]: x for x in rows("model_inputs_current")}
        matched = {x["ward"]: x for x in rows("model_inputs_matched")}
        full = {x["ward"]: x for x in rows("model_inputs_sensitivity")}
        strict = {x["ward"]: x for x in rows("model_inputs_strict")}
        assert set(latest) == set(full) == {x["id"] for x in wards}
        assert len(strict) == 4273 and len(current) == 4397 and len(matched) == 4310
        assert strict.keys() < matched.keys() < current.keys() < full.keys()
        assert {i for i in full if full[i]["evidence_route"].startswith("inferred documented")} == current.keys() - matched.keys()
        assert sum(int(latest[i]["seats"]) for i in matched) == 6827
        assert sum(int(latest[i]["seats"]) for i in current) == 6986
        assert sum(int(x["seats"]) for x in latest.values()) == 6998
        gap = rows("ward_gap_review")
        assert len(gap) == len({x["id"] for x in gap}) == 103
        review = rows("boundary_review")
        assert len(review) == len({x["id"] for x in review}) == 51
        assert Counter(x["arm"] for x in review) == {"counts": 20, "origin": 6, "largest": 4, "equal": 4, "balance": 17}
        assert {x["id"] for x in review if x["arm"] in ("equal", "largest")} == full.keys() - current.keys()
        conditional = rows("conditional_wards")
        assert {x["id"] for x in conditional} == full.keys() - current.keys()
        assert len(conditional) == 8 and sum(int(x["seats"]) for x in conditional) == 12
        scores = rows("accuracy_2026")
        assert len(scores) == len({x["ballot"] for x in scores}) == 2160
        assert Counter(x["route"] for x in scores) == {"parts": 459, "filled": 134, "native": 1567}
        assert all(x["ballot"].endswith(".2026-05-07") and ".by." not in x["ballot"] for x in scores)
        for model, calls in (("c2", 1487), ("u1", 1253)):
            assert sum(x["actual"] == x[model] for x in scores) == calls
        for x in review:
            assert (x["inclusion"] == "current") == (x["id"] in current)
            assert x["finding"] and x["draft_paragraphs"] and x["final_paragraphs"]
            assert x["reference_units"] or x["new_to_old"]
            parts = json.loads(x["predecessors"])
            if x["id"] == "somerset/yeovil-central":
                assert {p["ward"] for p in parts.values()} == {"Yeovil Central", "Yeovil South"}
            if x["arm"] == "balance":
                count = json.loads(x["inferred_counts"])
                n = sum(count.values())
                assert min(count.values()) > 0 and .8 <= n/int(x["base_electorate"]) <= 1
                assert n + int(x["omitted_electors"] or 0) == int(x["base_electorate"])
                assert sorted(v/n for v in count.values()) == sorted(p["weight"] for p in parts.values())
                assert x["prior_arm"] in ("largest", "equal")
            elif x["arm"] == "counts":
                assert .8 <= float(x["input_ratio"]) <= 1
            elif x["arm"] == "equal":
                assert len(parts) > 1 and all(p["weight"] == 1/len(parts) for p in parts.values())
            else:
                assert len(parts) == 1
        assert {x["id"] for x in gap if x["inclusion"] == "sensitivity only"} == full.keys() - current.keys()
        assert len(rows("division_history")) == 7846 and len(rows("annual_contests")) == 61326
        assert len(rows("council_review")) == 9 and len(rows("candidate_changes")) == 6
        checked = rows("ordinary_checked")
        assert len(checked) == len({(x["gss"], x["date"]) for x in checked}) == 46279
        assert all(x["src"] != "history_disputed" for x in checked)
        reviews = rows("history_review")
        assert Counter(x["level"] for x in reviews) == {"council": 61, "secondary": 1}
        assert [x["ballot"] for x in reviews if x["level"] == "secondary"] == ["local.bexley.belvedere.2026-05-07"]
        assert {x["ballot"] for x in reviews if x["level"] != "disputed"} == {
            x["ballot"] for x in checked if x["src"].startswith("history_")}
        context = rows("unopposed_context")
        assert {x["id"] for x in context} == {i for i in latest if latest[i]["status"] == "no votes"}
        assert Counter(x["context"] for x in context) == {"none": 4, "notional": 3, "by-election": 1}
        for x in context:
            values = [x["context_"+k] for k in ("ref", "con", "lab", "ld", "grn", "oth")]
            if x["context"] == "none":
                assert not any(values)
            else:
                assert abs(sum(map(float, values)) - 1) < .000003 and x["source"]
        assert sum(x["status"] == "no votes" for x in latest.values()) == 8
        for i, x in latest.items():
            assert bool(x["ordinary_date"]) == bool(float(full[i]["has_prev"]))
            if x["status"] == "no votes":
                assert "unopposed" in x["note"] and not x["s_ref"]
            else:
                assert abs(sum(float(x["s_"+k]) for k in ("lab", "ld", "ref", "con", "grn", "oth")) - 1) < 1e-6
        for x in gap:
            parts = json.loads(x["predecessors"])
            assert abs(sum(p["weight"] for p in parts.values()) - 1) < 1e-8
            assert all(0 < p["weight"] <= 1 for p in parts.values())
            assert x["source"] and json.loads(x["result_sources"])
            assert x["ordinary_date"].startswith("2022" if x["council"] == "somerset" else "2023")
        print("Verified", len(hashes), "packaged files and all coverage tiers")

    with sqlite3.connect((folder / "elections.sqlite").as_uri() + "?mode=ro", uri=True) as db:
        assert db.execute("SELECT count(*) FROM history_edits").fetchone()[0] == 12
        birmingham = db.execute("""SELECT name,votes,reviewed_votes FROM reviewed_candidates
             WHERE ballot LIKE 'local.birmingham.%.2026-05-07' AND name IN
             ('Lu O''Shea','Sanjeev Mehta','Nowshed Abu','Karen Jayne Strangward','Sheila Ann Kelly-Trow')""")
        assert sorted(birmingham) == [
            ("Karen Jayne Strangward", 114, 114), ("Lu O'Shea", 567, 577), ("Nowshed Abu", 663, 643),
            ("Sanjeev Mehta", 907, 987), ("Sheila Ann Kelly-Trow", 269, 269)]
        # Reconstruct each reviewed share from the exported candidate overlay.
        reviewed = db.execute("""SELECT ballot,s_con,s_lab,s_grn,s_ld,s_ref,s_oth FROM ordinary_history
                                WHERE src IN ('stockton_council','council_review') OR src LIKE 'history_%'""")
        counts = 0
        for ballot, *shares in reviewed:
            by_lane = Counter()
            for party, votes in db.execute("SELECT reviewed_ec_id,reviewed_votes FROM reviewed_candidates WHERE ballot=?", (ballot,)):
                by_lane[{"PP52": "con", "PP53": "lab", "PP63": "grn", "PP90": "ld", "PP7931": "ref",
                         "joint-party:53-119": "lab"}.get(party, "oth")] += votes
            for k, v in zip(("con", "lab", "grn", "ld", "ref", "oth"), shares, strict=True):
                assert abs(by_lane[k] / sum(by_lane.values()) - v) < 1e-7, (ballot, k)
            counts += 1
        assert counts == 73
        print("Rebuilt", counts, "reviewed share vectors")

    prior = folder.parent / "r4"
    if (prior / "boundary_review.csv").exists():
        with (prior / "boundary_review.csv").open() as f:
            pending = {x["id"] for x in csv.DictReader(f) if x["inclusion"] == "sensitivity only"}
        assert pending == {x["id"] for x in review if x["arm"] in ("balance", "largest", "equal")}
        assert (prior / "ordinary_checked.csv").read_bytes() == (folder / "ordinary_checked.csv").read_bytes()
        print("Reconciled 25 sensitivity cases and verified unchanged history")
    baseline = folder.parent / "r3"
    if (baseline / "ward_gap_review.csv").exists():
        with (baseline / "ward_gap_review.csv").open() as f:
            pending = {x["id"] for x in csv.DictReader(f) if x["inclusion"] == "sensitivity only"}
        assert pending == {x["id"] for x in review}
        with (baseline / "ordinary_checked.csv").open() as f:
            before = {(x["gss"], x["date"]) for x in csv.DictReader(f)}
        assert before < {(x["gss"], x["date"]) for x in checked}
        assert {x["ballot"] for x in checked if (x["gss"], x["date"]) not in before} == {
            f"local.birmingham.{ward}.2026-05-07" for ward in
            ("acocks-green", "alum-rock", "bartley-green", "sparkbrook-balsall-heath-east")}
        print("Reconciled all 51 prior scenarios and four historical exclusions")
    # Compare with frozen r2 when available. Only contextual standing rates may move.
    previous = folder.parent / "r2"
    if (previous / "model_inputs_current.csv").exists():
        with (previous / "model_inputs_current.csv").open() as f:
            old = {x["ward"]: x for x in csv.DictReader(f)}
        assert len(old) == 4302 and old.keys() < current.keys()
        assert {x["id"] for x in gap} == full.keys() - old.keys()
        with (previous / "exceptions.csv").open() as f:
            assert {x["ballot"] for x in csv.DictReader(f) if x["retained"] != "council_correction"} == {
                x["ballot"] for x in reviews}
        changes = Counter(k for i in old for k in old[i] if old[i][k] != current[i][k])
        assert set(changes) <= {"nat_stand_oth", "cou_stand_oth"}, changes
        print("All original wards and exceptions accounted for. Changed fields", changes)


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Verification needs assertions enabled")
    verify(Path(sys.argv[1]).resolve())
