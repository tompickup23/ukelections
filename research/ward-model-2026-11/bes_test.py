"""BES constituency data as an adjustment to C2's ward forecasts (BES_SPEC.md).

    uv run python bes_test.py

Output: results/bes_test.json, results/bes_wards.csv
"""
from __future__ import annotations

import csv
import json
from collections import defaultdict
from pathlib import Path

import numpy as np
import pandas as pd

from common import CACHE, LANE_KEY, LANES, OUT, REPO, read_json, sha256

D03 = Path.home() / "ukelections-research-cache/from-worktree-all-party-2026-11-28/drive03"
KEYS = [LANE_KEY[p] for p in LANES]
BES = {"Reform UK": "ref", "Labour": "lab", "Conservative": "con", "Liberal Democrats": "ld", "Green Party": "grn"}
FIVE = [KEYS.index(k) for k in BES.values()]
GRID = np.round(np.arange(0, 1.01, 0.1), 1)
SEED, DRAWS, SHUFFLES, LEVEL = 20261127, 10000, 200, 97.5
KAPPA = 15.0
logit = lambda x: np.log(np.clip(x, 0.005, 0.995) / (1 - np.clip(x, 0.005, 0.995)))
five = lambda m: m / m.sum(axis=1, keepdims=True)


def stop(why):
    raise SystemExit(f"STOP: {why}")


def actual_shares(ids):
    """Pooled six-lane shares from the results file, as score-may-2026-like-for-like.mjs has them (written by bes_actuals.mjs)."""
    a = {r["id"]: r for r in csv.DictReader(open(OUT / "bes_actuals.csv"))}
    return np.array([[float(a[i][k]) for k in KEYS] for i in ids]), [a[i]["type"] for i in ids]


def ward_constituencies():
    look = {k: v if isinstance(v, str) else v.get("pcon24cd") or v.get("PCON24CD") for k, v in read_json(REPO / "data/features/lsoa21-to-pcon24.json")["lookup"].items()}
    pop = {r["GEOGRAPHY_CODE"]: float(r["OBS_VALUE"]) for r in csv.DictReader(open(D03 / "population_lsoa21_total_latest.csv"))}
    out = defaultdict(lambda: defaultdict(float))
    for r in csv.DictReader(open(D03 / "lsoa21_to_ward_wd25.csv")):
        if r["lsoa21cd"] in look:
            out[r["wardcd"]][look[r["lsoa21cd"]]] += pop.get(r["lsoa21cd"], 0.0)
    return {g: {c: n / sum(v.values()) for c, n in v.items()} for g, v in out.items() if sum(v.values())}


def error(F, A):
    return np.abs(F - A).mean(axis=1) * 100


def adjust(F, D, k):
    G = F * np.exp(k * D)
    return G / G.sum(axis=1, keepdims=True)


