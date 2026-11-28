# One combined by-election arm for the ward model (B1): specification

Written 28 November 2026, before any B1 forecast was produced or scored. **Research only.** Nothing on the site, the engine, the publisher or any published forecast reads this folder. Every new file in this study is prefixed `byarm_` or `BYARM_`; no existing script or result is edited.

## Question

Three studies of 28 November 2026 each improved the ward model's council by-election forecasts while failing their own rules on the six May elections:

| Study | Arm | By-elections, leaders of 1,190 (share error) | Source |
|---|---|---|---|
| Base | C2, single fit, corrected inputs | 786 (7.26) | `results/rebuild_bridge_level_summary_corrected.json` |
| PR 222, averaging | A2, mean of 8 fits on council bootstrap samples | 807 (7.19) | `results/averaging_summary.json` |
| PR 220, Reform UK spread | S1, the ward's GE2024 shares as inputs from the August 2024 cut | 812 (6.92) | `results/spread_summary.json` |
| PR 221, history | C2 on the dataset extended with 2,681 May 2023 contests and 97 bridged May 2026 contests | 809 (6.81) | `results/history_results.json` |

"Leaders" counts by-elections, May 2018 to November 2026, whose first placed lane the arm called first, out of all 1,190; a contest an arm cannot forecast counts as a miss. Share error is the mean absolute error in points over lanes with a forecast or an actual share (`score.score_arm`, `share_mae_pp_all_lanes`).

**Does one arm that combines all three call by-elections better than the averaged reference, by enough and in the recent periods, to run live beside C2?**

## The arm, B1

All three changes at once; everything not named here is A2's, which is C2's (`AVERAGING_SPEC.md`, `bridge_level_fit.py`): the frozen lane settings `cache/fit_meta.pkl` (sha256 `936d07ee...ac67ad`), the six scheduled cuts and the monthly by-election cuts from May 2018 to November 2026 (each on contests dated before it), the 50 row minimum per lane, forward only training on anchored rows where the lane stood, the forecastable row rule, expit and renormalisation over standing lanes.

1. **Dataset: PR 221's extension without its code reissue relabelling.** `byarm_build.py` builds the dataset as `history_build.py` does (rows A and B of `HISTORY_SPEC.md`: the 2,681 May and June 2023 contests from `data/identity/wards-2027-baselines.json`, and the 97 bridged May 2026 contests), with ward lags recomputed and both anchor stages rerun unchanged on the corrected build's polling files, **but without rule C**: the 35 dataset rows that rule C moved onto a 2027 ward code keep their original code, features and region. **Reason for the exclusion:** `HISTORY_RESULTS.md` (point 3) found that rule C cost wards. The 28 relabelled May 2023 rows lost their previous result (the pre-redraw ward, which C2 had used) and were called 21 right under the base and 10 under the extension; 11 of the 17 May 2023 leaders lost came from that rule. An old boundary result carries most of a ward's party pattern; rule C threw it away. The build reuses `history_build.new_rows` and undoes rule C on exactly the rows it relabelled (restoring `gss`, the 44 feature columns and `region` from the corrected stage 1 dataset) before the lags and anchors are computed, so the result is what `history_build.py` would make with rule C switched off. Its output goes to `cache/byarm/data/`.

   Checks before any fit, written to `results/byarm_build_manifest.json`; the build stops naming any that fails:
   - **K1.** Every input of `history_build.py` present with the hash it requires, and the six polling files equal the corrected build's.
   - **K2.** Same rows as `cache/history/bridge_level_dataset.pkl` (sha256 `results/history_manifest.json`), in the same order: the 19,723 corrected rows plus the 2,778 added.
   - **K3.** On the 35 rule C rows, `gss`, every feature and `region` equal the corrected dataset's.
   - **K4.** Against the PR 221 dataset, the only columns that differ are the ward lag columns (`prev_rel_*`, `prev_gap_years`, `has_prev`), stage B's previous contest columns (`prev_date`, `prev_anchor_kind`, `prev_s_*`, `prev_a_*`) and, on the 35 rule C rows only, `gss`, the 44 feature columns, `region` and `region_code` (the columns `HISTORY_SPEC.md` check R2 allows); and the only rows that differ are the 35 rule C rows and rows whose ward code is one of the (at most 70) codes rule C moved a row from or to. Anchor columns identical everywhere.
   - **K5.** Against the corrected dataset, on its 19,723 rows: anchor columns identical; only the ward lag and stage B previous contest columns named in K4 differ.
   - **K6.** Lane shares sum to 1 within 0.001 on every row; every previous contest is dated before its row.

