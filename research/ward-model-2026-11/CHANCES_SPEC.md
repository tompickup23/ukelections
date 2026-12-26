# Are the ward model's win chances reliable: specification

26 December 2026. Written and committed before any score. **Research only.** No page, forecast, engine or pre-registration changes, whatever the result.

## Question

When C2 with filled history gives a party a 60% chance in a ward, does it win about 60% of the time? And do ranges for whole councils hold the real result as often as they should?

## Known already

`SAFECALL_RESULTS.md` tested an earlier version, without filled history: calls meant to be 90% sure were right 81.9% of the time in May 2026. `SEATS_RESULTS.md` found summed chances put Reform UK too low in 2025 and 2026, and that stretching shares did not help. The accuracy of the forecasts used here is known from `FILLED_RESULTS.md` and `NEWPARTY_RESULTS.md`. Their win chances have not been scored. So this test is not fully blind.

## Methods

All start from the same C2 shares. Each party's share is disturbed at random many times, and its chance is how often it comes first.

- **N, the present method.** Independent normal errors on the logit scale, with each lane's spread in `fit_meta.pkl`.
- **A, additive errors.** Errors in share points: national 2.0, council 4.0, ward 5.5, candidate 2.0. No error is national for Others. This is an existing method for council simulations; its settings are not changed.
- **K, the candidate fix.** N with every spread multiplied by one factor, and with part of the error shared by all wards of a council and part by all wards of an election. The factor minimises log loss on **earlier elections only** (0.50 to 2.50 in steps of 0.05). The shared parts come from the residuals of earlier May elections.

No party gets its own correction. That has failed three times.

## Data

All forecasts are out of sample.

| Set | Wards | Use |
|---|---|---|
| May 2019, 2021, 2022 and by-elections to July 2024 | stored C2 forecasts | fitting K only |
| May 2023, test B of `FILLED_SPEC.md`, filled | 1,881 | reported |
| May 2025, rolling | 1,399 | reported |
| **T1. May 2026, January model, filled** | **1,940** | **decides** |
| **T2. By-elections, June 2025 to December 2026, rolling, filled** | counted at the run | **decides** |

For each set K is fitted on elections dated before it; for T1, before 31 January 2026. For T2 it is fitted once on contests before June 2025.

"Won" means the largest full slate share over the six lanes.

## Rules for ward chances

A method's ward chances are **reliable** if all hold on both T1 and T2.

1. The mean chance given to the party named first is within 4 points of how often it won.
2. Over all party and ward pairs in ten bands, no band with at least 100 pairs on T1, or 50 on T2, is out by more than 10 points on T1 or 15 on T2, and the average gap weighted by pairs is at most 3 points.
3. Log loss is lower than giving every first named party the past success rate and sharing the rest equally among the others standing.

## Rules for council ranges

**Reliable** if, on T1, over councils with at least 8 wards and every lane whose expected number of wards won is at least 1 and at most all but 1:

4. the 10% to 90% range holds the real number in 75% to 93% of cases (whole numbers make a true 80% range hold a little more);
5. "wins more than half the wards up" has a mean chance within 5 points of how often it happened, over the same cases.

## Rule for party totals

Expected seats are **reliable** if, on T1:

6. for each of the five main lanes, the seats won lie inside the method's own 99% range for that lane, and the total gap over six lanes is smaller than giving every seat to the party named first.

Seats won are in `results/seats_actual_wards.csv`; wards missing there are left out and counted.

## How the limits were set

The scorer was run on made-up results drawn from K with known settings (scale 1, national share 0.05, council share 0.15), never on real ones. The fit found those settings. Over 200 made-up elections, chances that were right by construction stayed inside the limits of rules 1, 2, 4 and 5 about 19 times in 20, taking each limit alone. Two first drafts were loosened for that reason before anything real was scored: the T2 band limit was 10, and rule 6 asked for each lane within 15%, which correct chances miss more often than not because one national error moves every ward together.

## What follows

- Ward chances may be described as tested only for a method that passes rules 1 to 3; council ranges rules 1 to 5; seat totals rules 1 to 3 and 6.
- If more than one passes, the lower T1 log loss is recommended.
- If none passes, chances stay unpublished and any note using them says they failed.
- One scoring run. Anything looked at afterwards is labelled so.
