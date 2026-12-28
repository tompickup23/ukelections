"""Research overlays. Keep the supplied candidate counts and codes intact."""
from collections import defaultdict
import csv
import hashlib
import json
import re
from pathlib import Path

DECISION_FILE = Path(__file__).with_name("history_decisions.json")
DECISIONS = json.loads(DECISION_FILE.read_text())


def decision(r, code):
    bid = r["ballot_paper_id"]
    d = DECISIONS[bid]
    rows = [dict(x) for x in r["candidates"]]
    values = [[x[k] for k in ("name", "party_name", "party_ec_id", "votes", "elected")] for x in rows]
    if d["gss"] != code or hashlib.sha256(json.dumps(values).encode()).hexdigest() != d["slate_sha256"]:
        raise ValueError("Recheck changed history " + bid)
    for name, field, before, after in d["changes"]:
        match, = [x for x in rows if x["name"] == name]
        if match[field] != before or field not in ("party_name", "party_ec_id", "votes", "elected"):
            raise ValueError("Invalid correction " + bid)
        match[field] = after
    return dict(r, candidates=rows, source=d["source"])

STOCKTON = "https://www.stockton.gov.uk/article/23067/Election-results"
HARTBURN = "local.stockton-on-tees.hartburn.2023-06-22"
INGLEBY = "local.stockton-on-tees.ingleby-barwick-south.2023-05-04"
# The council includes the words 'Results to be confirmed' above Ingleby.
# Record this explicitly, even though the older secondary source agrees.
COUNTS = {
    HARTBURN: {"Niall Innes": (1733, 1773)},
    INGLEBY: {"Stefan Barnes": (1174, 1171), "James Alexander Irwin": (317, 1017)},
}


# The fingerprint covers every supplied candidate, party code, vote count
# and elected flag. Re-review these decisions if a later source differs.
MAY_REVIEW = {
    "local.cherwell.bicester-west.2026-05-07": ("e900b0c8e5f2c5100c", "Webb-Majnlund 590"),
    "local.kirklees.almondbury.2026-05-07": ("c27e991a266dd0f89c", "Include Gift 532"),
    "local.kirklees.colne-valley-west.2026-05-07": ("c17b2950ad0b8c0364", "Mountfield 559, Taylor 518"),
    "local.kirklees.dewsbury-east.2026-05-07": ("7cf75758dee6d2cdd5", "Heath 364"),
    "local.kirklees.dewsbury-west.2026-05-07": ("75eaf076df7f37688c", "Bramwell 2563"),
    "local.kirklees.kirkburton.2026-05-07": ("ec31fb76096f603efe", "Include both Smith counts, 2071 and 151"),
    "local.manchester.chorlton.2026-05-07": ("1e17b0de1938009e3a", "Carter 295, Garcia de Bustos 147"),
    "local.salford.eccles.2026-05-07": ("34688a0f42cfcd062c", "Laing 875, Reygan 338"),
    "local.wigan.worsley-mesnes.2026-05-07": ("713cabfb79e59c34ab", "O'Neill 847, Odukoya 101"),
}
COUNTS.update({
    "local.kirklees.colne-valley-west.2026-05-07": {"Julia Claire Mountfield": (518, 559)},
    "local.kirklees.dewsbury-east.2026-05-07": {"Carolyn Heath": (354, 364)},
    "local.kirklees.dewsbury-west.2026-05-07": {"Tanisha Bramwell": (2536, 2563)},
})


def declaration(r):
    if r["ballot_paper_id"] in (HARTBURN, INGLEBY):
        return STOCKTON
    if r["ballot_paper_id"] == "local.salford.eccles.2026-05-07":
        return "https://www.salford.gov.uk/your-council/elections-and-voting/election-results/archived-results/election-results-7-may-2026/"
    return r["source"]


def reviewed(r):
    bid = r["ballot_paper_id"]
    if bid in MAY_REVIEW:
        values = [(x["name"], x["party_ec_id"], x["votes"], int(x["elected"])) for x in r["candidates"]]
        if hashlib.sha256(json.dumps(values).encode()).hexdigest()[:18] != MAY_REVIEW[bid][0]:
            raise ValueError("Review updated slate " + bid)
    changes = COUNTS.get(r["ballot_paper_id"])
    if not changes:
        return r
    rows = [dict(x) for x in r["candidates"]]
    for name, (before, after) in changes.items():
        match, = [c for c in rows if c["name"] == name]
        if match["votes"] != before:
            raise ValueError("Check the updated source for " + r["ballot_paper_id"])
        match["votes"] = after
    return dict(r, candidates=rows, source=declaration(r))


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