2. **Inputs: S1's.** At cuts dated before 1 August 2024, C2's 73 inputs (`backtest_b_fit.CLEAN` plus the 18 standing inputs of `bridge_level_fit.standing_inputs`, computed over the B1 dataset). At cuts dated 1 August 2024 or later, those 73 plus `ge24_reform`, `ge24_labour`, `ge24_con` and `nb_ge24_reform`, exactly as `SPREAD_SPEC.md` defines S1. The added rows take these four from the feature file (rows A) or the bridge rule (rows B), as `history_build.py` already does for every feature column. Missing values stay missing.

3. **Averaging: A2's 8 member council bag.** For member b (0 to 7), seed 20261127 + b, each training row is weighted by the number of times its council is drawn in bootstrap b; rows of councils not drawn are left out; a member with fewer than 50 rows of positive weight is skipped; the lane offset is the plain mean of the members' predicted offsets on the logit scale, before expit and renormalising. **The draw is A2's draw.** A2 drew over the sorted list of the corrected dataset's 321 councils with `numpy.random.default_rng([20261127, b])`; B1 uses exactly that list and those draws, so each of those councils carries the same count in member b as it did in A2. The B1 dataset adds 14 council slugs that appear only in the added 2023 rows (`ashfield`, `bolsover`, `derby`, `folkestone-and-hythe`, `herefordshire`, `high-peak`, `hinckley-and-bosworth`, `malvern-hills`, `oadby-and-wigston`, `rushcliffe`, `south-hams`, `test-valley`, `west-lindsey`, `wyre-forest`). Each takes weight 1 in every member, its expected count under the bootstrap. Drawing afresh over 335 councils would change every council's count and make B1 against R partly a comparison of two random draws, the noise PR 222 measured; keeping A2's draw means B1 minus R isolates the dataset and the inputs.

   B1 at cuts before 1 August 2024 is therefore A2 refitted on the extended dataset (which adds rows only from May 2023, so cuts up to May 2023 see the same training rows as A2 except for the lags and previous contest columns of K5); from August 2024 it is all three changes.

## The reference, R

**R is PR 222's A2**: the same council bag on the corrected dataset with C2's inputs. Its forecasts are cached at `cache/averaging/corrected/averaging_predictions.pkl` (columns `a2_*`). They are reused only if `byarm_score.py`, before scoring B1, verifies all of:

- `cache/averaging/corrected/averaging_predictions_run.json` records the corrected dataset's sha256 (`3393cfdb...`), the frozen settings (`936d07ee...`), 8 members, 490 lane jobs, 91 cuts and an exact C2 reproduction;
- rescored with `averaging_score.score_set`, A2's leaders, wards forecast and share error equal `results/averaging_summary.json` (`scores.corrected.<set>.arms.a2`) in every one of its nine sets.

If either fails, R is refitted with `averaging_fit.py --polls corrected` unchanged before B1 is scored, and that is reported. In addition `byarm_fit.py` refits A2 itself, with B1's own code path, on the corrected dataset with C2's inputs for two cuts (May 2025 and the monthly cut of 1 November 2026, every lane) and stops unless every predicted offset equals the cached `off_a2_*` exactly. That shows B1's fitting code is A2's.

C2's single fit (the cached `c2_*` in the same file) is reported beside both for orientation; it is not the benchmark.

## The honesty problem, and how it is handled

Each of the three parts was scored on these same 1,190 by-elections and survives into this study because it did well there. A score for the combination on the same contests is therefore flattered: it is selected on its own test set, three times over. Nothing in this study removes that. What it does:

- The rules below are judged on the recent by-elections, from 1 July 2025, reported by half year, as well as on all 1,190, so that a gain concentrated in early years, or in one half year, does not carry the verdict. These contests were also seen by all three studies; they are not clean either. They are simply the contests nearest to the live use, and a combined arm that loses recent contests to R is not worth running live whatever its total.
- **The only clean test of B1 is its live record from now on**: forecasts captured before polls open, frozen, and scored on the public scoreboard against C2's live forecasts and every other forecaster. The write up says so plainly in its first paragraph, whatever the verdict.

