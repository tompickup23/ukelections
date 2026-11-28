# Averaging several fits of the ward model's C2 arm: results

28 November 2026. **Research only**; nothing on the site, the engine or the published forecast reads anything here. Specification: `AVERAGING_SPEC.md`, committed before any averaged forecast was produced or scored (`307873a`). Each input set was fitted once and scored once (`averaging_score.py`, one run). Nothing was changed after a score was seen.

Every figure below comes from `results/averaging_summary.json` unless another file is named. "Leaders" means wards (May) or contests (by-elections) whose first-placed party was called correctly, out of every ward in the dataset on that day. Share error is the mean absolute error over all lanes, in percentage points, as `score.score_arm` returns it.

## Verdict

1. **Neither variant is supported. C2 stays the base arm, unchanged.**
2. **Both variants are far more stable.** Across the two input sets, C2 changes the called leader in 243 May wards. The seed bag (A1) changes 139 and the council bag (A2) changes 81. Both pass S1 and S2.
3. **Neither is "no less accurate" by the rules fixed in advance.**
   - **A1** fails rules 1, 1b, 2 and 4. On the "Both" inputs it calls 9,118 pooled May leaders against C2's 9,135, with share error 6.09 against 6.08. At May 2025 it calls 673 against 703, which is 30 fewer, past the 1% limit of 14.
   - **A2** passes rules 1, 2 and 4, but fails 1b and 3. It calls 9,139 pooled against 9,135, with share error 6.07 against 6.08. All of that gain is May 2026 (1,809 against 1,764). Without 2026 it calls 7,330 against 7,371. It is behind C2 in five of the six years, by 1 to 19 wards each, and ahead only in 2026.
4. **May 2026 decided nothing, as the specification required.** A2's pooled pass on rule 1 rests entirely on May 2026, and rule 1b catches it.
5. **What this says about C2's own figures.** On the "Both" inputs C2's May 2025 result, 703 of 1,399, is the highest of the six May 2025 figures here. The other five run from 647 to 690: C2 on "PR 199 only", and A1 and A2 on both sets. The averaged arms are designed to cancel fit noise, and they put May 2025 between 662 and 690. So the 703 looks partly like a favourable draw. C2's pooled lead over C0 that `REBUILD_RESULTS.md` reports is about 196 wards, 165 of them from 2025 and 2026, and it should be read with an uncertainty of a few tens of wards. This is a reading of the figures, not a rule from the specification.
6. **Nothing changes for a later session's base arm.** No variant passed, so there are no new settings to adopt.

## Reproduction

C2 inside each full run equals the rebuild cache's C2 exactly: the same missing rows and a largest absolute offset difference of 0.0 in every lane, on both input sets (`cache/averaging/<set>/averaging_predictions_run.json`, `c2_reproduced_exactly: true`). C2's scores therefore match `results/rebuild_bridge_level_summary_corrected.json` and `..._pr199.json`: on "Both", 9,135 of 12,175 pooled May wards with share error 6.08, and 786 of 1,190 by-elections with 7.26.

## Stability: leaders that change between "PR 199 only" and "Both"

| May | Wards | C2 | A1, seed bag | A2, council bag |
|---|---|---|---|---|
| 2019 | 1,678 | 0 | 0 | 0 |
| 2021 | 2,255 | 0 | 0 | 0 |
| 2022 | 2,533 | 0 | 0 | 0 |
| 2023 | 1,734 | 0 | 0 | 0 |
| 2025 | 1,399 | 151 | 84 | 44 |
| 2026 | 2,576 | 92 | 55 | 37 |
| **Pooled six** | 12,175 | **243** | **139 (57%)** | **81 (33%)** |
| By-elections | 1,190 | 61 | 40 | 33 |

- **S1 limit:** three quarters of 243, which is 182.25. Both variants are within it.
- **S2:** neither variant changes more leaders than C2 in any May.

**Net change in leaders called correctly** (Both minus PR 199 only):

| | C2 | A1 | A2 |
|---|---|---|---|
| May 2025 | +56 | +11 | +3 |
| May 2026 | minus 12 | minus 4 | minus 9 |
| By-elections | minus 19 | minus 11 | minus 8 |

The 2019 to 2023 rows cannot move. The two input sets differ only in by-election anchors from July to December 2024, and those rows are not in the training data of any cut up to May 2023.

A1 changes a little over half as many leaders as C2. So the early stopping draw is part of the noise, but not all of it. A2 averages over which councils trained each member as well as over seeds, and it removes about two thirds.

## Accuracy, "Both" inputs: leaders called (share error in brackets)

| May | Wards | C2 | A1 | A2 |
|---|---|---|---|---|
| 2019 | 1,678 | 1,375 (6.18) | 1,375 (6.18) | 1,374 (6.10) |
| 2021 | 2,255 | 1,713 (6.04) | 1,713 (6.04) | 1,694 (6.10) |
| 2022 | 2,533 | 2,138 (5.70) | 2,138 (5.70) | 2,135 (5.68) |
| 2023 | 1,734 | 1,442 (5.43) | 1,442 (5.43) | 1,437 (5.48) |
| 2025 | 1,399 | 703 (8.30) | 673 (8.37) | 690 (8.55) |
| 2026 | 2,576 | 1,764 (5.48) | 1,777 (5.46) | 1,809 (5.30) |
| Pooled six | 12,175 | 9,135 (6.08) | 9,118 (6.09) | 9,139 (6.07) |
| Pooled five, without 2026 | 9,599 | 7,371 (6.29) | 7,341 (6.31) | 7,330 (6.34) |
| By-elections | 1,190 | 786 (7.26) | 792 (7.25) | 807 (7.19) |

