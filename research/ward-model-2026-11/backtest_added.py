"""The 68 May 2026 ward results that were never filled in (BACKTEST_MIXN_SPEC.md). Reads the archive and the
council figures already fetched; writes results/backtest_added_results.json in the shape of council-corrections.json."""
import json
import sqlite3
import sys
from pathlib import Path

from common import OUT, REPO

LIB = Path.home() / "ukelections-research-cache/election-library-2026-12/r5/elections.sqlite"
NAMES = {"Labour Party": "Labour", "Labour and Co-operative Party": "Labour", "Conservative and Unionist Party": "Conservative"}
# the archive's figure, then the figure on the council's own declaration
FIXED = {("local.newham.maryland.2026-05-07", "Melanie Onovo"): (785, 720), ("local.newham.wall-end.2026-05-07", "Rowan Fletcher"): (152, 822),
         ("local.birmingham.small-heath.2026-05-07", "Amit Khanna"): (62, 63)}


def main():
    wards = {b: w for b, w in json.loads((REPO / "data/identity/wards-may-2026.json").read_text())["by_ballot"].items() if w["tier"] == "local" and ".by." not in b}
    have = json.loads((REPO / "data/results/may-2026/local-and-mayor.merged.json").read_text())["by_ballot"]
    q, out = sqlite3.connect(f"file:{LIB}?mode=ro", uri=True), {}
    todo = sorted(b for b, w in wards.items() if b not in have and not w["cancelled"])
    for b in todo:
        source, pct = q.execute("select source, turnout_pct from ballots where id=?", (b,)).fetchone()
        rows = []
        for person, name, party, ec, votes, won in q.execute("select person_id, name, party, ec_id, votes, elected from candidates where ballot=? order by votes desc, name", (b,)):
            if (b, name) in FIXED:
                was, votes_now = FIXED[b, name]
                assert int(votes) == was
                votes = votes_now
            rows.append({"name": name, "person_id": person, "party_name": party, "party_canonical": NAMES.get(party, party), "party_ec_id": ec, "votes": int(votes), "elected": bool(won)})
        rows.sort(key=lambda r: -r["votes"])
        n = wards[b]["winner_count"]
        assert sum(r["elected"] for r in rows) == n and all(r["elected"] for r in rows[:n]) and len(rows) == wards[b]["candidate_count"], b
        council = b.split(".")[1]
        own = council != "tower-hamlets"
        out[b] = {"provider": "council-result" if own else "democracy-club-archive", "source": source.split("?_ga=")[0],
                  "checked_against": "Council's own counts read 28 December 2026 against the Democracy Club archive" if own else
                  "Democracy Club archive against the Wikipedia article for this council's 2026 election, read 28 December 2026; the council's ward pages could not be opened",
                  "what_was_wrong": "No result was recorded for this ward", "winner_count": n, "candidates": rows}
    assert len(out) == 68
    (OUT / "backtest_added_results.json").write_text(json.dumps({"spec": "BACKTEST_MIXN_SPEC.md", "read_on": "2026-12-28", "results": out}, indent=1, ensure_ascii=False) + "\n")
    print(len(out), "results written")


if __name__ == "__main__":
    sys.exit(main())
