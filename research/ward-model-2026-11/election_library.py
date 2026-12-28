"""Build a local, versioned SQLite research library. See ELECTION_LIBRARY.md."""
import argparse
import csv
import json
import re
import sqlite3
from collections import Counter, defaultdict
from pathlib import Path

import pandas as pd

from common import CACHE, MATRIX, REPO, UNIVERSE, sha256
from filled_history_build import KEYS
from library_series import annual_panel, counties
from library_reconcile import COUNTS, DECISIONS, DECISION_FILE, MAY_REVIEW, decision, declaration, division_links, reviewed, trim

HOME = Path.home() / "ukelections-research-cache"
DATA = REPO / "data"
ARCHIVE = REPO / ".cache/dc-archive.json"
INDEX = DATA / "history/dc-historic-results-2027.json"
BASE = DATA / "identity/wards-2027-baselines.json"
CORRECTIONS = DATA / "identity/wards-2027-corrections.json"
TALLY = [DATA / f"tally/council-byelections{x}.json" for x in ("-2016-2024", "")]
POLLS = Path(__file__).parent / "live/inputs/timeseries-cff7a2f76fa7.json"
DRIVE = {
    "commons_1918_2019": "ge_results_1918-2019_HoC",
    "commons_2024": "ge2024_results_by_constituency_HoC",
    "commons_2024_candidates": "ge2024_results_by_candidate_HoC",
    "notional_2019": "ge2019_notionals_2024_boundaries",
    "referendum_2016": "eu_referendum_2016_results_by_counting_area",
    "nominations_2026": "may2026_candidate_roster",
    "may_2026": "may2026_results_candidates",
    "drive_dc": "ward_results_2016-2026_candidates",
    "leap": "leap_ward_history_2009-2026_candidates",
}
LANE = {"PP52": "con", "PP53": "lab", "joint-party:53-119": "lab",
        "PP90": "ld", "PP63": "grn", "PP7931": "ref"}
LABEL = {"Conservative": "con", "Labour": "lab", "Liberal Democrats": "ld",
         "Green Party": "grn", "Reform UK": "ref", "Others": "oth"}


def read(p):
    return json.loads(p.read_text())


def slate(r):
    c = r["candidates"]
    if len(c) < 2 or any(type(x["votes"]) is not int or x["votes"] < 0 or not x["party_name"] for x in c):
        return None
    total = sum(x["votes"] for x in c)
    if not total or not any(x["elected"] for x in c):
        return None
    votes = Counter()
    for x in c:
        k = LANE.get(x["party_ec_id"], LABEL.get(x["party_name"], "oth"))
        votes[k] += x["votes"]
    return {k: votes[k] / total for k in KEYS}, {k: k in votes for k in KEYS}


DAYS = dict(zip([*range(2006, 2020), 2021, 2022], """
2006-05-04 2007-05-03 2008-05-01 2009-06-04 2010-05-06 2011-05-05
2012-05-03 2013-05-02 2014-05-22 2015-05-07 2016-05-05 2017-05-04
2018-05-03 2019-05-02 2021-05-06 2022-05-05""".split(), strict=True))


def annual_files(folder):
    return {**{y: folder / "annual" / f"{y}.csv" for y in DAYS},
            2019: HOME / "ward-history-2026-12b/leap2019/leap-2019-05-02.csv",
            2022: folder / "leap-2022-05-05.csv"}


def annual_rows(folder):
    for year, file in annual_files(folder).items():
        with file.open(encoding="utf-8-sig", newline="") as f:
            for row in csv.reader(f):
                if row[0] != "council_name":
                    yield (DAYS[year], *(None if x in ("", "NULL") else x for x in row))


