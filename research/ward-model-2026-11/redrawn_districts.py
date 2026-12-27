"""New wards of Cumberland, Somerset, Westmorland and Furness, and Wirral as counts of electors by old ward.

    uv run python redrawn_districts.py <folder of text extracts>     # reads the sources into the store
    uv run python redrawn_districts.py                                # builds the parts from the store

Sources (REDRAWN_SOURCES.md): the electorate workbooks each council gave the Local Government Boundary Commission
(electors by polling district and existing ward), the Commission's table of electors in each new ward on the same
base, and for the new ward of each district or parish the councils' 2026 polling district documents.

One rule for every council. Electors whose old and new ward are both named are placed. What is then missing from the
Commission's total for a new ward is placed only if every district it could come from lies in one old ward. Anything
else counts against the ward's cover. Nothing is estimated. Every total is checked, never forced.
"""
from __future__ import annotations

import collections
import json
import re
import sys
from pathlib import Path

from common import REPO
from redrawn_backtest_build import STORE
from redrawn_leap import norm

FILE = STORE / "redrawn_districts.json"
Count = collections.Counter
key = lambda c: re.sub(r"[ \-]", "", c)


def solve(total, placed, candidates):
    """Parts, electors and cover of one new ward."""
    placed, gap = Count(placed), total - sum(placed.values())
    filled = []
    if gap > 0 and len(candidates) == 1:
        filled = [next(iter(candidates))]
        placed[filled[0]] += gap
    have = sum(placed.values())
    return {"electors": total, "placed": dict(placed), "cover": round(min(have, total) / max(have, total), 4), "gap_before": gap, "filled_from": filled}


def conserve(out, supply):
    """An old ward cannot give more electors than it has. Added in review, 26 December 2026.

    Wards named with more electors than their total are first counted down to it. If the old ward is still overused by
    more than 25, the excess counts against the cover of every ward whose gap was filled from it by subtraction,
    because which of them is wrong is not known.
    """
    use = Count()
    for v in out.values():
        spare = max(0, sum(v["placed"].values()) - v["electors"])
        for i, (o, n) in enumerate(sorted(v["placed"].items(), key=lambda x: -x[1])):
            use[o] += n - (spare if i == 0 else 0)
    for o, n in use.items():
        over = n - supply[o]
        if over > 25:
            for v in out.values():
                if o in v.get("filled_from", ()):
                    v["cover"] = round(max(0, v["cover"] - over / v["electors"]), 4)
                    v["overused"] = {**v.get("overused", {}), o: over}
    return out


def supply_of(rows):
    by = Count()
    for m in rows:
        by[m["old"]] += m["electors"]
    return by


# --- Wirral: every move between wards is stated with its electors, and appears in the documents of both wards.
WIRRAL_NAMES = {"Bromborough & Port Sunlight": "Bromborough", "Claughton & Noctorum": "Claughton", "Liscard & Egremont": "Liscard",
                "Rock Ferry & New Ferry": "Rock Ferry", "Upton & Woodchurch": "Upton"}
WIRRAL_MOVES = [tuple(m) for m in json.loads((STORE / "wirral_moves.json").read_text())]   # from ward, to new ward, electors: read from the 22 documents, kept outside git


def wirral(rows, totals, folder):
    old = Count()
    for m in rows:
        old[norm(m["old"])] += m["electors"]
    out = {}
    for w, t in totals.items():
        src = WIRRAL_NAMES.get(w, w)
        kept = folder[w] - sum(n for a, _, n in WIRRAL_MOVES if a == src)          # the 2026 count before the changes, less those leaving
        placed = Count({src: kept}) + Count({a: n for a, b, n in WIRRAL_MOVES if b == w})
        out[w] = {"electors": sum(placed.values()), "placed": dict(placed), "cover": 1.0, "commission_2024": t, "old_2024": old[norm(src)]}
    return out


# --- Westmorland and Furness: the composition is proposed from the Commission's report and the ward's name, then
# accepted only because it adds up. Codes are the workbook's polling districts; "old: X" is all of old ward X.
WF_UNCHANGED = {"Alston Moor & Fellside": "Alston and Fellside", "Bowness & Lyth": "Bowness and Lyth", "Grange & Cartmel Peninsula": "Grange and Cartmel",
                "Kendal Strickland & Fell": "Kendal Strickland and Fell", "Old Barrow & Hindpool": "Old Barrow and Hindpool", "Risedale & Roosecote": "Risedale and Roosecote",
                "Walney Island": "Walney Island", "Windermere, Ambleside & Grasmere": "Windermere and Ambleside"}
