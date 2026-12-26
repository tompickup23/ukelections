# Giving a forecast ward its own past result: results

26 December 2026. **Research only.** No page, engine, calibration or published forecast reads this, and `docs/preregistration-2027.md` is unchanged. Specification and code: `FILLED_SPEC.md`, committed before any score (`0251efb`). One fit, one scoring run.

**All five rules hold. The fill passes.** The fitted model is not changed; only the forecast ward's own inputs are.

Figures are from `results/filled_results.json` unless another file is named. "Called" counts wards whose first placed lane was forecast first. Share error is the mean over all six lanes, in points.

| Test | Wards | Without history | With filled history | Gain (95% interval) | Share error |
|---|---|---|---|---|---|
| A1. May 2026, any earlier contest | 1,427 | 845 (59.2%) | 1,020 (71.5%) | +175 (108 to 244) | 6.92 to 4.94 |
| A2. May 2026, only contests at least 3.5 years old | 1,147 | 662 (57.7%) | 773 (67.4%) | +111 (50 to 173) | 7.04 to 5.55 |
| **B. May 2023, councils that vote in 2027** | **1,881** | **925 (49.2%)** | **1,355 (72.0%)** | **+430 (352 to 510)** | **7.37 to 4.78** |

## The rules

| Rule | Result | Holds |
|---|---|---|
| 1. Recovers the model's own history | 1,020 against 1,028; the limit was 14 fewer | Yes |
| 2. Old history helps in 2026 | +111 (50 to 173), share error lower | Yes |
| 3. Helps in May 2023 | +430 (352 to 510), share error lower | Yes |
| 4. No group harmed | None. The weakest is metropolitan boroughs in A2: +20 (minus 8 to 48) | Yes |
| 5. Every seed | A2 +108 to +132. B +430 each time, but see below | Yes |

## What to be careful about

- **Rule 5 tested nothing in B.** With under 10,000 training rows a lane the seed has no effect, so the 8 fits were the same fit. As a replacement, added after the score, the training councils were resampled 8 times: the gain was +422 to +503 (`results/filled_after.json`).
- **In B most of the gain is what simply repeating last time would give.** "Same party as last time" called 1,293 of the 1,881, and the filled model 1,355: 62 more (31 to 93). In A2, where Reform UK rose, last time's winner called 492 of 1,147 and the model 773.
- **In metropolitan boroughs the gain from old history is not clear of zero.** Only 59 of the 2027 wards without history are there.
- **134 wards of May 2026 lacked history in the dataset and the fill reached them.** It called 88, against 89 without it. Their share error fell from 6.15 to 4.87 points.
- **A was not blind.** The native and blanked scores were known. The B wards had been scored once without history (1,416 of 2,677, reproduced here), never with it.
- **Real 2027 conditions are harder than B.** B had the parties that stood and polling day polls. Vintage 1 will have neither.

- **Correction, found after the score:** the joined table attached some county council results to district wards of the same name. It touches 9 of the 1,427 wards in A1 and none in A2 or B. Without those 9, A1 is 840 to 1,014 of 1,418. In the trial of `V2027_TRIAL.md`, 12 of the 1,850 filled wards took a May 2025 county result in place of their own May 2023 one. The next run must exclude them.

## What it means for May 2027

Putting A2's success rates on the wards that would be filled, and January's on those that have history:

| 2027 wards | C2 filled | C2 today | U1 |
|---|---|---|---|
| The 3,258 C2 covers | 70.1% | 63.8% | 61.0% |
| All 3,696, the 438 redrawn wards counted as misses | 61.8% | 56.2% | 58.0% |

The two right hand columns are from `JANUARY_RESULTS.md`, section 4. This is arithmetic on May 2026 rates, not a forecast of the score. It treats all 1,861 wards as filled; a past result is held for 1,853.

The fill meets the condition set in the common terms of `JANUARY_ADDENDUM_DRAFT.md`. Which model is named is still the owner's decision, before 31 January.

## Still to do before a lock

- Wire the fill into the 2027 run, and rerun it on current polls and contests.
- The 438 redrawn wards have no forecast and no history.
- Win chances stay unpublished until calibrated.

## Checks

- The scorer stops unless it reproduces January's 1,359 and 1,139 of 1,940. It did.
- The rebuilt shares match the dataset within 1 point in at least 98.8% of contests in every year before 2026 (`results/filled_build.json`). May 2026 matches in 92.9%, because some full party names were not recognised. No May 2026 contest is used as history in these tests.
- Separate code recounted every ward total and share error from the published results, not the model's dataset. All agree.
- The latest history used is 1 May 2025 for A1, 5 May 2022 for A2 and 20 June 2019 for B.
- The source records are outside git: joined ward contests of 26 December 2026, from Democracy Club, Andrew Teale's Local Elections Archive Project and the published May 2026 results. Hashes are in `results/filled_build.json`.
