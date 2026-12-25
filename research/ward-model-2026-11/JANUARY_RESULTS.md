# U1 and the ward model on the same wards, under January conditions: results

25 December 2026. **Research only.** No page, engine, calibration or published forecast reads anything here, and `docs/preregistration-2027.md` is unchanged. Specification: `JANUARY_SPEC.md`, committed before any score (`ecd4e43`). The ward forecasts and the scorer were committed (`b7dd028`) before the one scoring run. Nothing was changed after a score was seen; section 6 lists what was added.

Figures come from `results/january_results.json` unless another file is named. Every count is of wards of 7 May 2026 outside London.

## Answer

1. **C2 should carry the forecast, with U1 locked beside it.** On the 1,940 wards both models forecast, C2 without candidate lists and with polls only to 29 January called **1,359 (70.1%)**. U1, with lists and polls to 24 April, called **1,153 (59.4%)**. The gap is 206 wards, 95% interval 137 to 275. All five rules fixed in advance hold.
2. **Missing candidate lists do not hurt C2's calls.** It called 1,297 with the real lists and 1,318 without. A difference of 21 wards is within the noise of one fit. Its share error is worse without them.
3. **Missing ward history does.** With every ward's own past results blanked, C2 called 1,139, level with U1 (14 fewer, interval 108 fewer to 73 more), and its share error was worse than U1's.
4. **That matters for 2027.** C2's data has no earlier contest for 1,861 of the 3,258 wards it covers. Weighted to 2027's wards as things stand, C2 leads by only 2.7 points (63.8% against 61.0%), with an interval from 1.4 behind to 6.8 ahead.
5. **The repository already holds a past result for 1,840 of those 1,861 wards.** Giving them to C2 before the lock is the most useful step left. It has not been built or tested.

## 1. Wards called

| Arm | Lists | Polls to | Called, of 1,940 | Against U1 (95% interval) | Share error, points | Share error, all six lanes |
|---|---|---|---|---|---|---|
| **U1** | yes | 24 April | 1,153 (59.4%) | | 6.60 | 5.60 |
| C2 lists | yes | polling day | 1,297 (66.9%) | +144 (77 to 208) | 5.39 | 4.57 |
| C2 rule | no | polling day | 1,318 (67.9%) | +165 (99 to 231) | 5.61 | 5.19 |
| **C2 January** | no | 29 January | **1,359 (70.1%)** | **+206 (137 to 275)** | 5.45 | 5.04 |
| C2 January, history blanked | no | 29 January | 1,139 (58.7%) | minus 14 (minus 108 to 73) | 7.69 | 6.92 |

C2 January was right where U1 was wrong in 410 wards, and the reverse in 204. Seven more fits with other seeds called between 1,342 and 1,361, so the named fit is near the top of its own range.

**Do not read this as older polls being better.** C2 names Reform UK first too rarely. The January polls had Reform UK at 28.75%, against 26.3% on polling day, which happened to offset that. C2 rule, on polling day polls, is the fairer guide to size: 165 ahead.

## 2. By council type

| Council type | Wards | U1 | C2 lists | C2 rule | C2 January | C2 January against U1 |
|---|---|---|---|---|---|---|
| Metropolitan borough | 633 | 372 (58.8%) | 425 | 440 | 456 (72.0%) | +84 (45 to 124) |
| No anchor | 890 | 498 (56.0%) | 577 | 583 | 599 (67.3%) | +101 (53 to 146) |
| 2025 county | 417 | 283 (67.9%) | 295 | 295 | 304 (72.9%) | +21 (minus 10 to 52) |

Share error in points, on the yardstick's measure:

| Council type | U1 | C2 lists | C2 rule | C2 January |
|---|---|---|---|---|
| Metropolitan borough | 6.65 | 5.48 | 5.53 | 5.44 |
| No anchor | 6.49 | 5.26 | 5.61 | 5.40 |
| 2025 county | 6.75 | 5.56 | 5.73 | 5.57 |

**In districts of 2025 counties the lead is not clear of zero.** Those are 1,320 of the 3,696 verified 2027 wards.

## 3. Named first against won

| All 1,940 | Reform UK | Labour | Conservative | Lib Dem | Green | Others |
|---|---|---|---|---|---|---|
| **Won** | **825** | **204** | **231** | **360** | **200** | **120** |
| U1 | 807 | 240 | 305 | 312 | 168 | 108 |
| C2 lists | 633 | 158 | 249 | 436 | 259 | 205 |
| C2 rule | 702 | 159 | 197 | 450 | 253 | 179 |
| C2 January | 793 | 166 | 160 | 454 | 217 | 150 |

| By council type | Reform UK | Labour | Conservative | Lib Dem | Green | Others |
|---|---|---|---|---|---|---|
| **Metropolitan, won** | **307** | **101** | **45** | **54** | **76** | **50** |
| U1 | 308 | 146 | 32 | 42 | 68 | 37 |
| C2 lists | 221 | 85 | 62 | 69 | 98 | 98 |
| C2 rule | 244 | 90 | 57 | 76 | 93 | 73 |
| C2 January | 272 | 92 | 52 | 80 | 76 | 61 |
| **No anchor, won** | **389** | **60** | **128** | **170** | **92** | **51** |
| U1 | 359 | 43 | 227 | 142 | 66 | 53 |
| C2 lists | 312 | 38 | 129 | 221 | 114 | 76 |
| C2 rule | 340 | 39 | 94 | 224 | 117 | 76 |
| C2 January | 391 | 42 | 70 | 225 | 101 | 61 |
| **2025 county, won** | **129** | **43** | **58** | **136** | **32** | **19** |
| U1 | 140 | 51 | 46 | 128 | 34 | 18 |
| C2 lists | 100 | 35 | 58 | 146 | 47 | 31 |
| C2 rule | 118 | 30 | 46 | 150 | 43 | 30 |
| C2 January | 130 | 32 | 38 | 149 | 40 | 28 |