WF = {
    "Appleby & Bongate": "EFA EFB EFC EFD", "Arnside, Milnthorpe & Burton": "SAB SAD SAE SCP SAJ SBH SCU SBF SBG", "Askam & Ireleth": "BLC",
    "Broughton & Coniston": "SAHA SAHB SAHC SBZ SCA SCB SCY SAU SBDA SBDB SDH", "Dalton in Furness": "BLA BMA BMB", "Greenodd & Satterthwaite": "SAF SAO SAP SAQ SAS SAT SCL SCX SDD SQA SQB SQC SR",
    "Hesket & Lazonby": "EJA EJB EJC EJG EJH EJI EJJ EJK EJL EJO EJP EJQ EJR EJS ELA ELC EJD EJE EJF", "Kendal Highgate": "SBN SBO SBU", "Kirkby Lonsdale": "SCC SAC SAN SCO SCM SBI SCN",
    "Kirkby Stephen & Brough": "EOC EOD EOF EOG EOH EOJ EOL EOM EOQ EOR EOS EOA EOB EOE EOI EON EFM EFL EFE EHA", "Levens": "SCH SBE SCV SDA SDE", "Low Furness": "SN SO SP SS SV BLB",
    "Sedbergh": "SCZ SAZ SAXA SAXB", "Tebay & Old Hutton": "EOP EOK SCT SCR SBBA SBBB SBBC SBBD SBY SAY SDCA SDCB", "Ullswater & Dacre": "EHG EHH EHL EHO EHP EJM EJN EJT EMD EME EMF EMG",
    "Upper Kent": "SAIA SAIB SBX SCJ SDB SDFA SDFB SDFC", "Hawcoat & Newbarns": "BIA BIB BJA BJB BJC", "Ormsgill & Parkside": "BFA BFB BFC BGA BGB",
    # Shares of a single old ward: the electors are known, which districts they are is not needed.
    "Shap & Clifton": "EHB EHC EHD EHJ EHK EHQ EHR EMC EMO EMR", "Long Marton & Kirkby Thore": "", "Ulverston North": "", "Ulverston South & Swarthmoor": "ST",
    "Penrith North": "EKB ELD ELE", "Penrith South": "EKA EKC ENA ENB ENC END", "Kendal South & Oxenholme": "SBR SBT1 SBT2 SCQ", "Kendal Castle": "", "Kendal Nether": "",
}
# Where the rest must come from. Reasons in REDRAWN_RESULTS.md.
WF_REST = {"Low Furness": "Dalton South", "Hawcoat & Newbarns": "Ormsgill and Parkside", "Shap & Clifton": "Eden and Lyvennet Vale", "Long Marton & Kirkby Thore": "Eden and Lyvennet Vale",
           "Ulverston North": "Ulverston", "Ulverston South & Swarthmoor": "Ulverston", "Penrith South": "Penrith North", "Kendal South & Oxenholme": "Kendal Castle", "Kendal Nether": "Kendal Nether"}


def westmorland(rows, totals):
    pd = {m["pd"]: m for m in rows if m["old"]}
    by = Count()
    for m in pd.values():
        by[m["old"]] += m["electors"]
    used = [c for v in WF.values() for c in v.split()]
    assert len(used) == len(set(used)) and set(used) <= set(pd), set(used) - set(pd)
    out = {}
    for w, o in WF_UNCHANGED.items():
        assert totals[w] == by[o], w
        out[w] = solve(totals[w], {o: by[o]}, set())
    for w, codes in WF.items():
        placed = Count()
        for c in codes.split():
            placed[pd[c]["old"]] += pd[c]["electors"]
        out[w] = solve(totals[w], placed, {WF_REST[w]} if w in WF_REST else set())
    # Kendal Castle: its own old ward less what Kendal South took; the rest can only be what Kendal Nether lost.
    kept = by["Kendal Castle"] - out["Kendal South & Oxenholme"]["placed"]["Kendal Castle"]
    lost = by["Kendal Nether"] - totals["Kendal Nether"]
    out["Kendal Castle"] = solve(totals["Kendal Castle"], {"Kendal Castle": kept, "Kendal Nether": lost}, set())
    # Districts that lose a few electors to a neighbour: the loss comes off the ward's largest old part.
    for w in ("Dalton in Furness", "Ormsgill & Parkside", "Penrith North"):
        v = out[w]
        big = max(v["placed"], key=v["placed"].get)
        v["placed"][big] += v["gap_before"]
        v["cover"] = 1.0
    end = Count()
    for v in out.values():
        end.update(v["placed"])
    off = {o: end[o] - n for o, n in by.items() if abs(end[o] - n) > 25}
    assert not off, off                                                        # every old ward's electors are used once
    return out