def link_archive(dc, folder):
    # No name-only ward joins. Require an identical candidate vote and
    # election-status multiset that occurs exactly once on each side that day.
    def council(s):
        key = re.sub("[^a-z0-9]", "", s.lower().replace("&", "and"))
        return {"durham": "countydurham", "lincoln": "cityoflincoln", "eastriding": "eastridingofyorkshire",
                "folkestonehythe": "folkestoneandhythe"}.get(key, key)
    groups = defaultdict(list)
    for day, lad, lad_code, ward, code, name, party, votes, elected in annual_rows(folder):
        if code and re.fullmatch(r"E(?:05|58)\d{6}", code) and day >= "2016":
            groups[day, lad, code].append((votes, elected))
    lookup = defaultdict(list)
    for (day, lad, code), slate_rows in groups.items():
        if not all(v and v.isdigit() and e in ("0", "1") for v,e in slate_rows):
            continue
        signature = tuple(sorted((int(v), int(e)) for v,e in slate_rows))
        lookup[day, signature].append((council(lad), code))
    targets = defaultdict(list)
    for r in dc:
        if r["tier"] != "local" or r["election_date"] not in DAYS.values() or not slate(r):
            continue
        if all(type(x["elected"]) is bool for x in r["candidates"]):
            sig = tuple(sorted((x["votes"], int(x["elected"])) for x in r["candidates"]))
            targets[r["election_date"], sig].append(r)
    links = {}
    for key, rows in targets.items():
        if len(rows) != 1 or len(lookup[key]) != 1:
            continue
        lad, code = lookup[key][0]
        r = rows[0]
        if not r["gss"] and lad == council(r["council_slug"]):
            links[r["ballot_paper_id"]] = code
    return links


def history(dc, bundle, folder):
    """Keep code/date records distinct, never backfill an unopposed poll with zero votes."""
    old = pd.read_pickle(CACHE / "filled/history.pkl")
    # These rows were independently identified as county divisions in the second trial.
    clean = pd.read_pickle(HOME / "rerun-2027-2026-12-26/history.pkl")
    if len(old) - len(clean) != 66:
        raise ValueError("Unexpected change in the trial's county exclusions")
    rows = {(r["gss"], r["date"]): r for r in clean.to_dict("records")}
    removed = trim(rows, dc, KEYS)
    current = {r["ballot_paper_id"]: reviewed(r) for r in dc}
    annual = defaultdict(list)
    labels = {"C": "con", "LD": "ld", "Lab": "lab", "Grn": "grn", "RUK": "ref"}
    for d, _, _, _, code, _, party, votes, elected in annual_rows(folder):
        if code and d >= "2016" and votes and votes.isdigit() and elected in ("0", "1"):
            annual[code, d].append((labels.get(party, "oth"), int(votes), int(elected)))
    may = {r["ballot_paper_id"]: r for r in read(DATA / "results/may-2026/local-and-mayor.merged.json")["results"]}
    conflicts = []
    repaired = 0
    by_key = defaultdict(list)
    for r in current.values():
        if r["tier"] == "local" and r["gss"] and r["gss"].startswith("E05") and not r["is_by_election"]:
            by_key[r["gss"], r["election_date"]].append(r)

    def put(g, date, s, stood, src, ballot):
        rows[g, date] = dict(gss=g, date=date, src=src, ballot=ballot,
                             **{f"s_{k}": s[k] for k in KEYS}, **{f"stood_{k}": stood[k] for k in KEYS})

    bases = {x["id"]: x for x in read(BASE)["wards"]}
    reviewed_codes = {x["baseline"]["ballot_paper_id"]: x["gss_code"] for x in bases.values()
                      if x.get("baseline") and x["baseline"].get("ballot_paper_id") in MAY_REVIEW}
    for (g, day), matches in by_key.items():
        r = matches[0]
        bid = r["ballot_paper_id"]
        # A declaration can settle counts only when the ballot and ward agree.
        if bid in MAY_REVIEW and reviewed_codes.get(bid) != g:
            raise ValueError("Recheck the ward code " + bid)
        if bid in DECISIONS:
            r = decision(r, g)
            if len(matches) != 1 or not slate(r):
                raise ValueError("Incomplete or duplicate reviewed slate " + bid)
            level = DECISIONS[bid]["level"]
            if level == "disputed":
                conflicts.append((g, day, bid, DECISIONS[bid]["note"]))
            put(g, day, *slate(r), "history_" + level, bid)
            continue
        if len(matches) != 1 or (bid in bundle["held"] and bid not in MAY_REVIEW) or not slate(r):
            conflicts.append((g, day, bid, "ambiguous, disputed or incomplete"))
            continue
        s, stood = slate(r)
        existing = rows.get((g, day))
        if bid in MAY_REVIEW:
            put(g, day, s, stood, "council_review", bid)
            continue
        if existing and max(abs(s[k] - existing[f"s_{k}"]) for k in KEYS) > 1e-6:
            # The original join silently lost candidates or put full party
            # names into Others. Repair only where both underlying slates
            # agree candidate-for-candidate on lane and votes.
            merged = may.get(bid, {})
            check = sorted((LABEL.get(x["party_canonical"], "oth"), x["votes"]) for x in merged.get("candidates", []))
            actual = sorted((LANE.get(x["party_ec_id"], LABEL.get(x["party_name"], "oth")), x["votes"]) for x in r["candidates"])
            from_annual = sorted(annual[g, day])
            signature = sorted((LANE.get(x["party_ec_id"], LABEL.get(x["party_name"], "oth")), x["votes"],
                                x["elected"]) for x in r["candidates"])
            if check != actual and from_annual != signature and bid not in COUNTS:
                conflicts.append((g, day, bid, "existing full-slate shares differ"))
                continue
            repaired += 1
        put(g, day, s, stood, "stockton_council" if bid in COUNTS else "dc_archive", bid)
    for fix in read(CORRECTIONS)["baselines"]:
        b = bases[fix["id"]]
        votes = Counter()
        for label, values in fix["votes"].items():
            votes[LABEL.get(label, "oth")] += sum(values)
        if sum(votes.values()) != fix["total_votes"] or not b["gss_code"] or b["baseline"]["date"] != fix["date"]:
            raise ValueError(fix["id"])
        s = {k: votes[k] / fix["total_votes"] for k in KEYS}
        put(b["gss_code"], fix["date"], s, {k: k in votes for k in KEYS}, "council_correction", b["baseline"]["ballot_paper_id"])
    h = pd.DataFrame(rows.values()).sort_values(["gss", "date"]).reset_index(drop=True)
    if h.duplicated(["gss", "date"]).any() or (h[[f"s_{k}" for k in KEYS]].sum(axis=1) - 1).abs().max() > 1e-6:
        raise ValueError("Invalid shares or duplicate code/date")
    h.drop(columns="ballot").to_pickle(folder / "history.pkl")
    return h, conflicts, clean, repaired, removed


