"""Last ordinary results of the redrawn councils' old wards, read from the Local Elections Archive Project.

    uv run python redrawn_leap.py

Source: Andrew Teale, Local Elections Archive Project, council results pages for 2022 and 2023,
https://www.andrewteale.me.uk/leap/, published under CC BY-SA 3.0. Pages are read, not saved.
Each lane's share is its candidates' votes over all candidates' votes, as in filled_history_build.py.
The archive has no 2023 page for Canterbury, Middlesbrough or Stockton-on-Tees.
Writes redrawn-2026-12/old_wards.json and results/redrawn_leap.json.
"""
from __future__ import annotations

import collections
import html
import json
import re
import time
import urllib.request

import pandas as pd

import january_fit as jf
from bridge_level_fit import KEYS
from common import OUT, UNIVERSE, sha256
from redrawn_backtest_build import STORE

BASE = "https://www.andrewteale.me.uk"
CODE = {"C": "con", "Lab": "lab", "LD": "ld", "Grn": "grn", "RUK": "ref"}
COUNCILS = {  # dataset council name: (LEAP index name, year, polling day)
    "Cheshire East": ("Cheshire East", 2023, "2023-05-04"),
    "East Riding of Yorkshire": ("East Riding", 2023, "2023-05-04"), "Wirral": ("Wirral", 2023, "2023-05-04"),
    "Cumberland": ("Cumberland", 2022, "2022-05-05"), "North Yorkshire": ("North Yorkshire", 2022, "2022-05-05"),
    "Somerset": ("Somerset", 2022, "2022-05-05"), "Westmorland and Furness": ("Westmorland and Furness", 2022, "2022-05-05")}


def get(url):
    r = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (compatible; research)"})
    t = urllib.request.urlopen(r, timeout=60).read().decode("utf-8", "replace")
    time.sleep(3)
    return t


def text(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]*>", "", s))).strip()


def norm(s):
    s = re.sub(r"[^a-z0-9]+", " ", s.lower().replace("&", " and ").replace("'", "").replace("’", ""))
    return " ".join(sorted(w for w in s.split() if w not in ("and", "the")))


def main():
    universe = {u["gss"]: u for u in pd.read_csv(UNIVERSE, dtype=str, keep_default_na=False).to_dict("records")}
    index = {y: {text(n).lower(): u for u, n in re.findall(r'href="(/leap/results/%d/\d+/)">([^<]*)' % y, get(f"{BASE}/leap/councils/{y}/"))} for y in (2022, 2023)}
    out, rep, codes = {}, {}, collections.Counter()
    for council, (name, year, day) in COUNCILS.items():
        url = index[year].get(name.lower())
        if not url:
            jf.stop(f"no LEAP page for {council}: {[k for k in index[year] if k[:4] == name.lower()[:4]]}")
        old = {norm(r["name"]): g for g, r in universe.items() if r["council"].lower() == council.lower()}
        page, seen, missing = get(BASE + url), {}, []
        for head, body in re.findall(r'<h4 id="ward\d+">(.*?)</h4>(.*?)(?=<h4 |<h3|$)', page, re.S):
            title = text(head)
            seats = re.search(r"\((\d)\)", title)
            ward = re.sub(r"\s*[\[(].*$", "", title)
            cand = [(text(p), int(re.sub(r"\D", "", v)) if re.search(r"\d", v) else None) for p, v in re.findall(r'<td class="party">(.*?)</td>\s*<td class="votes">(.*?)</td>', body, re.S)]
            for p, _ in cand:
                codes[p] += 1
            g = old.get(norm(ward))
            if not g:
                missing.append(title)
                continue
            if g in seen:
                missing.append("second poll: " + title)
                continue
            good = len(cand) > 1 and all(v is not None for _, v in cand) and sum(v for _, v in cand) > 0
            tot = sum(v for _, v in cand) if good else None
            seen[g] = {"council": council, "ward": universe[g]["name"], "date": day, "seats": int(seats[1]) if seats else 1, "url": BASE + url,
                       "shares": {k: sum(v for p, v in cand if CODE.get(p, "oth") == k) / tot for k in KEYS} if good else None,
                       "stood": {k: any(CODE.get(p, "oth") == k for p, _ in cand) for k in KEYS} if good else None, "votes": tot}
        rep[council] = {"old_wards": len(old), "matched": len(seen), "with_shares": sum(1 for v in seen.values() if v["shares"]), "not_matched": missing,
                        "no_result": sorted(universe[g]["name"] for g in old.values() if g not in seen or not seen[g]["shares"]), "url": BASE + url}
        out |= seen
    p = STORE / "old_wards.json"
    p.write_text(json.dumps(out, indent=1))
    rep = {"source": "Andrew Teale, Local Elections Archive Project, CC BY-SA 3.0", "party_codes": dict(codes.most_common()), "councils": rep, "old_wards_sha256": sha256(p)}
    (OUT / "redrawn_leap.json").write_text(json.dumps(rep, indent=1) + "\n")
    print(json.dumps(rep))


if __name__ == "__main__":
    main()
