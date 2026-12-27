"""Retrospective comparison of frozen C2 and U1 forecasts. No training or forecasts."""
import csv
from pathlib import Path
from collections import defaultdict
import sys
import numpy as np

KEYS = ("ref", "lab", "con", "ld", "grn", "oth")
MAY = "2026-05-07"
RESULTS = Path(__file__).resolve().parent / "results"


def index(base, file, key="ballot_paper_id", **filters):
    with (base / (file + ".csv")).open(newline="") as f:
        rows = [r for r in csv.DictReader(f) if all(r[k] == v for k, v in filters.items())]
    data = {x[key]: x for x in rows}
    if "" in data or len(data) != len(rows):
        raise ValueError(file)
    return data


def vector(row, arm):
    a = [float(row[arm + "_" + k] or 0) for k in KEYS]
    if not .99 < sum(a) < 1.01 or min(a) < 0:
        raise ValueError((arm, a))
    return a


def compare(library, out):
    byward = index(library, "ordinary_checked", "ballot", date=MAY)
    counties = index(library, "division_history", "ballot", date=MAY, status="ONS division")
    assert not byward.keys() & counties.keys()
    actual = byward | counties
    u1 = index(RESULTS, "january_u1_wards")
    normal = index(RESULTS, "filled_forecasts", test="A")
    parts = index(RESULTS, "redrawn_backtest_forecasts_rescaled", test="1")
    assert (len(normal), len(parts), len(normal.keys() & parts.keys())) == (1940, 459, 239)
    assert len(u1.keys() - actual.keys()) == 101
    assert all(".by." in i or i.split(".")[1] in ("east-surrey", "west-surrey") for i in u1.keys() - actual.keys())
    ids = sorted(normal.keys() | parts.keys())
    assert len(ids) == 2160 and set(ids) == actual.keys() & u1.keys()
    records = []
    for i in ids:
        # Follow the trial rule, restoring history only when the native input lacked it.
        x = normal.get(i)
        if i in parts:
            forecast, arm = parts[i], "parts"
        elif x["dataset_history"] == "0" and x["filled_from"]:
            forecast, arm = x, "filled"
            assert x["filled_from"] < "2026-01-31"
        else:
            forecast, arm = x, "native"
        true, c, u = vector(actual[i], "s"), vector(forecast, arm), vector(u1[i], "u1")
        winner = KEYS[true.index(max(true))]
        lead = forecast[arm + "_lead_20261127"]
        other = KEYS[u.index(max(u))]
        def error(a):
            return sum(abs(v-y) for v, y in zip(a, true)) * 100 / len(KEYS)
        records.append(dict(ballot=i, council=forecast["council"], geography="division" if i in counties else "ward",
                            route=arm, actual=winner, tied=int(true.count(max(true)) > 1),
                            c2=lead, u1=other, c2_correct=int(lead == winner), u1_correct=int(other == winner),
                            c2_mae=error(c), u1_mae=error(u)))
    if any(x["tied"] for x in records):
        raise ValueError("Review tied results before scoring")
    with (out / "accuracy_2026.csv").open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(records[0]))
        writer.writeheader()
        writer.writerows(records)
    for group in ("all", "native", "filled", "parts", "ward", "division"):
        rows = [x for x in records if group in ("all", x["route"], x["geography"])]
        clusters = defaultdict(lambda: np.zeros(3))
        for x in rows:
            clusters[x["council"]] += [1, x["c2_correct"], x["u1_correct"]]
        a = np.array(list(clusters.values()))
        n, c, u = a.sum(axis=0).astype(int)
        rng = np.random.default_rng(20261127)
        total, right, baseline = a[rng.integers(len(a), size=(10000, len(a)))].sum(axis=1).T
        ci = np.percentile(100 * right / total, [2.5, 97.5])
        gain = np.percentile(100 * (right - baseline) / total, [2.5, 97.5])
        print(group, n, len(a), c, u, round(c/n*100, 2), round(u/n*100, 2),
              "MAE", [round(sum(x[k+"_mae"] for x in rows)/len(rows), 3) for k in ("c2", "u1")],
              "95%", ci.round(2), gain.round(2), "ties", sum(x["tied"] for x in rows))
    print("Original January subset, checked outcomes", sum(
        x["native_lead_20261127"] == KEYS[int(np.argmax(vector(actual[i], "s")))] for i, x in normal.items()))


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run with assertions enabled")
    compare(Path(sys.argv[1]), Path(sys.argv[-1]))
