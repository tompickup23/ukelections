# Council seat ranges from `mixN`: specification

30 December 2026. Written and committed before any score. **Research only.**

## Question

The owner has asked for the locked `mixN` forecast to be shown as a likely range of seats for each party in each council. Does an 80% range made from `mixN` hold the real number of seats about 80% of the time?

## Known already

`CHANCES_RESULTS.md` tested ranges on C2. Its method K held the wards won in 79.0%, 78.2% and 86.1% of cases in May 2023, 2025 and 2026. That was another model, and it counted wards, not seats. No range has been scored for `mixN`. `mixN`'s own accuracy on these elections is known, and it was partly chosen on them, so this is not a blind test.

## Data

- Forecasts: `mixN` in January form, one set for each May from 2019 to 2026 (`~/ukelections-research-cache/backtest-2026-12-28`, made by `backtest_mixn.py`). Each was trained only on contests before 31 January of its year.
- Seats won and seats up: `results/seats_actual_wards.csv`. It has no 2024 seats, so May 2024 is used for fitting only.
- Wards missing from either file are left out and counted.

## Method

**S, the method that decides.** Ward shares are disturbed as in K of `CHANCES_SPEC.md`: errors on the logit scale, each party's spread times one factor, part of the error shared across the election and part across the council. The factor and the shared parts are fitted by the same code, on earlier Mays only. In a ward electing several councillors, the seats are then divided between the first two parties as they were at earlier Mays, given the number of seats and the first party's lead (under 5 points, 5 to 10, 10 to 20, 20 and over). The range runs from the 10th to the 90th percentile of 4,000 draws, in whole seats.

**L, for comparison only.** The same, with every seat in a ward given to the first party.

## Rules

Cases are a council with at least 8 wards and a party whose mean simulated seats are at least 1 and at most all but 1, as in `CHANCES_SPEC.md`. The deciding Mays are 2023, 2025 and 2026. S passes if all hold:

1. The mean of the three Mays' hold rates is between 75% and 93%.
2. No May is under 70%.
3. Over the three Mays together, no party with at least 40 cases is under 65%.
4. Over the three Mays together, councils averaging at least 1.5 seats a ward hold at least 70%. Most 2027 councils are of this kind.
5. The mean width is no more than half the seats up.

May 2022 is reported and does not decide.

## What follows

- If S passes, council seat ranges may be shown for `mixN`, with the hold rate in each May beside them.
- If S fails, no seat range is shown. The display gives ward vote shares and the party named first, and nothing is retuned.
- A pass does not permit ward win chances, a chance of control, or a sum of expected seats.
- The scorer is first run on made-up results drawn from known settings. One scoring run follows. Anything looked at afterwards is labelled so.

## Correction after the first run, written before the second

The first run (`results/seat_range_results_run1_fit_fault.json`) failed rules 1 to 4, but its fit was broken. Between 17 and 106 wards in each May were won by Others where the forecast had assumed no such candidate. Their chance is nil under any factor, so the loss was infinite for every factor and the code took the first on its list, 0.50. The made-up results could not show this, because there only parties with a forecast could win.

- **The one change:** those wards are left out when the factor is fitted. They still count, as misses where they are misses, when ranges are scored.
- The rules, the Mays, the method and the seeds do not change. A factor at either end of the list now stops the run.
- The first run's hold rates had been seen when this was written, so a pass is weaker evidence than a clean single run would have been. There is no third run.
