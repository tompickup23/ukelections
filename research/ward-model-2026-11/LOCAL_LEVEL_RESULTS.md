# A local correction for Reform UK's share: results

28 December 2026. **Research only.** Rules: `LOCAL_LEVEL_SPEC.md`, committed before any corrected forecast was scored (`79ba1a7`). Code: `local_level.py`. Figures: `results/repaired/local_level_results.json`.

## Verdict

**Neither the regional (R) nor the local (L) correction passes. The 2027 forecast stays as it is.**

- Both help a great deal in May 2026, but so does one national figure applied everywhere. Knowing where the miss was adds no wards called.
- All of them make by-election forecasts worse, both before and after May 2026. There, C2 did not have Reform UK too low.

## Scores

Wards called correctly, with share error in points. N is the national yardstick, not a candidate.

| Test | Contests | C2 | N | R | L |
|---|---|---|---|---|---|
| T1, May 2026 | 2,576 | 1,672 (5.774) | 1,785 (5.401) | 1,777 (5.414) | 1,784 (5.335) |
| T1 without the North West | 2,204 | 1,451 (5.720) | 1,528 (5.398) | 1,512 (5.439) | 1,520 (5.346) |
| T2, by-elections May 2025 to May 2026 | 217 | 140 (6.939) | 135 (7.064) | 137 (7.077) | 135 (7.107) |
| T3, by-elections after May 2026 | 107 | 69 (6.667) | 68 (6.872) | 61 (7.189) | 65 (7.023) |

Reform UK's average share, forecast less actual, in points, and wards where it was named first:

| Test | Led | C2 | N | R | L |
|---|---|---|---|---|---|
| T1 | 854 | -4.52 (463) | -1.49 (713) | -1.64 (698) | -0.97 (763) |
| T2 | 77 | -0.06 (98) | +3.60 (116) | +3.31 (114) | +4.17 (118) |
| T3 | 22 | +1.80 (33) | +4.48 (46) | +6.45 (54) | +5.34 (49) |

## The rules

| Rule | R | L |
|---|---|---|
| 1. Beats C2 in May 2026 | Yes: +105 (68 to 145) | Yes: +112 (70 to 157) |
| 2. Beats the national figure | No: 8 fewer (29 fewer to 12 more) | No: 1 fewer (21 fewer to 19 more), lower error |
| 3. Holds without the North West | No: 16 fewer than N | No: 8 fewer than N |
| 4. No overshoot in May 2026 | Yes | Yes |
| 5. By-elections before May 2026 | No | No |
| 6. By-elections after May 2026 | No | No |

## Lancashire and the North West, reported only

| May 2026 | Wards | C2 | N | R | L |
|---|---|---|---|---|---|
| Lancashire | 98 | 61 | 71 | 72 | 72 |
| North West | 372 | 221 | 257 | 265 | 264 |

Of Lancashire's 11 extra wards, ten come from the national figure and one from the regional or local part.

## What it tells us

- **The local pattern barely carries over.** Across 134 councils, the correlation between the local part learned in May 2025 and the actual miss in May 2026 is 0.17 (0.15 without the North West). It helped in the West Midlands and hurt in the North East.
- **The national miss is a May miss.** C2 was 4.5 points low on Reform UK in May 2026, but level in by-elections before it and 1.8 points high since. Two Mays are not enough to say it will return in May 2027.
- **Half strength does not rescue it.** R and L at half strength call 138 and 138 in T2, and 68 and 71 in T3, with higher error than C2 in both.
- **A past miss should not be added to the 2027 Lancashire figures.** The rough sums that did so are not supported by this test.

## Limits

May 2026 has been scored many times. T3 is 107 contests, 22 of them led by Reform UK. In May 2025 the North West had results only in Lancashire, so R and L are close to the same thing there.

## Runs

One scored run. The script was run a second time only to store the verdicts as true and false instead of 1.0 and 0.0; every figure was identical. C2, N and R's called counts were recounted row by row with separate code and matched.
