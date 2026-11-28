# Arm B1 as a second live research by-election forecast: specification

Written 28 November 2026, before any live B1 forecast was produced. Research only: no forecast the site publishes, no publisher step and no cron reads this folder. The live entries do appear on `/by-elections/scoreboard/` as a research forecaster, labelled as research, beside the C2 live arm.

## The rule B1 failed, and the owner's decision

`BYARM_SPEC.md` (committed af73f14 before any B1 forecast) set three rules for B1 against R, PR 222's averaged arm A2, and said that if any failed, "nothing live is added". B1 failed rule 2. In the second half of 2026 it called the leader in 55 of 87 council by-elections; R called 59; the rule allowed B1 at most 2 fewer than R. Rules 1 and 3 held: 838 of 1,190 leaders against R's 807, share error 6.56 against 7.19; and from 1 July 2025, 202 of 308 against 199, share error 6.05 against 6.74. Source: `results/byarm_summary.json`, written up in `BYARM_RESULTS.md`.

**On 28 November 2026 Tom Pickup, the owner, decided to run B1 live anyway, as a second research arm beside C2.** This overrides the rule. It is recorded here, not hidden, and the B1 back-test verdict stays "fails". His reasons, as given:

1. A live record frozen before polls open is the only clean test of B1. The back-test is flattered: each of B1's three parts was chosen after its score on these same by-elections was known (`BYARM_SPEC.md`, "The honesty problem").
2. The miss is four contests in one half year.
3. Running it changes no forecast the site publishes. (It does add a labelled research row to the scoreboard; it does not change any forecast page, any card or the site's own scoreboard record.)

This override decides only that B1 earns a live record. It does not adopt B1 for May elections, does not make it the site's forecast, and does not relax any rule in any other specification.

## Model version

The version string written with every forecast is `ward-model-2026-11/B1`, with the commit of the code that produced it. The forecaster written into the live file is `uk-elections-research-model-b1`; on the scoreboard ledger it is `uk-elections-research-model-b1-live`.

B1 is exactly the arm `BYARM_SPEC.md` defines and `byarm_fit.py` scored; nothing is retuned after its score:

- **Dataset.** `cache/byarm/data/bridge_level_dataset.pkl`, sha256 `966919d35b7c567021b3b1fff40f0ea82d8b7e0439e1df3da17d3cd849b30f3e` (as recorded in `results/byarm_build_manifest.json`), built by `byarm_build.py`: the corrected dataset of 19,723 rows plus PR 221's 2,681 May and June 2023 contests and 97 bridged May 2026 contests, without rule C. The runner refuses to run if the file's sha256 differs.
- **Inputs.** At a run dated 1 August 2024 or later, which every live run is: C2's 73 inputs (`backtest_b_fit.CLEAN` plus the 18 standing inputs of `bridge_level_fit.standing_inputs`) and the four GE2024 inputs `ge24_reform`, `ge24_labour`, `ge24_con`, `nb_ge24_reform`, in `byarm_fit.B1_FEATS_LATE`'s order. Upcoming and rebuilt rows take the GE2024 inputs from the ward feature file, as `prepare.py` does. Missing values stay missing.
- **Averaging.** A2's 8 member council bag, `byarm_fit.bag_weights` and `byarm_fit.bag_job` unchanged: member b (0 to 7) weights each training row by the count of its council in A2's bootstrap b, drawn over the sorted list of the corrected dataset's 321 councils (`cache/rebuild/corrected/bridge_level_dataset.pkl`, sha256 `3393cfdb...de53a8`) with `numpy.random.default_rng([20261127, b])`; each member fitted with seed 20261127 + b; a council not on that list takes weight 1 in every member; a member with fewer than 50 rows of positive weight is skipped, and if every member is skipped the single fit is used. The lane offset is the mean of the members' predicted offsets on the logit scale, before expit and renormalising.
- **Settings.** Lane settings from `cache/fit_meta.pkl` (sha256 `936d07ee...ac67ad`), the same frozen file; refused if the hash differs.
- **Target and forecast.** As C2: logit(full slate ward share) minus logit(national anchor share), shares floored at 0.3%; forecast expit(logit(anchor) + averaged offset) for each standing lane, renormalised over the standing lanes.

## Training data

**Every contest dated before the run date with a result and a national anchor, by-elections included**, as `LIVE_SPEC.md`, with the B1 dataset in place of C2's:

- The base is the B1 dataset above. Its 107 post-May by-election rows (`set == "byelection"`) are dropped and rebuilt from the contest files on `origin/main` at run time, with `live_forecast.build` unchanged, so every by-election declared since then joins the training data under the same tests as `LIVE_SPEC.md`.
- Training rows for lane k: every anchored row dated before the run date where lane k stood, with at least 50 such rows (`bridge_level_fit.MIN_ROWS`).

Rows for upcoming contests, ward lags, standing rates, lanes and pooling are built exactly as `LIVE_SPEC.md` says, by the same functions (`live_forecast.build`, `contest_row`, `ward_lags`, `standing_inputs`); ward lags look across the whole B1 dataset, so a ward whose latest earlier contest is one of the added May 2023 rows takes that contest.

## National anchor on the run date

Exactly as `LIVE_SPEC.md`: `prepare.poll_anchor(polls, run_date, carry_forward=True)`, unchanged: the mean of GB Westminster polls in the 14 days ending on the latest poll with a date on or before the run date, provided that poll is no more than 21 days before the run date; at least 3 polls carrying each of the five main parties; Others is the remainder, floored at 1%. No anchor is estimated or interpolated. Polls are loaded by `prepare.load_polls` from `data/polling/wikipedia/westminster-2025-04-15-to-2026-04-25.json` and a `data/polling/timeseries.json`, by default the copy on `origin/main`, or a fresher copy given with `--polls`. Whichever is used is copied into `live/inputs/` and its sha256, `generated_at` and latest poll date are written with every forecast. The same anchor applies to every upcoming contest in a run. If the 21 day rule cannot be met, every contest is skipped with `no_polling_anchor`.

## Win chance

Unchanged from `LIVE_SPEC.md`: 20,000 draws with seed 20261127, each standing lane's logit share (here B1's averaged logit share) shifted by an independent normal draw with that lane's `oof_logit_resid_sd` from `cache/fit_meta.pkl`, shares renormalised, the win chance of a lane the fraction of draws it leads. Not calibrated; reported, and the scoreboard scores the called leader.

