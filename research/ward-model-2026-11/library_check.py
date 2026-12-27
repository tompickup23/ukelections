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


def latest_ordinary(db):
    """As-of export independent of the original experiment and its by-election features."""
    db.executescript("""
        DROP TABLE IF EXISTS latest_2027;
        CREATE TABLE latest_2027 AS
        WITH ranked AS (
          SELECT *,row_number() OVER (PARTITION BY gss ORDER BY date DESC) AS rn
          FROM ordinary_history WHERE date<'2027-05-06'
        )
        SELECT c.id, w.name, w.council, w.seats, b.gss, c.route, c.previous AS trial_previous,
          coalesce(h.date,json_extract(r.record,'$.past.date')) AS ordinary_date,
          CASE WHEN r.id IS NOT NULL THEN 'predecessor'
               WHEN h.gss IS NULL THEN 'no votes'
               WHEN e.gss IS NOT NULL AND h.src!='council_correction' THEN 'review'
               ELSE 'same code' END AS status,
          coalesce(h.src,json_extract(r.record,'$.method')) AS source, h.ballot,
          coalesce(h.s_ref,json_extract(r.record,'$.past.shares.ref')) AS s_ref,
          coalesce(h.s_lab,json_extract(r.record,'$.past.shares.lab')) AS s_lab,
          coalesce(h.s_con,json_extract(r.record,'$.past.shares.con')) AS s_con,
          coalesce(h.s_ld,json_extract(r.record,'$.past.shares.ld')) AS s_ld,
          coalesce(h.s_grn,json_extract(r.record,'$.past.shares.grn')) AS s_grn,
          coalesce(h.s_oth,json_extract(r.record,'$.past.shares.oth')) AS s_oth,
          coalesce(json_extract(r.record,'$.past.note'),json_extract(r.record,'$.precision'),
                   e.reason,CASE WHEN h.gss IS NULL THEN json_extract(b.baseline,'$.note') END) AS note
        FROM input_coverage c JOIN ward_list w USING(id) JOIN wards_2027 b USING(id)
          LEFT JOIN ranked h ON h.gss=b.gss AND h.rn=1
          LEFT JOIN redrawn_2027 r ON c.id=r.id
          LEFT JOIN exceptions e ON e.gss=h.gss AND e.date=h.date AND h.src!='council_correction'
        WHERE c.route!='unmapped';
        CREATE UNIQUE INDEX latest_id ON latest_2027(id);
    """)
    if db.execute("""SELECT count(*) FROM latest_2027 WHERE
        (status='no votes' AND (ordinary_date IS NOT NULL OR s_ref IS NOT NULL)) OR
        (status!='no votes' AND (ordinary_date IS NULL OR
            coalesce(abs(s_ref+s_lab+s_con+s_ld+s_grn+s_oth-1),1)>0.000001))""").fetchone()[0]:
        raise ValueError("Invalid latest ordinary inputs")
    return dict(db.execute("SELECT status,count(*) FROM latest_2027 GROUP BY status"))


