# National standing rates that act as a date stamp: specification

Written 28 December 2026, before any arm below other than C0 and C2 was fitted or scored. **Research only.** Nothing on the site, the engine, a calibration or a published forecast reads anything here.

## The fault

C2 is given the share of the day's wards each party contests (`nat_stand_*`). `REPAIR.md` found that its May 2026 forecast jumps when Labour's rate crosses about 96%: 1,765 wards called of 2,576 on one side, 1,672 on the other.

Traced before this was written, in the model fitted for 7 May 2026:

- In the Reform UK lane the national rates carry 12.6% of the split gain, Labour's rate alone 6.0%. Its five strongest splits on Labour's rate are all at 0.9583.
- Labour's rate was 94.2% in May 2025, the only large election in the training data where Reform UK stood nearly everywhere, and 98.1% in May 2024. The split tells those elections apart. It does not measure anything Labour did.
- A national rate is one number for a whole election day. Ten scheduled days are in the data, so a tree can use any of the six rates to recognise a day. On the 339 by-election days the median number of contests is two, and the rate is mostly noise.
- With the errors in the data, Labour's May 2026 rate was 95.76%, just on May 2025's side. **The 1,764 published until 27 December 2026 rested on that accident.**

## Already known, so not a clean test

C0 (no standing inputs) and C2 on the repaired data, from `results/repaired/bridge_level_summary.json`:

| | 2019 | 2021 | 2022 | 2023 | 2025 | 2026 | Six | By-elections |
|---|---|---|---|---|---|---|---|---|
| Wards | 1,678 | 2,255 | 2,533 | 1,734 | 1,399 | 2,576 | 12,175 | 1,190 |
| C0 | 1,360 | 1,698 | 2,136 | 1,441 | 594 | 1,713 | 8,942 | 787 |
| C2 | 1,380 | 1,708 | 2,145 | 1,441 | 694 | 1,672 | 9,040 | 796 |

C2 now fails the fourth of its own rules in `BRIDGE_LEVEL_SPEC.md`: in 2026 it is worse than C0 by more than 1% of wards. Every one of these elections has been scored many times, so a pass here is support, not proof.

## Arms, in order of preference

Everything not named is C2's: data (`repaired-2026-12-27`), training rows, settings, target, rescaling.

- **A, council rates only.** Drop the six `nat_stand_*` and the six `prev_nat_stand_*`. Keep the six `cou_stand_*`, which differ between councils on the same day.
- **B, own party only.** Each lane sees `nat_stand` and `prev_nat_stand` for its own party alone, and all six `cou_stand_*`.
- **C, smoothed.** C2 as fitted. The forecast averages the predicted offsets over 25 fixed draws, each moving the six national rates independently by up to 2 points either way (uniform, clipped to 0 and 1).

If more than one passes, the first in this order is taken, whatever the scores.

## Runs

- The six scheduled elections, each fitted only on contests dated before it. Three seeds (20261127, 20261128, 20261129) for C0, C2, A, B and C. **Wards called is the median of the three;** share error is the mean.
- January form (`JANUARY_SPEC.md`, C2 January): 1,940 wards outside London, same three seeds.
- By-elections, May 2018 to November 2026, monthly fits, standing seed: **only for an arm that passes rules 1 to 5**, because it is the slow part and cannot rescue an arm that has failed.

## Stress test

For each scheduled election: take each of the five main parties in turn; remove it from 0.6% of that day's wards where it stood (the size of the May 2026 repair), twice, with fixed draws; recompute the day's rates; forecast again. Then, for each party, raise its national rate by 0.6 points and change nothing else. Fifteen cases. Counted over wards not themselves changed: how many get a different party named first. A party with no candidates that day is skipped. Standing seed only.

## Pass rules

An arm passes only if all seven hold.

1. **Steady.** In no stress case, in any of the six elections, does the party named first change in more than 1% of the untouched wards.
2. **Earlier elections.** Over 2019, 2021, 2022, 2023 and 2025 together, it calls at least as many wards as C2 less 0.5% of wards (48 of 9,599).
3. **No bad year.** In none of those five years does it call fewer than C2 by more than 1% of that year's wards.
4. **C2's own rules against C0**, over all six: more wards called; share error no higher; at least as many in four of the six years; no year worse by more than 1% of its wards.
5. **January form.** It calls at least as many of the 1,940 wards as C2 less 1% (19).
6. **By-elections, called.** At least as many as C2 less 1% (12 of 1,190).
7. **By-elections, share error.** No more than 0.05 points above C2's.

Rules 2, 3 and 6 allow a small loss because C2's own count moves by about that much between seeds.

**If none passes,** the finding is that C2 has no tested repair, and the recommendation is that candidate lists are not used with it. No fourth arm is tried on the strength of these scores.

## Checks before any score is read

The run stops unless C2 with the standing seed reproduces `results/repaired/`: the leaders called in all six years, C0's likewise, and 1,345 of 1,940 in January form. One run; any rerun after a score is seen is reported.
