# Fourth trial of the May 2027 ward forecast: `mixN` beside C2

28 December 2026. **Research, unpublished, a trial.** Not a prediction of the 6 May 2027 elections and not vintage 1 of the pre-registered forecast. No page reads it.

Rules: `V2027_MIXN_SPEC.md`. Ward by ward: `data/forecasts/research/wards-2027-trial-4.json`. Figures: `results/repaired/v2027_trial4.json`, `v2027_mixn_check.json` and `v2027_mixn_lists.json`.

## Answer

1. **`mixN` covers the same 4,397 of 4,405 verified wards as C2,** and names a different party first in 456 of them (10%). Most were close: C2's median lead in those wards was 2.1 points, against 9.7 over all wards.
2. **It passed the check on filled and redrawn wards,** which make up 2,764 of the 4,397.
3. **It should not be given candidate lists** after nominations. It failed two of the three rules for that.
4. **Do not quote the seat totals.** Giving every seat in a ward to the party named first is not a seat forecast.

## Seats, every seat in a ward to the party named first

| | C2 | `mixN` |
|---|---|---|
| Reform UK | 868 | 920 |
| Labour | 1,666 | 1,524 |
| Conservative | 2,037 | 1,999 |
| Liberal Democrats | 1,458 | 1,433 |
| Green Party | 374 | 431 |
| Others | 583 | 679 |
| **Seats counted** | **6,986** | **6,986** |

The commonest change is from Labour to Reform UK, in 90 wards.

## The check on filled and redrawn wards, May 2026 in January form

| Wards | Number | C2 called (share error) | `mixN` called (share error) | Rule |
|---|---|---|---|---|
| Filled past result | 1,147 | 766 (5.92) | 802 (5.71) | Pass |
| Redrawn | 459 | 320 (6.26) | 323 (5.98) | Pass |
| No history, reported only | 1,940 | 1,144 (7.60) | 1,176 (7.02) | |
| History already held, reported only | 1,804 | 1,256 (5.26) | 1,294 (5.15) | |

In the first three rows `mixN` was not shown any other result from the ward's own council. Of the 459 redrawn wards, 89 could not be placed on the map, so they had only the council's position. All 4,397 wards of 2027 could be placed.

Weighted to the 2027 list as in `addendum_evidence.mjs`, with blanks as misses: **`mixN` 71.6%, C2 68.9%, U1 62.2%.** `mixN` leads C2 by 2.6 points (95% interval 1.2 to 4.1). This is arithmetic on May 2026 rates, and `mixN` was chosen partly on May 2026, so it flatters `mixN`.

## Candidate lists

Six Mays with polling day polls, May 2024 not included:

| | Real lists | Standing rule |
|---|---|---|
| Share error, six together | 5.78 | 6.19 |
| Wards called, six together | 9,299 | 9,329 |
| Wards called, May 2026 (2,576 wards) | 1,762 | 1,811 |

- **Share error:** passes. Lists stop the model giving a share to parties that are not standing.
- **May 2026 wards called:** fails, 49 fewer with lists.
- **Steadiness:** fails. Moving Labour's national rate from 96.3% to 95.8% changes the first party in 84 wards, 3.3%; the limit was 2%. The fault in C2 (`REPAIR.md`) is smaller here but not gone.

Fresh polls matter more: with the standing rule, `mixN` calls 9,329 wards on polling day polls and 9,180 on January's. **This corrects `EXPLORE_RESULTS.md`, which credited candidate lists as well as polls for the April gain.**

## Known weaknesses

- **When Reform UK first surged, May 2025, January form:** `mixN` called 572 of 1,399 wards, 40.9%. C2 with the same general election inputs called 605. Share errors were level, 9.17 and 9.19.
- **Party leans in the January test, 1,940 wards of May 2026:** Liberal Democrats first in 460, and they won 360 (C2: 448). Reform UK first in 754, and it won 825 (C2: 780). Conservatives first in 212, and they won 232 (C2: 164).
- **Independents and smaller parties** were about 8 points too low on average in May 2024, even with real lists (`SEALED_2024_RESULTS.md`).

## Checks

- C2 was refitted in the same run and equals `wards-2027-trial-3-repaired.json` in every ward.
- C2's stored counts were reproduced in all four groups, and the nearby inputs match round three's code.
- With real lists, the lists test reproduces round three's count in all six years.
- Every ward's shares sum to one, and no share goes to Others where none is assumed.
- No past result used is dated on or after the run date.
- **First attempts.** The check stopped once on a missing results file, and the 2027 run once because this branch's May 2026 results file predates PR 296, which changed two Kirklees wards. Both now read the corrected file on main. The filled group had been scored before that fix and did not change. The lists test stopped once on May 2019, where Reform UK has too few past contests to fit; such a party now gets no model, as in the earlier tests.

## Limits

- As for the third trial (`V2027_TRIAL3.md`): who stands is assumed, 124 redrawn wards rest on inferences from documents, and unverified councils are missing.
- The model's data predates the last 16 corrections of PR 296. They should go in before a lock.
