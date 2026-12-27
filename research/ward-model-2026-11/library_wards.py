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


def matches(folder, council, report, pairs):
    key = council.replace("-of-", "-")
    doc = folder / "evidence" / (key + ".xlsx")
    sheet = openpyxl.load_workbook(doc, read_only=True, data_only=True)["Electoral data"]
    counts = collections.defaultdict(lambda: [0, 0])
    for row in sheet.iter_rows(min_row=10 if key == "middlesbrough" else 20, max_col=9, values_only=True):
        if row[1] and row[6] and isinstance(row[7], (int, float)):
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
    for number, name, old in pairs:
        seats, n, future = table[number]
        hit = [k for k, (a, b) in counts.items() if a == n and abs(b - future) <= .5]
        if hit != [norm(old)]:
            raise ValueError((council, name, hit))
        yield name, old, seats, urls, number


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

    extra = {}
    for c, (report, pairs) in PAIRS.items():
        for name, old, seats, urls, number in matches(folder, c, report, pairs):
            i, = [k for k, v in wards.items() if v["council_slug"] == c and norm(v["ward_name"]) == norm(name)]
            g, = [g for g, x in universe.items() if norm(x["council"]) == norm(c.replace("-", " ")) and norm(x["name"]) == norm(old)]
            if i in ready or wards[i]["seats_up"] != seats or g in extra.values():
                raise ValueError(i)
            f = features({g: 1.0}, universe)
            ready[i] = {"ward": name, "council": c, "seats_up": seats, "method": "parts", "cover": 1.0,
                        "parts": {g: {"weight": 1.0, "ward": universe[g]["name"]}},
                        "source": f"Final recommendations, row {number}, and council workbook. " + " ".join(urls),
                        "precision": "Inferred single predecessor. Both electorate totals agree, boundaries unverified.",
                        "features": {k: None if isinstance(v, float) and math.isnan(v) else v for k, v in f.items()},
                        "past": actual(g, c)}
            extra[i] = g
    if set(ready) - set(wards) or any(not r["past"] or abs(sum(r["past"]["shares"].values()) - 1) > 1e-6 for r in ready.values()):
        raise ValueError("Invalid ward input")
    inputs["inferred_pairs"] = extra
    inputs["archive_sha256"] = sha256(ARCHIVE)
    dest = folder / "redrawn.json"
    dest.write_text(json.dumps(inputs, allow_nan=False))
    rep = {"checked": len(ready) - len(extra), "additional_inferred": extra, "stockton_disagreements": different,
           "remaining": sorted(set(wards)-set(ready)), "sha256": sha256(dest)}
    (folder / "redrawn-check.json").write_text(json.dumps(rep, indent=2))
    print(len(ready), "redrawn wards,", len(rep["remaining"]), "blank. Stockton disagreements:", different)


if __name__ == "__main__":
    import sys
    build(Path(sys.argv[1]))
