# Two back-tests of `mixN`: results

28 December 2026. Rules: `BACKTEST_MIXN_SPEC.md`, committed before any score. **Research only.** Scored once; no rerun. A separate count (`backtest_recount.py`) gives the same figure for every row.

## The ward list

The published 2,897 was not the full list. 2,951 wards were scheduled for 7 May 2026, six polls were postponed, and **2,945 voted**. The 2,897 left out 68 of those and included 20 by-elections. The 68 results are in `results/backtest_added_results.json`. For 52 of them the councils' own counts were read; they differ from the Democracy Club archive in three single figures (Newham Maryland and Wall End, Birmingham Small Heath) and the council's figure is used. For the 16 in Tower Hamlets the archive and Wikipedia agree on every count, but the council's pages could not be opened.

## May 2026

Leading party named. A ward without a forecast counts as a miss: `mixN` has none for the 81 Surrey wards.

| Forecast | All 2,945 | Published 2,897 | 2,864, without Surrey | Share error |
|---|---|---|---|---|
| Published, locked 26 April | 1,502 (51.0%) | 1,477 (51.0%) | 1,494 (52.2%) | 10.51 |
| Published, polling day | 1,671 (56.7%) | 1,634 (56.4%) | 1,663 (58.1%) | 7.37 |
| `mixN`, 31 January | 2,076 (70.5%) | 2,045 (70.6%) | 2,076 (72.5%) | 5.28 |
| **`mixN`, 26 April** | **1,969 (66.9%)** | 1,936 (66.8%) | 1,969 (68.8%) | 5.55 |
| `mixN`, polling day | 2,009 (68.2%) | 1,976 (68.2%) | 2,009 (70.1%) | 5.44 |
| C2, 31 January / 26 April / polling day | 2,038 / 1,954 / 1,979 | 2,007 / 1,924 / 1,948 | same | 5.33 / 5.57 / 5.48 |

Share error is in points, on the 2,945 wards, over wards with a forecast.

On all 2,945 wards `mixN` on 26 April polls is 15.9 points above the forecast locked that day (95% interval 12.4 to 19.4). On polling day polls it is 11.5 points above the polling day forecast (7.8 to 15.2). The published forecasts knew the candidates and `mixN` did not. But `mixN` was chosen with this election in view, and they were not.

Using the old ward matched by name for 239 redrawn wards changes the count by one to three wards.

## Earlier Mays

Wards in the model's data. "Contested" is the number of ordinary council contests in the Democracy Club archive for the day. Nothing is known here about the wards not tested.

| May | Tested | Contested | 31 January | 26 April | Polling day | C2, 26 April |
|---|---|---|---|---|---|---|
| 2019 | 1,678 | 5,223 | 1,348 (80.3%) | 1,375 (81.9%) | 1,375 (81.9%) | 1,377 |
| 2021 | 2,255 | 3,861 | 1,815 (80.5%) | 1,854 (82.2%) | 1,843 (81.7%) | 1,828 |
| 2022 | 2,533 | 3,529 | 2,147 (84.8%) | 2,137 (84.4%) | 2,140 (84.5%) | 2,146 |
| 2023 | 1,734 | 4,788 | 1,423 (82.1%) | 1,426 (82.2%) | 1,437 (82.9%) | 1,403 |
| 2024 | 1,901 | 1,902 | 1,384 (72.8%) | 1,386 (72.9%) | 1,383 (72.8%) | 1,358 |
| 2025 | 1,399 | 1,400 | 572 (40.9%) | 668 (47.7%) | 723 (51.7%) | 688 |
| Six together | 11,500 | | 8,689 (75.6%) | 8,846 (76.9%) | 8,901 (77.4%) | 8,800 |

Where a ward has a usable previous result, naming the party that won last time does nearly as well in most years: on 26 April rules 1,704 against `mixN`'s 1,778 of 2,138 in 2021, and 1,342 against 1,357 of 1,608 in 2023. Share error, intervals and every form are in `results/backtest_mixn_earlier.json`.

## What it means

1. **Late April polls usually help, a little.** They called more wards than January polls in five of seven Mays and fewer in two. With May 2026 the totals are 10,815 and 10,765 of 14,445.
2. **May 2026 went the other way, by 107 wards.** Reform UK's poll average fell from 28.7% in January to 25.5% in late April. `mixN` then put Reform UK first in 710 wards, against 899 in January and 971 in fact. The January average happened to be nearer the result. This is one election and no reason to use older polls.
3. **The swing between years is far larger than the swing between models.** 40.9% to 84.8% in January form. A single accuracy figure for 2027 would mislead.
4. **`mixN` over C2 is a small gain.** With 26 April polls it calls more wards in 2021, 2023, 2024 and 2026, and fewer in 2019, 2022 and 2025. In May 2025, where most wards had no previous result, C2 is ahead by 20.

## Limits

- `mixN` was partly chosen on six of these elections, May 2026 included. These figures flatter it. The clean test is 6 May 2027.
- A poll counts from the end of its fieldwork, which can be a few days before it was published.
- Before May 2024 the tested wards are a part of those contested, and not a random part.
- 13 May 2026 results are still listed as unsettled in `data/results/may-2026/council-corrections.json`.
- Another forecaster's claimed accuracy was not counted on these rules and must not be set beside these figures.

## What does not follow

No model, setting or published forecast changes. The site still shows 1,634 of 2,897; filling in the 68 results on the site is a separate change.
