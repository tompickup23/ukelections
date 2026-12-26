# Correcting wards where Reform UK is new: specification

26 December 2026. Written and committed before either candidate was forecast or scored. **Research only.** Nothing on the site, in the engine or in the pre-registration changes, and the trial of 26 December (`V2027_TRIAL.md`) is left as it is.

## The fault

With filled history, C2 named Reform UK first in 372 of 1,123 wards of May 2026 where it won 438, and the Liberal Democrats in 264 against 206. All were wards whose previous contest had no Reform UK candidate. Of the 1,850 wards filled for 2027, 1,718 are like that.

The fault shows before May 2026. In C2's stored forecasts for the 316 such contests from 5 July 2024 to 6 May 2026, Reform UK was 3.1 points too low and named first in 22 against 57 won; the Liberal Democrats were 3.3 points too high.

**A "new" ward** here: Reform UK stands, the ward has an earlier contest, and Reform UK did not stand in the latest one. The rule is about any such ward and is applied to every lane alike.

## Already tried

`SPREAD_SPEC.md`: ward general election shares as inputs (S1) passed the general rules but not its Reform UK rule; council Reform UK inputs failed. `LEVEL_SPEC.md`: a level for each lane over all wards failed. `ENTRY_SPEC.md`: the general election share in place of the missing result failed. What is new here is a level **only for new wards**, learned from new wards, and filled history.

## The correction

For a forecast at a cut-off, take every new contest from 5 July 2024 to the day before the cut-off that has an out of sample forecast. For each lane, average logit(actual share) less logit(forecast share) over those where the lane stood, and multiply by n / (n + 20). In new wards only, add it to the logit of the forecast share, then rescale the ward to one. A lane with under 50 contests gets none. Nothing is tuned.

## Candidates

- **L**: C2 with the correction.
- **SL**: S1 (C2 plus `ge24_reform`, `ge24_labour`, `ge24_con`, `nb_ge24_reform`) with the correction learned from S1's own forecasts.

The benchmark is **C2 with filled history, uncorrected**. S1 uncorrected is reported and is not a candidate.

## Data and fits

- Training rows are the dataset of the trial run (contests to 17 December 2026). Filled history goes only into forecast rows, as in `FILLED_SPEC.md`.
- Rolling forecasts: by-elections from August 2024, each month fitted on contests dated before that month; May 2025 and May 2026, each on contests before the day.
- May 2026 test: the January model of `FILLED_SPEC.md` (trained to 31 January 2026, polls to 29 January, no candidate lists). The correction uses contests before 31 January 2026.

Check before scoring: refitted C2 must equal the stored `off_c2_*` on contests before May 2026 that were not filled, within 1e-9.

## Tests

- **T1.** The new wards of test A2 (history at least 3.5 years old): 1,123 wards.
- **T2.** All 1,940 wards outside London, as the model would be run: own history where held, else filled.
- **T3.** New by-elections after 7 May 2026: 53. Reform UK has been falling in the polls since, as it may be going into 2027. The correction for each uses everything before its month.
- **T4.** New by-elections from June 2025 to April 2026.

## Pass rules

A candidate passes only if all hold against the benchmark.

1. **T1:** more wards called, with the 95% interval above zero, and a lower share error.
2. **T1, the lean:** the numbers named first are closer to the numbers won for both Reform UK and the Liberal Democrats, and the gaps summed over all six lanes are smaller.
3. **T2:** no fewer called, share error no higher, and no council type with an interval wholly below zero.
4. **T3:** no fewer called and share error no higher.
5. **T4:** the same.
6. **Seeds:** rule 1's gain is above zero for each of 4 seeds.

If both pass, the one with the lower T1 share error is recommended. If neither does, the 2027 run keeps uncorrected C2 with filled history and says so. Intervals: councils resampled 10,000 times, seed 20261127.

## Known in advance

- May 2026 has been scored many times, and its lean prompted this study. The size of the correction comes from earlier contests only, but the idea does not. May 2027 is the first clean test.
- T3 is small. It can show harm but cannot prove a gain.
- Reform UK's rise in 2024 and 2025 may explain part of the fault. T3 is there to catch a correction that only suits a rising party.

One fit, one scoring run. Any rerun is reported.
