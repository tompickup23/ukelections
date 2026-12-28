"""Repair the 65 wrongly copied results behind the ward model (REPAIR.md). Prints no score.

    uv run python repair_labels.py CHECKOUT

CHECKOUT is a throwaway checkout of this repository. Its cache link is replaced by a folder that
mirrors the real one, except that the rebuilt dataset carries the corrected results; its copy of the
May 2026 results file is corrected too. The tests are then run there with their own code. The files
of this checkout and the shared cache are only read.

The dataset is corrected in place, not collected again, so that nothing else moves. First the same
steps are run with no correction, and must return the present dataset exactly.
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

import numpy as np
import pandas as pd

import common
from common import CACHE, LANES, LANE_KEY, MAY26, OUT, dc_lane, pool_party, read_json, sha256, slate_shares

KEYS = [LANE_KEY[p] for p in LANES]
BASE = CACHE / "rebuild/corrected/bridge_level_dataset.pkl"
BASE_SHA = "3393cfdba3437f46ad2f2b8485e1621b8a38d4c5605ee33c4c4cd9be38de53a8"


def stop(why):
    raise SystemExit(f"STOP: {why}")


def ballots():
    return read_json(common.HERE / "repaired_ballots.json")["ballots"]


def lagged(df):
    """prepare.py's ward lags on this frame: each lane against its mean where it stood that year."""
    df = df.copy()
    h = df[df.gss.notna() & (df.gss != "")].sort_values("d")
    groups, means = {g: x for g, x in h.groupby("gss")}, {}

    def mean(year, before):
        key = (year, before if before.year == year else None)
        if key not in means:
            x = h[(h.d.dt.year == year) & (h.d < before)]
            means[key] = {k: float(x.loc[x[f"stood_{k}"].astype(bool), f"s_{k}"].mean()) for k in KEYS}
        return means[key]

    rel, prev = np.full((len(df), 6), np.nan), {}
    for i, (g, d) in enumerate(zip(df.gss, df.d)):
        e = groups[g][groups[g].d < d] if g in groups else ()
        if len(e):
            p = e.iloc[-1]
            m = mean(p.d.year, d)
            rel[i] = [p[f"s_{k}"] - m[k] if p[f"stood_{k}"] else np.nan for k in KEYS]
            prev[i] = p
    for j, k in enumerate(KEYS):
        df[f"prev_rel_{k}"] = rel[:, j]
    return df, prev


def same(a, b):
    return a.equals(b) or (a.isna().equals(b.isna()) and (not pd.api.types.is_numeric_dtype(a) or np.allclose(a.astype(float), b.astype(float), rtol=0, atol=1e-12, equal_nan=True)) and (pd.api.types.is_numeric_dtype(a) or (a.dropna() == b.dropna()).all()))