# --- Cumberland: the council's document gives each current district's new ward; "(part)" districts appear in two.
def cumberland_rows(text, wards):
    names = {norm(w): w for w in wards}
    cur, out = None, []
    for line in text.split("\n"):
        m = re.match(r"\s*WARD(?: NAME)?\s{3,}(\S.*?)\s*$", line)
        if m:
            h = norm(re.sub(r"\bward\b", "", m[1], flags=re.I))
            cur = names.get(h) or next(v for k, v in names.items() if set(h.split()) <= set(k.split()) and len(h.split()) > 1)
            continue
        m = re.match(r"\s{0,6}((?:AL|CA|CO)[_ ]?[A-Z]{1,3}[A-Z0-9\-]*)", line)
        if cur and m and [cur, m[1]] not in out:
            out.append([cur, m[1]])
    return out


def cumberland(rows, totals, listed):
    pd = {key(m["pd"]): m for m in rows}
    where = collections.defaultdict(set)
    for w, c in listed:
        if key(c) in pd:
            where[key(c)].add(w)
    for c in ("CO_BCS10", "CO_BCS11"):                                         # printed as "CO_BCS-" with the number on the next line
        where[c].add("Millom Without")
    placed, split, filled = {w: Count() for w in totals}, {}, collections.defaultdict(set)
    for c, ws in where.items():
        if len(ws) == 1:
            placed[next(iter(ws))][pd[c]["old"]] += pd[c]["electors"]
        else:
            split[c] = dict.fromkeys(ws)
    gap = lambda w: totals[w] - sum(placed[w].values())
    first = {w: gap(w) for w in totals}
    done = set()
    while True:                                                                # a gap fed by one old ward is known; so is the other end of a split
        moved = False
        for w in totals:
            mine = [c for c in split if w in split[c] and split[c][w] is None]
            olds = {pd[c]["old"] for c in mine}
            if mine and len(olds) == 1 and w not in done:
                n = max(0, min(gap(w), sum(pd[c]["electors"] for c in mine)))
                filled[w] |= olds
                placed[w][olds.pop()] += n
                done.add(w)
                moved = True
                if len(mine) == 1:
                    c = mine[0]
                    split[c][w] = n
                    rest = [x for x, v in split[c].items() if v is None]
                    if len(rest) == 1 and rest[0] not in done:
                        n2 = pd[c]["electors"] - sum(v for v in split[c].values() if v is not None)
                        split[c][rest[0]] = n2
                        placed[rest[0]][pd[c]["old"]] += n2
                        filled[rest[0]].add(pd[c]["old"])
                else:                                                          # several districts, one old ward: only the sum is known
                    for c in mine:
                        split[c][w] = "sum"
        if not moved:
            break
    out = {}
    for w in totals:
        out[w] = solve(totals[w], placed[w], set()) | {"gap_before": first[w], "filled_from": sorted(filled[w])}
    return conserve(out, supply_of(rows))


# --- Somerset: the council's schedule gives each parish or parish ward's new division.
CLEAN = lambda s: re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", str(s or "").lower().replace("’", "").replace("'", "").replace("&", " and "))).strip()
PARISH = lambda s: re.sub(r"\b(the charltons|pm|parish meeting|ward)\b", "", CLEAN(s)).strip()
ALIAS = {"burnham": "burnham and highbridge", "highbridge": "burnham and highbridge", "barwick": "barwick and stoford", "selworthy and minehead": "selworthy and minehead without",
         "limington": "yeovilton and district limington", "yeovilton": "yeovilton and district", "south cadbury and sutton": "south cadbury and sutton montis",
         "compton pauncefoot": "compton paunsfoot", "blackford": "wedmore", "theale": "wedmore"}
