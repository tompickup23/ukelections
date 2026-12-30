# Two back-tests of `mixN`: rules

Written 28 December 2026 and committed with the code before either back-test was run. **Research only.** No published forecast, page or calibration reads anything here, and nothing is adopted by it.

## Why

1. The figure published for our own May 2026 forecast (1,634 of 2,897 wards, 56.4%) and the figures quoted for `mixN` were counted on different wards.
2. The lock for 6 May 2027 has a last version between 26 and 30 April. No test has used polls from that point in the calendar.

## Which wards were contested on 7 May 2026

`data/identity/wards-may-2026.json` lists 2,951 scheduled council wards. Six polls were postponed to June 2026 (Bradford Idle and Thackley, Bury Moorside, Essex Chelmsford Springfield, Hillingdon West, St Helens Town Centre, Tamworth Wilnecote). **That leaves 2,945 wards that voted on 7 May 2026.**

The published 2,897 is not that list. It is 2,877 of the 2,945, plus 20 by-elections held the same day. Results for 68 wards had never been filled in: Birmingham 26, Newham 22, Tower Hamlets 16, Brent 3, Kensington and Chelsea 1. They are added here from the Democracy Club archive, each checked against a second record (`results/backtest_added_results.json` names both).

- **List A, the headline: the 2,945 scheduled wards that voted.**
- **List B: the published 2,897,** so that 56.4% has a like for like figure beside it.

## Model and forms

`mixN` exactly as named in `SEALED_2024_SPEC.md`, no setting changed. C2 is shown beside it. Inputs: the lock dataset, sha256 `6ecd6d46…` (`results/lock_files.json`). Three forms, for seven Mays (2019, 2021, 2022, 2023, 2024, 2025, 2026):

| Form | Polls, results and training stop at | Matches |
|---|---|---|
| January | 31 January | the lock |
| Late April | 26 April | the last version |
| Polling day | the day before polling, with the day's poll average | nothing we will publish; for reference |

All three use the standing rule of `V2027_SPEC.md` and never the real candidate lists, because the plan gives `mixN` none. A poll counts by the date its fieldwork ended. Publication can follow a few days later, still inside the 26 to 30 April window. A ward's previous result is ignored if it is dated on or after the stop date.

## Forecasts for wards outside the model's data, May 2026

- **The 68 added wards:** boundaries unchanged. Ward facts and past results come from the same ward's own earlier rows.
- **459 redrawn wards:** built from their old wards, as in the 2027 run (`REDRAWN_SPEC.md`). For 239 of them the dataset holds the old ward matched by name; that row is not used. The count with those rows instead is reported once as a sensitivity.
- **81 wards in East Surrey and West Surrey:** no boundary file we may use, so no forecast. **Counted as misses.** The same count without them is reported, for every forecast shown.
- **The 20 by-elections (List B only):** forecast as by-elections, same rules.

## Score

- **Wards called:** the party with the most votes across its candidates, against the party forecast first. Five parties and everyone else pooled as Others, as in `scripts/score-may-2026-like-for-like.mjs`, which does the May 2026 count. Labour and Co-operative candidates count as Labour.
- **Share error:** mean absolute error in points over parties with a forecast or an actual share, wards with a forecast only.
- 95% intervals resample whole councils 10,000 times, seed 20261228.
- On earlier Mays the wards are those in the model's data. The archive holds more: the number contested is shown beside the number tested. Wards not in the data are untested, not misses.
- Beside `mixN` on earlier Mays: the party that won the ward last time, on wards with a usable previous result.

The published forecasts compared are the locked file of 26 April 2026 and the polling day file, read from git with their hashes checked. **They knew the candidates. `mixN` here does not.**

## What is reported

Every number above, whichever way it falls, once. There is no pass mark, because neither test may change the choice of model, its settings or the standing rule. If a code fault forces a rerun, the fault and both results are given.

## Known before running

- `mixN` was partly chosen on six of these Mays, May 2026 among them. **These figures flatter it.** May 2024 was scored once, fresh, in January and polling day form; its late April form is new but the election is no longer fresh.
- Already seen: polling day polls with the standing rule, 1,811 of 2,576 wards in May 2026; January, 1,389 of 1,940 outside London; the published forecast, 1,634 of 2,897.
- The live forecast is the only clean test. That is 6 May 2027.
- Another forecaster's own accuracy claim is not on these rules and is not compared.

## Checks before the scores

On the dataset used before, the new code must give the stored `mixN` counts exactly: January and polling day for May 2023 and January for May 2026. Afterwards the counts are worked out again by separate code from the saved ward forecasts.