def unopposed_context(db):
    """Expose context without attaching votes to uncontested elections."""
    nk = "https://www.n-kesteven.gov.uk/sites/default/files/"
    def notice(area):
        return nk + "2023-07/" + area.replace(" ", "%20") + "%20Notice%20of%20Uncontested%20Election.pdf"
    notices = {
        "luton/farley": "https://www.luton.gov.uk/system/files/file-visibility/migrated/Council_government_and_democracy/Lists/LutonDocuments/PDF/Voting%20and%20elections/Election-2023/farley-uncontested.pdf",
        "ribble-valley/bowland": "https://www.ribblevalley.gov.uk/news/article/148/candidates-line-up-for-ribble-valley-elections",
        "north-kesteven/billinghay-rural": notice("Billinghay Rural"),
        "north-kesteven/cranwell-leasingham-and-wilsford": notice("Cranwell, Leasingham and Wilsford"),
        "north-kesteven/navenby-and-brant-broughton": notice("Navenby and Brant Broughton"),
    }
    for ward, url in notices.items():
        message = "Returned unopposed on 4 May 2023. No ballot votes. " + url
        if db.execute("UPDATE latest_2027 SET note=? WHERE id=? AND status='no votes'", (message, ward)).rowcount != 1:
            raise ValueError(ward)
    records = []
    rows = db.execute("""SELECT l.id,l.gss,l.name,l.note,json_extract(b.baseline,'$.fallback_2019')
                          FROM latest_2027 l JOIN wards_2027 b USING(id) WHERE l.status='no votes'""")
    labels = {"ref": "Reform UK", "lab": "Labour", "con": "Conservative",
              "ld": "Liberal Democrats", "grn": "Green Party", "oth": "Others"}
    for ward, gss, name, note, raw in rows:
        x = dict(id=ward, gss=gss, name=name, unopposed_date="2023-05-04", evidence=note,
                 context="none", context_date=None, source=None, ballot=None, geography=None)
        for key in labels:
            x["context_"+key] = None
        if raw:
            fallback = json.loads(raw)
            geo = fallback["notional"]
            if fallback["date"] != "2019-05-02" or geo["lsoas_used"] != geo["lsoas_total"]:
                raise ValueError(ward)
            x.update(context="notional", context_date=fallback["date"], source=fallback["source"],
                     geography=json.dumps(geo))
            for key, label in labels.items():
                value = fallback["pooled"][label]
                rebuilt = 0
                for weight in geo["weights"]:
                    prior, = db.execute(f"SELECT s_{key} FROM ordinary_history WHERE gss=? AND date=?",
                                        (weight["from"], fallback["date"])).fetchall()
                    rebuilt += weight["weight"] * prior[0]
                if abs(value - rebuilt) > .000002:
                    raise ValueError((ward, key))
                x["context_"+key] = value
        if ward == "north-kesteven/billinghay-rural":
            ballot = "local.north-kesteven.billinghay-rural.by.2023-12-14"
            actual = dict(db.execute("""SELECT c.name,c.reviewed_votes FROM reviewed_candidates c
                                      JOIN ballots b ON b.id=c.ballot JOIN by_elections t ON b.id=t.ballot
                                      WHERE c.ballot=? AND b.gss=? AND b.by_election=1 AND t.votes=862""", (ballot, gss)))
            if raw or actual != {"Anthony Brand": 29, "Wendy Anne Liles": 225,
                                "Adrian Michael Whittle": 354, "Andy Wilkes": 254}:
                raise ValueError("Review Billinghay declaration")
            x.update(context="by-election", context_date="2023-12-14", ballot=ballot,
                     source=nk+"2023-12/Declaration%20of%20Results%20(Billinghay%20Rural%20Ward).pdf")
            for key, votes in zip(labels, (0, 0, 254, 354, 0, 225+29), strict=True):
                x["context_"+key] = votes / sum(actual.values())
        records.append(x)
    pd.DataFrame(records).to_sql("unopposed_context", db, index=False, if_exists="replace")


def current_inputs(db, df, out):
    """Apply declarations and postponed polls only to a separate forward-looking feature set."""
    changes = pd.read_sql_query("""
        SELECT l.id,l.route,h.* FROM latest_2027 l JOIN ordinary_history h
          ON h.gss=l.gss AND h.date=l.ordinary_date
        WHERE l.status='same code' AND h.date>='2026-05-07'
        AND (l.trial_previous IS NULL OR h.date>l.trial_previous
             OR (h.src='council_review' AND l.trial_previous=h.date))
    """, db).set_index("id")
    current = out.copy()
    observed = df[~df._target & df.s_ref.notna() & (df.d.dt.year==2026)]
    if observed.empty or changes.index.has_duplicates:
        raise ValueError("Invalid reference year or duplicate current prior")
    for idx, ward in current.ward.items():
        if ward not in changes.index:
            continue
        row = changes.loc[ward]
        if not row.date.startswith("2026-") or row.date >= v.POLLING_DAY:
            raise ValueError("Review annual reference for " + ward)
        ref = observed
        if row.route == "direct":
            ref = ref[ref.gss.notna() & (ref.gss != "")]
        for k in run.KEYS:
            mean = ref.loc[ref["stood_"+k].astype(bool), "s_"+k].mean()
            current.at[idx, "prev_rel_"+k] = row["s_"+k] - mean if row["stood_"+k] else float("nan")
            # Postponed contests have no comparable national slate on that day.
            if row.date != v.MAY26:
                current.at[idx, "prev_nat_stand_"+k] = float("nan")
        current.at[idx, "has_prev"] = 1
        current.at[idx, "prev_gap_years"] = (pd.Timestamp(v.POLLING_DAY)-pd.Timestamp(row.date)).days / 365.25
        current.at[idx, "stood_oth"] = bool(row.stood_oth)
    return current, sorted(changes.index)


def write_inputs(db, df, current, table):
    """Recompute contextual rates within each tier to prevent scenario leakage."""
    current = current.copy()
    standing = current[["stood_"+k for k in run.KEYS]].astype(float)
    current["n_standing"] = standing.sum(axis=1)
    for k in run.KEYS:
        current["nat_stand_"+k] = standing["stood_"+k].mean()
        current["cou_stand_"+k] = standing["stood_"+k].groupby(df.loc[current.index, "council"]).transform("mean")
    current.to_sql(table, db, index=False, if_exists="replace")
    db.execute(f"CREATE UNIQUE INDEX {table}_id ON {table}(ward)")


