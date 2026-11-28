# 2023 contests as previous results, and a Reform UK entry input: specification

Written 28 November 2026, after `ENTRY_DIAGNOSIS.md` (committed `c796808`) and before any forecast of H or E was produced or scored. **Research only.** Nothing on the site, the engine, the publisher or any published forecast reads this folder. Every new file is prefixed `entry_` or `ENTRY_`; no existing script or result is edited.

## Question

For May 2027 the ward model's weak spot is Reform UK entering wards it did not contest last time: with the 2023 history in, 1,904 of the 3,696 verified 2027 wards are in that group (PR 221). Two changes, each tested bag against bag:

- **H:** do the 2023 contests of the 2027 councils, supplied as previous results only, help or at least do no harm?
- **E:** on top of H, does giving the Reform UK lane the ward's GE2024 Reform UK share where its own history has a gap reduce the bunching of Reform UK forecasts in entry wards, without costing leaders or share error?

## Arms

Every arm is an 8 member council bag exactly as PR 222's A2 (`AVERAGING_SPEC.md`, `averaging_fit.py`): for member b = 0 to 7, councils drawn with replacement by `numpy.random.default_rng([20261127, b])` over the sorted list of the dataset's councils (all 321, so the draw is the same in every arm), each training row weighted by its council's count, rows of undrawn councils left out, member seed 20261127 + b, a member with fewer than 50 rows of positive weight skipped (all skipped: the single fit); the plain mean of the members' predicted logit offsets, then expit and renormalising. Inputs C2's: `backtest_b_fit.CLEAN + bridge_level_fit.STAND` (73). Settings `cache/rebuild/corrected/fit_meta.pkl` (sha256 `936d07ee...c67ad`), not reselected. Cuts, training rule (anchored rows dated before the cut where the lane stood, 50 row minimum), test rows (the six scheduled Mays and the by-elections from May 2018 to November 2026) and the forecastable row rule as `bridge_level_fit.py`.

### R, the reference

A2 itself. Its cached forecasts are reused: `cache/entry/reference/averaging_predictions.pkl` (sha256 `d7aa1737...bcc0b`), a byte copy of PR 222's `cache/averaging/corrected/averaging_predictions.pkl`. **Verified** by `entry_diagnose.py` before this specification: rescored, it gives every set of `results/averaging_summary.json` for A2 on the corrected inputs exactly (six Mays 9,139 of 12,175 wards, share error 6.07; five Mays without 2026, 7,330; by-elections 807 of 1,190, 7.19). `entry_score.py` repeats that check and stops if it fails.

### H, the 2023 contests as previous results only

Built by `entry_build.py` from `cache/rebuild/corrected/dataset.pkl` (sha256 `c2fa5e52...408b`) and `cache/rebuild/corrected/bridge_level_dataset.pkl` (sha256 `3393cfdb...53a8`), the inputs of R.

1. **The 2023 contests.** PR 221's set A, selected by the same rule as `history_build.new_rows` block A: every record of `data/identity/wards-2027-baselines.json` (sha256 `414b844f...9534`) with `method` `same_ward`, `baseline.source` `dc2027`, a ballot not already in the dataset and a code in the feature file, shares summing to 1 within 0.001; lanes from the party labelled shares by `history_build.lane_of_label`; a lane stood if its share is above nil. 2,681 contests (2,677 on 4 May 2023, two on 15 June, two on 22 June); Reform UK stood in 176.
2. **How they enter, against `history_build.py`.** `history_build.py` concatenated them to the dataset as full rows (features, anchors, targets), so they became training rows for every later cut and changed the standing rates on 4 May 2023. Here they are **not rows of the dataset at all**. `entry_build.ward_lags` is the lag block that `history_build.ward_lags` copies from `prepare.py`, with one change: the 2,681 contests join the per code history in which the latest earlier contest is looked up, but **not** the year means that `prev_rel_*` subtracts, which stay the dataset's own (so a row whose latest earlier contest is unchanged keeps its lags exactly). Only `prev_rel_*`, `prev_gap_years` and `has_prev` are recomputed; every other column of the final dataset is R's. Not training rows, not test rows, no anchor.
3. **Left out:** PR 221's set C (the 35 code reissues, whose relabelling cost 11 wards there) and set B (the 97 bridged May 2026 rows).
4. **Standing inputs.** `bridge_level_fit.standing_inputs` unchanged, over the dataset's rows, so `nat_stand_*` and `cou_stand_*` are R's. Then `prev_nat_stand_*`, the national standing rate at the ward's latest earlier scheduled contest, also counts the 2023 contests as scheduled contests: where a lag contest of the same code is later than the row's previous scheduled contest in the dataset (or there is none) and earlier than the row, the date becomes the lag contest's and the rate is `nat_stand_*` on that date from the dataset's rows (blank on a date with no dataset row).

