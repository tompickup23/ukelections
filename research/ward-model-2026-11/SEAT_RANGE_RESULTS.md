# Council seat ranges from `mixN`: results

30 December 2026. Rules: `SEAT_RANGE_SPEC.md`. Figures: `results/seat_range_results.json`. **Research only.**

## Verdict

**S fails, on rule 2. No council seat range is shown for the 2027 forecast.**

An 80% range should hold the result about 80% of the time. Method S, January form:

| May | Cases | Held | Mean width, share of the seats up |
|---|---|---|---|
| 2022, reported | 395 | 91.4% | 28% |
| 2023 | 283 | 85.2% | 26% |
| **2025** | 113 | **65.5%** | 28% |
| 2026 | 569 | 92.1% | 34% |

| Rule | |
|---|---|
| 1. Mean of the three Mays between 75% and 93% | Yes, 80.9% |
| 2. No May under 70% | **No, 65.5% in May 2025** |
| 3. No party under 65% | Yes; Reform UK is lowest, 73.6% |
| 4. Councils with 1.5 or more seats a ward, at least 70% | Yes, 87.4% |
| 5. Width no more than half the seats | Yes, 31% |

Giving every seat to the first party (L) fails the same rule, at 67.3%.

## What it means

- **The ranges are too wide in ordinary years and too narrow when support moves sharply.** One fixed width cannot be right for both, and nobody can say in January which kind of year 2027 will be.
- The method is not retuned. A wider range would pass May 2025 only because May 2025 had been seen.
- The ward forecast is shown instead: vote shares, the party named first, and how often such calls were right in each past May.

## Two runs, not one

The first run had a fault in the fit and failed rules 1 to 4 (`results/seat_range_results_run1_fit_fault.json`). The specification records the correction, which was committed before the second run. Both runs fail, so the verdict does not depend on which is used.

## Limits

- `mixN` was partly chosen on these elections, which flatters it.
- 288 wards of May 2026 and 149 of May 2021 are left out, because the seats file does not hold them. May 2024 has no seats on file.