**U1's totals are closer to the result than C2 January's for Reform UK, Labour, the Liberal Democrats and Others, and further out for the Conservatives and the Greens.** C2 gets more of the individual wards right. C2 January's faults are plain: it names the Liberal Democrats first in 94 wards too many and the Conservatives in 71 too few. Seat totals built on it would carry those errors.

## 4. The 2027 mix

Success rates on May 2026 wards, weighted to the 2027 wards:

| | C2 January | U1 |
|---|---|---|
| Metropolitan, with history | 71.8% | 58.2% |
| Metropolitan, C2's history blanked | 61.9% | 58.8% |
| No anchor, with history | 68.2% | 56.4% |
| No anchor, C2's history blanked | 55.5% | 56.0% |
| 2025 county, with history | 73.1% | 66.2% |
| 2025 county, C2's history blanked | 60.7% | 67.9% |
| **Weighted, 3,258 wards C2 covers** | **63.8%** | **61.0%** |
| **Whole list, 3,696 verified wards** | **56.2%** | **58.0%** |

- **On the whole list U1 is ahead.** C2 has no forecast for the 438 wards of ten councils redrawn for 2027, and the pre-registration counts those as misses. U1 is given its rate on the redrawn wards of May 2026, 106 of 301.
- **These are May 2026 rates with 2027 weights**, not a forecast of either model's score.

## 5. The rule

| Rule | Result | Holds |
|---|---|---|
| 1. More wards called, interval above zero | +206 (137 to 275) | Yes |
| 2. Share error no higher, both ways | 5.45 against 6.60; 5.04 against 5.60 | Yes |
| 3. No council type where U1 is clearly ahead | Lowest is +21 (minus 10 to 52) | Yes |
| 4. C2 rule also ahead | +165 | Yes |
| 5. Ahead on the 2027 mix | +2.7 points (minus 1.4 to 6.8) | Yes, narrowly |

**Result: C2 is named.** Rule 5 asked only for a higher figure. It would have failed had it asked for an interval clear of zero. Because C2 is behind on the whole list, the specification allows this recommendation only with U1 locked beside it.

## 6. Added after the scores

`january_after.py` was written after the scores were seen. It fits nothing and is not part of the rule (`results/january_after.json`).

**Does history still help when it is four years old, as it will be in most 2027 wards?**

| Ward's previous contest | Wards | C2 January | U1 |
|---|---|---|---|
| Under 3.5 years before | 1,336 | 72.5% | 61.5% |
| 3.5 years or more | 468 | 64.5% | 51.9% |
| None in C2's data | 136 | 65.4% | 65.4% |

It does here. **If every covered 2027 ward had its history**, the same weighting gives C2 70.9% and U1 60.7%, and 62.5% against 57.6% on the whole list. This is arithmetic on May 2026 rates. `data/identity/wards-2027-baselines.json` holds a baseline for 1,840 of the 1,861 wards, 1,833 of them from May 2023, so the lost raw file is not needed for it.

**This differs from the history tests that failed** (`HISTORY_RESULTS.md`, arm H in `ENTRY_RESULTS.md`). Those also changed the inputs of training contests. This would leave the fitted model alone and fill in only the 2027 wards. That is a reason to try it, not proof it works.

## 7. Where the comparison is still not even

**Favours U1:** it had candidate lists, and polls 12 weeks fresher than C2 January's. C2 won despite both.

**Favours C2:**
- 1,804 of the 1,940 wards have an earlier contest in its data. This is the largest bias, and sections 4 and 6 measure it.
- The common set leaves out 301 redrawn wards that only U1 could forecast.
- The standing rule was chosen after its errors on May 2026 slates had been counted.
- Its settings were chosen on contests up to early May 2026, so C2 January has a little hindsight.

**Affects both:** each design was picked with May 2026 scores in view. May 2027 is the first fair test.

**Not tested:**
- **U1 without lists.** It has no rule for who stands before nominations, so there is no January version to score. Since C2 won against the version with lists, this does not change the name.
- **The averaged model and the swing blend** (`ENTRY_RESULTS.md`, `SWINGBLEND_RESULTS.md`), which other notes run for 2027.
- **C2's win chances**, which are not calibrated.

## 8. Can each model be run by 31 January?

- **C2: yes.** `v2027_forecast.py` has already produced a dry run. It needs a new run date, current polls and contests, and the ward history of section 6.
- **U1: not from `main` today.** PR 249 lists the gaps. The main ones are the May 2026 engine that U1 is built on, the 2027 ward history (its raw file was lost from the server in December), the refits, and a rule for who stands.

## 9. Run record

- **U1 was rebuilt, not read from storage.** Its ward output had not been kept. Run 0 equals the polling day file in all 2,971 wards. The S3 steps on run 1 give every published figure, 1,272 of 2,261 included (`results/january_u1_check.json`).
- **One false start, before any score.** The first engine run ignored the April polls because of an editing mistake in the poll file. It was caught from the polls recorded in the output and rerun.
- **C2's refit equals the stored forecast exactly**, and scores 1,764 of 2,576. The standing rule gives the 1,425 right slates of `V2027_SPEC.md` (`results/january_fit.json`).
- **The scores were checked with separate code**, with its own pooling and resampling. Every count and share error agreed.
- **54 lane fits, 60 seconds.** The ward forecasts are committed, so `node january_score.mjs` reruns the scores from a clone.
