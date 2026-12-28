# Repair of wrongly copied results, 27 December 2026

Research only. The published forecast and the site's own results file are not changed by this work.

## What was wrong

The ward model's data was compared, ballot by ballot, with the election library built in PR 294: 19,722 of 19,723 rows could be compared, and 69 disagreed by more than 0.1 points on any party. Each was then settled at its source, not by taking the library's word.

- **65 were our errors.** 64 are results of 7 May 2026: digits dropped or added (Bexhill East has 12,267 votes for 1,267), two candidates' votes swapped, or candidates missing altogether, mostly where a Wikipedia table was read before it was complete. One, Hertfordshire's Broadwater division in 2017, had two contests of the same name joined together.
- **4 were the library's.** Our counts match the council's own declaration, and stay.

43 of the 64 are in London, 21 outside it. The corrected counts, sources and how each was checked are in `repaired_ballots.json`.

An earlier note in `V2027_TRIAL3.md` counted 127 differing results by matching on ward code and date. Matching on the ballot itself shows that most of those were two wards sharing a code, or a party label read differently in the library's own copy of the history, and not faults in this data.

## What is rerun, fixed before any score was seen

`repair_labels.py` corrects the dataset in place in a throwaway checkout, after showing that its steps return the present dataset exactly when nothing is corrected. The 2017 row is in the training data, so every forecast is refitted, not only rescored. Code, seeds, settings and pass rules are those of each test's own specification.

1. The forward-only back-test (`bridge_level_fit.py`, `bridge_level_score.py`).
2. January: C2 against U1 on 1,940 wards.
3. Filled ward history.
4. Redrawn wards.
5. The sums behind the draft addendum.
6. The third May 2027 trial.
7. The tests that failed, so that a failure is not owed to bad data: new-party lean, and win chances.

Checks inside those scripts that expect a stored count or file are changed only to the repaired count or file, and each such change is listed in the results below. Whatever moves is reported, in either direction, and any verdict that changes is stated first.

---

# Results

**No test changes its verdict, and C2 still beats U1. But C2 has a fault the errors had hidden:** its forecast jumps when the share of wards Labour contests nationally crosses about 96%.

## Before and after

| 7 May 2026 | Before | After |
|---|---|---|
| C2 in January form, 1,940 wards outside London | 1,359 (70.1%) | 1,345 (69.3%) |
| U1, the same wards | 1,153 (59.4%) | 1,151 (59.3%) |
| C2's lead, with 95% interval | 206 (137 to 275) | 194 (126 to 262) |
| **C2 told which parties stood, 1,940 wards** | **1,297 (66.9%)** | **1,220 (62.9%)** |
| **The same, all 2,576 wards** | **1,764 (68.5%)** | **1,672 (64.9%)** |
| Old past results filled in, 1,147 wards | 773, against 662 without | 766, against 661 without |
| Redrawn wards, 459 | 317, against U1's 249 | 320, against U1's 248 |
| New-party corrections | both fail | both fail |

Sources: `january_results.json`, `filled_results.json`, `redrawn_backtest_results.json` and `newparty_results.json`, in `results/` before and `results/repaired/` after.

- C2's January figure moves within its run-to-run range: eight seeds give 1,341 to 1,352 after the repair.
- Of the earlier scheduled elections, the forward-only back-test moves most in May 2025: 703 wards called of 1,399 before, 694 after. By-elections go from 786 to 796 of 1,149. Those results were not themselves repaired. Refitting with one changed past result is enough to move them, which shows how loosely such counts should be read.
- Win chances still fail for all three methods. The present method now passes one rule it failed before (its worst band is out by 9.4 points, was 10.5, limit 10) and still fails the other two for ward chances.

## The jump

C2 is told, for every ward, what share of the day's wards each party contests. Labour's candidates were missing from 15 of the repaired results. Restoring them takes Labour's rate from 95.8% to 96.3%. That crosses a cut-off in the Reform UK lane, which then lowers Reform UK in every ward at once: from 23.7% to 21.9% on average, against an actual 26.5%.

Put the old Labour rate back, leave every other repair in place, and C2 calls 1,765. The other five parties' rates make no difference. It is not one unlucky fit: over eight seeds C2 calls 1,660 to 1,678 with the repaired rate and 1,758 to 1,767 with the old one (`cliff.py`, `results/repaired/cliff.json`). This check was designed after the scores were seen.

- **Before nominations, C2 is not exposed to it.** It assumes all five main parties stand everywhere, so the rates are 100%. That is the January form tested above.
- **After nominations it is.** With real candidate lists C2 called fewer wards (1,220) than when simply assuming the five parties stood (1,311).
- **Three fixes were tried on 28 December 2026 and none passed** (`RATEFIX_RESULTS.md`). C2 should not be given candidate lists.

## The third 2027 trial

Rerun on the repaired data: `data/forecasts/research/wards-2027-trial-3-repaired.json`. Four 2027 wards had their own past result repaired: Bicester West, Chorlton, Eccles and Worsley Mesnes. The party named first changes in 237 of 4,397 wards, 236 of them through refitting alone. The seats are in `V2027_TRIAL3.md`.

The trial's check that no share moves by more than 5 points was written to compare runs on the same data. Against the unrepaired runs 24 wards moved further, the most 20.8 points in Worsley Mesnes, where the votes of two candidates had been swapped. The limit was raised to 25 points for this run.

## Changes to the scripts' own checks

`repaired_guards.patch` lists them all: file hashes, stored counts, a separate working folder and the limit above. No model code, setting, seed or pass rule changes.

To repeat: add a throwaway worktree, link `node_modules` and `data/history/dc-historic-results.json` into it, run `repair_labels.py` on it, refit `bridge_level_fit.py` with its cache and output pointed at `cache/rebuild/corrected`, apply the patch, then run each test there.

## Not done

- **The site still carries these errors.** Its results file has the same 64 May 2026 faults, and one more: at Brook, in Suffolk, the Conservative's 658 votes are filed under Others. Ward pages show them. The site's model record also gives C2 as 68.5% (1,764 of 2,576).
- The filled past results mislabel parties in 2026 in South Tyneside and Kirklees. The 2027 forecast does not read those rows, because it holds its own 2026 results for these wards.
- The constituency survey test (PR 295) was not rerun.
- An error in both our data and the library would not have been found.
