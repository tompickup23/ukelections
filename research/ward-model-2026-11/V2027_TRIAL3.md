# Third trial of the May 2027 ward forecast

27 December 2026. **Research, unpublished, a trial.** It is not a prediction of the 6 May 2027 elections and not vintage 1 of the pre-registered forecast. No page reads it.

Code and checks: `v2027_trial3.py`. Figures: `results/v2027_trial3.json`. Ward by ward: `data/forecasts/research/wards-2027-trial-3.json`. It replaces `V2027_RERUN.md`, which stays as the record of the second trial.

**Rerun the same day on repaired data** (`REPAIR.md`). The last column of the table and `wards-2027-trial-3-repaired.json` are the current figures. The rest of this note describes the run before the repair.

## Answer

1. **Coverage is 4,397 of 4,405 verified wards**, up from 4,082, and 6,986 of the 6,998 seats. All but 9 have a past result.
2. **The added wards did not move the rest.** The party named first changes in 7 of the 4,082 wards forecast before.
3. **Still do not quote the totals.** Expected win chances failed their test (`CHANCES_RESULTS.md`), and the known lean towards the Liberal Democrats and away from the Conservatives remains.

## Seats, every seat in a ward to the party named first

| | Second trial | Same wards, third trial | All wards, third trial | All wards, repaired data |
|---|---|---|---|---|
| Reform UK | 809 | 797 | 870 | 868 |
| Labour | 1,492 | 1,490 | 1,624 | 1,666 |
| Conservative | 1,927 | 1,940 | 2,037 | 2,037 |
| Liberal Democrats | 1,312 | 1,311 | 1,464 | 1,458 |
| Green Party | 333 | 333 | 350 | 374 |
| Others | 610 | 612 | 641 | 583 |
| **Seats counted** | **6,483** | **6,483** | **6,986** | **6,986** |

## What changed

- **191 more redrawn wards** from `REDRAWN_RESULTS.md`, reviewed on 26 December.
- **124 more from release 5 of the election library** (PR 294), in Canterbury, Cheshire East, East Riding of Yorkshire, Middlesbrough and Somerset. Each is marked `inferred from documents` in the ward file. The parts of these wards rest on council schemes, Commission reports and electorate totals, not on complete polling district lists.
- **Eight wards stay blank.** In that library their split between old wards is assumed, not evidenced: two in the East Riding and six in Somerset. They hold 12 seats.
- **Two past results in Stockton-on-Tees:** Hartburn takes its poll of 22 June 2023, and Stainsby Hill now has a result.
- **Hoylake and Meols elects two, not three** (The Wirral (Electoral Changes) Order 2026, SI 2026/1045, article 3(4)). The council elects 65.
- Model, polls, run date, by-elections and other ward history are the second trial's.

## Runs

A first run on 27 December used the 306 reviewed wards alone: 4,273 wards and 6,750 seats (`results/v2027_trial3_306.json`). The 124 were then checked and added. No May 2027 result exists, so neither run has been scored.

## Checks on the 124 before they were used

- The library gives the same model inputs, parts and past results as the review for 304 of the 306 wards in both. The other two are the Stockton wards above.
- Every ward's parts sum to one and belong to the right council, and old wards that are joined touch on the map (to within about 250 metres).
- Past results were recomputed from the old wards' votes, and the ethnic mix from the old wards' census figures. All agree.
- The library stores an electorate for 107 of them. All 107 appear in the Commission's final report or recommendation table, 96 beside the ward's name.
- The library's code reads no boundary map file.
- **Not checked:** each sentence of the reports behind each split. That evidence is in PR 294, which has not been reviewed or merged.

## Checks on the run

- Training rows are identical to the first trial's.
- Every ward of the second trial is forecast again with the same past result, but for the two in Stockton. No party's share in the others moves by more than 0.33 points.
- Every ward's shares sum to one.
- Seats recounted by separate code: 6,986. One seat falls differently, in a ward where two parties are level once shares are rounded.

## Limits

- Councils whose 2027 election is not verified are missing, including Blackburn with Darwen and Pendle.
- North Yorkshire's parts come from initial proposals, not the final version.
- Who stands is assumed, as before.
- Council control can be worked out for 114 of the 194 councils, mostly because chamber sizes are missing for the rest.
- This run used results that had been copied wrongly. They were repaired the same day and the tests rerun: see `REPAIR.md`.
