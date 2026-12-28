# Where could the ward model gain? Exploration results

28 December 2026. **Research only, and exploratory.** Around 35 variants were compared on elections already scored many times. These are leads, not results to adopt. Plan: `EXPLORE_PLAN.md`. Code: `explore_fit.py`, `explore_score.py`, `explore_two.py`, `explore_near.py`, `explore_near_ci.py`, `explore_ukip.py`. Figures: `results/repaired/explore_results.json`.

## The short version

1. **Changing the method helps more than adding local corrections did.** Two leads stand out: `mix3`, the dependable one, and `et_w`, the big May 2026 gain with less behind it. **Later rounds, below, replace `mix3` with `mixN` and drop `et_w` for January.**
2. **Shared national and council misses are worth fixing, but they are not most of the error.** Corrected 28 December 2026: this line first said most of what is left to gain is national or council-wide. The figures below do not support that.

## Where the errors are

May 2026, 2,576 wards. C2 called 1,672. If it had been told, for every party:

| Known in advance | Called | Gain |
|---|---|---|
| The average national miss | 1,813 | +141 |
| The average miss in each region | 1,858 | +186 |
| The average miss in each council | 1,953 | +281 |

These use the results themselves, so they are ceilings, not methods. Even the council one would fix 281 of C2's 904 misses.

C2's squared share error, split into the part every ward shares, the part a council's wards share, and the rest:

| | 2019 | 2021 | 2022 | 2023 | 2025 | 2026 |
|---|---|---|---|---|---|---|
| National | 7% | 11% | 5% | 7% | 9% | 13% |
| Council | 19% | 19% | 25% | 19% | 16% | 27% |
| Single wards | 74% | 71% | 70% | 74% | 75% | 59% |

The single ward part includes local chance that no model could predict. How much is not known.

 Of the wards C2 got wrong, 450 were led by Reform UK, half of the total. In 551 of the 2,576 wards the top two finished within 5 points.

## The leads

Wards called, with share error in points. `mix3` averages three forecasts: randomised trees with 2024 general election shares, boosted trees with recent results weighted more, and the swing since the last result. `et_w` is the randomised trees alone, with recent results weighted more. `ge24` is C2 with 2024 general election shares added.

| Election | Contests | C2 | `mix3` | `et_w` | `ge24` |
|---|---|---|---|---|---|
| May 2019 | 1,678 | 1,380 (6.17) | 1,383 (5.86) | 1,375 (6.16) | 1,380 (6.17) |
| May 2021 | 2,255 | 1,825 (5.99) | 1,842 (5.73) | 1,841 (5.87) | 1,825 (5.99) |
| May 2022 | 2,533 | 2,145 (5.66) | 2,154 (5.34) | 2,125 (5.78) | 2,145 (5.66) |
| May 2023 | 1,734 | 1,441 (5.42) | 1,447 (5.23) | 1,447 (5.40) | 1,441 (5.42) |
| May 2025 | 1,399 | 694 (8.29) | 710 (8.12) | 677 (8.34) | 714 (8.12) |
| May 2026 | 2,576 | 1,672 (5.77) | 1,730 (5.37) | 1,896 (4.87) | 1,701 (5.62) |
| **Six Mays** | 12,175 | **9,157 (6.13)** | **9,266 (5.84)** | **9,361 (5.91)** | **9,206 (6.07)** |
| By-elections since July 2018 | 1,184 | 782 (7.45) | 798 (7.10) | 790 (7.17) | 802 (7.16) |

Gain over C2 in wards called, with 95% intervals (councils resampled):

| | `mix3` | `et_w` | `ge24` |
|---|---|---|---|
| Six Mays | +109 (46 to 175) | +204 (107 to 304) | +49 (-13 to 114) |
| Five Mays, without 2026 | +51 (-7 to 108) | -20 (-92 to 52) | +20 (-36 to 83) |
| May 2026 | +58 (28 to 86) | +224 (168 to 281) | +29 (6 to 52) |
| By-elections | +16 (-3 to 34) | +8 (-14 to 31) | +20 (3 to 37) |

- **`mix3` beats C2 on both measures in all six Mays and in by-elections.** No single election carries it.
- **`et_w` is all May 2026.** It calls 73.6% there and names Reform UK first in 866 wards against 854 led. But in May 2025 it does worse than C2, and names Reform UK first in only 244 against 551 led.
- **Both are steadier than C2.** Move one party's national standing rate by 0.6 points and C2 with general election shares changes its first party in up to 179 of the May 2026 wards. `mix3` changes 40, `et_w` 18. Three random seeds move `mix3` by 3 wards or fewer in May 2026.

## Did the split guard hold?