**Checks, run before this file was committed** (`results/entry_build_manifest.json`): with no contests added, the lag function reproduces R's lag columns on every one of the 19,723 rows (H0); only lag columns change (H1); every changed row is a later row of a code that gained a 2023 contest (H2); no row loses a previous contest (H3). **268 rows change, all by-elections** (95 in 2024, 115 in 2025, 58 in 2026; 261 anchored), and all 268 gain a previous contest where they had none. **No May test row's inputs change**: the 2027 councils last voted in 2023 and next vote in 2027, so H can move the six Mays only through the training rows of cuts from 2024. Its use is the 2027 forecast, where 1,804 of the 1,861 wards with no history in the first dry run could gain a previous result (`HISTORY_GAP.md`).

### E, H plus one Reform UK entry treatment

From the diagnosis: the GE2024 Reform UK share is the one descriptor known beforehand that separates strong entry wards from weak ones beyond the forecast, and C2 does not use it; but PR 220's S1, which gave it to every lane as a new input, did not reduce bunching in entry wards. The treatment fixed here routes it into the one input the model has learned to trust for Reform UK, and only where that input has a gap:

- A new column `prev_rel_ref_entry`, equal to `prev_rel_ref` except on rows **dated after 4 July 2024** with **`has_prev` 1 and `prev_rel_ref` blank** (a previous contest without a Reform UK candidate) and a GE2024 share present, where it is **`ge24_reform` minus 0.16147668216104508** (the mean of `ge24_reform` over the 8,175 rows of `cache/drive07/universe_features_v2.csv`, sha256 `592a5e96...97404`; checked by `entry_build.py`).
- **The Reform UK lane only** uses `prev_rel_ref_entry` in place of `prev_rel_ref`, in its training rows and its test rows, at every cut. The other five lanes keep H's inputs unchanged. No flag marks the filled rows: the point is that the lane reads the ward's GE2024 Reform UK result as its previous Reform UK result.
- Rows before 5 July 2024 are never filled (GE2024 had not happened), and rows with no previous contest are never filled (that group is not bunched, `ENTRY_DIAGNOSIS.md`).

Counts (`results/entry_build_manifest.json`): 2,591 rows filled, 2,499 of them where Reform UK stood; anchored with Reform UK standing: 40 by-elections in 2024, 121 May 2025 wards, 213 by-elections in 2025, 2,027 May 2026 wards, 92 by-elections in 2026. Two rows qualify but have no GE2024 share and stay blank.

So E differs from H only in Reform UK lane jobs at cuts whose training or test rows include a filled row (the cuts from July 2024).

## How the fits are run

`entry_fit.py --arm H`, then `entry_fit.py --arm E`, each once. Jobs, members and averaging as above, 4 jobs at once, checkpointed in chunks as `averaging_fit.py` (a restart reuses chunks written under the same fingerprint; it changes how results are saved, not what is fitted).

**Exact reuse, checked.** A (cut, lane) job whose inputs, targets and weights on every training and test row are identical to those of the arm it builds on has identical forecasts, because every fit is deterministic. So H copies R's cached offsets for such jobs (all jobs at cuts before the first changed row), and E copies H's. Before the H run, `entry_fit.py --check` refits 12 jobs of R on R's inputs with this script's code path (the first 4 jobs, 4 at the May 2025 cut, 4 at the May 2026 cut) and requires their offsets to equal R's cached `off_a2_*` exactly; if not, nothing is copied and every job is fitted. The number of jobs fitted and copied is reported.

## Scoring, `entry_score.py`, once

As `averaging_score.py`: `score.score_arm`, leaders over every row in a set (a row an arm cannot forecast is a miss), share error `share_mae_pp_all_lanes`, the leader probability mapper from `fit_meta.pkl`. Original rows: the 12,175 scheduled May wards and 1,190 by-elections of R, by ballot id.

### Rules for H against R

The four rules of `BRIDGE_LEVEL_SPEC.md`, with R as the benchmark, plus the five May and by-election conditions:

1. Pooled over the six Mays, H calls **more** leaders than R (9,139).
2. Pooled, its share error is no higher than R's (6.07; compared unrounded as `score_arm` reports it, two decimals).
3. It calls at least as many leaders as R in at least four of the six years.
4. In no year does it call fewer leaders than R by more than 1% of that year's wards.
5. Rules 1 and 2 also hold pooled over the five Mays without 2026 (R: 7,330).
6. By-elections, all 1,190: leaders at least as many as R's (807) and share error no higher (7.19).

**H passes** only if all six hold. **Stated in advance:** H changes no May row's inputs, so rule 1 needs H's training changes to gain wards; a tie fails it. A failure of H on rule 1 alone would mean "no gain on the back test", not harm, and is reported as such; it does not pass.

### Rules for E against H

Rules 1 to 6 above with H in place of R, and:

