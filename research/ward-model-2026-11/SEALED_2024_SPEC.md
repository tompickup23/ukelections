# May 2024, used once: `mixN` against C2: specification

Written 28 December 2026, before any forecast of these wards by either model was made or scored. **Research only.** Nothing on the site, the engine, a calibration or a published forecast reads anything here.

## Question

Is `mixN`, the candidate from `EXPLORE_RESULTS.md`, better than C2 at an election neither was chosen on?

## How fresh the test is

- No score of C2 or `mixN` on the full set of 2 May 2024 wards was found in this folder. `REDRAWN_RESULTS.md` scored past results, not these models, on 178 of them.
- Not perfectly fresh. May 2024 results were training data for the May 2025 and May 2026 forecasts, and the models' settings were chosen on data that includes them. Both arms share those settings.
- Reform UK stood in 315 of the 1,901 wards. **This tests the method in general. It says little about Reform UK.**

## Wards and forms

All 1,901 scheduled wards of 2 May 2024 in the repaired dataset, 107 councils. Two forms:

- **January:** polls, results and training to 31 January 2024, with the standing rule of `V2027_SPEC.md`. That rule has Reform UK standing everywhere, which was not so in 2024; both arms carry the same error.
- **Polling day:** the real candidates, and polls and training to the day.

## Arms

- **C2,** as in every earlier study. The 2024 general election had not happened, so neither arm uses its shares.
- **`mixN`,** as in round three of `EXPLORE_PLAN.md`: the average, on the logit scale, of boosted trees and randomised trees (one-year weights, nearby results as inputs) and the swing since the ward's last result, with C2 where there is none.
- `mix` (no nearby results) and `etw` (randomised trees alone) are reported, and cannot pass.

**One repair, made before scoring.** In January form the swing part could use a by-election held between 31 January and polling day. That touched 24 of the 12,175 wards scored before, and would touch 3 here. Such a result is now ignored. The corrected earlier figures are reported beside this test.

## Pass rules

`mixN` passes only if all four hold.

1. **January, share error:** lower than C2's, with the 95% interval wholly below zero.
2. **Polling day, share error:** the same.
3. **Wards called:** no more than 19 fewer than C2 (1% of wards) in either form.
4. **No party thrown off:** in neither form is any party's average miss more than 1 point further from zero than C2's.

Share error is mean absolute error in points over lanes with a forecast or an actual share. Intervals resample councils 10,000 times, seed 20261228.

Share error decides because wards called is too noisy here: at elections this size its standard error on a comparison like this was 6 to 11 wards.

## What follows

- **Pass:** `mixN` is recommended to replace C2 in the draft addendum for the January 2027 lock. Tom decides. Nothing changes by itself.
- **Fail:** C2 stays, and the failed rule is reported. `mixN` is not adjusted and rescored on May 2024.

## Checks before the score

The code must first reproduce the stored round three forecasts for May 2023 in both forms. May 2024 is then fitted and scored once. Any rerun is reported.
