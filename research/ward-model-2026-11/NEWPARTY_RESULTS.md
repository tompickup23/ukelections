# Correcting wards where Reform UK is new: results

26 December 2026. **Research only.** Specification and code: `NEWPARTY_SPEC.md`, committed before any score (`9f99162`). Figures: `results/newparty_results.json`.

## Verdict

**Neither correction passes. The 2027 run keeps C2 with filled history, uncorrected.** The trial of 26 December stands as it is.

The lean is real, but its size does not carry from one period to the next. Learned from contests before 31 January 2026, the correction overshoots: Reform UK named first goes from too few wards to too many.

| T1: 1,123 wards of May 2026 | Uncorrected | L | SL | Won |
|---|---|---|---|---|
| Reform UK named first | 372 | 537 | 551 | 438 |
| Labour | 194 | 153 | 163 | 157 |
| Conservative | 127 | 84 | 77 | 116 |
| Liberal Democrats | 264 | 234 | 225 | 206 |
| Green Party | 103 | 84 | 81 | 134 |
| Others | 63 | 31 | 26 | 72 |
| **Sum of the gaps** | **212** | **254** | **276** | |

## The rules

| Rule | L | SL |
|---|---|---|
| 1. T1: more called, interval above zero, lower error | No: +12 (minus 15 to 39) | No: +13 (minus 17 to 44) |
| 2. T1: the lean shrinks | No | No |
| 3. T2: no worse on 1,940 wards | No: share error 4.955 against 4.953 | Yes |
| 4. T3: by-elections after May 2026 | Yes | Yes |
| 5. T4: by-elections June 2025 to April 2026 | No: 93 called against 96 | No: 91 against 96 |
| 6. Every seed | Yes | Yes |

Called, with share error in points:

| Test | Wards | Uncorrected | S1, reported only | L | SL |
|---|---|---|---|---|---|
| T1 | 1,123 | 758 (5.545) | 769 (5.432) | 770 (5.484) | 771 (5.448) |
| T2 | 1,940 | 1,358 (4.953) | 1,363 (4.837) | 1,382 (4.955) | 1,363 (4.885) |
| T3 | 53 | 29 (5.326) | 28 (5.230) | 32 (5.306) | 31 (5.310) |
| T4 | 146 | 96 (5.389) | 95 (5.242) | 93 (5.410) | 91 (5.299) |

## What it does tell us

- **The correction moves with the period.** Reform UK's was +0.183 on the logit scale from contests before 31 January 2026, and +0.067 from all contests to 17 December. One learned now would be small for Reform UK, but that version has only the 53 by-elections behind it.
- **The lean has been smaller lately.** In the 53 by-elections since May 2026 where Reform UK was new, the uncorrected model had its share 0.3 points low on average, against 2.3 in T1. It named Reform UK first in 7 and it won 9. That is a small sample.
- **S1 has the lower share error in all four tests**, though its extra calls are within the noise. It was not a candidate here, and it already failed one rule of `SPREAD_SPEC.md`. It is worth locking as a sealed check, not naming.
- **Counting only the first placed party exaggerates the lean.** Reform UK is often a close second. Seat totals would be better built from win chances, once those are calibrated.

## Not done

- No second attempt with a smaller correction. Its size would have been chosen by looking at these scores.
- The fit was started twice. The first attempt stopped with an error before producing a forecast, because a helper did not accept S1's four extra inputs. The fix was to that helper only.

## Checks

- Refitted C2 equals the stored forecast on 1,655 contests, with no difference.
- Separate code, sharing nothing with the scorer, gives the same corrections, calls and share errors for C2 and L in all four tests.