def main():
    c2 = pd.read_csv(OUT / "january_c2_wards.csv")
    c2 = c2[c2.london == 0].reset_index(drop=True)
    F = c2[[f"jan_{k}" for k in KEYS]].fillna(0).to_numpy()
    F /= F.sum(axis=1, keepdims=True)
    A, types = actual_shares(c2.ballot_paper_id)
    types = np.array(types)
    council = np.array([i.split(".")[1] for i in c2.ballot_paper_id])
    right = lambda X, Y: (X.argmax(axis=1) == Y.argmax(axis=1)).astype(int)
    if len(F) != 1940 or right(F, A).sum() != 1359:
        stop(f"C2 calls {right(F, A).sum()} of {len(F)}, not 1,359 of 1,940")

    # This folder's own cache, written by bridge_level_fit.py.
    st = pd.read_pickle(CACHE / "rebuild/corrected/bridge_level_predictions.pkl")
    gss = st.drop_duplicates("ballot_paper_id").set_index("ballot_paper_id").gss
    where = ward_constituencies()
    wards = [where.get(gss[i], {}) for i in c2.ballot_paper_id]

    doc = read_json(REPO / "data/features/pcon-mrp-priors.json")
    # E14001000 to E14001062 are 2010 seats the builder took for 2024 ones; they cannot be placed.
    pr = {c: v for c, v in doc["priors"].items() if c.startswith("E") and c >= "E14001063"}
    if len(pr) != 320:
        stop(f"{len(pr)} constituencies surveyed, not 320")
    B = {c: np.array([v["shares"][p] for p in BES]) for c, v in pr.items()}
    N = {c: v["n_respondents"] for c, v in pr.items()}
    R = {r: np.array([v[p] for p in BES]) for r, v in doc["regions"].items()}
    ge, votes = {}, defaultdict(lambda: np.zeros(5))
    region = {c: v["region"] for c, v in pr.items()}
    party = {"Reform UK": 0, "Labour Party": 1, "Labour and Co-operative Party": 1, "Conservative and Unionist Party": 2, "Liberal Democrats": 3, "Green Party": 4}
    pcons = [p for p in read_json(REPO / "data/identity/pcons-ge-next.json")["pcons"] if p["country"] == "england"]
    old_county = {"E0700002": "north_west", "E0700003": "north_west", "E0700016": "yorkshire", "E0700018": "south_west", "E0700024": "south_west"}
    reg_of = {p["pcon24cd"]: p["region"] or old_county[p["lad24cds"][0][:8]] for p in pcons}  # Cumbria, North Yorkshire and Somerset are blank in the file
    for p in pcons:
        v = np.zeros(5)
        for x in p["ge2024"]["candidates"]:
            if x["party_name"] in party:
                v[party[x["party_name"]]] += x["votes"]
        ge[p["pcon24cd"]] = v / v.sum()
        votes[reg_of[p["pcon24cd"]]] += v
    geR = {r: v / v.sum() for r, v in votes.items()}
    if set(B) - set(ge) or set(region.values()) - set(geR):
        stop("a surveyed constituency has no 2024 result")

    LF = logit(five(F[:, FIVE]))
    home = [max(w, key=w.get) if w else None for w in wards]
    num, den, rn, rd = defaultdict(lambda: np.zeros(5)), defaultdict(float), defaultdict(lambda: np.zeros(5)), defaultdict(int)
    count = defaultdict(int)
    for i, w in enumerate(wards):
        for c, x in w.items():
            num[c] += x * LF[i]
            den[c] += x
        if home[i]:
            count[home[i]] += 1
            rn[reg_of[home[i]]] += LF[i]
            rd[reg_of[home[i]]] += 1

    def signal(arm, src):
        """d by constituency. src[c] is the constituency whose survey answers c is given (itself, unless shuffled)."""
        out = {}
        for c in B:
            r, s = region[c], src[c]
            w = N[s] / (N[s] + KAPPA)
            if arm == "M":
                if count[c] < 3:
                    continue
                other = num[c] / den[c] - rn[r] / rd[r]
            else:
                other = logit(ge[c]) - logit(geR[r])
            out[c] = logit(B[s]) - logit(R[r]) - w * other
            if arm == "G":
                out[c] = np.where(ge[c] > 0, out[c], 0.0)
        return out

    def spread(sig, ws):
        D = np.zeros((len(ws), 6))
        for i, w in enumerate(ws):
            t = sum(x for c, x in w.items() if c in sig)
            if t > 0:
                D[i, FIVE] = sum(x * sig[c] for c, x in w.items() if c in sig) / t
        return D

    rng = np.random.default_rng(SEED)
    cs = np.array(sorted(set(council)))
    fold_of = dict(zip(rng.permutation(cs), np.arange(len(cs)) % 10))
    fold = np.array([fold_of[c] for c in council])

    def crossfit(D):
        E = np.stack([error(adjust(F, D, k), A) for k in GRID])
        G, ks = np.empty_like(F), []
        for f in range(10):
            k = GRID[E[:, fold != f].mean(axis=1).argmin()]
            ks.append(float(k))
            G[fold == f] = adjust(F[fold == f], D[fold == f], k)
        return G, ks, float(GRID[E.mean(axis=1).argmin()])

    def interval(diff, mask):
        g = defaultdict(lambda: [0.0, 0])
        for c, x in zip(council[mask], diff[mask]):
            g[c][0] += x
            g[c][1] += 1
        v = np.array(list(g.values()))
        w = np.random.default_rng(SEED).multinomial(len(v), np.full(len(v), 1 / len(v)), size=DRAWS)
        m = (w @ v[:, 0]) / (w @ v[:, 1])
        return [round(float(x), 5) for x in np.percentile(m, [(100 - LEVEL) / 2, 100 - (100 - LEVEL) / 2])]

    # By-elections after May 2026: C2's stored forecast and the counted shares held in the same file.
    by = st[st.is_by.astype(bool) & (st.date > "2026-05-07") & (st.region != "London")].copy()
    by = by[by[[f"c2_{k}" for k in KEYS]].notna().any(axis=1) & by.s_ref.notna()]
    BF = by[[f"c2_{k}" for k in KEYS]].fillna(0).to_numpy()
    BA = by[[f"s_{k}" for k in KEYS]].fillna(0).to_numpy()
    bw = [where.get(g, {}) for g in by.gss]

    e0, r0 = error(F, A), right(F, A)
    res = {"spec": "BES_SPEC.md", "status": "Research only. Nothing published.", "bes_sha256": sha256(REPO / "data/features/pcon-mrp-priors.json"),
           "c2": {"wards": 1940, "called": int(r0.sum()), "share_error": round(float(e0.mean()), 3), "by_elections": len(BF), "by_called": int(right(BF, BA).sum()), "by_share_error": round(float(error(BF, BA).mean()), 3)}, "arms": {}}
    rows = {"ballot_paper_id": c2.ballot_paper_id}
    everyone = np.ones(len(F), dtype=bool)
    for arm in ("M", "G"):
        sig = signal(arm, {c: c for c in B})
        D = spread(sig, wards)
        G, ks, k_all = crossfit(D)
        e, r = error(G, A), right(G, A)
        gain = float(e0.mean() - e.mean())
        sh, prng = [], np.random.default_rng(SEED)
        for _ in range(SHUFFLES):
            src = {}
            for g in sorted(set(region.values())):
                cc = [c for c in sig if region[c] == g]
                src |= dict(zip(cc, prng.permutation(cc)))
            H, _, _ = crossfit(spread(signal(arm, {c: src.get(c, c) for c in B}), wards))
            sh.append(float(e0.mean() - error(H, A).mean()))
        X = adjust(BF, spread(sig, bw), k_all)
        a = {"wards_adjusted": int((D != 0).any(axis=1).sum()), "k_by_fold": ks, "k_all": k_all, "called": int(r.sum()), "difference_interval": interval((r - r0).astype(float), everyone),
             "wards_with_new_leader": int((G.argmax(1) != F.argmax(1)).sum()), "share_error": round(float(e.mean()), 3), "share_error_change_interval": interval(e - e0, everyone),
             "by_type": {t: {"wards": int((types == t).sum()), "c2": int(r0[types == t].sum()), "called": int(r[types == t].sum()), "interval": interval((r - r0).astype(float), types == t)} for t in sorted(set(types))},
             "by_adjusted": int((spread(sig, bw) != 0).any(axis=1).sum()), "by_called": int(right(X, BA).sum()), "by_share_error": round(float(error(X, BA).mean()), 3),
             "error_fall": round(gain, 4), "shuffled_fall_median_and_95th": [round(float(x), 4) for x in np.percentile(sh, [50, 95])], "shuffled_runs_beaten_pct": round(100 * float(np.mean(np.array(sh) < gain)), 1),
             "named_first": dict(zip(KEYS, np.bincount(G.argmax(1), minlength=6).tolist())),
             "error_at_each_k": {str(k): round(float(error(adjust(F, D, k), A).mean()), 4) for k in GRID}, "called_at_each_k": {str(k): int(right(adjust(F, D, k), A).sum()) for k in GRID}}
        a["rules"] = {"1 calls more": a["called"] > res["c2"]["called"] and a["difference_interval"][0] > 0, "2 share error": gain > 0 and a["share_error_change_interval"][1] < 0,
                      "3 no type harmed": all(t["interval"][1] >= 0 for t in a["by_type"].values()),
                      "4 by-elections": a["by_called"] >= res["c2"]["by_called"] and a["by_share_error"] <= res["c2"]["by_share_error"], "5 beats shuffled": a["shuffled_runs_beaten_pct"] >= 95}
        a["passes"] = all(a["rules"].values())
        res["arms"][arm] = a
        for j, k in enumerate(KEYS):
            rows[f"{arm}_{k}"] = np.round(G[:, j], 6)
    res["won"] = dict(zip(KEYS, np.bincount(A.argmax(1), minlength=6).tolist()))
    pd.DataFrame(rows).to_csv(OUT / "bes_wards.csv", index=False, lineterminator="\n")
    (OUT / "bes_test.json").write_text(json.dumps(res, indent=1) + "\n")
    print(json.dumps(res, indent=1))


if __name__ == "__main__":
    main()
