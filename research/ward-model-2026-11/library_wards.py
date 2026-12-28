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
from library_balances import apply_balance, balances, somerset
from library_lineage import BASE, DOCUMENTS, revisit
from library_extensions import alternatives, check_decision, CE_URL, SUPPLEMENTS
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
        (34, "Odd Rode", "AST1 AST2 AST6 LAW1 LAW2 LAW3 LAW4 ORD1 ORD2 ORD3 ORD5", "Council 4.34"),
        (44, "Wilmslow Lacey Green", "8EA1 8EK1 8EKC", "Council 4.44"),
        (26, "Macclesfield Hurdsfield", "4FC1 4AB1 4AB2 4AB3", "108–109"),
    ],
    "east-riding-of-yorkshire": [
        (3, "Beverley Rural", "AA AB AC AD AE AF AG AI AJ AM AN AO IT GF", "49–51, 85–88"),
        (10, "Derwent Valley", "RA RB RC RG RH RI NE NF ZA ZE ZQ ZZ", "55–59 and draft 59–60"),
        (12, "East Wolds", "AH II IB IC IN IP IG", "49–53"),
        (17, "Howden & Rural", "MA MB MC MD NA NB NC ND NG NJ NK NL NN NO", "57–61"),
        (26, "Weighton & Holme", "ZJ ZO ZP ZU AL NH NI NM ZY", "85–88"),
        (27, "West Wolds", "AK HA HB HH HI HJ HK HL ZB ZC ZD ZF ZG ZH ZI ZK ZL ZM ZN ZR ZS ZT ZV ZW ZX ZZA ZZB ZZC", "46–48 and draft 55"),
        (11, "Driffield", "HC HD HE HF HG", "Driffield"),
        (18, "Mid Holderness", "OA OB OD OF OG OH OI OJ OK OL OM ON OO OP OQ OR OS", "91–94"),
        (21, "Pocklington", "RD RE RF", "Pocklington"),
        (23, "South East Holderness", "OE TA TB TC TD TE TF TG TH TI TJ TK TL TM TN", "91–94"),
        (25, "South West Holderness", "OC VA VB VC VD VE VF", "91–94"),
    ],
}


def matches(folder, council, report, pairs, names):
    if council == "somerset":
        totals = read(STORE / "redrawn_districts.json")[council]["totals"]
        if len(totals) != 93 or sum(totals.values()) != 446702:
            raise ValueError("Check Somerset final recommendations")
        urls = ["https://www.lgbce.org.uk/sites/default/files/" + path for path in (
            "2026-10/somerset_final_recommendations_full_report.pdf",
            "2024-11/c_-_electoral_forecasting_proforma_v6.xlsx")]
        districts = {r["pd"]: (r["old"], r["electors"], None)
                     for r in read(STORE / "redrawn_districts.json")[council]["rows"]}
        assigned = set()
        reconciled = somerset(read(STORE / "redrawn_districts.json")[council]["rows"], totals)
        urls.extend(BASE + path for path in DOCUMENTS[council])
        for name, counts, evidence, number in alternatives(folder, STORE, council, {}, {}, set(), names):
            counts, evidence["scenario"] = revisit(council, name, evidence, districts, counts, assigned)
            extra = []
            if name in reconciled:
                counts = apply_balance(evidence, reconciled[name], districts, partial=True)
                if name == "Bridgwater Kingsdown":
                    extra.append(BASE + "2025-06/councillors_1.zip")
                if name.startswith(("Highbridge", "Burnham")):
                    extra.append(BASE + "2025-06/mp.zip")
            yield name, counts, 1, urls + SUPPLEMENTS[council] + extra, number, evidence, sum(totals.values())
        return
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
    if len(names) != len(table):
        raise ValueError(council)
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
        links = [CE_URL] if section.startswith("Council") else SUPPLEMENTS[council] if "draft" in section else []
        yield name, split, seats, urls + links, number, evidence, total
    assigned = used.copy()
    reconciled = balances(council, districts, table)
    for name, counts, evidence, number in alternatives(folder, STORE, council, table, districts, used, names):
        check_decision(council, number, evidence, districts, counts)
        evidence["scenario"] = False
        links = urls + SUPPLEMENTS[council]
        if "final_paragraphs" not in evidence:
            counts, evidence["scenario"] = revisit(council, number, evidence, districts, counts, assigned)
            links.extend(BASE + path for path in DOCUMENTS[council])
            if number in reconciled:
                core = council == "east-riding-of-yorkshire" and number == 24
                counts = apply_balance(evidence, reconciled[number], districts, partial=core)
                if core:
                    links.append("https://www.pocklington.gov.uk/wp-content/uploads/2023/07/11-Governance-Review-Report.pdf")
                    evidence.update(weighting="retained core", whole_districts="UA UB UC UD".split(), omitted="UE UF UG".split())
            if council == "middlesbrough":
                links.append("https://moderngov.middlesbrough.gov.uk/documents/g7854/Public%20reports%20pack%2016th-Feb-2023%2015.30%20Corporate%20Affairs%20and%20Audit%20Committee.pdf?T=10#page=23")
        yield name, counts, table[number][0], links, number, evidence, total


