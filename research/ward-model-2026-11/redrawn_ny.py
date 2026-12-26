"""North Yorkshire's 87 new divisions as shares of its 89 old ones, from the council's polling district review.

    uv run python redrawn_ny.py <text of the review>      # writes the rows to the store
    uv run python redrawn_ny.py                           # builds the parts from the stored rows

Source: North Yorkshire Council, Interim review 2026, initial proposals (July 2026): for each new division, each
polling district with its code at 1 February 2024 and its number of electors. The first three letters of that code
name the constituency and the old division; the letters run alphabetically by old division in each constituency.
PREFIX below states the reading and check() tests it against the council's own sentences on each new division.
A merged district gets one printed count. Where its old districts lie in different old divisions the split is not
printed, so its electors stay in the total but in no part (REDRAWN_SPEC.md). No count is estimated.
"""
from __future__ import annotations

import collections
import json
import re
import sys

from common import OUT, sha256
from redrawn_backtest_build import STORE
from redrawn_leap import norm

ROWS = STORE / "north_yorkshire_rows.json"
CODE = r"(?:HK|RN|SR|SW|SE|TM|WE)[A-Z]{2,3}\d?"
PREFIX = {
    "HKA": "Bilton & Nidd Gorge", "HKB": "Bilton Grange & New Park", "HKC": "Boroughbridge & Claro", "HKD": "Coppice Valley & Duchy", "HKE": "Fairfax & Starbeck",
    "HKF": "Harlow & St. Georges", "HKG": "High Harrogate & Kingsley", "HKH": "Killinghall, Hampsthwaite & Saltergate", "HKI": "Knaresborough East", "HKJ": "Knaresborough West",
    "HKK": "Oatlands & Pannal", "HKL": "Stray, Woodlands & Hookstone", "HKM": "Valley Gardens & Central Harrogate",
    "RNA": "Catterick Village & Brompton-on-Swale", "RNB": "Great Ayton", "RNC": "Hipswell & Colburn", "RND": "Hutton Rudby & Osmotherley", "RNE": "Leyburn & Middleham",
    "RNF": "Morton-on-Swale & Appleton Wiske", "RNG": "North Richmondshire", "RNH": "Northallerton North & Brompton", "RNI": "Northallerton South", "RNJ": "Richmond",
    "RNK": "Romanby", "RNL": "Scotton & Lower Wensleydale", "RNM": "Stokesley", "RNN": "Upper Dales",
    "SEA": "Barlby & Riccall", "SEB": "Brayton & Barlow", "SEC": "Camblesforth & Carlton", "SED": "Cawood & Escrick", "SEE": "Cliffe & North Duffield",
    "SEF": "Monk Fryston & South Milford", "SEG": "Osgoldcross", "SEH": "Selby East", "SEI": "Selby West", "SEJ": "Sherburn in Elmet", "SEK": "Thorpe Willoughby & Hambleton",
    "SRA": "Aire Valley", "SRB": "Bentham & Ingleton", "SRD": "Mid Craven", "SRE": "Glusburn, Cross Hills & Sutton-in-Craven", "SRF": "Masham & Fountains", "SRG": "Pateley Bridge & Nidderdale",
    "SRH": "Ripon Minster & Moorside", "SRI": "Ripon Ure Bank & Spa", "SRJ": "Settle & Penyghent", "SRK": "Skipton East & South", "SRL": "Skipton North & Embsay-with-Eastby",
    "SRM": "Skipton West & West Craven", "SRN": "Washburn & Birstwith", "SRO": "Wathvale & Bishop Monkton", "SRP": "Wharfedale",
    "SWA": "Castle", "SWB": "Cayton", "SWC": "Danby & Mulgrave", "SWD": "Derwent Valley & Moor", "SWE": "Eastfield", "SWF": "Esk Valley & Coast", "SWG": "Falsgrave & Stepney",
    "SWH": "Newby", "SWI": "Northstead", "SWJ": "Scalby & the Coast", "SWK": "Seamer", "SWL": "Weaponness & Ramshill", "SWM": "Whitby Streonshalh", "SWN": "Whitby West", "SWO": "Woodlands",
    "TMA": "Aiskew & Leeming", "TMB": "Amotherby & Ampleforth", "TMC": "Bedale", "TMD": "Filey", "TME": "Helmsley & Sinnington", "TMF": "Hillside & Raskelf", "TMG": "Hunmanby & Sherburn",
    "TMH": "Kirkbymoorside & Dales", "TMI": "Malton", "TMJ": "Norton", "TMK": "Pickering", "TML": "Sheriff Hutton & Derwent", "TMM": "Sowerby & Topcliffe", "TMN": "Thirsk", "TMO": "Thornton Dale & Wolds",
    "WEA": "Appleton Roebuck & Church Fenton", "WEB": "Boroughbridge & Claro", "WEC": "Easingwold", "WED": "Hillside & Raskelf", "WEE": "Huby & Tollerton", "WEF": "Ouseburn",
    "WEG": "Spofforth with Lower Wharfedale & Tockwith", "WEH": "Tadcaster", "WEI": "Wathvale & Bishop Monkton"}

# Counts printed on a line of their own, or that miss the document's own sum by a few, were read by eye. They are
# kept with the rows, outside git, as the council states no open licence.
BY_EYE = STORE / "north_yorkshire_by_eye.json"


