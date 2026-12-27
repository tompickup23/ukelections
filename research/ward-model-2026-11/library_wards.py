"""Extend the reviewed redrawn inputs without replacing the original trial or its inputs."""
import collections
import json
import math
import re
from pathlib import Path

import openpyxl
import pandas as pd

from common import OUT, REPO, UNIVERSE, sha256
from election_library import ARCHIVE, HOME, KEYS, read, slate
from library_reconcile import COUNTS, INGLEBY, reviewed
from redrawn_leap import norm
from redrawn_parts import features

STORE = HOME / "redrawn-2026-12"
# Report table number, new ward, existing ward. These are explicitly proposed
# links to test, not facts inferred by a nearest-name or nearest-count join.
PAIRS = {
    "canterbury": ("cant", [
        (5, "Chestfield & South Tankerton", "Chestfield"),
        (12, "Little Stour & Adisham", "Little Stour & Adisham"),
        (13, "Nailbourne", "Nailbourne"), (16, "Seasalter", "Seasalter"),
        (20, "Swalecliffe", "Swalecliffe")]),
    "cheshire-east": ("rep/ce", [(25, "Macclesfield East", "Macclesfield East")]),
    "east-riding-of-yorkshire": ("rep/er", [
        (1, "Anlaby with Anlaby Common", "Tranby"), (14, "Goole North & Hook", "Goole North"),
        (15, "Goole South", "Goole South"), (16, "Hessle", "Hessle"),
        (19, "North Holderness", "North Holderness"),
        (22, "Snaith & Marshland", "Snaith, Airmyn, Rawcliffe and Marshland"),
        (28, "Willerby & Kirk Ella", "Willerby & Kirk Ella")]),
    "middlesbrough": ("rep/mi", [
        (3, "Ayresome & Newport", "Newport"), (9, "Hemlington", "Hemlington"),
        (11, "Linthorpe East", "Park"), (12, "Linthorpe West", "Linthorpe")]),
}


# LGBCE final report row, new ward, council polling districts, report paragraphs.
# These are hypotheses constrained by the text, not an unrestricted subset sum.
DISTRICTS = {
    "canterbury": [
        (4, "Chartham & Stone Street", "RCS1 RCS2 RCS3 RCS4 RCS5 RCS6 RCS7", "106–108"),
        (11, "Hersden with Westbere", "RS5 RS7 RS8", "74–75"),
        (19, "Sturry", "RS1 RS2 RS3 RS4 RS6", "74–75"),
    ],
    "cheshire-east": [
        (2, "Alsager", "2GDT ALEA ALEB ALEC ALED ALEE ALEF ALEG LAWT", "60–62"),
        (17, "Disley", "4FA1 4FB1 4FB2 4FB6 4FD1 4FD7", "Disley"),
        (22, "Knutsford", "3BA1 3BAR 3BART 3BAT 3BB1 3BBR 3BC1 3BD1 3BDT 3BE1 3BF1 3BF2 3CMT 3CVT", "84–88"),
        (26, "Macclesfield Hurdsfield", "4FC1 4AB1 4AB2 4AB3", "108–109"),
    ],
    "east-riding-of-yorkshire": [
        (11, "Driffield", "HC HD HE HF HG", "Driffield"),
        (18, "Mid Holderness", "OA OB OD OF OG OH OI OJ OK OL OM ON OO OP OQ OR OS", "91–94"),
        (21, "Pocklington", "RD RE RF", "Pocklington"),
        (23, "South East Holderness", "OE TA TB TC TD TE TF TG TH TI TJ TK TL TM TN", "91–94"),
        (25, "South West Holderness", "OC VA VB VC VD VE VF", "91–94"),
    ],
}


