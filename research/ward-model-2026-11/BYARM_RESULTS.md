# By-election arm B1: results

Scored once, 28 November 2026, under `BYARM_SPEC.md` (committed af73f14 before any B1 forecast). Every figure below is from `results/byarm_summary.json` unless another file is named. Leaders are by-elections or wards where the arm's called leader topped the poll. Share error is the mean absolute error in percentage points over all six lanes (`share_mae_pp_all_lanes`).

**Verdict: B1 fails.** Rules 1 and 3 hold. Rule 2 does not: in the second half of 2026, B1 called 55 of the 87 by-election leaders and R called 59, which is 4 fewer when the rule allows at most 2. So there is no live B1 arm. `BYARM_LIVE_SPEC.md` and `byarm_live_forecast.py` were drafted beforehand and are not committed, and no B1 live forecast was produced.

**Even a pass would not have been clean evidence.** B1 is built from S1 and PR 221's history, and both were chosen after their scores on these same by-elections were known. So the back test cannot separate a real gain from selection. The only clean test of any by-election arm is a live record, frozen before polls open. C2's live record (`live/live_forecasts.json`) is the one running.

## The arms

- **R**: PR 222's A2, the 8 member council bag on C2's inputs. I reused its cached forecasts after verifying them. The run record matched (dataset sha256 `3393cfdb...`, settings sha256 `936d07ee...`, 8 members, 490 lane jobs, 91 cuts, exact C2 reproduction). A rescore matched `results/averaging_summary.json` in all 9 sets (`r_verification`).
- **B1**: R's bag on S1's inputs from 1 August 2024, fitted on PR 221's extended dataset without its rule C relabelling. Built by `byarm_build.py`, which passed checks K1 to K6 (`results/byarm_build_manifest.json`). Dataset sha256 `966919d3...`. Before the full fit, `byarm_fit.py` refitted A2 on R's own data at cuts 2025-05-01 and 2026-11-01: 12 lane jobs over 7,644 rows matched exactly (largest difference 0.0, `cache/byarm/byarm_fit.log`). The full fit ran 490 lane jobs over 91 cuts and 16,139 test rows, of which 15,949 were forecast, in 6,143 seconds (`b1_run`). Eight member fits were skipped for having fewer than 50 rows. The 14 councils not in A2's list took weight 1.

## The rules (B1 against R)

| Rule | R | B1 | Holds |
|---|---|---|---|
| 1. All 1,190 by-elections: more leaders and lower share error | 807, 7.19 | 838, 6.56 | yes |
| 2. 2025 H2 (140): B1 leaders at least R's minus 2 | 96 | 100 | yes |
| 2. 2026 H1 (81) | 44 | 47 | yes |
| 2. 2026 H2 (87) | 59 | 55 | **no** |
| 3. From 1 July 2025 (308): leaders at least R's and share error no higher | 199, 6.74 | 202, 6.05 | yes |

## By-elections by half year (reported)

Each cell gives leaders, then share error. C2 is shown for reference.

| Set | Rows | C2 | R | B1 |
|---|---|---|---|---|
| 2023 H2 | 52 | 43, 6.75 | 42, 6.87 | 41, 7.15 |
| 2024 H1 | 113 | 62, 9.43 | 66, 9.34 | 74, 8.15 |
| 2024 H2 | 197 | 106, 8.30 | 107, 8.14 | 123, 6.67 |
| 2025 H1 | 184 | 117, 7.49 | 120, 7.40 | 125, 6.71 |
| 2025 H2 | 140 | 92, 6.91 | 96, 6.89 | 100, 6.22 |
| 2026 H1 | 81 | 45, 6.70 | 44, 6.81 | 47, 6.06 |
| 2026 H2 | 87 | 53, 6.61 | 59, 6.45 | 55, 5.78 |
| After 7 May 2026 | 107 | 68, 6.66 | 73, 6.55 | 69, 5.82 |
| All | 1,190 | 786, 7.26 | 807, 7.19 | 838, 6.56 |