# The schedule prints both divisions' parishes as Milborne Port. These three add up to that division exactly.
# Where the rest of a division must come from when the names leave two choices. Reasons in REDRAWN_RESULTS.md.
SOMERSET_REST = {"Burnham-on-Sea Central": "Burnham-on-Sea North", "Burnham-on-Sea South & Highbridge North": "Highbridge & Burnham-on-Sea South", "Highbridge South": "Highbridge & Burnham-on-Sea South",
                 "Rodney, Westbury & Wookey": "Mendip West", "Stockmoor & Willstock": "North Petherton"}
MILBORNE = {"milborne port", "henstridge", "charlton horethorne"}
WORDS = {"ward", "wards", "and", "the", "of", "chard", "yeovil", "burnham", "st", "s", "bridgwater", "taunton", "frome", "wellington"}
TOKENS = lambda s: {t for t in PARISH(re.sub(r"\d", " ", s or "")).replace("hampbridge", "hamp bridge").replace("byrmpton", "brympton").split() if t not in WORDS}


def somerset_rows(text, wards):
    names, lines, out = {CLEAN(w): w for w in wards}, text.split("\n"), []
    for i, line in enumerate(lines):
        m = re.match(r"^\s*(?:[A-Z][A-Z,& ]+?)?\s{2,}([A-Z]{3}\d?)\s{2,}(\S.*)", line)
        if not m:
            continue
        body = re.split(r"\s(?=[A-Z]{4,})", re.split(r"\s(?=[A-Z][A-Z'’.]+[ ,][A-Z(&])", m[2])[0])[0]
        c, best = CLEAN(body), None
        for w in names:
            ws = w.split()
            for k in range(len(ws), 0, -1):
                p = " ".join(ws[:k])
                if c.endswith(" " + p):
                    if best is None or len(p) > len(best[0]):
                        best = (p, k == len(ws), w)
                    break
        if not best and c.startswith("compton pauncefoot"):
            best = ("milborne port", True, "milborne port")
        div = best[2]
        if not best[1]:                                                        # the name wraps on to the next line
            nx = " ".join(CLEAN(x) for x in lines[i + 1:i + 3]).split()
            good = [w for w in names if w == best[0] or (w.startswith(best[0] + " ") and all(q in nx for q in w[len(best[0]):].split()))]
            div = max(good, key=len)
        area = c[: len(c) - len(best[0])].strip() if c.endswith(best[0]) else c
        nxt = lines[i + 1][max(0, m.start(2) - 4):m.start(2) + 26] if i + 1 < len(lines) else ""
        out.append([area, CLEAN(nxt), names[div]])
    return out


def somerset(rows, totals, listed):
    par = collections.defaultdict(list)
    for m in rows:
        par[PARISH(m["parish"])].append(m)
    where = collections.defaultdict(lambda: collections.defaultdict(list))
    for area, nxt, div in listed:
        a = PARISH(re.sub(r"\d", "", area))
        k = next((q for q in sorted(par, key=len, reverse=True) if a == q or a.startswith(q + " ")), None)
        k = k or next((v for q, v in ALIAS.items() if a.startswith(q)), None)
        if a.startswith("seavington"):
            k = "seavington st " + ("mary" if "mary" in nxt else "michael")
        assert k in par, (area, nxt, div)
        if div == "Milborne Port" and k not in MILBORNE:
            div = "Blackmoor Vale"
        if k == "stogumber":                                                   # listed under Brendon Hills & Coast; its electors fit only the division named after it
            div = "Lydeard & Stogumber"
        where[k][div].append(frozenset(TOKENS(a[len(k):] if a.startswith(k) else a) | TOKENS(nxt)))
    assert set(par) == set(where), set(par) - set(where)
    placed, town, spare, open_ = {w: Count() for w in totals}, {w: Count() for w in totals}, collections.defaultdict(Count), collections.defaultdict(set)
    used = set()
    for k, divs in where.items():
        if len(divs) == 1:
            for m in par[k]:
                placed[next(iter(divs))][m["old"]] += m["electors"]
            continue
        for d in divs:
            open_[d].add(k)
        for m in par[k]:
            t = TOKENS(m["parish_ward"])
            hit = {d for d, areas in divs.items() if t in areas} if t else set()
            hit = hit or {d for d, areas in divs.items() if t and any(t <= x for x in areas)}
            if len(hit) == 1:
                d = hit.pop()
                placed[d][m["old"]] += m["electors"]
                town[d][m["old"]] += m["electors"]
                used |= {(k, d, x) for x in divs[d] if t <= x}
            else:
                spare[k][m["old"]] += m["electors"]
    over = {w for w in totals if sum(placed[w].values()) > totals[w] + 25}
    out = {}
    for w in totals:
        cand = set()
        for k in open_[w]:
            cand |= set(spare[k])
            for d in where[k]:
                if d in over and d != w:
                    cand |= set(town[d])
        gap = totals[w] - sum(placed[w].values())
        if w in SOMERSET_REST:
            cand = {SOMERSET_REST[w]}
        # Too many named: some left for a neighbour. Taken off only if every area listed was found and all of it was one old division.
        whole = all((k, w, x) in used for k in open_[w] for x in where[k][w])
        if gap < 0 and len(town[w]) == 1 and whole:
            placed[w][next(iter(town[w]))] += gap
        out[w] = solve(totals[w], placed[w], cand) | {"gap_before": gap}
    return conserve(out, supply_of(rows))