def matches(folder, council, report, pairs):
    key = council.replace("-of-", "-")
    doc = folder / "evidence" / (key + ".xlsx")
    sheet = openpyxl.load_workbook(doc, read_only=True, data_only=True)["Electoral data"]
    districts = {}
    counts = collections.defaultdict(lambda: [0, 0])
    for row in sheet.iter_rows(min_row=10 if key == "middlesbrough" else 20, max_col=9, values_only=True):
        if row[1] and row[6] and isinstance(row[7], (int, float)):
            if row[1] in districts:
                raise ValueError("Duplicate polling district")
            districts[row[1]] = (row[6].strip(), row[7], row[8])
            for i in (0, 1):
                counts[norm(row[6])][i] += row[7 + i] or 0
    text = (STORE / "text" / (report + ".txt")).read_text()
    links = (STORE / "text/rep" / (key + ".links")).read_text().splitlines()
    urls = ["https://www.lgbce.org.uk" + next(x.strip() for x in links if ext in x and "2023-04" not in x) for ext in (".xlsx", "report")]
    table = {}
    for line in text.splitlines():
        m = re.match(r"^\s*(\d{1,2})\s+.*?\b(\d)\s+([\d,]+)\s+[\d,]+\s+-?\d+%\s+([\d,]+)", line)
        if m:
            table[int(m[1])] = tuple(int(x.replace(",", "")) for x in m.groups()[1:])
    total = int(re.search(r"Totals\s+\d+\s+([\d,]+)", text)[1].replace(",", ""))
    if sum(n for _, n, _ in table.values()) != total:
        raise ValueError("Incomplete final report table " + council)
    used = set()
    for number, name, old in pairs:
        seats, n, future = table[number]
        hit = [k for k, (a, b) in counts.items() if a == n and abs(b - future) <= .5]
        if hit != [norm(old)]:
            raise ValueError((council, name, hit))
        used.update(d for d, (ward, _, _) in districts.items() if norm(ward) == norm(old))
        yield name, {old: n}, seats, urls, number, None, total
    for number, name, ids, section in DISTRICTS.get(council, []):
        seats, n, future = table[number]
        units = ids.split()
        if len(set(units)) != len(units) or used.intersection(units):
            raise ValueError("Polling district allocated twice " + name)
        used.update(units)
        split = collections.Counter()
        for d in units:
            old, count, _ = districts[d]
            if count > 0:
                split[old] += count
        if sum(split.values()) != n or sum(districts[d][2] for d in units) != future:
            raise ValueError("Report and workbook disagree " + name)
        evidence = {"section": section, "districts": units, "electors": n, "projected": future}
        yield name, split, seats, urls, number, evidence, total