def triple(line):
    """Electors = postal voters + voters in person: the document's own check on a count."""
    x = [int(a.replace(",", "")) for a in re.findall(r"(?<![\w,.])\d{1,3}(?:,?\d{3})*(?![\w,.])", line)]
    for i in range(len(x) - 2):
        if x[i] > 0 and x[i] == x[i + 1] + x[i + 2]:
            return x[i]
    n = r"(\d{1,3}(?:,?\d{3})*)"
    m = re.search(rf"(?:Yes|No)\s+{n}\s+{n}\s+{n}(?!\S)", line)
    return int(m[1].replace(",", "")) if m else None


def parse(path):
    lines = open(path, errors="replace").read().split("\n")
    names = {}
    for l in lines:
        m = re.match(r"\s*(\d+)\.\s+(.*?)\s*\.{4,}", l)
        if m and int(m[1]) <= 87:
            names[int(m[1])] = m[2]
    out = {n: {"division": v, "changes": [], "rows": []} for n, v in names.items()}
    div = mode = None
    before = ""
    for l in lines:
        if "...." in l:
            continue
        above, before = before, l if l.strip() else before
        m = re.match(r"\s*(?:\S*vision Name)?\s+(\d+)\.\s+(.*\S)", l)
        if m and int(m[1]) in names and norm(m[2]) == norm(names[int(m[1])]):
            div, mode = int(m[1]), None
            continue
        if div is None:
            continue
        d = out[div]
        if "Changes due to LGBCE" in l:
            mode = "changes"
            d["changes"].append((above.strip() + " " if re.search("division|part", above) else "") + l.split("review", 1)[1].strip())
            continue
        if re.match(r"\s*(Proposed|Polling|Propose)", l):
            mode = None
        m = re.match(rf"\s{{0,12}}({CODE})\s+({CODE})(?!\S)", l)
        if m:
            mode = None
            d["rows"].append({"new": m[1], "old": m[2], "electors": triple(l)})
        elif mode and l.strip():
            d["changes"][-1] += " " + l.strip()
        elif triple(l) and d["rows"]:
            d["rows"].append({"new": None, "old": None, "electors": triple(l)})
    ROWS.write_text(json.dumps(out, indent=1))


def main():
    if len(sys.argv) > 1:
        parse(sys.argv[1])
    eye = json.loads(BY_EYE.read_text())
    D = json.loads(ROWS.read_text())
    old = {norm(v["ward"]): (g, v["ward"]) for g, v in json.loads((STORE / "old_wards.json").read_text()).items() if v["council"] == "North Yorkshire"}
    code = {p: old[norm(n)] for p, n in PREFIX.items()}
    assert {g for g, _ in code.values()} == {g for g, _ in old.values()}, "an old division has no code prefix"
    parts, notes = {}, {}
    for d in D.values():
        groups, cur = collections.OrderedDict(), None
        for r in d["rows"]:
            if r["new"]:
                cur = r["new"]
                g = groups.setdefault(cur, {"old": [], "counts": []})
                g["old"].append(r["old"])
            if r["electors"]:
                groups[cur]["counts"].append(r["electors"])
        total, known, unknown, blank = 0, collections.Counter(), 0, []
        for new, g in groups.items():
            whole = {code[o[:3]][0] for o in g["old"]}
            if not g["counts"] and f"{d['division']}|{new}" in eye:
                g["counts"] = [eye[f"{d['division']}|{new}"]]
            if not g["counts"]:
                blank.append(new)
            total += sum(g["counts"])
            if len(whole) == 1:
                known[next(iter(whole))] += sum(g["counts"])
            else:
                unknown += sum(g["counts"])
        parts[d["division"]] = {"electors": total, "unknown": unknown, "parts": dict(known), "old": sorted({code[o[:3]][0] for g in groups.values() for o in g["old"]}), "blank": blank}
        said = " ".join(d["changes"])
        said = norm(said.replace("Sherriff", "Sheriff").replace("Kinglsey", "Kingsley").replace("Wharfdale", "Wharfedale"))
        words = set(said.split())
        used = {code[o[:3]][1] for g in groups.values() for o in g["old"]}
        notes[d["division"]] = sorted(n for n in used if not set(norm(n).split()) <= words)
    p = STORE / "north_yorkshire_parts.json"
    p.write_text(json.dumps(parts, indent=1))
    cover = {n: sum(v["parts"].values()) / v["electors"] if v["electors"] else 0 for n, v in parts.items()}
    rep = {"divisions": len(parts), "electors": sum(v["electors"] for v in parts.values()), "electors_in_no_part": sum(v["unknown"] for v in parts.values()),
           "all_known": sum(c == 1 for c in cover.values()), "built_at_80": sum(c >= .8 for c in cover.values()), "below_80": {n: round(c, 3) for n, c in cover.items() if c < .8},
           "districts_with_no_count": {n: v["blank"] for n, v in parts.items() if v["blank"]}, "old_divisions_used_but_not_named_in_the_councils_sentence": {n: v for n, v in notes.items() if v}}
    print(json.dumps(rep, indent=1))
    return parts


if __name__ == "__main__":
    main()
