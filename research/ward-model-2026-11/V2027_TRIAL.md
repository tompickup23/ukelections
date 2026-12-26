# Trial of the May 2027 ward forecast with filled history

26 December 2026. **Research, unpublished, a trial.** It is not a prediction of the 6 May 2027 elections and not vintage 1 of the pre-registered forecast. No page reads it.

Code and checks were committed before the run (`603ab85`). One run. Figures: `results/v2027_trial.json`; checks made afterwards: `results/v2027_trial_after.json`. Ward by ward: `data/forecasts/research/wards-2027-trial.json`.

## Answer

1. **The full run works.** It covers 3,258 of the 3,696 verified wards. 1,850 took a filled past result, 1,408 already had one, and 8 have none.
2. **History changes the picture.** The party named first changes in 959 of the 1,850 filled wards.
3. **Do not quote the seat totals.** The model has a known lean in wards like these (below), and 499 of the 1,850 filled wards have a lead under 5 points.

## Seats, every seat in a ward to the party named first

| | Without filled history | With it |
|---|---|---|
| Reform UK | 1,307 | 666 |
| Labour | 1,002 | 1,234 |
| Conservative | 2,045 | 1,415 |
| Liberal Democrats | 517 | 1,001 |
| Green Party | 130 | 284 |
| Others | 79 | 480 |
| **Seats counted** | **5,080** | **5,080** |

These are 5,080 of the 5,742 verified seats whose number is known; the other 662 are in the ten redrawn councils. Parties are in the research folder's fixed order. Both columns use the same model and polls: the 14 days to 23 December 2026, Reform UK 20.8%, Labour 28.0%, Conservative 21.8%, Liberal Democrats 9.9%, Green Party 9.9%, Others 9.6%.

## Is the shift believable?

Mostly, and probably a little too strong. The nearest precedent is 1,123 wards of May 2026 whose last known result was at least 3.5 years old and had no Reform UK candidate (test A2 of `FILLED_RESULTS.md`):

| Named first | Without history | With history | Won |
|---|---|---|---|
| Reform UK | 749 | 372 | 438 |
| Labour | 134 | 194 | 157 |
| Conservative | 61 | 127 | 116 |
| Liberal Democrats | 111 | 264 | 206 |
| Green Party | 68 | 103 | 134 |
| Others | 0 | 63 | 72 |
| **Wards called** | **646** | **758** | **1,123** |

- Without history the model named Reform UK far too often. With it, too rarely: 372 against 438, with its share 2.3 points low on average.
- With history it named the Liberal Democrats too often (264 against 206) and the Greens too rarely (103 against 134).
- 1,718 of the 1,850 filled wards had no Reform UK candidate last time, so the same lean should be expected. Reform UK is second in 918 of the 1,850.
- May 2026 had different polls, so these gaps are a warning and not a correction. None has been applied.
- In 1,545 of the 1,850 the party named first is the one that came first last time.

## Checks

- On this setup the November dry run reproduces exactly: 3,258 wards, no difference in any share.
- Training rows are identical with and without the fill. Wards that already had history change only through the standing rates; the party named first changes in 13 of them.
- No filled result is from May 2026 or later, and none replaces history the model holds.
- Seats were recounted from the ward file by separate code and agree.

## Limits

- **438 redrawn wards have no forecast**, and councils verified since the ward list was built are missing. Separate work is under way on both.
- **Who stands is assumed:** the five main parties everywhere, and Others where another candidate stood last time.
- 14 filled results date from 2019.
- M50, the blend with the swing from last time, is in the ward file but has not been tested with filled history.
- Win chances are left out because they are not calibrated.

## Before a lock

1. Decide whether to test a fix for the Reform UK lean. It must be specified and tested on past elections first, never fitted to this trial.
2. Rerun on the updated ward list.
3. The owner chooses the named model and adopts the addendum before 31 January.
