"""Aggregate dated LEAP returns and produce a separate English county time series."""
from collections import Counter, defaultdict
import re



def annual_panel(db):
    # Use source names as well as dates. Older returns can lack a code.
    db.executescript("""
    CREATE TABLE annual_contests AS
      SELECT date,council,council_code,ward,ward_code,count(*) AS candidates,
        sum(elected) AS winners,
        CASE WHEN count(votes)=count(*) AND count(elected)=count(*) AND sum(elected)>0
             AND sum(votes)>0 AND count(*)>1 THEN sum(votes) END AS candidate_votes,
        CASE WHEN count(votes)!=count(*) OR count(elected)!=count(*) OR sum(elected)=0 THEN 'incomplete'
             WHEN sum(votes)=0 AND sum(elected)=count(*) THEN 'unopposed'
             WHEN sum(votes)=0 OR count(*)=1 THEN 'check'
             ELSE 'counts' END AS status
      FROM leap_annual WHERE ward IS NOT NULL AND council IS NOT NULL
      GROUP BY date,council,council_code,ward,ward_code;
    CREATE UNIQUE INDEX annual_contest ON annual_contests(date,council,ward);
    CREATE VIEW annual_parties AS
      SELECT c.date,c.council,c.ward,c.ward_code,c.status,a.party,count(*) AS candidates,
        sum(a.elected) AS winners,CASE WHEN c.candidate_votes IS NOT NULL THEN sum(a.votes) END AS votes,
        1.0*sum(a.votes)/c.candidate_votes AS candidate_vote_fraction
      FROM annual_contests c JOIN leap_annual a USING(date,council,ward)
      GROUP BY c.date,c.council,c.ward,a.party;
    """)


def counties(db, dc, slate, keys, lanes, labels):
    """Resolve on the actual polling day. Keep unlinked archive rows out of the DC series."""
    def norm(s):
        return re.sub("[^a-z0-9]", "", re.sub(r"\band\b| ed$", "", s.lower()))

    early = defaultdict(list)
    by_name = defaultdict(set)
    by_year = set()
    for day, c, ward, code, party, votes, elected in db.execute("""
        SELECT date,council,ward,ward_code,party,votes,elected FROM leap_annual
        WHERE council_code LIKE 'E10%' AND ward IS NOT NULL
        AND substr(date,1,4) IN ('2009','2013','2017','2021')
    """):
        year = int(day[:4])
        k = day, c, ward, code
        early[k].append((party, votes, elected))
        by_name[year, norm(c), norm(ward)].add(k)
        if code:
            by_year.add((year, norm(c), code))
    active = {(r["year"], r["council_slug"]) for r in dc
              if not r["is_by_election"] and r["tier"] == "local" and (r["gss"] or "").startswith("E58")}
    db.execute("""CREATE TABLE division_history (
        date TEXT,council TEXT,division TEXT,gss TEXT,ballot TEXT REFERENCES ballots,source TEXT,
        candidates INT,candidate_votes INT,status TEXT,"""
        + ",".join("s_"+k+" REAL, stood_"+k+" INT" for k in keys)
        + ",PRIMARY KEY(date,council,division))")
    db.execute("CREATE UNIQUE INDEX division_code ON division_history(date,gss)")
    codes = {"C": "con", "LD": "ld", "Lab": "lab", "Grn": "grn", "RUK": "ref"}

    def add(day, c, w, code, ballot, src, n, total, status, result):
        shares, stood = result or ({}, {})
        row = [day, c, w, code, ballot, src, n, total if result else None, status]
        row += [x for k in keys for x in (shares.get(k), stood.get(k))]
        db.execute("INSERT INTO division_history VALUES (" + ",".join("?" for x in row) + ")", row)

    for (day, c, ward, code), rows in early.items():
        if day >= "2016":
            continue
        if not all(type(v) is int and v >= 0 and e in (0, 1) and p for p, v, e in rows):
            raise ValueError((day, c, ward))
        votes = Counter()
        for p, v, e in rows:
            votes[codes.get(p, "oth")] += v
        total = sum(votes.values())
        if not total or not any(e for _, _, e in rows) or len(rows) < 2:
            raise ValueError((day, c, ward))
        add(day, c, ward, code, None, "leap_annual", len(rows), total, "archive polling day",
            ({k: votes[k]/total for k in keys}, {k: k in votes for k in keys}))

    for r in dc:
        year, c, w = r["year"], r["council_slug"], r["ward_slug"]
        if r["tier"] != "local" or r["is_by_election"] or (year, c) not in active:
            continue
        bid, code = r["ballot_paper_id"], r["gss"]
        status = "DC"
        result = slate(r)
        a = r["candidates"]
        total = sum(x["votes"] or 0 for x in a)
        choices = by_name[year, norm(c), norm(w)]
        if year in (2017, 2021):
            if code and (year, norm(c), code) not in by_year:
                raise ValueError(bid)
            status = "vote and winner match" if code else "unlinked"
            if len(choices) == 1:
                k, = choices
                if code and k[-1] != code:
                    raise ValueError(bid)
                if not code:
                    x = sorted((lanes.get(t["party_ec_id"], labels.get(t["party_name"], "oth")), t["votes"]) for t in a)
                    y = sorted((codes.get(p, "oth"), v) for p, v, _ in early[k])
                    if x == y and k[0] == r["election_date"]:
                        code = k[-1]
                        status = "counts agree, check winner"
                        if not result and sum(v for _, v in x) > 0:
                            sums = Counter()
                            for lane, v in x:
                                sums[lane] += v
                            result = ({j: sums[j]/total for j in keys}, {j:j in sums for j in keys})
                    else:
                        status = "check archive difference or date"
        else:
            status = "ONS division"
        add(r["election_date"], c, w, code, bid, "dc_archive", len(a), total, status, result)
