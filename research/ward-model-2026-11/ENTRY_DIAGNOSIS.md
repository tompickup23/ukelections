# Reform UK entering a ward: what separates strong entry wards from weak ones

28 November 2026. **Research only, no new fit.** Nothing on the site, the engine or the published forecast reads anything here. Script: `entry_diagnose.py`; every figure below is in `results/entry_diagnosis.json` unless another file is named. Files of this study are prefixed `entry_` or `ENTRY_`; no existing script or result was edited.

## What was measured

**Forecasts.** PR 222's arm A2 (the mean of 8 council bootstrap fits of C2 on the corrected inputs), the reference for this study, and C2 beside it. Both from a byte copy of PR 222's `cache/averaging/corrected/averaging_predictions.pkl`, now at `cache/entry/reference/averaging_predictions.pkl` (sha256 `d7aa1737...bcc0b`). Before anything else the script rescored A2 from that cache and checked every set against `results/averaging_summary.json`: six Mays 9,139 of 12,175 wards (share error 6.07), by-elections 807 of 1,190 contests (7.19), and every year, all equal.

**Entry rows.** Rows where Reform UK stood and the ward's previous contest, in the model's own sense (the latest earlier contest under the same ONS code, by-elections included), had no Reform UK candidate: `has_prev` 1 and `prev_rel_ref` blank in `cache/rebuild/corrected/bridge_level_dataset.pkl`. This is PR 220's "bunched" group. Counts of forecast rows:

| Set | Entry rows |
|---|---|
| May 2025 | 121 wards |
| May 2026 | 2,027 wards |
| By-elections from 1 May 2025 | 135 contests |

So the May evidence is almost all May 2026: in May 2025 most wards Reform UK fought were county divisions with no earlier contest in the dataset (1,259 such wards), not entry wards. Every figure below that pools the Mays is dominated by May 2026, which has been scored many times and decides nothing on its own.

**Descriptors, all known before polling day:** the previous contest's Conservative, Labour, Others, Liberal Democrat and Green shares (`prev_s_*`, 0 where the lane did not stand); years since it (`prev_gap_years`); the ward's 4 July 2024 general election Reform UK share (`ge24_reform`, bridged from constituency to ward in the Drive feature matrix; present on every entry row); region; council type (county division from an `E58` code, else from the local authority code in `cache/drive07/universe_features_v2.csv`: `E06` unitary, `E07` district, `E08` metropolitan borough, `E09` London borough); year of the previous contest.

## The groups, Reform UK called first against won

Reform UK's slope is the least squares slope of actual on forecast share where it stood; above 1 means the forecasts are bunched.

| Set | Group | Rows | A2 slope | A2 called first / won | C2 slope | C2 called first / won |
|---|---|---|---|---|---|---|
| Mays 2025 and 2026 | previous Reform UK result | 420 | 1.112 | 156 / 183 | 1.086 | 150 / 183 |
| | **entry** | **2,148** | **1.230** | **478 / 635** | 1.238 | 428 / 635 |
| | no previous contest | 1,394 | 1.147 | 516 / 591 | 1.083 | 510 / 591 |
| By-elections from May 2025 | previous Reform UK result | 90 | 0.924 | 29 / 26 | 0.901 | 33 / 26 |
| | **entry** | **135** | **0.973** | **24 / 34** | 0.976 | 22 / 34 |
| | no previous contest | 189 | 0.947 | 98 / 70 | 0.922 | 88 / 70 |

Averaging (A2) calls Reform UK first in 50 more Mays entry wards than C2 (478 against 428) but leaves the bunching as it was (1.230 against 1.238). Entry wards are still where the gap between called and won is largest: 157 wards.

## Reform UK's actual share against the forecast, by descriptor (Mays 2025 and 2026, 2,148 entry wards)

Residual is actual minus A2 forecast, in points; positive means Reform UK was under forecast. Bins are quintiles.

**GE2024 Reform UK share in the ward:**

| GE2024 Reform UK (points) | Wards | Actual | A2 forecast | Residual | Won | A2 called first |
|---|---|---|---|---|---|---|
| 0.0 to 7.0 | 438 | 11.24 | 13.25 | minus 2.02 | 25 | 14 |
| 7.0 to 12.5 | 427 | 17.44 | 16.67 | 0.78 | 24 | 15 |
| 12.5 to 16.0 | 425 | 26.17 | 23.47 | 2.70 | 91 | 79 |
| 16.0 to 19.5 | 433 | 32.31 | 28.12 | 4.19 | 204 | 153 |
| 19.5 to 46.2 | 425 | 38.93 | 32.54 | 6.39 | 291 | 217 |

The forecast rises with the ward's GE2024 Reform UK share, but about two thirds as steeply as the result: from the bottom to the top quintile the actual share rises 27.7 points and the forecast 19.3. The same gradient appears in each set separately: May 2025 (121 wards) residual from 1.78 to 9.57 points across quintiles; May 2026 (2,027) from minus 2.14 to 6.33; by-elections from May 2025 (135) from 0.55 to 6.12.