## When a contest gets no forecast

The same reasons, in the same order, as `LIVE_SPEC.md`: `outside_england`, `no_ward_code_in_feature_file`, `no_published_candidate_list`, `no_polling_anchor`, `standing_lane_without_model`.

## Freezing

Exactly as `LIVE_SPEC.md`, by the same function (`live_forecast.merge_records`). **A forecast is frozen at the time it is written and never revised after polls open.** Polls open at 07:00 Europe/London on polling day. A run before then replaces the contest's record (forecast or skip) with the new one and its new `captured_at`. A run at or after then must leave the record exactly as it stands; the runner refuses any change to it, and a test locks the rule. A contest whose polls have opened without a record never gets one.

The B1 records live in their own file, `live/live_forecasts_b1.json`, with the same record shape and `inputs` block as `live/live_forecasts.json`; the B1 runner never reads or writes the C2 file. The runner refuses to write with uncommitted code in this folder outside `live/`. Each run is committed and pushed the same day, so the push time is independent evidence of the capture time; a record pushed after its polls opened is treated as retrospective whatever its `captured_at` says.

Past-dated runs are for checking the code path only. They write to `results/`, never to `live/`, and are never offered to the scoreboard as live.

## What is compared, and what would retire the arm

The comparison that counts is **B1 live against C2 live on the same contests**: council by-elections where both arms have a live entry on the scoreboard (captured before 07:00 on polling day) and the contest has a scorable result.

**Fixed review after 60 such contests**, or on 31 December 2027 if fewer than 60 have been scored by then, whichever comes first. Nobody changes B1, its inputs or this rule before the review on the strength of interim results.

- **B1 is retired** if, on those common contests, it called fewer leaders than C2 live.
- If it called as many or more, it keeps running, and anything further (adopting it, replacing C2 live with it, using it for May elections) needs a new specification committed before it is acted on. A review that favours B1 is not, by itself, a reason to adopt it.
- **B1 is also retired at once**, with its existing records kept and the reason recorded in this folder, if a fault is found in its code or inputs that changes its forecasts, or if its dataset can no longer be maintained (for example the May 2027 elections are added to C2's dataset and not to B1's).

Retiring means no further B1 runs. Its frozen records and its scoreboard entries are never deleted or edited.

## Limits known in advance

- C2 live, as first run on 27 November 2026, reads the C2 study's dataset from before the 28 November polling input correction (`REBUILD_SPEC.md`); B1's dataset is built on the corrected one. So the two live arms differ by more than B1's three changes. The comparison above is of the two arms as they run, not a clean test of any one part.
- Every limit in `LIVE_SPEC.md` (features fixed in time, England only, national anchor, standing rates over a handful of contests, the ward model alone) and in `BYARM_SPEC.md` (interaction of the three parts untested, added 2023 rows from pooled shares, about 1% of post-May wards missing GE2024 inputs, settings chosen for single fits of C2's inputs).
- B1 called Others first more often than they led in the back-test (31 against 22 from 1 July 2025, `BYARM_RESULTS.md`); a live run may show the same.