def check_current(db):
    if db.execute("""SELECT count(*) FROM model_inputs_sensitivity m JOIN latest_2027 l ON m.ward=l.id
                     WHERE m.has_prev!=(l.ordinary_date IS NOT NULL)""").fetchone()[0]:
        raise ValueError("Current features disagree with result coverage")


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
    evidence = read_json(redrawn)
    inferred = evidence["inferred_pairs"]
    notes = []
    for idx in target:
        bid = df.at[idx, "ballot_paper_id"]
        w, info = meta[bid]
        i = w["id"]
        source = "direct" if i not in run.redrawn else "reviewed redraw"
        if i in inferred:
            source = "inferred single predecessor"
        elif i in evidence["documented"]:
            source = "inferred documented " + evidence["documented"][i]
        elif i in evidence["scenarios"]:
            source = "inferred scenario " + evidence["scenarios"][i]
        elif i in evidence["inferred_districts"]:
            source = "inferred polling districts"
        elif i not in run.redrawn:
            source = info["route"]
        notes.append({"id": i, "added_in_r3": int(i in evidence["additions"]), "route": source, "previous": (prevs.get(bid) or {}).get("date"),
                      "fill_source": (t1.filled_from.get(i) or run.used.get(i) or (None, None))[1]})
    audit = pd.DataFrame(notes + [{"id": i, "route": "unmapped"} for i in blank])
    audit.to_csv(folder / "ward_coverage.csv", index=False)
    with sqlite3.connect(folder / "elections.sqlite") as db:
        audit.to_sql("input_coverage", db, index=False, if_exists="replace")
        latest = latest_ordinary(db)
        unopposed_context(db)
        current, updated = current_inputs(db, df, out)
        scenario = current.ward.isin(evidence["scenarios"])
        documented = current.ward.isin(evidence["documented"])
        inferred_ids = set(evidence["documented"]) | set(inferred) | set(evidence["inferred_districts"]) | set(evidence["scenarios"])
        strict = ~current.ward.isin(inferred_ids)
        write_inputs(db, df, out.loc[~scenario], "model_inputs")
        pd.read_sql_query("SELECT * FROM model_inputs ORDER BY ward", db).to_csv(folder / "model_inputs.csv", index=False)
        write_inputs(db, df, current, "model_inputs_sensitivity")
        write_inputs(db, df, current.loc[~scenario], "model_inputs_current")
        write_inputs(db, df, current.loc[~scenario & ~documented], "model_inputs_matched")
        write_inputs(db, df, current.loc[strict], "model_inputs_strict")
        check_current(db)
        if sum(latest.values()) != len(ids):
            raise ValueError("Lost wards from latest ordinary results")
    rep = {"latest_ordinary": latest, "updated_priors": updated, "verified": len(wards), "ready": len(ids), "redrawn": len(run.redrawn), "unmapped": len(blank),
           "filled_from": dict(Counter(x[1] for x in t1.filled_from.values())),
           "without_previous": sorted(out.loc[out.has_prev != 1, "ward"].tolist())}
    rep["sensitivity_only"] = int(scenario.sum())
    rep["current"] = int((~scenario).sum())
    rep["documented"] = int(documented.sum())
    rep["strict"] = int(strict.sum())
    standard = covered - set(evidence["scenarios"])
    rep["current_seats"] = sum(w["seats_up"] for w in wards if w["id"] in standard)
    rep["verified_seats"] = sum(w["seats_up"] for w in wards)
    rep["ready_seats"] = sum(w["seats_up"] for w in wards if w["id"] in covered)
    with sqlite3.connect(folder / "elections.sqlite") as db:
        if db.execute("PRAGMA integrity_check").fetchone() != ("ok",) or db.execute("PRAGMA foreign_key_check").fetchone():
            raise ValueError("Database check failed")
        for name in ("input_coverage", "model_inputs"):
            if db.execute(f"SELECT count(*) FROM {name}").fetchone()[0] != rep["verified" if name == "input_coverage" else "current"]:
                raise ValueError(name)
        if db.execute("SELECT count(*) FROM redrawn_2027 r JOIN ward_list w USING(id) WHERE w.seats != json_extract(r.record, '$.seats_up')").fetchone()[0]:
            raise ValueError("Redrawn seat counts disagree")
    (folder / "input-check.json").write_text(json.dumps(rep, indent=2)+"\n")
    print(rep)


if __name__ == "__main__":
    check(Path(sys.argv[1]))
