"""Export checked flat files for the local research library. No network access."""
import csv
import hashlib
import sqlite3
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

QUERIES = {
    "division_history": "SELECT * FROM division_history ORDER BY date,council,division",
    "annual_contests": "SELECT * FROM annual_contests ORDER BY date,council,ward",
    "candidate_changes": "SELECT * FROM candidate_changes ORDER BY ballot,name",
    "exclusions": "SELECT * FROM exclusions ORDER BY date,gss",
    "ordinary_checked": """SELECT o.* FROM ordinary_history o
        WHERE o.gss LIKE 'E05%' AND (o.src='council_correction' OR NOT EXISTS
        (SELECT 1 FROM exceptions e WHERE e.gss=o.gss AND e.date=o.date)) ORDER BY o.date,o.gss""",
    "ward_coverage": """SELECT c.id,w.name,w.council,w.seats,w.boundaries,b.gss,c.route,c.previous,c.fill_source,
        CASE WHEN c.route='unmapped' THEN 'No supported predecessor assignment'
             WHEN c.previous IS NULL THEN json_extract(b.baseline,'$.note')
             WHEN c.route='inferred single predecessor' THEN 'Electorates agree, geometry not verified'
             WHEN c.id='stockton-on-tees/ingleby-barwick-south'
             THEN 'Council page says results to be confirmed' ELSE NULL END AS caveat
        FROM input_coverage c JOIN ward_list w USING(id) JOIN wards_2027 b USING(id) ORDER BY c.id""",
    "exceptions": """SELECT e.*, o.src AS retained, b.source FROM exceptions e
        LEFT JOIN ordinary_history o USING(gss,date) LEFT JOIN ballots b ON b.id=e.ballot ORDER BY e.date,e.gss""",
    "sources": "SELECT * FROM source_files ORDER BY source",
    "years": """WITH years AS (SELECT substr(date,1,4) y FROM leap_annual UNION
          SELECT substr(date,1,4) FROM ballots UNION SELECT substr(date,1,4) FROM ordinary_history)
        SELECT y AS year, (SELECT count(*) FROM leap_annual WHERE substr(date,1,4)=y.y) AS leap_candidate_rows,
          (SELECT count(*) FROM ballots WHERE tier='local' AND substr(date,1,4)=y.y) AS dc_local_ballots,
          (SELECT count(*) FROM ordinary_history WHERE substr(date,1,4)=y.y) AS ordinary_records,
          (SELECT count(*) FROM division_history WHERE substr(date,1,4)=y.y) AS county_divisions,
          (SELECT count(*) FROM by_elections WHERE substr(date,1,4)=y.y) AS tally_contests FROM years y ORDER BY y""",
}


def export(folder):
    file = folder / "elections.sqlite"
    with sqlite3.connect(file.as_uri() + "?mode=ro", uri=True) as db:
        import json
        report = json.loads((folder / "coverage.json").read_text())
        for table, n in report["counts"].items():
            if not table.isidentifier() or db.execute(f"SELECT count(*) FROM {table}").fetchone()[0] != n:
                raise ValueError("Persisted count mismatch " + table)
        for check in ("SELECT count(*) FROM division_history WHERE gss IS NOT NULL AND gss NOT LIKE 'E58%'",
                      "SELECT count(*) FROM division_history WHERE candidate_votes<=0 OR abs(s_ref+s_lab+s_con+s_ld+s_grn+s_oth-1)>0.000001",
                      "SELECT count(*) FROM exclusions JOIN ordinary_history USING(gss,date)",
                      "SELECT count(*) FROM candidate_changes x LEFT JOIN candidates c USING(ballot,name) WHERE c.votes IS NULL OR c.votes<>x.original",
                      "SELECT count(*) FROM ordinary_history WHERE gss LIKE 'E58%'",
                      "SELECT count(*) FROM candidates WHERE votes<0",
                      "SELECT count(*) FROM ordinary_history WHERE abs(s_ref+s_lab+s_con+s_ld+s_grn+s_oth-1)>0.000001",
                      "SELECT count(*) FROM by_elections WHERE system='STV' AND votes IS NOT NULL",
                      "SELECT count(*) FROM model_inputs m LEFT JOIN input_coverage c ON m.ward=c.id WHERE c.id IS NULL OR c.route='unmapped'",
                      "SELECT count(*) FROM ballots b WHERE b.candidate_count<>(SELECT count(*) FROM candidates c WHERE c.ballot=b.id)"):
            if db.execute(check).fetchone()[0]:
                raise ValueError(check)
        for name, query in QUERIES.items():
            cursor = db.execute(query)
            with (folder / (name+".csv")).open("w", encoding="utf8", newline="") as f:
                out = csv.writer(f)
                out.writerow([x[0] for x in cursor.description])
                out.writerows(cursor)
        if db.execute("PRAGMA integrity_check").fetchone() != ("ok",) or db.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError("Database checks failed")
    names = ["elections.sqlite", "model_inputs.csv", "coverage.json", "input-check.json", "redrawn-check.json",
             *[k+".csv" for k in QUERIES]]
    with ZipFile(folder / "UK-Elections-research.zip", "w", compression=ZIP_DEFLATED, compresslevel=5) as z:
        for name in names:
            z.write(folder / name, name)
        z.write(Path(__file__).with_name("ELECTION_LIBRARY.md"), "README.md")
        z.writestr("SHA256SUMS", "".join(hashlib.sha256((folder / name).read_bytes()).hexdigest()+"  "+name+"\n" for name in names))
    with ZipFile(folder / "UK-Elections-research.zip") as z:
        if z.testzip() is not None:
            raise ValueError("ZIP integrity failed")


if __name__ == "__main__":
    export(Path(sys.argv[1]).resolve())