def build(folder):
    source = STORE / "redrawn_2027_inputs.json"
    if sha256(source) != read(OUT / "redrawn_2027_coverage.json")["inputs_sha256"]:
        raise ValueError("Reviewed inputs have changed")
    inputs = read(source)
    ready = inputs["wards"]
    wards = {w["id"]: w for w in read(REPO / "data/identity/wards-2027.json")["wards"] if not w["gss_code"]}
    universe = {x["gss"]: x for x in pd.read_csv(UNIVERSE, dtype=str, keep_default_na=False).to_dict("records")}
    results = collections.defaultdict(list)
    for r in read(ARCHIVE):
        if r["gss"] and r["year"] == 2023 and not r["is_by_election"] and slate(r):
            results[r["gss"]].append(reviewed(r))

    def actual(g, c):
        r, = results[g]
        if r["council_slug"] != c:
            raise ValueError("Mismatch " + g)
        s, stood = slate(r)
        return {"date": r["election_date"], "cover": 1, "others_stood": stood["oth"], "shares": s,
                "sources": [r["source"], "https://candidates.democracyclub.org.uk/elections/" + r["ballot_paper_id"] + "/"]}

    # Carry the current seat list through a change to the order parser.
    for i, w in ready.items():
        w["seats_up"] = wards[i]["seats_up"]
    # Compare all existing Stockton results without silently changing any.
    different = []
    for i, w in ready.items():
        if w["council"] != "stockton-on-tees":
            continue
        g, = w["parts"]
        p = actual(g, w["council"])
        if results[g][0]["ballot_paper_id"] in COUNTS:
            if max(abs(w["past"]["shares"][k] - p["shares"][k]) for k in KEYS) > 1e-6:
                raise ValueError("Stockton council and secondary shares differ")
            w["past"] = p
            if results[g][0]["ballot_paper_id"] == INGLEBY:
                w["past"]["note"] = "Council page says results to be confirmed."
        elif not w["past"]:
            w["past"] = p
        elif max(abs(w["past"]["shares"][k] - p["shares"][k]) for k in KEYS) > 1e-6:
            different.append(i)

    extra, splits = {}, {}
    universe_by_council = collections.defaultdict(dict)
    for g, x in universe.items():
        if x["layer"] == "ward":
            universe_by_council[norm(x["council"])][g] = x
    for c, (report, pairs) in PAIRS.items():
        local = universe_by_council[norm(c.replace("-", " "))]
        for name, counts, seats, urls, number, evidence, total in matches(folder, c, report, pairs):
            i, = [k for k, v in wards.items() if v["council_slug"] == c and norm(v["ward_name"]) == norm(name)]
            if i in ready or wards[i]["seats_up"] != seats:
                raise ValueError(i)
            weights = {}
            for old, count in counts.items():
                choices = [g for g, x in local.items() if norm(x["name"]) == norm(old)]
                if len(choices) != 1 or choices[0] in weights:
                    raise ValueError((c, name, old, choices))
                weights[choices[0]] = count / sum(counts.values())
            f = features(weights, universe)
            prior = {g: actual(g, c) for g in weights}
            if not evidence:
                g, = weights
                extra[i] = g
                past = prior[g]
                precision = "Inferred single predecessor. Both electorate totals agree, boundaries unverified."
            else:
                splits[i] = evidence
                f["d_total_residents"] = sum(float(x["d_total_residents"]) for x in local.values()) * evidence["electors"] / total
                date, = {x["date"] for x in prior.values()}
                past = {"date": date, "cover": 1,
                        "others_stood": sum(weights[g] for g in weights if prior[g]["others_stood"]) >= .5,
                        "shares": {k: sum(weights[g]*prior[g]["shares"][k] for g in weights) for k in KEYS},
                        "sources": sorted({u for row in prior.values() for u in row["sources"] if u})}
                precision = "Inferred polling districts. Both totals agree. Old-ward votes are weighted proxies."
            ready[i] = {"ward": name, "council": c, "seats_up": seats, "method": "parts", "cover": 1.0,
                        "parts": {g: {"weight": w, "ward": universe[g]["name"]} for g, w in weights.items()},
                        "source": f"Final recommendations, row {number}, and council workbook. " + " ".join(urls),
                        "precision": precision, "district_evidence": evidence,
                        "features": {k: None if isinstance(v, float) and math.isnan(v) else v for k, v in f.items()},
                        "past": past}
    if set(ready) - set(wards) or any(not r["past"] or abs(sum(r["past"]["shares"].values()) - 1) > 1e-6 for r in ready.values()):
        raise ValueError("Invalid ward input")
    inputs["inferred_pairs"] = extra
    inputs["inferred_districts"] = splits
    inputs["archive_sha256"] = sha256(ARCHIVE)
    dest = folder / "redrawn.json"
    dest.write_text(json.dumps(inputs, allow_nan=False))
    rep = {"checked": len(ready) - len(extra) - len(splits), "district_inferences": splits, "additional_inferred": extra, "stockton_disagreements": different,
           "remaining": sorted(set(wards)-set(ready)), "sha256": sha256(dest)}
    (folder / "redrawn-check.json").write_text(json.dumps(rep, indent=2))
    print(len(ready), "redrawn wards,", len(rep["remaining"]), "blank. Stockton disagreements:", different)


if __name__ == "__main__":
    import sys
    build(Path(sys.argv[1]))
