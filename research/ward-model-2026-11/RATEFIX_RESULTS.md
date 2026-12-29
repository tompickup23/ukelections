# National standing rates that act as a date stamp: results

28 December 2026. Rules: `RATEFIX_SPEC.md`, committed before any new arm was fitted. Figures: `results/repaired/ratefix_results.json`. Research only.

**No repair passes.** All three fail the steadiness rule: changing which parties stand in 0.6% of wards still changes the party named first in too many others. By the specification, no fourth arm is tried on these scores, and candidate lists should not be used with C2.

## Wards called

Median of three seeds. "Six" adds the six elections.

| | 2019 | 2021 | 2022 | 2023 | 2025 | 2026 | Six | Share error, points | January form, of 1,940 |
|---|---|---|---|---|---|---|---|---|---|
| Wards | 1,678 | 2,255 | 2,533 | 1,734 | 1,399 | 2,576 | 12,175 | | |
| C0, no standing inputs | 1,360 | 1,698 | 2,136 | 1,441 | 594 | 1,713 | 8,942 | 6.30 | 1,261 |
| C2, as it is | 1,380 | 1,708 | 2,145 | 1,441 | 666 | 1,672 | 9,012 | 6.15 | 1,345 |
| A, council rates only | 1,372 | 1,704 | 2,136 | 1,440 | 635 | 1,781 | 9,068 | 6.14 | 1,316 |
| B, own party only | 1,377 | 1,717 | 2,146 | 1,440 | 688 | 1,788 | 9,159 | 5.99 | 1,373 |
| C, smoothed | 1,379 | 1,719 | 2,146 | 1,441 | 669 | 1,743 | 9,097 | 6.06 | 1,337 |

C2's 2025 figure is 694 with the standing seed, as published in `REPAIR.md`, and 666 and 660 with the other two. In 2019 to 2023 the seed changes nothing.

## Rules

| | C2 | A | B | C |
|---|---|---|---|---|
| 1. Steady: worst case, share of untouched wards that change (limit 1%) | 7.3% | **1.5%** | **8.3%** | **2.0%** |
| 2. Earlier five elections within 0.5% of C2 | | **Fails** (7,287, needs 7,292) | Passes (7,368) | Passes (7,354) |
| 3. No earlier year worse than C2 by over 1% | | **Fails** (2025) | Passes | Passes |
| 4. C2's own four rules against C0 | **Fails** (2026) | Passes | Passes | Passes |
| 5. January form within 1% of C2 | | **Fails** (1,316) | Passes (1,373) | Passes (1,337) |
| 6 and 7. By-elections | | Not run | Not run | Not run |

By-elections were only to be run for an arm that passed rules 1 to 5. None did.

## What the figures show

- **B scores best and is no steadier.** It calls 116 more wards of May 2026 than C2, but raising one rate by 0.6 points still moves 115 of the 2,576 wards. In May 2025, removing the Conservatives from eight wards moves 116 of 1,391. A party's own rate stamps the date as well as another party's does. Its better score could be the same kind of luck that gave C2 its 1,764.
- **C cures most of the fault and still misses.** Its worst case in May 2026 is 33 wards, where C2's is 188. In May 2025 it is 28 of about 1,391, twice the limit.
- **A is the steadiest,** and loses some of C2's gain in May 2025 and in January form.
- **The fault also hides in C2's passes.** Removing Labour from 15 wards of May 2026 adds 93 correct calls elsewhere. Nothing about those wards changed.

## What it means for the January 2027 choice

- **In January form the rates cannot wobble,** because every main party is assumed to stand everywhere and each rate is 100%. The jump needs real candidate lists.
- **But which side of each cut-off 100% falls on is still an accident of past elections.** So C2's exact January figure deserves less trust than its seed range suggests.
- **The ward model still beats U1 without these inputs.** On the same 1,940 wards U1 calls 1,151 (`REPAIR.md`). C0, with no standing inputs at all, calls 1,261. A, with no national rates, calls 1,316. The case for the ward model does not rest on the fault.
- **After nominations close, do not feed the lists to C2.** That second forecast has no tested method.

## If this is taken further

B's inputs with C's smoothing is the obvious next arm. It is suggested by these scores, so passing on the same elections would prove little. It would need its own specification, and evidence from contests not yet scored: by-elections from January 2027, or a shadow run in May 2027.

## Limits

- Every election here has been scored many times before.
- The stress test removes candidates at random. Real gaps in the data cluster by council.
- The 1% limit was a judgement made in advance. At 2.1%, C would have passed rules 1 to 5.

## To repeat

Link the research cache as `cache/`, then run `ratefix_fit.py scheduled` (480 fits, five minutes on six cores) and `ratefix_score.py`. The scorer stops unless C0 and C2 reproduce the stored wards called in all six elections, and C2 its 1,345 in January form. They did. One run was made.