**The previous contest's composition:**

| Descriptor | Lowest quintile residual | Highest quintile residual |
|---|---|---|
| Conservative share last time | minus 0.60 (0 to 11.5 points) | 3.32 (47.5 to 80.0) |
| Labour share last time | 4.28 (0 to 13.8) | 0.29 (57.9 to 90.9) |
| Others share last time | 2.08 (0 to 1.4, 1,289 wards) | 4.05 (10.8 to 90.5) |
| Years since the previous contest | 3.45 (0.6 to 2.0) | 3.09 (4.0 to 8.0); 0.75 between 2 and 4 years |

**Region and council type.** London borough wards (576) are the one group over forecast (minus 0.92 points; Reform UK won 31, called first in 8). Every other council type is under forecast by 3.06 (unitary) to 3.98 (metropolitan borough) points, and every region outside London by 2.55 (South East) to 4.78 points. Previous contests dated 2022 (642 wards, mostly London) show no residual (minus 0.10); those dated 2021 and 2024 show 3.57 and 3.42. Years since the previous contest is therefore a stand in for London, not a signal of its own.

## What the model is not already using

A descriptor that goes with the residual may only be going with the forecast: if the forecasts are bunched, anything the forecast tracks will also track the residual. So the script regresses the residual on the forecast and the descriptor together, both within council and polling day (wards demeaned within the 126 councils and days with 3 or more entry wards; 2,133 wards) and between those councils (their means).

| Descriptor | Within council: residual per 10 points, beyond the forecast | Partial correlation | Between councils: residual per 10 points, beyond the forecast |
|---|---|---|---|
| **GE2024 Reform UK share** | **1.93** | **0.118** | **3.94** |
| Labour share last time | minus 0.71 | minus 0.175 | minus 0.75 |
| Conservative share last time | 0.45 | 0.104 | 0.55 |
| Green share last time | 0.67 | 0.120 | minus 0.06 |
| Others share last time | minus 0.17 | minus 0.042 | 0.82 |
| Liberal Democrat share last time | 0.13 | 0.031 | 0.30 |
| Years since the previous contest (per year) | minus 0.40 | minus 0.033 | minus 0.15 |

(From `beyond_forecast`, set `mays_2025_2026`. Within council the forecast's own coefficient is 0.05 to 0.14; between councils 0.27 to 0.30, except 0.035 once GE2024 Reform UK is in, which takes up nearly all of the between council bunching.)

Bunching is mostly between councils: within council the slope of actual on forecast is 1.094 (`within_council`), between council means 1.287. Within council the actual share's spread is 8.09 points against the forecast's 5.70.

**C2 does not use the GE2024 shares.** `ge24_reform`, `ge24_labour`, `ge24_con` and `nb_ge24_reform` are in the feature matrix but left out of C2's 73 inputs (`backtest_b_fit.FUTURE`), because they postdate every row before July 2024. It does use the previous contest's lane shares (`prev_rel_*`, relative to that year's mean share), `has_prev`, `prev_gap_years`, standing flags and region. No input names the council's tier.

**A weak out of time check (descriptive, not a fit of any arm):** a least squares fit of the within council residual on the five numeric descriptors in the 115 May 2025 entry wards in councils with 3 or more removes 1.8% of the within council residual variance in May 2026; fitted on May 2026 and applied to May 2025, 7.9% (`out_of_time_descriptive`). The within council signal is real but small, and May 2025 has too few entry wards to learn it. The between council part is the larger one.

## Answer

1. **The GE2024 Reform UK share in the ward is the one descriptor known beforehand that separates strong entry wards from weak ones beyond what the model already does.** The forecast follows it at about two thirds of the actual gradient, beyond the forecast it carries 3.9 points of residual per 10 points between councils and 1.9 within, and the gradient appears separately in May 2025, May 2026 and the by-elections. C2 does not use it.
2. The previous contest's composition adds a smaller within council signal (Labour strong last time: Reform UK over forecast; Conservative strong: under forecast). The model already has those shares as inputs. Region, council type and years since the previous contest add nothing that GE2024 Reform UK share and London do not already carry.
3. **A caution already on file.** PR 220's S1 put `ge24_reform`, `ge24_labour`, `ge24_con` and `nb_ge24_reform` into every lane at cuts from August 2024 and did not reduce bunching in this group (slope 1.230 against C2's 1.226; called first 437 against 450, `SPREAD_RESULTS.md`), while lowering Reform UK first places in May 2025 county divisions with no earlier contest. So adding the share as a general input is already tested. What remains untested is giving it to the Reform UK lane only, and only where the ward's own history has a gap for Reform UK: the slot in which the model has learned that a ward's previous Reform UK result matters (slope 1.112 where one exists, against 1.230 where it does not). `ENTRY_SPEC.md` fixes that treatment.
4. Both elections in this evidence had Reform UK rising. A pattern from two rising elections is a lead for the May 2027 sealed test, not proof.
