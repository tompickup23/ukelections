# Live by-election forecasts from arm B1

Research only. No forecast the site publishes, no publisher step and no cron reads this folder. The rules are fixed in `BYARM_LIVE_SPEC.md`, committed (e94ee48) before the first B1 forecast.

**B1 failed rule 2 of its back-test** (`BYARM_SPEC.md`: 55 against 59 of 87 by-election leaders in the second half of 2026, when the rule allowed 2 fewer). The owner decided on 28 November 2026 to run it live regardless, as a second research arm beside C2, so that its live record is the test. `BYARM_LIVE_SPEC.md` records the override, the reasons and the rule that would retire the arm.

## The weekly command

Run on this Mac, from `research/ward-model-2026-11/`, any day before the coming Thursday's polls open (07:00 UK time), straight after the C2 run in `LIVE_README.md` and with the same polls file, so both arms see the same contests and the same anchor:

```bash
git fetch origin && scp vps-main:/root/ukelections-polling-publisher/data/polling/timeseries.json /tmp/uke-timeseries.json && uv run python live_forecast.py --polls=/tmp/uke-timeseries.json && uv run python byarm_live_forecast.py --polls=/tmp/uke-timeseries.json
```

Then commit `live/` and push the same day (see "Proving the time" in `LIVE_README.md`; it applies unchanged).

- The `scp` is a read of the nightly publisher's polls file. If it cannot be used, give `--polls` the freshest copy available on this Mac and check its latest poll date: the anchor rule needs a poll dated no more than 21 days before the run date, or every contest is skipped with `no_polling_anchor`. Whichever file is used is copied into `live/inputs/timeseries-<sha>.json` and named with its sha256, `generated_at` and latest poll date in every record.
- Contest files are always read from `origin/main` (`--ref` to change it). Fetch first.
- `--dry-run` prints the forecasts and writes nothing except the polls copy.
- The runner refuses to write if the code in this folder (outside `live/`) has uncommitted changes, and refuses to run unless its three caches have the hashes in `BYARM_LIVE_SPEC.md`.
- One run took 73 seconds on 28 November 2026 (six lanes, eight council bag members each, four parallel jobs, about 22,400 training contests). `--jobs` sets the parallel jobs; keep it at 4 or fewer.

## Inputs

The runner reads four gitignored research cache files under `cache/`:

| File | sha256 | Where it comes from |
|---|---|---|
| `cache/byarm/data/bridge_level_dataset.pkl` | `966919d3...b30f3e` | `byarm_build.py` (PR 224); recorded in `results/byarm_build_manifest.json` |
| `cache/rebuild/corrected/bridge_level_dataset.pkl` | `3393cfdb...de53a8` | `rebuild.py` (PR 211); read only for A2's list of 321 councils |
| `cache/fit_meta.pkl` | `936d07ee...ac67ad` | `fit_predict.py`; the frozen lane settings and lane spreads |
| `cache/drive07/universe_features_v2.csv` | `592a5e96...7f404` | the Drive feature file (`doge:`), see `fetch_inputs.sh` |

On this Mac the first three are in `~/ukelections-research-cache/corrected-2026-11-28/` (`byarm/`, `rebuild/corrected/`, `fit_meta.pkl`) and the fourth in `drive07/` there. A fresh worktree links them read only:

```bash
C=~/ukelections-research-cache/corrected-2026-11-28 && mkdir -p cache/rebuild && ln -s $C/byarm cache/byarm && ln -s $C/rebuild/corrected cache/rebuild/corrected && ln -s $C/drive07 cache/drive07 && ln -s $C/fit_meta.pkl cache/fit_meta.pkl
```

If they are lost, `byarm_build.py` rebuilds the B1 dataset (it needs the corrected build first: `rebuild.py`), and the runner checks the result against the recorded hash.

## Where the output goes

`live/live_forecasts_b1.json`, with exactly the record shape of `live/live_forecasts.json` (see `LIVE_README.md`), with `model_version` `ward-model-2026-11/B1` and `forecaster` `uk-elections-research-model-b1`. The `inputs` block carries the same keys as the C2 file, with `base_dataset` naming the B1 dataset, plus `council_list` (the corrected dataset and its hash). `last_run` adds `inputs_used` (77), `members` (8), the council bag members skipped per lane, and the councils outside A2's list that took weight 1.

The B1 runner never reads or writes the C2 file. A rerun before polls open replaces a contest's record; once polls open the record is frozen, by `live_forecast.merge_records`, the same function the C2 runner uses. Tests:

```bash
uv run python byarm_live_test_freeze.py
uv run python live_test_freeze.py
```

`byarm_live_test_freeze.py` checks that the B1 runner uses that function and its own file, refuses to write with uncommitted code, and that every record in the committed `live/live_forecasts_b1.json` was captured before its polls opened and cannot be changed after.

## Reproduction check

`byarm_live_check.py` runs the B1 live code as of 1 October and 1 November 2026 for the by-elections polling in those months and compares with the cached B1 back-test (`cache/byarm/byarm_predictions.pkl`). Output: `results/byarm_live_check.json`. Results are in the PR description. Past-dated runs are never written to `live/` and never offered as live.

## Getting the entries onto the scoreboard on `main`

As for C2 (`data/scoreboard/README.md`), with B1's own file. In a site branch from `main`: copy `live/live_forecasts_b1.json` over `data/scoreboard/research-ward-model-b1-live.json`, then

```bash
node scripts/scoreboard-log.mjs --import-research-live=data/scoreboard/research-ward-model-b1-live.json
```

and `npm test`, and commit both files. The import sends each record to the forecaster its `model_version` names, so B1's records fill `uk-elections-research-model-b1-live` and never the C2 live arm's.

## What a scheduled run would need

Nothing is scheduled. A weekly job, on this Mac or on vps-main, would need:

1. The four cache files above, copied once into a research checkout that is not the publisher's (the publisher checkout resets to `origin/main` nightly), with `uv sync` run there. The B1 dataset is about 18 MB, the corrected dataset about 16 MB, the feature file about 6 MB.
2. A current polls file: on vps-main the publisher's `data/polling/timeseries.json` directly; on this Mac the `scp` above.
3. A run after the latest statements of persons nominated reach `main` and before Thursday 07:00 UK time; Wednesday evening suits both, with a second run on Monday to catch contests whose statements appear early.
4. Git credentials that can push the research branch, so the commit and push happen in the same job; the push time is the proof of capture.
5. The C2 runner in the same job, first, with the same polls file.
6. On this Mac, the machine awake at the time (a scheduled task or launchd job does not run while it sleeps). On vps-main, Python and `uv` (present; vps-news must not be used).
7. Tom's go-ahead: a cron or timer on either VPS is a change he approves first. The cached datasets are frozen at the B1 study: when May 2027 results arrive, the dataset is rebuilt on this Mac before any server copy is refreshed, and `BYARM_LIVE_SPEC.md` says the arm is retired if B1's dataset falls behind C2's.
