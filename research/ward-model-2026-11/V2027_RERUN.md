# Second trial of the May 2027 ward forecast

26 December 2026. **Research, unpublished, a trial.** It is not a prediction of the 6 May 2027 elections and not vintage 1 of the pre-registered forecast. No page reads it.

Code and checks were committed before the run (`f8904cc`). One run. Figures: `results/v2027_rerun.json`. Ward by ward: `data/forecasts/research/wards-2027-trial-2.json`. It replaces `V2027_TRIAL.md`, which stays as the record of the first trial.

## Answer

1. **Coverage is 4,082 of 4,405 verified wards** in 194 councils, up from 3,258 of 3,696. All but 10 have a past result.
2. **The larger list did not move the picture.** On the 3,224 wards in both trials with the same seats, totals differ by 15 seats or fewer for every party. The party named first changes in 15 of 3,235 shared wards.
3. **Still do not quote the totals.** Win chances are not calibrated, and the known lean remains.

## Seats, every seat in a ward to the party named first

| | First trial | Same wards, now | All wards, now |
|---|---|---|---|
| Reform UK | 666 | 664 | 809 |
| Labour | 1,234 | 1,244 | 1,492 |
| Conservative | 1,415 | 1,400 | 1,927 |
| Liberal Democrats | 1,001 | 1,006 | 1,312 |
| Green Party | 284 | 283 | 333 |
| Others | 480 | 483 | 610 |
| **Seats counted** | **5,080** | **5,080** | **6,483** |

The other 516 of the 6,999 seats up are in redrawn wards with no forecast. Polls and model are those of the first trial.

## What changed

- **Ward list:** the list of 26 December 2026, with 36 more councils.
- **Redrawn wards:** 115 use the method of `REDRAWN_RESULTS.md`: North Yorkshire 87, Stockton-on-Tees 27, Crewe St Barnabas. The other 323 stay blank.
- **Wrong history removed:** 66 county council results had been joined to district wards of the same name. 12 results corrected at the council's own page replace what was held. The past result changes in 24 wards.
- **Resident counts:** bridged wards now use the scale the model was trained on.
- **No correction for wards where Reform UK is new.** It failed its test (`NEWPARTY_RESULTS.md`).

## Checks

- Training rows are identical to the first trial's.
- Outside the wards named above, inputs differ only in the national and council standing rates.
- No past result is from May 2026 or later, and none replaces history the model holds.
- Every ward's shares sum to one, and exactly the 323 redrawn wards have no forecast.
- Seats recounted by separate code: 6,483 counted.

## Limits

- Councils whose 2027 election is not verified are missing, including Blackburn with Darwen and Pendle.
- Stockton-on-Tees rests on the view that its wards are unchanged. The maps were not compared.
- North Yorkshire's parts come from initial proposals, not the final version.
- Who stands is assumed, as before.
- Council control can be worked out for 110 of the 194 councils, mostly because chamber sizes are missing for the rest.

## Before a lock

1. Test whether win chances are reliable, on past elections, with rules set first.
2. Add the remaining redrawn wards if the owner approves the downloads.
3. The owner chooses the named model and adopts the addendum before 31 January.