7. **Entry wards from May 2025**, pooled: the rows of the six Mays' May 2025 and May 2026 wards and the by-elections from 1 May 2025 that are entry rows under **R's** dataset (Reform UK stood, a previous contest, no Reform UK candidate in it; the same rows for every arm: 2,148 May wards forecast and 135 by-elections forecast in `ENTRY_DIAGNOSIS.md`): (a) the gap between Reform UK called first and Reform UK won is smaller than H's, in absolute value; **and** (b) Reform UK's calibration slope (least squares slope of actual on forecast share where it stood, as `spread_diagnose.reform_block`) is closer to 1 than H's.

**E passes** only if all seven hold. Rule 7's measures are also reported for the Mays and the by-elections separately, and the May part is almost all May 2026 (2,027 of the 2,148 wards).

**Stated in advance:** the entry evidence is two elections, May 2025 and May 2026, in both of which Reform UK was rising. A pass is a lead for the May 2027 sealed test, not proof that the treatment works when Reform UK is level or falling.

### Which arm goes into the dry run

E, if E passes against H **and** rules 1 to 6 hold for E against R. Otherwise H, if H passes against R. Otherwise R, so that at least the averaged base is seen on the 2027 wards. May 2026 alone decides nothing: it counts in the pooled figures like any other year and rule 5 requires the pooled result to hold without it.

**Reported, not rules:** every set, per year, for R, H and E; Reform UK's block in the three groups (previous Reform UK result, entry, no previous contest) for the Mays 2025 and 2026 and the by-elections from May 2025; the 268 by-elections whose inputs H changed, all three arms; party called first against won at May 2025 and May 2026.

## The 2027 dry run with the chosen arm

`entry_v2027.py` runs PR 219's `v2027_forecast.main` and `v2027_aggregate.main` (`V2027_SPEC.md`) unchanged except:

- **the base dataset** is the chosen arm's (`cache/entry/H/bridge_level_dataset.pkl` for H or E; R's own for R), its hash added to the dry run's hash check;
- **the ward lags** of the 2027 rows and the rebuilt post-May by-elections (`live_forecast.ward_lags`, called inside `v2027_forecast.build`) also look up the 2,681 lag contests, by `entry_build.ward_lags`'s rule (lookup yes, year means no), and `prev_nat_stand_*` follows step 4 above (H and E only);
- **the fit** (`live_forecast.fit_and_predict`) is replaced by the arm's 8 member council bag on the same training rows, members drawn as above over R's council list (a training row whose council is not in that list, which can only be a rebuilt post-May by-election, takes weight 1 in every member; the number is reported); for E the Reform UK lane reads `prev_rel_ref_entry`, filled for 2027 rows by the same rule (dated after 4 July 2024, previous contest without Reform UK, GE2024 share minus 0.16147668216104508);
- **outputs** go to new files beside PR 219's, never over them: `data/forecasts/research/wards-2027-dryrun-entry.json`, `results/entry_v2027_coverage.json`, `results/entry_v2027_results.json`, `results/entry_v2027_compare.json`.

Same run date (28 November 2026), polls file, contest files commit, ward list, standing rule, seed and win chance draws. In the output file the `c2` key holds the chosen arm's forecast and `m50` the swing blend applied to it, as the unchanged scripts name them; the file's `about` text says so.

Reported beside PR 219's figures (`results/v2027_results.json`): wards with an earlier contest in the model's history; the 3,696 verified wards in each of the three groups (previous result with Reform UK, without, none) from the dry run's own built frame, as `history_v2027.reform_groups` counts them; national seats by lane under M0, with seats not covered; councils callable; and control calls that changed against PR 219, council by council. The write up's first paragraph says it is an unpublished dry run, not a prediction. No page reads the new file.

## Run rule

`entry_build.py` once (done, checks above). This file, the build manifest and the fit and score scripts are committed before any fit. `entry_fit.py --check`, then `--arm H` and `--arm E`, each once; `entry_score.py` once, writing `results/entry_results.json`; then `entry_v2027.py` once with the arm the rules choose. A fault that stops a run may be fixed without reading a score and is reported. Nothing is changed after a score is seen.

## Limits known in advance

- The 2023 contests are pooled shares from a derived file, not candidate votes (`HISTORY_SPEC.md`). PR 221 checked the file against 1,607 contests held in both, to 0.0000012.
- H moves the back test only through 268 by-elections' inputs and the training of later cuts; it is mainly a 2027 change, and its back test can show only that it does no harm.
- The GE2024 share is a constituency result bridged to wards by LSOA composition; it carries the 2024 candidate field and tactical voting. In wards where Reform UK was not standing in July 2024 it would be zero; that cannot be told apart here.
- Settings are not reselected for the bag or for the new column.
- Rule 7 rests mostly on May 2026, which earlier studies have scored many times.