def csv_table(db, table, file, names=None):
    # Import as published, including leading zeroes, mixed election labels and missing values.
    with file.open(encoding="cp1252" if table == "commons_1918_2019" else "utf-8-sig", newline="") as f:
        it = csv.reader(f)
        keys = names or next(it)
        keys = [re.sub("[^a-z0-9]+", "_", name.strip().lower()).strip("_") or "extra" for name in keys]
        db.execute(f'CREATE TABLE {table} (' + ','.join(f'"{x}" TEXT' for x in keys) + ')')
        db.executemany(f'INSERT INTO {table} VALUES (' + ','.join('?' for x in keys) + ')',
                       ([None if x in ("", "NULL") else x for x in row] for row in it if row))


def build(folder, drive, previous):
    folder.mkdir(exist_ok=True, parents=True)
    path = folder / "elections.sqlite.tmp"
    if path.exists():
        raise FileExistsError(path)
    dc, bundle = read(ARCHIVE), read(INDEX)
    ids = {r["ballot_paper_id"] for r in dc}
    if len(ids) != len(dc) or len(dc) != bundle["raw_results_fetched"]:
        raise ValueError("DC snapshot count mismatch")
    links = link_archive(dc, folder)
    editions = {2025: HOME / "research/ward-model-2026-11/cache/drive03/ward25_to_ced25_lookup.csv",
                2026: DATA / "geography/ced26-bgc.geojson"}
    divisions = division_links(dc, editions)
    if links.keys() & divisions.keys():
        raise ValueError("Overlapping code sources")
    links.update(divisions)
    coded = [dict(r, gss=links[r["ballot_paper_id"]]) if r["ballot_paper_id"] in links else r for r in dc]
    h, conflicts, before, repaired, removed = history(coded, bundle, folder)
    sources = {name: drive / (f + ".csv") for name, f in DRIVE.items()}
    sources.update({f"ced{y}": path for y, path in editions.items()})
    sources.update(features=UNIVERSE, matrix=MATRIX, centroids=folder / "geo/lsoa21_population_weighted_centroids.csv")
    for year in (23, 24, 25):
        sources[f"lsoa_wd{year}"] = folder / "geo" / f"lsoa21_to_ward_wd{year}.csv"
    db = sqlite3.connect(path)
    db.executescript("""
        CREATE TABLE ballots (id TEXT PRIMARY KEY, date TEXT, tier TEXT, council TEXT, ward TEXT,
          gss TEXT, by_election INT, turnout_votes INT, turnout_pct REAL, spoilt INT, electorate INT,
          source TEXT, candidate_count INT, complete_counts INT);
        CREATE TABLE candidates (ballot TEXT REFERENCES ballots, ordinal INT, person_id INT, name TEXT,
          party TEXT, ec_id TEXT, votes INT, elected INT, PRIMARY KEY(ballot,ordinal));
        CREATE TABLE leap_annual (date TEXT, council TEXT, council_code TEXT, ward TEXT, ward_code TEXT,
          name TEXT, party TEXT, votes INT, elected INT);
        CREATE TABLE archive_links (ballot TEXT PRIMARY KEY REFERENCES ballots, gss TEXT, method TEXT);
        CREATE TABLE exclusions (gss TEXT, date TEXT, reason TEXT, ballot TEXT, old_row TEXT);
        CREATE TABLE council_review (ballot TEXT PRIMARY KEY REFERENCES ballots, finding TEXT, source TEXT);
        CREATE TABLE candidate_changes (ballot TEXT REFERENCES ballots, name TEXT, original INT, corrected INT,
          source TEXT, PRIMARY KEY(ballot,name));
        CREATE TABLE history_review (ballot TEXT PRIMARY KEY REFERENCES ballots, gss TEXT, level TEXT,
          source TEXT, note TEXT, changes TEXT);
        CREATE TABLE history_edits (ballot TEXT REFERENCES ballots, name TEXT, field TEXT,
          previous, replacement, source TEXT, PRIMARY KEY(ballot,name,field));
        CREATE VIEW reviewed_candidates AS SELECT c.*, coalesce(x.corrected,v.replacement,c.votes) AS reviewed_votes,
          coalesce(p.replacement,c.party) AS reviewed_party, coalesce(i.replacement,c.ec_id) AS reviewed_ec_id,
          coalesce(e.replacement,c.elected) AS reviewed_elected, coalesce(x.source,v.source,p.source,e.source) AS correction_source
          FROM candidates c LEFT JOIN candidate_changes x USING(ballot,name)
          LEFT JOIN history_edits v ON v.ballot=c.ballot AND v.name=c.name AND v.field='votes'
          LEFT JOIN history_edits p ON p.ballot=c.ballot AND p.name=c.name AND p.field='party_name'
          LEFT JOIN history_edits i ON i.ballot=c.ballot AND i.name=c.name AND i.field='party_ec_id'
          LEFT JOIN history_edits e ON e.ballot=c.ballot AND e.name=c.name AND e.field='elected';
        CREATE TABLE exceptions (gss TEXT, date TEXT, ballot TEXT, reason TEXT);
        CREATE TABLE source_files (source TEXT PRIMARY KEY, file TEXT, sha256 TEXT);
        CREATE TABLE snapshot_changes (ballot TEXT PRIMARY KEY, change TEXT, previous_record TEXT);
        CREATE TABLE by_elections (ballot TEXT PRIMARY KEY, date TEXT, nation TEXT, system TEXT, seats INT,
          winners TEXT, votes INT, source TEXT, record TEXT);
        CREATE TABLE polls (date TEXT, pollster TEXT, shares TEXT);
        CREATE TABLE wards_2027 (id TEXT PRIMARY KEY, gss TEXT, block TEXT, method TEXT, baseline TEXT);
        CREATE TABLE reviewed (id TEXT PRIMARY KEY, record TEXT);
    """)
    db.executemany("INSERT INTO ballots VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)", (
        (r["ballot_paper_id"], r["election_date"], r["tier"], r["council_slug"], r["ward_slug"], r["gss"],
         r["is_by_election"], r["turnout_votes"], r["turnout_pct"], r["spoilt_ballots"], r["electorate"],
         r["source"], len(r["candidates"]), int(slate(r) is not None)) for r in dc))
    db.executemany("INSERT INTO candidates VALUES (?,?,?,?,?,?,?,?)", (
        (r["ballot_paper_id"], i, c["person_id"], c["name"], c["party_name"], c["party_ec_id"], c["votes"], c["elected"])
        for r in dc for i, c in enumerate(r["candidates"], 1)))
    db.executemany("INSERT INTO leap_annual VALUES (?,?,?,?,?,?,?,?,?)", annual_rows(folder))
    db.executemany("INSERT INTO archive_links VALUES (?,?,?)",
                   ((k, g, "ONS division" if k in divisions else "annual votes") for k, g in links.items()))
    db.executemany("INSERT INTO exclusions VALUES (?,?,?,?,?)", removed)
    sources_by_id = {r["ballot_paper_id"]: declaration(r) for r in dc}
    db.executemany("INSERT INTO council_review VALUES (?,?,?)",
                   ((bid, finding, sources_by_id[bid]) for bid, (_, finding) in MAY_REVIEW.items()))
    db.executemany("INSERT INTO candidate_changes VALUES (?,?,?,?,?)",
                   ((bid, n, a, b, sources_by_id[bid]) for bid, changes in COUNTS.items() for n, (a, b) in changes.items()))
    sources["history_decisions"] = DECISION_FILE
    db.executemany("INSERT INTO history_review VALUES (?,?,?,?,?,?)", (
        (bid, d["gss"], d["level"], d["source"], d["note"], json.dumps(d["changes"])) for bid,d in DECISIONS.items()))
    db.executemany("INSERT INTO history_edits VALUES (?,?,?,?,?,?)", (
        (bid, *edit, d["source"]) for bid,d in DECISIONS.items() for edit in d["changes"]))
    db.executemany("INSERT INTO exceptions VALUES (?,?,?,?)", conflicts)
    h.to_sql("ordinary_history", db, index=False)
    for name, file in sources.items():
        if file.suffix == ".csv":
            csv_table(db, name, file)
    for file in (folder / "evidence").glob("*.xlsx"):
        sources["electorate_"+file.stem] = file
    for file in (folder / "review").glob("*.pdf"):
        sources["review_"+file.stem] = file
    sources.update({f"annual_{y}": f for y, f in annual_files(folder).items()})
    for file in TALLY:
        db.executemany("INSERT INTO by_elections VALUES (?,?,?,?,?,?,?,?,?)", (
            (r["ballot_paper_id"], r["date"], r["nation"], r["voting_system"], r["seats"], json.dumps(r["winners"]),
             r["votes"], r["source"], json.dumps(r)) for r in read(file)["contests"]))
    db.executemany("INSERT INTO polls VALUES (?,?,?)", ((r["date"], r["pollster"], json.dumps(r["shares"])) for r in read(POLLS)["polls"]))
    db.executemany("INSERT INTO wards_2027 VALUES (?,?,?,?,?)", (
        (r["id"], r["gss_code"], r["block"], r["method"], json.dumps(r)) for r in read(BASE)["wards"]))
    db.executemany("INSERT INTO reviewed VALUES (?,?)", ((r["id"], json.dumps(r)) for r in read(CORRECTIONS)["baselines"]))
    # Store earlier versions only where the source differs.
    prev = {r["ballot_paper_id"]: r for r in read(previous)}
    for r in dc:
        bid = r["ballot_paper_id"]
        prior = prev.pop(bid, None)
        if prior != r:
            db.execute("INSERT INTO snapshot_changes VALUES (?,?,?)", (bid, "changed" if prior else "added", json.dumps(prior) if prior else None))
    db.executemany("INSERT INTO snapshot_changes VALUES (?,?,?)", ((k, "removed", json.dumps(v)) for k, v in prev.items()))
    ward_list = DATA / "identity/wards-2027.json"
    db.execute("CREATE TABLE ward_list (id TEXT PRIMARY KEY, council TEXT, name TEXT, seats INT, boundaries TEXT, record TEXT)")
    db.executemany("INSERT INTO ward_list VALUES (?,?,?,?,?,?)", (
        (w["id"], w["council_slug"], w["ward_name"], w["seats_up"], w["boundaries"], json.dumps(w))
        for w in read(ward_list)["wards"]))
    sources.update(ward_list=ward_list, merged=DATA / "results/may-2026/local-and-mayor.merged.json", dc=ARCHIVE, september=previous, model_history=INDEX, baselines=BASE, corrections=CORRECTIONS, polls=POLLS,
                   by_before=TALLY[0], by_after=TALLY[1], trial_history=HOME / "rerun-2027-2026-12-26/history.pkl")
    if (folder / "redrawn.json").exists():
        sources["redrawn"] = folder / "redrawn.json"
        redrawn = read(sources["redrawn"])
        if redrawn["archive_sha256"] != sha256(ARCHIVE):
            raise ValueError("Rebuild the redrawn inputs with this archive")
        db.execute("CREATE TABLE redrawn_2027 (id TEXT PRIMARY KEY, inferred_pair INT, method TEXT, record TEXT)")
        inferred = set().union(*(redrawn[k] for k in ("inferred_pairs", "inferred_districts", "documented", "scenarios")))
        db.executemany("INSERT INTO redrawn_2027 VALUES (?,?,?,?)", (
            (i, i in inferred, w["method"], json.dumps(w)) for i, w in redrawn["wards"].items()))
    db.executemany("INSERT INTO source_files VALUES (?,?,?)", ((k, v.name, sha256(v)) for k,v in sources.items()))
    db.executescript("""
        CREATE INDEX annual_key ON leap_annual(ward_code,date);
        CREATE VIEW coded_ballots AS SELECT b.*, coalesce(b.gss,l.gss) AS matched_code
          FROM ballots b LEFT JOIN archive_links l ON b.id=l.ballot;
        CREATE INDEX ballot_dates ON ballots(tier,date);
        CREATE INDEX ballot_ward ON ballots(gss,date);
        CREATE UNIQUE INDEX history_key ON ordinary_history(gss,date);
        CREATE UNIQUE INDEX feature_key ON features(gss);
        CREATE INDEX drive_ballots ON drive_dc(ballot_paper_id);
        CREATE INDEX ward_baselines ON wards_2027(gss);
        CREATE VIEW ward_training_inputs AS SELECT h.*, f.council, f.name, f.region_name
          FROM ordinary_history h JOIN features f USING(gss) WHERE h.gss LIKE 'E05%';
        CREATE VIEW prior_for_2027 AS SELECT w.id,h.* FROM wards_2027 w JOIN ordinary_history h USING(gss)
          WHERE w.block='verified' AND h.date=(SELECT max(date) FROM ordinary_history WHERE gss=w.gss AND date<'2026-05-07');
        CREATE VIEW missing_from_drive AS SELECT b.* FROM ballots b
          WHERE NOT EXISTS (SELECT 1 FROM drive_dc d WHERE d.ballot_paper_id=b.id);
    """)
    annual_panel(db)
    counties(db, coded, slate, KEYS, LANE, LABEL)

    def count(query):
        return db.execute("SELECT count(*) FROM " + query).fetchone()[0]
    report = {
        "dc_snapshot": bundle["snapshot"]["snapshot_id"],
        "counts": {t: count(t) for t, in db.execute("SELECT name FROM sqlite_master WHERE type in ('table','view') ORDER BY name")},
        "annual_by_year": dict(db.execute("SELECT substr(date,1,4),count(*) FROM leap_annual GROUP BY 1")),
        "dc_by_tier": dict(db.execute("SELECT tier,count(*) FROM ballots GROUP BY tier")),
        "dc_local_by_year": dict(db.execute("SELECT substr(date,1,4),count(*) FROM ballots WHERE tier='local' GROUP BY 1")),
        "snapshot_changes": dict(db.execute("SELECT change,count(*) FROM snapshot_changes GROUP BY change")),
        "repaired_from_agreeing_slates": repaired,
        "ordinary_before": dict(sorted(Counter(before.date.str[:4]).items())),
        "ordinary_after": dict(sorted(Counter(h.date.str[:4]).items())),
        "dc_2023_ordinary_local_absent_on_drive": count("missing_from_drive WHERE tier='local' AND date LIKE '2023%' AND by_election=0"),
        "history_sha256": sha256(folder / "history.pkl"),
    }
    if db.execute("PRAGMA integrity_check").fetchone() != ("ok",) or db.execute("PRAGMA foreign_key_check").fetchone():
        raise ValueError("Database check failed")
    db.commit()
    db.close()
    path.replace(folder / "elections.sqlite")
    (folder / "coverage.json").write_text(json.dumps(report, indent=2)+"\n")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    for arg in ("out", "drive", "previous"):
        ap.add_argument("--"+arg, type=Path, required=True)
    opts = ap.parse_args()
    build(opts.out, opts.drive, opts.previous)