def build(folder):
    source = STORE / "redrawn_2027_inputs.json"
    if sha256(source) != read(OUT / "redrawn_2027_coverage.json")["inputs_sha256"]:
        raise ValueError("Reviewed inputs have changed")
    # Row numbers were checked against the alphabetical lists for this vintage.
    pins = {
        REPO / "data/identity/wards-2027.json": "23158d85246e669f164545342a916f9c95ad09b97543d39d74dcbe567fff099a",
        STORE / "redrawn_districts.json": "a15afa56c82726921e01b0973b8c9dbd379176c15b15338f68383c81b5b41fde",
        STORE / "old_wards.json": "fc88b50a0247c99c55b5e2448eaa017b69e44b4c3ea55e3503eaba6dd86eec16",
    }
    for path, digest in pins.items():
        if sha256(path) != digest:
            raise ValueError("Recheck report row ordering and inputs " + str(path))
    inputs = read(source)
    ready = inputs["wards"]
    wards = {w["id"]: w for w in read(REPO / "data/identity/wards-2027.json")["wards"] if not w["gss_code"]}
    universe = {x["gss"]: x for x in pd.read_csv(UNIVERSE, dtype=str, keep_default_na=False).to_dict("records")}
    results = collections.defaultdict(list)
    for r in read(ARCHIVE):
        if r["gss"] and r["year"] == 2023 and not r["is_by_election"] and slate(r):
            results[r["gss"]].append(reviewed(r))

    old_wards = read(STORE / "old_wards.json")

    def actual(g, c):
        if c == "somerset":
            row = old_wards[g]
            if row["date"] != "2022-05-05" or row["council"] != "Somerset" or row["votes"] <= 0:
                raise ValueError(g)
            return {"date": row["date"], "cover": 1, "others_stood": row["stood"]["oth"],
                    "shares": row["shares"], "sources": [row["url"]]}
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

    extra, splits, scenarios, additions = {}, {}, {}, []
    documented = {}
    universe_by_council = collections.defaultdict(dict)
    for g, x in universe.items():
        if x["layer"] == "ward":
            universe_by_council[norm(x["council"])][g] = x
    for c, (report, pairs) in (PAIRS | {"somerset": (None, [])}).items():
        local = universe_by_council[norm(c.replace("-", " "))]
        names = dict(enumerate(sorted(w["ward_name"] for w in wards.values() if w["council_slug"] == c), 1))
        for name, counts, seats, urls, number, evidence, total in matches(folder, c, report, pairs, names):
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
            method, cover = "parts", 1.0
            ref = f"Final recommendations, row {number}" if number else "Somerset final recommendations, " + name
            if not evidence:
                g, = weights
                extra[i] = g
                past = prior[g]
                precision = "Inferred single predecessor. Both electorate totals agree, boundaries unverified."
            else:
                if "final_paragraphs" in evidence and not evidence["scenario"]:
                    method = documented[i] = evidence["weighting"]
                    cover = None
                    additions.append(i)
                elif evidence.get("scenario"):
                    method = evidence.get("weighting", "core" if len(weights) == 1 else "equal")
                    scenarios[i] = method
                    cover = None
                else:
                    splits[i] = evidence
                    if (c == "cheshire-east" and number in (34, 44)) or (
                            c == "east-riding-of-yorkshire" and number in (3, 10, 12, 17, 26, 27)):
                        additions.append(i)
                f["d_total_residents"] = sum(float(x["d_total_residents"]) for x in local.values()) * evidence["electors"] / total
                date, = {x["date"] for x in prior.values()}
                past = {"date": date, "cover": 1,
                        "others_stood": sum(weights[g] for g in weights if prior[g]["others_stood"]) >= .5,
                        "shares": {k: sum(weights[g]*prior[g]["shares"][k] for g in weights) for k in KEYS},
                        "sources": sorted({u for row in prior.values() for u in row["sources"] if u})}
                precision = "Inferred polling districts. Both totals agree. Old-ward votes are weighted proxies."
                if cover is None:
                    tier = "Documented inference" if i in documented else "Sensitivity only"
                    precision = f"{tier} ({method}). {evidence['basis'].rstrip('.')}. Exact boundary overlap unknown."
                    past["cover"] = None
            ready[i] = {"ward": name, "council": c, "seats_up": seats, "method": method, "cover": cover,
                        "parts": {g: {"weight": w, "ward": universe[g]["name"]} for g, w in weights.items()},
                        "source": ref + ", and council workbook. " + " ".join(urls),
                        "precision": precision, "district_evidence": evidence,
                        "features": {k: None if isinstance(v, float) and math.isnan(v) else v for k, v in f.items()},
                        "past": past}
    if set(ready) - set(wards) or any(not r["past"] or abs(sum(r["past"]["shares"].values()) - 1) > 1e-6 for r in ready.values()):
        raise ValueError("Invalid ward input")
    if set(ready) != set(wards) or len(scenarios) != 8 or len(documented) != 87 or len(splits) != 20:
        raise ValueError("Check December 2026 ward scope and evidence")
    additions = sorted(additions + list(scenarios))
    if len(additions) != 103:
        raise ValueError("Check additional wards")
    inputs["additions"] = additions
    inputs["documented"] = documented
    inputs["scenarios"] = scenarios
    inputs["inferred_pairs"] = extra
    inputs["inferred_districts"] = splits
    inputs["archive_sha256"] = sha256(ARCHIVE)
    dest = folder / "redrawn.json"
    dest.write_text(json.dumps(inputs, allow_nan=False))
    rep = {"checked": len(ready) - len(extra) - len(splits) - len(scenarios) - len(documented),
           "scenarios": scenarios, "documented": documented, "district_inferences": splits,
           "additional_inferred": extra, "stockton_disagreements": different,
           "remaining": sorted(set(wards)-set(ready)), "sha256": sha256(dest)}
    (folder / "redrawn-check.json").write_text(json.dumps(rep, indent=2))
    print(len(ready), "redrawn wards,", len(rep["remaining"]), "blank. Stockton disagreements:", different)


if __name__ == "__main__":
    import sys
    build(Path(sys.argv[1]))