def main():
    work = Path(sys.argv[1]).resolve()
    there = work / "research/ward-model-2026-11"
    if work == common.REPO.resolve() or not (work / ".git").is_file() or not there.is_dir():
        stop("name a throwaway worktree of this repository")
    if sha256(BASE) != BASE_SHA:
        stop("the dataset is not the one named")
    fix = ballots()
    ds = pd.read_pickle(BASE)  # this folder's own cache, hash checked
    again, prev = lagged(ds)
    moved = [c for c in ds.columns if not same(ds[c], again[c])]
    if moved:
        stop(f"the steps do not return the present dataset: {moved}")

    lanes = {}
    for i, r in fix.items():
        c = [{"party_name": p, "party_ec_id": e, "votes": v} for _, p, e, v, _ in r["candidates"]]
        lanes[i] = slate_shares(c, dc_lane)
    df = ds.copy()
    at = df.reset_index().set_index("ballot_paper_id")["index"]
    if set(fix) - set(at.index):
        stop("a repaired result is not in the dataset")
    before = df.loc[[at[i] for i in fix], [f"s_{k}" for k in KEYS]].fillna(0).to_numpy(dtype=float)
    for i, (share, stood) in lanes.items():
        for p in LANES:
            df.at[at[i], f"s_{LANE_KEY[p]}"], df.at[at[i], f"stood_{LANE_KEY[p]}"] = share[p], stood[p]
        df.at[at[i], "n_standing"] = sum(stood.values())
    df, prev = lagged(df)
    rows, after_fix = {at[i] for i in fix}, []
    for n, p in prev.items():
        if p.name in rows:
            after_fix.append(df.at[n, "ballot_paper_id"])
            for k in KEYS:
                df.at[n, f"prev_s_{k}"] = p[f"s_{k}"]
    allowed = {f"{a}_{k}" for a in ("s", "stood", "prev_rel", "prev_s") for k in KEYS} | {"n_standing"}
    changed = {c: int((~((ds[c] == df[c]) | (ds[c].isna() & df[c].isna()))).sum()) for c in ds.columns if not same(ds[c], df[c])}
    if set(changed) - allowed:
        stop(f"columns moved that should not: {set(changed) - allowed}")

    link = there / "cache"
    if link.is_symlink():
        link.unlink()
    elif link.exists():
        shutil.rmtree(link) if (link / "REPAIRED").exists() else stop(f"{link} is not ours to replace")
    (link / "rebuild/corrected").mkdir(parents=True)
    (link / "REPAIRED").write_text("written by repair_labels.py\n")
    for p in CACHE.iterdir():
        if p.name != "rebuild":
            # Folders a test writes to are copied; everything else is linked and only read.
            shutil.copytree(p, link / p.name) if p.name in ("filled", "newparty", "v2027") else (link / p.name).symlink_to(p.resolve())
    for p in (CACHE / "rebuild/corrected").iterdir():
        if p.name.startswith("bridge_level"):
            continue
        (link / "rebuild/corrected" / p.name).symlink_to(p.resolve())
    new = link / "rebuild/corrected/bridge_level_dataset.pkl"
    df.to_pickle(new)

    path = work / common.MAY26_ACTUALS.relative_to(common.REPO)
    doc = read_json(common.MAY26_ACTUALS)
    label = {k: p for p, k in LANE_KEY.items()}
    for i, r in fix.items():
        if i not in doc["by_ballot"]:
            continue
        m, votes, cands = doc["by_ballot"][i], {}, []
        for name, party, ec, v, won in r["candidates"]:
            lane = dc_lane({"party_name": party, "party_ec_id": ec})
            canon = lane if lane != "Others" else party
            if pool_party(canon) != lane:
                stop(f"{i}: {party}")
            votes[canon] = votes.get(canon, 0) + v
            cands.append({"name": name, "party_canonical": canon, "votes": v, "elected": won})
        m["candidates"], m["vote_shares"] = cands, {p: v / sum(votes.values()) for p, v in votes.items()}
    path.write_text(json.dumps(doc, ensure_ascii=False))
    now = np.array([[lanes[i][0][p] for p in LANES] for i in fix])
    rep = {"spec": "REPAIR.md", "repaired": len(fix), "by_year": {y: sum(i[-10:-6] == y for i in fix) for y in ("2017", "2026")},
           "london_or_outside_may_2026": {"london": sum(ds.at[at[i], "region"] == "London" for i in fix if i.endswith(MAY26)), "outside": sum(ds.at[at[i], "region"] != "London" for i in fix if i.endswith(MAY26))},
           "leader_changes": sorted(i for i, a, b in zip(fix, before, now) if a.argmax() != b.argmax()),
           "later_contests_whose_previous_result_changes": sorted(after_fix), "rows_changed_by_column": changed,
           "unrepaired_steps_return_the_dataset": True, "sha256": {"dataset before": BASE_SHA, "dataset after": sha256(new), "May 2026 results after": sha256(path)}}
    (OUT / "repair_build.json").write_text(json.dumps(rep, indent=1) + "\n")
    print(json.dumps(rep, indent=1))


if __name__ == "__main__":
    main()
