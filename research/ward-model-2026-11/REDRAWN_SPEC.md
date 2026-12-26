# Forecasting wards redrawn for May 2027 from their old parts: specification

Written 26 December 2026, before any score in this study. **Research only.** No page, engine, calibration or published forecast reads this, and `docs/preregistration-2027.md` is unchanged. New files are named `redrawn_*`; no existing file is edited.

## The question

The ward model (C2) has no forecast for the 438 wards that ten councils elect on new boundaries on 6 May 2027. Can a new ward be forecast from a list of the old wards it is made of, and how much of each, without any boundary file?

The boundary commission's shapefiles are not used, read or derived from. `REDRAWN_SOURCES.md` records the sources and their licences.

## Information allowed

For a new ward: its **parts** (old wards) and each part's **weight** (its share of the new ward's electors or residents). For 2027 these come from councils' published polling district lists: a polling district sits inside one old ward, has a counted electorate, and is assigned by the council to a new ward. For each old ward: its row in the feature file and its last ordinary result.

## Test 1: May 2026, under January conditions

**Wards.** Every ward or division of 7 May 2026 outside London whose boundary was new that day and which has a boundary on file in this repository:

- the 220 wards of `BRIDGE_SPEC.md`, which have no row in the model's dataset; and
- the wards in the dataset whose code is a 2025 ward code that is not in the May 2026 ward set. The dataset matched these by name to the old ward. 239 rows, before matching to a boundary.

East Surrey and West Surrey (81 wards) are left out: this repository has no boundary for them. They are among the 301 wards on which U1 called 106.

**Parts in the test.** Old wards and weights come from small areas: each 2021 LSOA belongs to the new ward holding its population weighted centroid, its old ward is its 2025 ward (the 2025 division for county divisions), and its weight is its 2024 population. This stands in for polling districts. Both are units of roughly one to three thousand people. A polling district always sits inside one old ward, and an LSOA is only a best fit, so the stand-in should not flatter the method.

**Model.** C2 as `january_fit.py` fits it for 31 January 2026: contests before that date, polls to 29 January, the standing rule. No setting is changed. One fit for each lane and seed.

**Past results.** `cache/filled/history.pkl`, as tested in `FILLED_RESULTS.md`. The main arms may use only contests before 8 November 2022, at least 3.5 years old, because the redrawn wards of 2027 last voted in full in 2022 or 2023. Arms with every contest before 31 January 2026 are reported and decide nothing.

**Arms.**

| Arm | Features | Own past result |
|---|---|---|
| **parts** | Weighted mean of the old wards | Weighted mean of the old wards' shares |
| council (the fallback) | Weighted mean of all old wards in the council or county | The same mean of their shares |
| largest | The old ward with the largest weight, alone | The same |
| equal | As parts, every old ward given equal weight | The same |
| parts, no past result | As parts | None |
| U1 | Its stored forecast (`results/january_u1_wards.csv`) | |

U1 had candidate lists and polls to 24 April. The C2 arms have neither.

**How a past result is made.** Each lane's share is the weighted mean over old wards with a usable result, a lane that did not stand counting as zero. If those old wards hold less than half the weight there is no past result. A lane has a past share if the mean is above zero. The date is that of the old ward with the largest weight. Year means, the gap and the past national standing rate are computed as `filled_history_fit.filled` does. Others are assumed to stand if old wards where they stood hold at least half the weight; without a past result they are assumed not to stand. The other five lanes are assumed to stand. The council's standing rate is the mean over its test wards. Total residents is the sum for the parts, or the council's mean for the council arm. Region is that of the largest part.

## Test 2: May 2024, past results only

Wards in the 12 councils redrawn wholly for 2 May 2024 (`notional_validation` in `data/identity/wards-2027-baselines.json`, 169 wards), so far as they are in the model's dataset. The feature file has no rows for the old wards abolished that day, so every arm uses the new ward's own features and only the past result is tested. C2 is trained on contests before 2 May 2024, with that day's polls and slates. Parts come from the ONS best fit lookups for 2023 and 2024. Arms: parts, council, none. All contests before the day may be used.

## Scoring

"Called" is a ward whose first placed lane was forecast first. Share error is the mean absolute error over all six lanes, in points. Intervals: councils resampled whole, 10,000 times, 95%. Seeds: the eight of `january_fit.py`; the first is the named fit.

## Rules, fixed now

The parts method **passes** if all six hold:

1. **Beats the fallback.** Parts calls more of the test 1 wards than council, interval above zero, and has a lower share error.
2. **Beats U1.** The same against U1 on the same wards.
3. **Near an ordinary ward.** Its rate is no more than 5 points below that of wards that were not redrawn, given aged history in the same way (`FILLED_RESULTS.md` A2, by council type), weighted to the council types of the test 1 wards.
4. **No group harmed against the fallback.** Council type (metropolitan, no anchor, 2025 county), and wards with one part or several. Harmed means the interval's upper end is below zero.
5. **Every seed.** Parts calls more than council in all eight.
6. **An earlier redrawing agrees.** In test 2 parts calls more than council, interval above zero, with a lower share error.

**Weaker information.** The equal, largest and council arms may each be used for 2027 wards where nothing better is known only if parts passes and that arm meets rule 2 by itself. Otherwise such wards stay blank. Results by number of parts and by the weight of the largest part are reported and decide nothing.

## If it passes: the 2027 inputs

- A ward is **built** if parts holding at least 80% of its electors have a known old ward. Weights are rescaled over the known parts, and the cover is recorded.
- Where a polling district is split between new wards and no elector count is published for the pieces, no split is estimated. The district is left out of the known weight of each ward it touches, and the ward is built only if it still meets 80%.
- A ward shown by a named source to be unchanged takes its old ward whole.
- Each ward records its method, parts, weights, cover, sources and precision.
- Nothing is published and no forecast is made here. The parent run reads the file.

## Known in advance

- **Not blind.** The 220 wards were scored in November with candidate lists, polling day polls and recent results: C2 called 140 and the engine 110 (`BRIDGE_RESULTS.md`). The 239 were scored using the inputs of the old ward of the same name. The January arms on redrawn wards have not been scored with parts.
- C2's settings were chosen with May 2026 in view.
- Only about 20 councils were redrawn, so intervals will be wide.
- The test's weights are population. The 2027 weights are electors.

## Run rule

`redrawn_backtest_build.py` prints counts only. `redrawn_backtest_fit.py` writes forecasts and prints no score. `redrawn_backtest_score.py` is run once. A fault that stops a run may be fixed before a score is read. Any rerun after a score is reported with its reason.

## Amended before any score, 26 December 2026

Two faults were found by `redrawn_backtest_build.py`, which prints counts only.

1. **County divisions had no past results.** The filled history holds wards only. For an old ward or division with no row there, the ordinary contests of the same code in the model's own dataset are used, under the same date limits. This affects the 89 divisions of Essex, Norfolk and Suffolk.
2. **Test 2 rows carried abolished codes.** 108 of the 178 May 2024 rows had been given the old ward's code by name. The ward's 2024 code is now found by its name within its council, and its features and region are read from the feature file on that code. A ward with no single match is left out.
