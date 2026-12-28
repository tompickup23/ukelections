"""Compare the blind reading of the 124 inferred wards with PR 294's shares.

Rules: INFERRED_WARDS_SPEC.md. Reads files kept outside git; writes the summary.
  python inferred_wards_review.py <folder of blind readings>
"""
import csv
import json
import re
import sys
from collections import Counter
from pathlib import Path

CACHE = Path.home() / "ukelections-research-cache"
LIBRARY = CACHE / "election-library-2026-12/r5/redrawn.json"
REVIEWED = CACHE / "redrawn-2026-12/redrawn_2027_inputs.json"


def norm(name):
    """Letters only, without the joining words the two lists spell differently."""
    return "".join(w for w in re.findall(r"[a-z]+", name.lower()) if w not in ("and", "on", "sea"))


def verdict(theirs, blind, unplaced):
    names = set(theirs) | set(blind)
    agree = sum(min(theirs.get(n, 0), blind.get(n, 0)) for n in names)
    top = max(theirs, key=theirs.get) == max(blind, key=blind.get)
    missing = [n for n in names if max(theirs.get(n, 0), blind.get(n, 0)) >= .2 - 1e-9
               and min(theirs.get(n, 0), blind.get(n, 0)) == 0]
    if top and agree >= .8 - 1e-9 and not missing and unplaced <= .2 + 1e-9:
        return "safe", agree, missing
    if top and agree >= .65 - 1e-9 and unplaced <= .35 + 1e-9:
        return "note", agree, missing
    return "recheck", agree, missing


# Rechecked at source, INFERRED_WARDS_RESULTS.md
SETTLED = {
    "somerset/burnham-on-sea-north-berrow-and-brean": ("safe, with a note", "PR 294's shares are wrong; safe on the corrected ones"),
    "east-riding-of-yorkshire/west-wolds": ("safe, with a note", "parishes given as a range, not a list"),
}
WORDS = {"safe": "safe", "note": "safe, with a note", "recheck": "not safe"}


def main(folder):
    library = json.load(open(LIBRARY))
    reviewed = json.load(open(REVIEWED))["wards"]
    ids = [i for i in library["wards"] if i not in library["scenarios"] and i not in reviewed]
    blind = {}
    for path in sorted(Path(folder).glob("*.json")):
        blind.update(json.load(open(path)))
    if set(ids) - set(blind):
        raise SystemExit(f"no blind reading for {sorted(set(ids) - set(blind))}")
    out = {}
    for i in ids:
        a, b = Counter(), Counter()
        for p in library["wards"][i]["parts"].values():
            a[norm(p["ward"])] += p["weight"]
        for name, share in blind[i]["parts"].items():
            b[norm(name)] += share
        if abs(sum(b.values()) - 1) > .01 or abs(sum(a.values()) - 1) > .01:
            raise SystemExit(f"{i} shares do not sum to one")
        v, agree, missing = verdict(a, b, blind[i].get("unplaced") or 0)
        out[i] = {"verdict": v, "agreement": round(agree, 3), "missing": missing,
                  "unplaced": blind[i].get("unplaced") or 0, "library": dict(a), "blind": dict(b)}
    return out


if __name__ == "__main__":
    result = main(sys.argv[1])
    print(Counter((i.split("/")[0], r["verdict"]) for i, r in result.items()))
    for i, r in result.items():
        if r["verdict"] != "safe":
            print(i, r)
    with open(Path(__file__).parent / "results/inferred_wards_verdicts.csv", "w", newline="") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["id", "verdict", "agreement_with_pr_294", "note"])
        for i, r in sorted(result.items()):
            word, note = SETTLED.get(i, (WORDS[r["verdict"]], ""))
            w.writerow([i, word, r["agreement"], note])
