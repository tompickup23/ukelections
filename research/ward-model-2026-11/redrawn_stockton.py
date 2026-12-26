"""Stockton-on-Tees, 4 May 2023: ward results from the Wikipedia article's tables (CC BY-SA 4.0).

    uv run python redrawn_stockton.py

A secondary source: the archive has no 2023 page for Stockton and the council's site refuses automated requests.
The parser is checked on East Riding of Yorkshire, where the same day's results are also in old_wards.json.
Pages are read, not saved. Writes redrawn-2026-12/stockton_2023.json and results/redrawn_stockton.json.
"""
from __future__ import annotations

import html
import json
import re
import urllib.request

import pandas as pd

from bridge_level_fit import KEYS
from common import OUT, UNIVERSE, sha256
from redrawn_backtest_build import STORE
from redrawn_leap import norm

W = "https://en.wikipedia.org/wiki/2023_"
PAGES = {"Stockton-on-Tees": W + "Stockton-on-Tees_Borough_Council_election", "East Riding of Yorkshire": W + "East_Riding_of_Yorkshire_Council_election"}


def lane(p):
    p = p.lower()
    for word, k in (("reform", "ref"), ("labour", "lab"), ("conservative", "con"), ("liberal democrat", "ld"), ("green", "grn")):
        if word in p:
            return k
    return "oth"


def text(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<sup.*?</sup>|<style.*?</style>|<[^>]*>", "", s, flags=re.S))).strip()


def wards(council):
    page = urllib.request.urlopen(urllib.request.Request(PAGES[council], headers={"User-Agent": "Mozilla/5.0 (compatible; research)"}), timeout=60).read().decode()
    out = {}
    for cap, body in re.findall(r"<caption[^>]*>(.*?)</caption>(.*?)</table>", page, re.S):
        rows = [[text(c) for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", r, re.S)] for r in re.findall(r"<tr[^>]*>(.*?)</tr>", body, re.S)]
        cand = []
        for r in rows:
            r = [c for c in r if c != ""]
            if len(r) >= 3 and re.fullmatch(r"[\d,]+", r[2]) and not re.match(r"(Majority|Turnout|Registered|Rejected|Total|Swing)", r[0]):
                cand.append((lane(r[0]), int(r[2].replace(",", ""))))
        if cand:
            out[norm(re.sub(r"\(.*?\)|\[.*?\]", "", re.sub(r"\bward\b", "", text(cap))))] = cand
    return out


def shares(c):
    t = sum(v for _, v in c)
    return {k: sum(v for p, v in c if p == k) / t for k in KEYS}


def main():
    u = pd.read_csv(UNIVERSE, dtype=str, keep_default_na=False)
    leap = {g: v for g, v in json.loads((STORE / "old_wards.json").read_text()).items() if v["council"] == "East Riding of Yorkshire"}
    er, gaps = wards("East Riding of Yorkshire"), {}
    for v in leap.values():
        c = er.get(norm(v["ward"]))
        gaps[v["ward"]] = max(abs(shares(c)[k] - v["shares"][k]) for k in KEYS) if c else None
    st, names = wards("Stockton-on-Tees"), u[u.council == "Stockton-on-Tees"]
    out = {r.gss: {"council": "Stockton-on-Tees", "ward": r["name"], "date": "2023-05-04", "url": PAGES["Stockton-on-Tees"], "votes": sum(v for _, v in st[norm(r["name"])]),
                   "shares": shares(st[norm(r["name"])]), "stood": {k: any(p == k for p, _ in st[norm(r["name"])]) for k in KEYS}} for _, r in names.iterrows() if len(st.get(norm(r["name"]), [])) > 1}
    p = STORE / "stockton_2023.json"
    p.write_text(json.dumps(out, indent=1))
    rep = {"source": "Wikipedia, 2023 Stockton-on-Tees Borough Council election, CC BY-SA 4.0; not checked against the council's declarations", "wards": len(names), "with_shares": len(out),
           "without": sorted(set(names.name) - {v["ward"] for v in out.values()}), "votes": sum(v["votes"] for v in out.values()),
           "parser_check_east_riding": {"wards": len(gaps), "found": sum(g is not None for g in gaps.values()), "within_half_a_point": sum(g is not None and g < .005 for g in gaps.values()),
                                       "others": {k: g if g is None else round(g, 4) for k, g in gaps.items() if g is None or g >= .005}}, "sha256": sha256(p)}
    (OUT / "redrawn_stockton.json").write_text(json.dumps(rep, indent=1) + "\n")
    print(json.dumps(rep, indent=1))


if __name__ == "__main__":
    main()
