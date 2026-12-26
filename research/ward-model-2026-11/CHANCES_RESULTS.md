# Are the ward model's win chances reliable: results

26 December 2026. **Research only.** Specification and code: `CHANCES_SPEC.md`, committed before any score (`fabd9b1`). One scoring run. Figures: `results/chances_results.json`; looked at afterwards: `results/chances_after.json`.

## Verdict

**No method passes. Win chances and expected seats stay unpublished.**

The chances are informative but not dependable. The present method was too cautious in May 2026 and too sure in the other sets. The error changes direction between elections, so one fixed correction cannot remove it.

## The party named first

Mean chance it was given, against how often it won.

| Set | Wards | N, present method | A, additive errors | K, candidate fix | Won |
|---|---|---|---|---|---|
| May 2023, reported | 1,881 | 76.5% | 90.0% | 78.9% | 72.0% |
| May 2025, reported | 1,399 | 56.6% | 69.1% | 55.2% | 49.5% |
| **T1. May 2026** | 1,940 | 65.2% | 77.4% | 62.6% | 70.0% |
| **T2. By-elections, June 2025 on** | 347 | 67.1% | 79.7% | 64.6% | 63.4% |

- **N is within about 7 points everywhere**, but not within the 4 the rule allows on T1. Its gap there is 4.8 points (95% interval 2.2 to 7.6).
- **A is too sure in every set.** On T1, wards it called at 90% or more averaged 96.7% and were won 85.2% of the time; on T2, 97.0% and 77.9%.
- **K, fitted on earlier elections, made T1 worse** (7.4 points) and T2 better (1.2). It widened the errors because May 2025 was hard to call; May 2026 was easier.

## The rules

| Rule | N | A | K |
|---|---|---|---|
| 1. First named party, T1 and T2 | No, yes | No, no | No, yes |
| 2. Bands, T1 and T2 | No (10.5), yes | No, no | No (11.6), yes |
| 3. Log loss below a flat rate, T1 and T2 | No, yes | No, yes | No, yes |
| 4. Council 10% to 90% range holds 75% to 93% | No, 68.6% | Yes, 77.5% | Yes, 86.1% |
| 5. More than half the wards | No | Yes | Yes |
| 6. Seats by party | No | Yes | No |

Rule 3 fails on T1 for one reason: 15 of the 1,940 wards were won by Others where the forecast had assumed no such candidate, so their chance was nil and log loss is infinite. Without those 15, all three methods beat the flat rate (0.750, 0.813 and 0.764 against 1.054). Every method would still fail rules 1 and 2.

## Seats, May 2026

| 1,940 wards, 2,561 seats | Expected, N | Every seat to the first named | Won |
|---|---|---|---|
| Reform UK | 905 | 1,026 | 1,125 |
| Labour | 351 | 236 | 295 |
| Conservative | 308 | 228 | 293 |
| Liberal Democrats | 480 | 579 | 450 |
| Green Party | 309 | 270 | 245 |
| Others | 208 | 222 | 153 |
| **Sum of the gaps** | **441** | **446** | |

Adding up chances is no better than counting first places. Both missed by a similar amount, for different parties.

## Council ranges (partly after the event)

K's ranges for wards won in a council held the result in 79.0% of cases in May 2023, 78.2% in May 2025 and 86.1% in May 2026, close to the 80% intended. Only May 2026 was in the rules. N's were too narrow each time (66.2%, 42.1%, 68.6%), because it treats every ward as independent. A's held in 51.4%, 74.7% and 77.5%.

The chance of a majority is weaker. In May 2023, cases K put between 40% and 80% happened 11 times in 36.

## What follows

- **Do not publish a ward win chance or an expected seat total.** Name the leading party and say how often such calls were right.
- **For a council, give K's range of seats**, not a chance of control. It is the best supported of the three, though K failed as a whole.
- Any private note that uses A's ward chances should treat "over 90%" as roughly four in five.
- A chance to be used in May 2027 has no clean test before then. January's by-elections add a few contests.
- No second fix was tried: its size would have been chosen by looking at these scores.

## Checks

- The scorer was proved on made-up results first: it found the settings they were drawn from, passed the right method and failed the others.
- Two limits were loosened before scoring because correct chances would often have failed them (see the specification).
- N's figures were recomputed by integration instead of random draws and match: 65.2% and 67.1%.
- A correction to earlier notes: chances were not wholly unchecked. `SAFECALL_RESULTS.md` tested calls by size of lead on an earlier version, and also found them unreliable.
