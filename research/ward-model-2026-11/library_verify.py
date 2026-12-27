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
        assert len(strict) == 4273 and len(current) == 4354 and len(matched) == 4310
        assert strict.keys() < matched.keys() < current.keys() < full.keys()
        assert {i for i in full if full[i]["evidence_route"].startswith("inferred documented")} == current.keys() - matched.keys()
        assert sum(int(latest[i]["seats"]) for i in matched) == 6827
        assert sum(int(latest[i]["seats"]) for i in current) == 6904
        assert sum(int(x["seats"]) for x in latest.values()) == 6998
        gap = rows("ward_gap_review")
        assert len(gap) == 103
        assert {x["id"] for x in gap if x["inclusion"] == "sensitivity only"} == full.keys() - current.keys()
        assert len(rows("division_history")) == 7846 and len(rows("annual_contests")) == 61326
        assert len(rows("council_review")) == 9 and len(rows("candidate_changes")) == 6
        checked = rows("ordinary_checked")
        assert len(checked) == len({(x["gss"], x["date"]) for x in checked}) == 46275
        assert all(x["src"] != "history_disputed" for x in checked)
        reviews = rows("history_review")
        assert Counter(x["level"] for x in reviews) == {"council": 50, "secondary": 8, "disputed": 4}
        assert {x["ballot"] for x in reviews if x["level"] != "disputed"} == {
            x["ballot"] for x in checked if x["src"].startswith("history_")}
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
        assert counts >= 71
        print("Rebuilt", counts, "reviewed share vectors")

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
