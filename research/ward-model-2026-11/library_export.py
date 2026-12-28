"""Export checked flat files for the local research library. No network access."""
import csv
import hashlib
import json
import sqlite3
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from library_accuracy import compare

QUERIES = {
    "boundary_review": """SELECT c.id,l.name,l.council,l.seats,
          CASE WHEN c.route LIKE 'inferred scenario %' THEN 'sensitivity only' ELSE 'current' END AS inclusion,
          json_extract(r.record,'$.district_evidence.arm') AS arm,
          json_extract(r.record,'$.district_evidence.basis') AS finding,
          json_extract(r.record,'$.district_evidence.prior_arm') AS prior_arm,
          json_extract(r.record,'$.district_evidence.inferred_counts') AS inferred_counts,
          json_extract(r.record,'$.district_evidence.electors') AS base_electorate,
          json_extract(r.record,'$.district_evidence.omitted_electors') AS omitted_electors,
          json_extract(r.record,'$.district_evidence.draft_paragraphs') AS draft_paragraphs,
          json_extract(r.record,'$.district_evidence.final_paragraphs') AS final_paragraphs,
          json_extract(r.record,'$.district_evidence.input_ratio') AS input_ratio,
          json_extract(r.record,'$.district_evidence.reference_units') AS reference_units,
          json_extract(r.record,'$.district_evidence.new_to_old') AS new_to_old,
          json_extract(r.record,'$.parts') AS predecessors,
          json_extract(r.record,'$.source') AS source,
          json_extract(r.record,'$.past.sources') AS result_sources
        FROM input_coverage c JOIN latest_2027 l USING(id) JOIN redrawn_2027 r USING(id)
        WHERE json_extract(r.record,'$.district_evidence.review')=4 ORDER BY l.council,l.name""",
    "model_inputs_matched": "SELECT * FROM model_inputs_matched ORDER BY ward",
    "model_inputs_strict": "SELECT * FROM model_inputs_strict ORDER BY ward",
    "model_inputs_sensitivity": """SELECT m.*, c.route AS evidence_route
        FROM model_inputs_sensitivity m JOIN input_coverage c ON m.ward=c.id ORDER BY ward""",
    "model_inputs_current": "SELECT * FROM model_inputs_current ORDER BY ward",
    "unopposed_context": "SELECT * FROM unopposed_context ORDER BY id",
    "latest_2027": "SELECT * FROM latest_2027 ORDER BY id",
    "predecessors": """SELECT r.id,c.route,p.key AS old_gss,json_extract(p.value,'$.ward') AS old_ward,
          json_extract(p.value,'$.weight') AS weight,json_extract(r.record,'$.source') AS source,
          r.method,json_extract(r.record,'$.precision') AS precision,json_extract(r.record,'$.cover') AS cover,
          json_extract(r.record,'$.past.sources') AS result_sources,
          json_extract(r.record,'$.district_evidence') AS district_evidence
        FROM redrawn_2027 r JOIN input_coverage c ON c.id=r.id,
             json_each(r.record,'$.parts') p ORDER BY r.id,p.key""",
    "division_history": "SELECT * FROM division_history ORDER BY date,council,division",
    "annual_contests": "SELECT * FROM annual_contests ORDER BY date,council,ward",
    "history_review": """SELECT r.*, b.source AS archive_reference FROM history_review r
        JOIN ballots b ON b.id=r.ballot ORDER BY r.ballot""",
    "ward_gap_review": """SELECT c.id, l.name, l.council, l.seats, c.route, r.method,
          CASE WHEN c.route LIKE 'inferred scenario %' THEN 'sensitivity only' ELSE 'current' END AS inclusion,
          l.ordinary_date, json_extract(r.record,'$.precision') AS precision,
          json_extract(r.record,'$.parts') AS predecessors, json_extract(r.record,'$.district_evidence') AS evidence,
          json_extract(r.record,'$.source') AS source, json_extract(r.record,'$.past.sources') AS result_sources
          FROM input_coverage c JOIN latest_2027 l USING(id) JOIN redrawn_2027 r USING(id)
          WHERE c.added_in_r3=1 ORDER BY c.id""",
    "council_review": "SELECT * FROM council_review ORDER BY ballot",
    "candidate_changes": "SELECT * FROM candidate_changes ORDER BY ballot,name",
    "exclusions": "SELECT * FROM exclusions ORDER BY date,gss",
    "ordinary_checked": """SELECT o.* FROM ordinary_history o
        WHERE o.gss LIKE 'E05%' AND (o.src='council_correction' OR NOT EXISTS
        (SELECT 1 FROM exceptions e WHERE e.gss=o.gss AND e.date=o.date)) ORDER BY o.date,o.gss""",
    "ward_coverage": """SELECT c.id,w.name,w.council,w.seats,w.boundaries,b.gss,c.route,c.added_in_r3,c.previous AS trial_previous,c.fill_source,l.ordinary_date,l.status AS current_status,
        CASE WHEN c.route='unmapped' THEN 'No supported predecessor assignment'
             WHEN l.status='no votes' THEN l.note
             WHEN l.ordinary_date>'2026-05-07' THEN 'Postponed poll included in current inputs'
             WHEN c.route LIKE 'inferred scenario %' THEN 'Sensitivity only. Boundary overlap unknown'
             WHEN c.route LIKE 'inferred documented %' THEN 'Adopted arrangement. See evidence for omissions and count differences'
             WHEN c.route LIKE 'inferred %' THEN 'Electorates agree, geometry not verified'
             WHEN c.id='stockton-on-tees/ingleby-barwick-south'
             THEN 'Council page says results to be confirmed' ELSE NULL END AS caveat
        FROM input_coverage c JOIN ward_list w USING(id) JOIN wards_2027 b USING(id) LEFT JOIN latest_2027 l USING(id) ORDER BY c.id""",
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


QUERIES["conditional_wards"] = "SELECT * FROM (" + QUERIES["boundary_review"] + ") WHERE inclusion='sensitivity only'"


def export(folder):
    file = folder / "elections.sqlite"
    with sqlite3.connect(file.as_uri() + "?mode=ro", uri=True) as db:
        report = json.loads((folder / "coverage.json").read_text())
        for table, n in report["counts"].items():
            if not table.isidentifier() or db.execute(f"SELECT count(*) FROM {table}").fetchone()[0] != n:
                raise ValueError("Persisted count mismatch " + table)
        # The earlier review stored weights rounded to six decimal places.
        # Each predecessor can contribute at most half a unit in that last place.
        for check in ("""SELECT count(*) FROM (SELECT r.id FROM redrawn_2027 r,
                         json_each(r.record,'$.parts') p GROUP BY r.id
                         HAVING abs(sum(json_extract(p.value,'$.weight'))-1)>count(*)*0.0000005+1e-12)""",
                      "SELECT count(*) FROM input_coverage c JOIN redrawn_2027 r USING(id) WHERE (c.route LIKE 'inferred %')!=r.inferred_pair",
                      "SELECT count(*) FROM division_history WHERE gss IS NOT NULL AND gss NOT LIKE 'E58%'",
                      "SELECT count(*) FROM division_history WHERE candidate_votes IS NULL OR candidate_votes<=0 OR coalesce(abs(s_ref+s_lab+s_con+s_ld+s_grn+s_oth-1),1)>0.000001",
                      "SELECT count(*) FROM council_review r LEFT JOIN ordinary_history o USING(ballot) WHERE o.src IS NULL OR o.src!='council_review'",
                      """SELECT count(*) FROM history_review r LEFT JOIN ordinary_history h USING(ballot,gss)
                         WHERE h.src IS NULL OR h.src!='history_'||r.level""",
                      "SELECT count(*) FROM exclusions JOIN ordinary_history USING(gss,date)",
                      "SELECT count(*) FROM candidate_changes x LEFT JOIN candidates c USING(ballot,name) WHERE c.votes IS NULL OR c.votes<>x.original",
                      "SELECT count(*) FROM ordinary_history WHERE gss LIKE 'E58%'",
                      "SELECT count(*) FROM candidates WHERE votes<0",
                      """SELECT count(*) FROM input_coverage c LEFT JOIN model_inputs_current m ON c.id=m.ward
                        LEFT JOIN model_inputs_strict s ON c.id=s.ward
                        WHERE (m.ward IS NULL)!=(c.route LIKE 'inferred scenario %')
                           OR (s.ward IS NULL)!=(c.route LIKE 'inferred %')""",
                      """SELECT count(*) FROM redrawn_2027 r JOIN input_coverage c USING(id)
                         WHERE (c.route LIKE 'inferred scenario %' OR c.route LIKE 'inferred documented %')!=(json_extract(r.record,'$.cover') IS NULL)""",
                      "SELECT count(*) FROM latest_2027 l LEFT JOIN model_inputs_sensitivity m ON l.id=m.ward WHERE m.ward IS NULL",
                      "SELECT count(*) FROM division_history d JOIN ballots b ON d.ballot=b.id WHERE b.by_election OR b.tier!='local'",
                      """SELECT count(*) FROM (SELECT date,council,ward FROM annual_parties
                         WHERE status='counts' GROUP BY date,council,ward
                         HAVING abs(sum(candidate_vote_fraction)-1)>0.000001)""",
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
    compare(folder, folder)
    names = ["elections.sqlite", "accuracy_2026.csv", "model_inputs.csv", "coverage.json", "input-check.json", "redrawn-check.json",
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