A1 equals C2 exactly from 2019 to 2023. No lane fit at those cuts has more than 10,000 training rows, so early stopping is off and all eight seeds give the same model.

### The rules, each variant against C2

| Rule | A1 | A2 |
|---|---|---|
| S1, pooled changes at most 182.25 | pass (139) | pass (81) |
| S2, no May with more changes than C2 | pass | pass |
| 1, pooled leaders at least 9,135 | **fail** (9,118) | pass (9,139) |
| 1b, the same without 2026, at least 7,371 | **fail** (7,341) | **fail** (7,330) |
| 2, pooled share error no higher than 6.08 | **fail** (6.09) | pass (6.07) |
| 3, at least as many leaders in four of six years | pass (five: 2019 to 2023 tie, 2026 ahead) | **fail** (one: 2026) |
| 4, no year worse by more than 1% of its wards | **fail** (2025: 30 fewer, limit 13.99) | pass (largest shortfall 2021: 19, limit 22.55) |
| B1, by-election leaders at least 774.1 | pass (792) | pass (807) |
| B2, by-election share error no higher than 7.26 | pass (7.25) | pass (7.19) |
| **Stable** | yes | yes |
| **No less accurate** | no | no |
| **Supported** | **no** | **no** |

**One departure from the specification's wording.** The specification said share errors would be "compared unrounded". `score.score_arm` returns them rounded to two decimals, and `bridge_level_score.py` compares those rounded values, so `averaging_score.py` does the same. Rounding cannot change either verdict:
- A1's 6.09 against 6.08 means its unrounded value is at least 6.085 and C2's is below 6.085.
- A2's 6.07 means its unrounded value is below 6.075, and C2's is at least 6.075.

### "PR 199 only" inputs, for reference (not part of the rules)

| | C2 | A1 | A2 |
|---|---|---|---|
| May 2025 | 647 (8.48) | 662 (8.44) | 687 (8.54) |
| May 2026 | 1,776 (5.41) | 1,781 (5.38) | 1,818 (5.25) |
| Pooled six | 9,091 (6.09) | 9,111 (6.08) | 9,145 (6.06) |
| By-elections | 805 (7.29) | 803 (7.27) | 815 (7.20) |

### May 2025, Reform UK (descriptive)

Reform UK stood or scored in 1,393 wards and led in 551 of them. The figures below are its signed share bias (forecast minus actual) and the wards where each arm called it first.

| | C2 | A1 | A2 |
|---|---|---|---|
| Signed bias, points | minus 4.22 | minus 4.45 | minus 5.06 |
| Called first | 447 | 425 | 454 |

## What the result means

- **Averaging does what it promises on stability.** A council bag of eight cuts the leaders that move under a small input change by two thirds.
- **It costs accuracy in the years that are not May 2026.** Each A2 member trains on about two thirds of the councils with settings chosen for a full single fit, so each member is weaker. The mean of eight does not make that back in 2019 to 2025.
- **A2's gains at May 2026 and at by-elections are reported, not counted.** Both sets of contests have shaped earlier work, and the rule fixed in advance does not rest on either.
- **A fairer test of averaging would choose the settings for the averaged model itself.** For example, a bag of full-data fits with row subsampling, or settings reselected for bagged members, and it would be judged by these same rules. That is a new test with its own specification. It is not a rerun of this one.
- **For the May 2027 sealed test,** the stability figures say that a margin of a few tens of wards between two arms is within the noise of a single fit.

## The run

- **Commands:** `uv run python averaging_fit.py --polls corrected`, then `--polls pr199`, then `uv run python averaging_score.py`. The logs are `cache/averaging/averaging_run.log` and `cache/averaging/averaging_score.log` (gitignored).
- **Fit time:** 5,770 seconds for "Both" and 9,347 seconds for "PR 199 only", each 490 to 491 lane jobs at eight at a time. The Mac was shared with other sessions' fits and video encoding, with load averages between 30 and 160.
- **Members skipped:** eight A2 members in each set had fewer than 50 rows of positive weight and were left out of their job's mean. Those are early Reform UK lane fits, where the whole lane has only just passed 50 rows.
- **Two attempts lost before any output, with nothing scored:**
  - Attempt 1 was stopped after about 2.5 hours by a reboot of the Mac.
  - Attempt 2 was stopped by hand after about five minutes so that checkpointing could be added.

  The checkpointing writes each chunk of 48 jobs to disk and reuses it on restart. It changes how results are saved, not what is fitted. Every job is deterministic and independent of the others, and the exact C2 reproduction in the final run confirms the fitted values are unchanged.
- **Unchanged from C2:** inputs, settings (`fit_meta.pkl`, sha256 `936d07ee...c67ad`), cuts, training rule, the 50-row minimum, anchors, the forecastable-row rule and the scoring function.