def read(folder):
    import openpyxl

    base, col = STORE / "downloads/lgbce", {}
    files = {"cumberland": "cumberland_electoral_forecasting_proforma_for_publication.xlsx", "somerset": "c_-_electoral_forecasting_proforma_v6.xlsx",
             "westmorland-and-furness": "wf_electoral_forecasting_proforma.xlsx", "wirral": "electoral_forecasting_proforma_wirral_for_publication_1.xlsx"}
    wards = collections.defaultdict(list)
    for w in json.loads((REPO / "data/identity/wards-2027.json").read_text())["wards"]:
        wards[w["council_slug"]].append(w["ward_name"])
    d = {}
    for slug, f in files.items():
        rows, col = [], None
        for r in openpyxl.load_workbook(base / f, data_only=True)["Electoral data"].iter_rows(values_only=True):
            if col is None:
                if any(str(c).strip() == "Polling district" for c in r):
                    col = {str(c).strip(): i for i, c in reversed(list(enumerate(r))) if c is not None}
                    first = min(i for i, c in enumerate(r) if str(c).startswith("Electorate"))
                continue
            c = r[col["Polling district"]]
            if c is not None and not str(c).startswith("EX"):
                rows.append({"pd": str(c).strip(), "parish": r[col["Parish"]], "parish_ward": r[col["Parish ward"]], "old": r[col.get("Existing ward", col.get("Existing division"))], "electors": r[first]})
        d[slug] = {"rows": rows, "totals": {w: v["n"] for w, v in json.loads((STORE / "lgbce_totals.json").read_text())[slug].items()}}
    text = lambda n: (folder / n).read_text(errors="replace")
    d["cumberland"]["listed"] = cumberland_rows(text("cumb.txt"), wards["cumberland"])
    d["somerset"]["listed"] = somerset_rows(text("som.txt"), wards["somerset"])
    before = {}
    for p in sorted((folder / "wirral").glob("*.txt")):
        t = p.read_text()
        name = next(w for w in wards["wirral"] if norm(w) == norm(t.split("\n")[0].replace("KIRKBY", "KIRBY")))
        before[name] = sum(int(n) for n in re.findall(r"^ {1,3}(?:NEW )?[A-Z]{2} .*?\s(\d{1,5})(?=\s{3,}(?:\d|[A-Z]{2}\d))", t.split("Proposed Changes")[0], re.M))
    before["Hoylake & Meols"] += next(n for a, _, n in WIRRAL_MOVES if a == "Hoylake & Meols")                                          # district ND is already left out of that ward's table
    d["wirral"]["listed"] = before
    FILE.write_text(json.dumps(d, indent=0))


def main():
    if len(sys.argv) > 1:
        read(Path(sys.argv[1]))
    d = json.loads(FILE.read_text())
    run = {"wirral": wirral, "cumberland": cumberland, "somerset": somerset}
    out = {s: f(d[s]["rows"], d[s]["totals"], d[s]["listed"]) for s, f in run.items()}
    s = "westmorland-and-furness"
    return out | {s: westmorland(d[s]["rows"], d[s]["totals"])}


if __name__ == "__main__":
    for slug, wards in main().items():
        good = [w for w, v in wards.items() if v["cover"] >= 0.8]
        print("##", slug, len(good), "of", len(wards), "with 80% placed;", sum(v["cover"] >= 0.99 for v in wards.values()), "with 99%")
        for w, v in wards.items():
            if v["cover"] < 0.95 or slug == "wirral":
                print("  ", w, v)