## Pass rules, B1 against R, all must hold

Contests are the 1,190 by-elections of `results/averaging_summary.json`, identified by ballot id; B1's forecasts for exactly those ids. Half years are calendar halves of the polling date (H1 January to June, H2 July to December). Row counts from the corrected dataset: 2025 H2, 140 contests; 2026 H1, 81; 2026 H2, 87 (to the November 2026 cut); 308 from 1 July 2025.

1. **All 1,190: B1 beats R on both measures**: more leaders than R (807), and a share error lower than R's (7.19), compared as `score_arm` reports it, to two decimals. A tie fails.
2. **Each half year from 2025 H2** (2025 H2, 2026 H1, 2026 H2): B1 calls no fewer than R's leaders less 2.
3. **Pooled from 1 July 2025** (308 contests): B1 calls at least as many leaders as R, and its share error is no higher than R's (two decimals).

Rule 3 is added to the two rules of the brief so that "judged on the by-elections from 1 July 2025" binds as a whole and not only half year by half year.

**If all three hold, B1 passes** and step 3 of the brief runs: B1 is prepared as a second live arm beside C2, under an amendment `BYARM_LIVE_SPEC.md` committed before its first forecast. **If any fails, B1 fails**, nothing live is added, and the write up says which rule failed and by how much. A pass does not make B1 the site's forecast, and does not adopt it for May elections.

## Reported, not ruled

- **The six Mays, B1 against R** (and C2): leaders and share error per year, pooled six, pooled five without 2026, on the 12,175 original May wards. A by-election arm is not adopted for May forecasts on this evidence, whatever these show. Also the added May 2023 (2,677) and May 2026 (97) rows for B1 alone, apart.
- **Every by-election half year from 2018 H1**, all three arms.
- **Leaders called first against led, by lane, at the 107 by-elections after 7 May 2026**, for C2, R and B1. C2 calls Reform UK first in 30 and Reform UK led 22 (figures to be confirmed from the cached C2 forecasts and printed; if they differ, the cached figures are reported and the difference noted).
- **Reform UK at by-elections from 1 July 2025**: called first against led, and signed share error, for the three arms.
- Members skipped, fit time, and the number of B1 forecasts that differ in called leader from R, by half year.

## Win chances

The live runner's method is kept unchanged: 20,000 draws, fixed seed 20261127, each standing lane's logit share shifted by an independent normal draw with the lane's `oof_logit_resid_sd` from `cache/fit_meta.pkl`, applied to B1's averaged logit shares. They are not calibrated, and are not part of any rule here. The scorer's common Brier uses `score.Mapper` with the same spreads, as every earlier study.

## Runs

Committed before any B1 forecast exists: this file, `byarm_build.py`, `byarm_fit.py` and `byarm_score.py`.

1. `byarm_build.py` once (a fault that stops it may be fixed before any fit; reported). Its manifest is committed before the fit.
2. `byarm_fit.py` once: the A2 spot reproduction, then B1 at every cut, at most 4 parallel jobs, checkpointed in fixed chunks under `cache/byarm/chunks/<fingerprint>/` as `averaging_fit.py` does, so a restart reuses finished chunks without changing any prediction. Output `cache/byarm/byarm_predictions.pkl` and `byarm_run.json`.
3. `byarm_score.py` once: verifies R, scores, writes `results/byarm_summary.json`.

Each configuration is fitted once and scored once. Nothing is changed after a score is seen. Any rerun is reported with its reason.

## Limits known in advance

- The flattering described above. B1's back-test can only show it is not worse than R where it matters; it cannot show it is better on contests nobody has seen.
- The three changes were each tested alone against single fit C2 (S1, the extension) or against C2 (A2). Their interaction is untested; B1 could be worse than its parts. The study does not fit the parts in pairs and cannot say which part does what.
- The extension's added rows come from pooled shares in a derived file, not candidate votes (`HISTORY_SPEC.md`).
- S1's GE2024 inputs are constituency results bridged to wards by LSOA composition; at by-elections after May 2026 about 1% have them missing (`SPREAD_SPEC.md`).
- The frozen lane settings were chosen for single fits of C2's inputs on contests to April 2026; they are not reselected.
