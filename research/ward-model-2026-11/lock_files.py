"""Fixes the files the May 2027 forecast is built from. RESEARCH. Changes no forecast.

    uv run python lock_files.py trace build|refit   # watch that step of lock_inputs.py and list every data file it opens
    uv run python lock_files.py freeze [name ...]   # record their hashes; keep read-only copies of those outside git.
                                                    # A file already in the record is only replaced if it is named
    uv run python lock_files.py check    # compare every file, and every copy, with the record
    uv run python lock_files.py run      # the same refit, which stops at a file that is changed or not in the record

The record is results/lock_files.json. The copies are in ~/ukelections-research-cache/lock-2027/files, outside git.
"""
import hashlib
import json
import os
import runpy
import shutil
import subprocess
import sys
from importlib.metadata import version
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
STORE = Path.home() / "ukelections-research-cache"
COPIES = STORE / "lock-2027/files"
RECORD = HERE / "results/lock_files.json"
OWN_RESULTS = "git:research/ward-model-2026-11/results/lock_inputs.json"  # each run rewrites it
PACKAGES = ("numpy", "pandas", "scikit-learn", "lightgbm", "xgboost", "scipy", "joblib")


def sha(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def name(path):
    """git:... or store:..., or None for a file that is neither (a library, a temporary file)."""
    p = Path(os.path.realpath(path))
    if p.is_relative_to(STORE):
        return f"store:{p.relative_to(STORE)}"
    if p.is_relative_to(REPO) and p.suffix not in (".py", ".pyc"):
        return f"git:{p.relative_to(REPO)}"


def locate(n):
    kind, rest = n.split(":", 1)
    return (STORE if kind == "store" else REPO) / rest


def watch(seen):
    """Calls seen(name, path) the first time the process reads a data file that it did not write itself."""
    done, busy = set(), []

    def hook(event, args):
        if event != "open" or busy or not isinstance(args[0], (str, bytes, os.PathLike)):
            return
        busy.append(1)
        try:
            path, mode, flags = args
            n = name(os.fsdecode(path))
            if not n or n in done or os.path.isdir(path):
                return
            writes = any(c in mode for c in "wax+") if isinstance(mode, str) else bool((flags or 0) & (os.O_WRONLY | os.O_RDWR))
            if writes or os.path.exists(path):
                done.add(n)
            if not writes and os.path.exists(path):
                seen(n, path)
        finally:
            busy.pop()
    sys.addaudithook(hook)


def step(job):
    sys.argv = ["lock_inputs.py", *{"build": ["build"], "refit": ["refit", "all"]}[job]]
    sys.path.insert(0, str(HERE))
    runpy.run_path(str(HERE / "lock_inputs.py"), run_name="__main__")


def trace(job):
    found = {}
    watch(lambda n, p: found.update({n: sha(p)}))
    step(job)
    found.pop(OWN_RESULTS, None)
    (STORE / f"lock-2027/trace-{job}.json").write_text(json.dumps(found, indent=1, sort_keys=True))
    print(len(found), "files read by", job)


def freeze(*replace):
    old = json.loads(RECORD.read_text())["files"] if RECORD.exists() else {}
    used = {}
    for job in ("build", "refit"):
        for n, h in json.loads((STORE / f"lock-2027/trace-{job}.json").read_text()).items():
            if sha(locate(n)) != h:
                raise SystemExit(f"STOP: {n} has changed since it was traced")
            used.setdefault(n, {"sha256": h, "bytes": locate(n).stat().st_size, "read_by": []})["read_by"].append(job)
    if bad := [n for n in old if n not in replace and (n not in used or used[n]["sha256"] != old[n]["sha256"])]:
        raise SystemExit(f"STOP: already in the record, and different or no longer read. Name them to replace them: {bad}")
    head = subprocess.run(["git", "rev-parse", "HEAD"], cwd=REPO, capture_output=True, text=True, check=True).stdout.strip()
    for n, f in used.items():
        src = locate(n)
        if n.startswith("git:"):
            blob = subprocess.run(["git", "show", f"{head}:{n[4:]}"], cwd=REPO, capture_output=True, check=True).stdout
            if hashlib.sha256(blob).hexdigest() != f["sha256"]:
                raise SystemExit(f"STOP: {n} differs from the committed file")
            f["commit"] = old[n]["commit"] if n in old and old[n]["sha256"] == f["sha256"] else head
            continue
        dst = COPIES / f["sha256"][:12] / src.name  # an earlier copy is never written over
        if not dst.exists():
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(src, dst)
            dst.chmod(0o444)
    RECORD.write_text(json.dumps({
        "status": "RESEARCH. The files the May 2027 forecast is built from. No forecast is in this file.",
        "spec": "docs/preregistration-2027.md, addendum, D",
        "where": {"git": "this repository, at the commit named", "store": "outside git, because most of the sources state no open licence. A read-only copy is kept under its hash"},
        "chosen_on_the_lock_date": ["polls", "contests held since the data was built", "data/identity/wards-2027.json and councils-2027.json"],
        "python": sys.version.split()[0], "packages": {p: version(p) for p in PACKAGES if installed(p)},
        "files": dict(sorted(used.items()))}, indent=1) + "\n")
    check()


def installed(p):
    try:
        return version(p)
    except Exception:
        return None


def check():
    rec, bad = json.loads(RECORD.read_text()), []
    for n, f in rec["files"].items():
        copy = COPIES / f["sha256"][:12] / Path(n).name
        for what, p in (("file", locate(n)), *([("copy", copy)] if n.startswith("store:") else [])):
            if not p.exists() or sha(p) != f["sha256"]:
                bad.append(f"{what} {'changed' if p.exists() else 'missing'}: {n}")
    now = {p: installed(p) for p in rec["packages"]}
    if now != rec["packages"]:
        bad.append(f"packages differ: {now}")
    if bad:
        raise SystemExit("STOP\n" + "\n".join(bad))
    print(len(rec["files"]), "files match the record")


def run():
    check()
    files = json.loads(RECORD.read_text())["files"]

    def seen(n, path):
        if n != OWN_RESULTS and (n not in files or sha(path) != files[n]["sha256"]):
            raise SystemExit(f"STOP: {n} is {'changed' if n in files else 'not in the record'}")
    watch(seen)
    step("refit")


if __name__ == "__main__":
    {"trace": trace, "freeze": freeze, "check": check, "run": run}[sys.argv[1]](*sys.argv[2:])