Round one picked on half the councils and checked on the other. The first pick, randomised trees without recent weighting, gained 97 on the explore half and 44 on the confirm half. The gain was real but smaller when checked, as expected. `mix3` and `et_w` came from round two, after both halves had been seen, so they have no such check.

## Lancashire, reported only

| | Wards | Reform UK led | C2 called (Reform UK first) | `mix3` | `et_w` |
|---|---|---|---|---|---|
| May 2025 | 82 | 51 | 38 (41) | 28 (24) | 26 (19) |
| May 2026 | 98 | 51 | 61 (25) | 59 (22) | 75 (44) |

No variant is good at both. `mix3` does not fix Lancashire.

## What did not help

- **A linear model** (`ridge`): 334 wards worse than C2 over the six Mays.
- **Predicting the share gap in points:** more wards called, but higher share error.
- **Swing alone:** good up to 2023, poor since Reform UK arrived (1,502 in May 2026).
- **Dropping the national standing rates** from the new methods: steadier, but it loses most of `et_w`'s and some of `mix3`'s gain.

## Rounds three and four: looking for a bigger gain

**No large gain was found.** May 2024 was not scored in any round.

**The model, January against polling day.** Wards called over the six Mays, 12,175 wards, with share error. January means polls, results and training to 31 January, with an assumption about who stands. `C2g` is C2 with 2024 general election shares. `mix` averages the boosted trees and randomised trees (both weighting recent results more) and the swing. `mixN` adds nearby recent results to its two tree models.

| | C2g | `mix` | `mixN` | `et_w` alone |
|---|---|---|---|---|
| Polling day | 9,206 (6.07) | 9,290 (5.81) | 9,299 (5.78) | 9,361 (5.91) |
| January | 9,117 (6.70) | 9,152 (6.58) | 9,180 (6.55) | 8,975 (6.84) |

Difference from C2g in January, with 95% intervals (councils resampled):

| | Wards called | Share error, points |
|---|---|---|
| `mix` | +35 (-12 to 83) | -0.12 (-0.14 to -0.09) |
| `mixN` | +63 (9 to 116) | -0.15 (-0.17 to -0.12) |
| `et_w` | -142 (-217 to -71) | +0.14 (0.10 to 0.18) |

- **January halves the gain.** The mix is still better, but by less.
- **`mixN` has the lower share error in all six Mays in both forms.** It is the best candidate, though nearby results add only a little to `mix`: 28 wards in January, 9 on polling day.
- **`et_w` should not be used in January.** It is worse than C2g in five of the six years. The earlier suggestion to lock it as a January side forecast is withdrawn.
- **Waiting for April is worth more than any of this.** Real candidate lists and fresh polls take `mixN` from 9,180 to 9,299 wards, and share error from 6.55 to 5.78. **Later the same day the two were separated (`V2027_TRIAL4.md`): fresh polls give the gain in wards called, 9,329 with no lists; lists lower only the share error.** Part of the share error gap is parties assumed to stand that did not. May 2026 went the other way: January called more wards, because Reform UK's higher January polls offset the models' lean.

**Polls 14 weeks out.** Tested on 138 dates from 2018 to 2026, with no ward results. Averages over 7, 14, 28 and 56 days miss the average 95 days later by 2.04, 2.04, 2.07 and 2.17 points. Carrying on a quarter of the recent trend gives 2.04. None is better than the 14 days now used. Labour moved 2.7 points on average and Reform UK 2.3; one time in ten they moved more than 5.6 and 4.8.

**UKIP's 2013 to 2016 ward vote.** Added to the tree models, it moves wards called by between 5 fewer and 22 more in May 2025 and May 2026. Not worth its complexity. Only 2,209 of 7,907 old contests could be placed on the map, so this is a weak test of the idea.

**How much room is left?** The same ward voting twice within 400 days had the same party first in 79% to 87% of cases in 2019, 2022 and 2023 (May to May), and in 71% of 149 pairs in 2026, by-elections included. C2 calls 82% to 85% in those three years and 65% in 2026. Opinion also moves between two votes, so this is a rough guide, not a limit. It suggests little is left in ordinary years; May 2025, at about half, is the exception.

## What to do next, in order

1. **Use May 2024 once,** `mixN` against C2, judged on share error, in both forms, with rules fixed first.
2. **Plan an April rerun of the locked method.** It is the largest gain available.
3. **After the lock:** older elections, 2006 to 2015, for how a new party's national level behaves; and council-level polling if terms allow.

## Limits

- The six Mays share the data the ideas came from. Only new contests are a clean test.
- By-elections were fitted in half-year blocks, so C2's figures here differ from its monthly ones.
- C2's May 2021 count is 1,825 here against 1,708 before. Its forecasts are identical wherever both exist; earlier runs left 149 wards blank because Reform UK stood before there was enough data to fit it, and here the other parties are still forecast. Every variant is treated the same way.
