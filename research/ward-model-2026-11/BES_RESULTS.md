# Constituency survey data and the ward model: results

27 December 2026. **Research only.** Rules: `BES_SPEC.md`, committed before any score. Figures: `results/bes_test.json`. Ward by ward: `results/bes_wards.csv`.

## Answer

**Both versions fail. C2 stays as it is.** On the 1,940 May 2026 wards outside London, the best strength for the survey was none at all, and the more it was used the worse the forecasts became.

| | Wards called | Share error, points | By-elections called, of 96 |
|---|---|---|---|
| C2 | 1,359 | 5.042 | 60 |
| Arm M, survey against the model | 1,354 | 5.049 | 60 |
| Arm G, survey against 2024 | 1,359 | 5.042 | 60 |

| Rule | Arm M | Arm G |
|---|---|---|
| 1. Calls more wards | Fail: 5 fewer, interval 1.0 points fewer to 0.2 more | Fail: no change |
| 2. Lower share error | Fail | Fail |
| 3. No council type harmed | Pass | Pass |
| 4. By-elections no worse | Pass, because nothing was changed | Pass, because nothing was changed |
| 5. Beats shuffled surveys | Fail | Fail |

Arm G chose a strength of 0 in all ten folds, so it is C2. Arm M chose 0 in eight and 0.1 in two. At a fixed strength of 0.5, arm M would have called 1,308 wards and arm G 1,273.

## Was it the method or the data?

Checked after the scores, in `bes_check.py`; not part of the rules.

- **The method can find a signal.** With the survey answers replaced by the real May 2026 shares, plus sampling noise for the same number of respondents, arm M chose a strength of 0.3, cut the share error to 4.941 and beat every one of 40 shuffled runs.
- **It still called fewer wards: 1,338.** So even a near perfect survey of this size, about 70 people a constituency, would improve vote shares a little without naming more winners.
- **The survey does not point to C2's misses.** Across 114 constituencies with at least three wards, the correlation between the survey's gap from C2 and C2's actual miss runs from -0.16 (Conservative) to 0.22 (Green Party), and is near nil for Reform UK, Labour and the Liberal Democrats.

## Limits

- The survey covers 320 of England's 543 constituencies. 993 wards could be adjusted in arm M and 1,011 in arm G.
- **The survey file has a fault.** 63 of its 383 English entries are 2010 constituencies taken for 2024 ones, which loses 3,762 respondents, and others were given to the first new seat listed. A clean match might do a little better, but the check above says the gain in wards called would be small at best.
- It is a snapshot from 2025 about a general election, tested on one council election.

## What follows

Do not add this survey to C2. A useful local poll would need many more people in each constituency, or a published constituency model. More in Common's June 2026 estimates came after May 2026, so they can only be tested on later by-elections or in May 2027.