Up to 2023 H1, R and B1 give identical figures. From May 2023 onwards they diverge because B1's training adds PR 221's May 2023 rows, and S1's inputs start at 1 August 2024. B1 called a different leader from R in 165 of the 1,190 by-elections (`leaders_differing_R_vs_B1`). On the 1,149 forecast by-elections, B1's Brier score is 0.384 against R's 0.424.

B1 cuts share error in every half year from 2024 H1, and wins on leaders overall. But in the one half year that is closest to live use, its leaders fall below R's by more than the rule allows. Its share error is still the lowest of the three arms in that half year.

## Leaders called first against led, by lane (reported)

After 7 May 2026 (107 by-elections). C2 called Reform UK first 30 times when Reform UK led 22.

| Lane | Led | C2 | R | B1 | Signed share error C2 / R / B1 |
|---|---|---|---|---|---|
| Reform UK | 22 | 30 | 29 | 27 | 1.63 / 1.66 / 0.97 |
| Labour | 23 | 13 | 15 | 16 | -3.30 / -3.06 / -2.05 |
| Conservative | 25 | 28 | 26 | 25 | 1.23 / 1.02 / 0.96 |
| Liberal Democrats | 19 | 17 | 17 | 19 | -1.75 / -1.95 / -2.20 |
| Green Party | 15 | 17 | 18 | 15 | 1.95 / 1.75 / 1.91 |
| Others | 3 | 2 | 2 | 5 | -0.14 / 0.46 / 0.26 |

From 1 July 2025 (308 by-elections), Reform UK led 89 times. C2 called it first 116 times, R 113 times and B1 92 times. B1's signed Reform UK share error is -0.21 points, against R's 0.85 (`lanes_from_2025-07-01`). Most of B1's gain is fewer false Reform UK calls. The cost is more calls for Others: 31 against 22 that led.

## The six Mays (reported, not ruled)

| May | Wards | C2 | R | B1 |
|---|---|---|---|---|
| 2019 | 1,678 | 1,375, 6.18 | 1,374, 6.10 | 1,374, 6.10 |
| 2021 | 2,255 | 1,713, 6.04 | 1,694, 6.10 | 1,694, 6.10 |
| 2022 | 2,533 | 2,138, 5.70 | 2,135, 5.68 | 2,135, 5.68 |
| 2023 | 1,734 | 1,442, 5.43 | 1,437, 5.48 | 1,434, 5.85 |
| 2025 | 1,399 | 703, 8.30 | 690, 8.55 | 753, 7.87 |
| 2026 | 2,576 | 1,764, 5.48 | 1,809, 5.30 | 1,733, 5.39 |
| Pooled six | 12,175 | 9,135, 6.08 | 9,139, 6.07 | 9,123, 6.05 |

B1 is better in May 2025 and worse in May 2026, where it calls 76 fewer leaders than R. B1 alone on its added rows (`added_rows_b1_only`): May 2023, 1,402 of 2,677 leaders and share error 13.19; May 2026, 61 of 97 leaders and share error 7.46.

## What this means

- B1 does not replace R or C2 as a by-election arm, and gets no live run.
- The pattern is consistent: GE2024 inputs and the extended history cut Reform UK over calls and share error on by-elections. But B1 loses leaders in 2026 H2 and in May 2026. Any next arm built on these inputs has the same honesty problem, and it should be judged on a live record, not on a further back test of these contests.
- Nothing on the site, the publisher or the scoreboard reads B1's forecasts.

## Files

- `BYARM_SPEC.md`: rules, committed before the fit.
- `byarm_build.py`, `byarm_fit.py`, `byarm_score.py`: build, fit, score.
- `results/byarm_build_manifest.json`, `results/byarm_summary.json`: outputs.
- `cache/byarm/` (gitignored): dataset, predictions, logs.
