"""Research overlays. Keep the supplied candidate counts and codes intact."""
from collections import defaultdict
import csv
import json
import re

STOCKTON = "https://www.stockton.gov.uk/article/23067/Election-results"
HARTBURN = "local.stockton-on-tees.hartburn.2023-06-22"
INGLEBY = "local.stockton-on-tees.ingleby-barwick-south.2023-05-04"
# The council includes the words 'Results to be confirmed' above Ingleby.
# Record this explicitly, even though the older secondary source agrees.
COUNTS = {
    HARTBURN: {"Niall Innes": (1733, 1773)},
    INGLEBY: {"Stefan Barnes": (1174, 1171), "James Alexander Irwin": (317, 1017)},
}


def reviewed(r):
    changes = COUNTS.get(r["ballot_paper_id"])
    if not changes:
        return r
    rows = [dict(x) for x in r["candidates"]]
    for name, (before, after) in changes.items():
        match, = [c for c in rows if c["name"] == name]
        if match["votes"] != before:
            raise ValueError("Check the updated source for " + r["ballot_paper_id"])
        match["votes"] = after
    return dict(r, candidates=rows, source=STOCKTON)


def division_links(dc, files):
    # Use the county and division names in the corresponding May ONS edition.
    def key(s):
        return re.sub("[^a-z0-9]", "", re.sub(r"\band\b| ed$", "", s.lower()))

    out = {}
    for year, file in files.items():
        if year == 2025:
            with file.open(encoding="utf-8-sig") as f:
                divisions = list(csv.DictReader(f))
        else:
            divisions = [r["properties"] for r in json.loads(file.read_text())["features"]]
        stem = f"CED{year % 100}"
        lookup = defaultdict(set)
        for x in divisions:
            lookup[key(x["CTY25NM"]), key(x[stem+"NM"])].add(x[stem+"CD"])
        counties = {c for c, w in lookup}
        used = set()
        for r in dc:
            if r["tier"] != "local" or r["year"] != year or r["is_by_election"]:
                continue
            c, w = key(r["council_slug"]), key(r["ward_slug"])
            if c not in counties:
                continue
            if (year, c, w) == (2026, "essex", "harlowparndontoddbrook"):
                w = "harlowparndontodbrook"  # ONS E58002158
            code, = lookup[c, w]
            if not re.fullmatch("E58[0-9]{6}", code) or code in used or r["gss"] not in (None, "", code):
                raise ValueError(r["ballot_paper_id"])
            used.add(code)
            if not r["gss"]:
                out[r["ballot_paper_id"]] = code
    return out


def trim(rows, dc, keys):
    """Remove verified duplicates and by-elections, including those on polling day."""
    removed = []
    ordinary = {(r["gss"], r["election_date"]) for r in dc if not r["is_by_election"] and r["tier"] == "local"}

    def drop(k, reason, ballot=None):
        if k in rows:
            removed.append((*k, reason, ballot, json.dumps(rows.pop(k))))

    for r in dc:
        k = (r["gss"], r["election_date"])
        if r["tier"] == "local" and r["is_by_election"] and k not in ordinary:
            drop(k, "by-election on ordinary polling day", r["ballot_paper_id"])
    # Lancashire cache assigned the Croston, Mawdesley & Euxton South
    # by-election to Euxton. No ordinary local poll was held on this date.
    if not any(d == "2023-09-14" for _, d in ordinary):
        drop(("E05013077", "2023-09-14"), "wrong ward and by-election",
             "local.chorley.croston-mawdesley-euxton-south.by.2023-09-14")
    for g in ("E05005161", "E05005324"):
        a, b = rows[g, "2010-05-05"], rows[g, "2010-05-06"]
        if any(a["s_"+k] != b["s_"+k] for k in keys):
            raise ValueError(g)
        drop((g, "2010-05-05"), "duplicate of 6 May result")
    return removed
