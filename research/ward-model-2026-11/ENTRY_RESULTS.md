# 2023 contests as previous results, and a Reform UK entry input: results

28 November 2026. **Research only**; nothing on the site, the engine or the published forecast reads anything here. Diagnosis: `ENTRY_DIAGNOSIS.md` (`c796808`). Specification, pass rules, the build of H and E with its checks, and the fit and score scripts were committed before any fit (`8f572e3`). The reproduction check, then H and E, were fitted once and scored once (`4c37eb1`); nothing was changed after a score was seen.

Figures come from `results/entry_results.json` (written by `entry_score.py`), the dry run comparison from `results/entry_v2027_compare.json` and `results/entry_v2027_results.json` (written by `entry_v2027.py`), and PR 219's dry run figures from `results/v2027_results.json`. "Leaders" counts wards (Mays) or contests (by-elections) whose first placed lane was called first, out of every row in the set; a row an arm cannot forecast is a miss. Share error is the mean absolute error in points over lanes with a forecast or an actual share. Seats are seats, and are labelled.

## Verdict

1. **H (the 2023 contests as previous results only) does not pass.** It fails rules 1, 2, 4 and 5: six Mays 9,125 of 12,175 wards against R's 9,139 (share error 6.08 against 6.07); five Mays without 2026, 7,299 against 7,330 (6.39 against 6.34); May 2025 down 31 wards (the 1% limit is 14). It passes rule 3 (equal in 2019 to 2023, as it must be, plus 17 wards in May 2026) and rule 6, strongly: **by-elections 831 of 1,190 contests against R's 807, share error 6.74 against 7.19**, most of it on the 268 by-elections whose inputs H changed (166 against 140, share error 7.25 against 9.19).
2. **E (H plus the GE2024 Reform UK share as the Reform UK lane's previous result in entry rows) does not pass.** Against H it fails rules 1, 2, 4, 5 and 6 (six Mays 9,103 against 9,125; May 2025 down a further 30; by-elections 829 against 831). **It does pass both entry rules:** on the 2,283 entry rows from May 2025, Reform UK called first 540 against H's 525 and R's 502, with 669 won, and Reform UK's calibration slope 1.177 against H's 1.194 and R's 1.218. Against R on the general rules it also fails (six Mays 9,103 against 9,139; May 2025 down 61).
3. **The dry run therefore uses R**, the averaged base, as the specification requires.
4. **The cost is in one place, and it is the place PR 220's S1 lost too: May 2025 county divisions with no previous contest.** There Reform UK is called first in 516 of 1,394 such wards by R, 458 by H and 391 by E (591 won), and Reform UK's signed error moves from minus 4.84 to minus 5.62 and minus 6.47 points. Neither change touches those wards' inputs: H changes no May row at all, and E fills no row without a previous contest. They move through training, and the route is thought to be this (it was not tested separately): H gives 268 by-elections of 2024 to 2026 a previous contest they lacked, so the rows the Reform UK lane had seen as "no previous contest, Reform UK strong" (by-elections in Reform UK's rise) leave that group; E then gives the rows it fills a GE2024 based Reform UK history. In both cases what the model learns about wards with no history weakens, and May 2025's county divisions, which have no history in this dataset, pay for it.
5. **What did work:** each step moves the entry wards the right way, in the Mays and in the bunched group's measures (table below), and H's previous results make the by-elections clearly better. The gain is real but smaller than the May 2025 loss on the original rules.
6. **Both elections in this evidence had Reform UK rising.** E's pass on the entry rules is a lead, not proof; its failure on the general rules stands.

## The rules

| Rule | H against R | holds | E against H | holds |
|---|---|---|---|---|
| 1. Six Mays, more leaders | 9,125 vs 9,139 | No | 9,103 vs 9,125 | No |
| 2. Six Mays, share error no higher | 6.08 vs 6.07 | No | 6.10 vs 6.08 | No |
| 3. At least as many leaders in four of six years | 2019 to 2023 equal, 2026 +17 | Yes | 2019 to 2023 equal, 2026 +8 | Yes |
| 4. No year worse by more than 1% | 2025: minus 31 of 1,399 | No | 2025: minus 30 | No |
| 5. Five Mays without 2026, more leaders and error no higher | 7,299 vs 7,330; 6.39 vs 6.34 | No | 7,269 vs 7,299; 6.42 vs 6.39 | No |
| 6. By-elections, leaders and error no worse | 831 vs 807; 6.74 vs 7.19 | Yes | 829 vs 831; 6.73 vs 6.74 | No |
| 7a. Entry rows from May 2025: called first nearer won | | | 540 vs 525 (won 669) | Yes |
| 7b. Entry rows from May 2025: slope nearer 1 | | | 1.177 vs 1.194 | Yes |

## Every arm, every set

Leaders (share error).

| Set | Rows | R | H | E |
|---|---|---|---|---|
| May 2019 | 1,678 | 1,374 (6.10) | 1,374 (6.10) | 1,374 (6.10) |
| May 2021 | 2,255 | 1,694 (6.10) | 1,694 (6.10) | 1,694 (6.10) |
| May 2022 | 2,533 | 2,135 (5.68) | 2,135 (5.68) | 2,135 (5.68) |
| May 2023 | 1,734 | 1,437 (5.48) | 1,437 (5.48) | 1,437 (5.48) |
| May 2025 | 1,399 | 690 (8.55) | 659 (8.81) | 629 (8.98) |
| May 2026 | 2,576 | 1,809 (5.30) | 1,826 (5.19) | 1,834 (5.17) |
| Six Mays | 12,175 | 9,139 (6.07) | 9,125 (6.08) | 9,103 (6.10) |
| Five Mays, no 2026 | 9,599 | 7,330 (6.34) | 7,299 (6.39) | 7,269 (6.42) |
| By-elections, all | 1,190 | 807 (7.19) | 831 (6.74) | 829 (6.73) |
| By-elections whose inputs H changed | 268 | 140 (9.19) | 166 (7.25) | 164 (7.21) |

R's figures equal `results/averaging_summary.json` (A2, corrected inputs) in every set; the scorer checks that before scoring anything else.

## Reform UK, by the diagnosis's groups (rows grouped by R's dataset)

Slope; called first / won; Reform UK signed error (forecast minus actual, points).

| Group | Rows | R | H | E |
|---|---|---|---|---|
| Mays 2025 and 2026, previous Reform UK result | 420 | 1.112; 156 / 183; minus 3.61 | 1.101; 158 / 183; minus 3.30 | 1.091; 158 / 183; minus 3.30 |
| Mays 2025 and 2026, **entry** | 2,148 | 1.230; 478 / 635; minus 2.38 | 1.205; 498 / 635; minus 2.06 | 1.189; 513 / 635; minus 1.96 |
| Mays 2025 and 2026, no previous contest | 1,394 | 1.147; 516 / 591; minus 4.84 | 1.122; 458 / 591; minus 5.62 | 1.120; 391 / 591; minus 6.47 |
| By-elections from May 2025, **entry** | 135 | 0.973; 24 / 34; minus 3.07 | 0.957; 27 / 34; minus 2.66 | 0.939; 27 / 34; minus 2.72 |
| By-elections from May 2025, no previous contest | 189 | 0.947; 98 / 70; 0.15 | 0.979; 62 / 70; minus 2.51 | 0.987; 60 / 70; minus 2.40 |
| **Entry, pooled from May 2025** | 2,283 | 1.218; 502 / 669; minus 2.42 | 1.194; 525 / 669; minus 2.09 | 1.177; 540 / 669; minus 2.00 |

Leaders in the entry wards: Mays 1,505 / 1,516 / 1,525 of 2,148; pooled 1,608 / 1,618 / 1,627 of 2,283 (R / H / E).

**Party called first against won** (wards). May 2025: Reform UK 454 / 393 / 325 against 551 won; Conservative 570 / 624 / 659 against 278; Labour 74 / 85 / 115 against 77. May 2026: Reform UK 696 / 721 / 737 against 858; Liberal Democrats 543 / 529 / 528 against 445; Green 379 / 375 / 374 against 295 (R / H / E).

## Run record

- Reproduction check before the H run (`results/entry_fit_check.json`): 12 jobs of R refitted on R's inputs with `entry_fit.py`'s code path, every offset equal to R's cache (largest absolute difference 0.0), so exact reuse was switched on.
- H (`results/entry_fit_run_H.json`): 490 lane jobs, 282 copied exactly from R (every job before the first changed row), 208 fitted in 3,609 seconds; no bag member skipped. The 2023 lag contests changed `prev_nat_stand_*` on 281 rows (the 268 that gained a previous contest, plus 13 whose latest earlier contest is a by-election held after May 2023, so their lags did not change, but whose latest scheduled contest is now the 2023 one).
- E (`results/entry_fit_run_E.json`): 464 copied from H, 26 Reform UK lane jobs fitted in 196 seconds.
- No fault stopped any run; nothing was rerun.

## The 2027 dry run with R

**This is an unpublished dry run, not a prediction of the elections of 6 May 2027.** No page reads it. It is PR 219's dry run (`V2027_SPEC.md`) with one change: the single C2 fit replaced by R, the 8 member council bag. Same run date (28 November 2026), polls, contest files, ward list, standing rule and draws. File: `data/forecasts/research/wards-2027-dryrun-entry.json`, beside PR 219's `wards-2027-dryrun.json` (unchanged). In it the `c2` key holds R's forecast and `m50` the swing blend applied to R. No training row came from a council outside R's list and no bag member was skipped.

Since R adds no history, coverage is PR 219's exactly:

| | PR 219 (C2, single fit) | This run (R, bag) |
|---|---|---|
| Forecast wards | 3,258 | 3,258 |
| Of which with an earlier contest in the model's history | 1,397 | 1,397 |
| Verified wards (3,696): previous result with Reform UK | 1,204 | 1,204 |
| previous result without Reform UK | 193 | 193 |
| no previous result | 2,299 | 2,299 |
| Seats counted (M0) | 5,421 | 5,421 |
| Seats up not covered | 662 | 662 |
| Councils callable | 91 | 91 |

The three groups are counted from each run's own built frame, by the model's rule (latest earlier contest under the same code). They differ from PR 221's frame counts with the 2023 history in (1,327 with, 1,904 without, 465 none) because R has none of that history; H or E would have moved about 1,800 wards out of "no previous result", mostly into "without Reform UK".

**National seats under M0** (every seat up in a ward to its forecast leader, over the 5,421 seats counted; 662 verified seats up not covered and not filled):

| Lane | PR 219 C2 | R | Change |
|---|---|---|---|
| Reform UK | 1,409 | 1,507 | +98 |
| Labour | 1,204 | 1,118 | minus 86 |
| Conservative | 2,091 | 2,101 | +10 |
| Liberal Democrats | 531 | 492 | minus 39 |
| Green Party | 96 | 100 | +4 |
| Others | 90 | 103 | +13 |

Wards led: Reform UK 819 to 863, Labour 723 to 679, Conservative 1,274 to 1,286, Liberal Democrats 330 to 306. Expected seats (win chance weighted): Reform UK 1,476.1 to 1,533.6, Labour 1,161.8 to 1,121.6, Conservative 1,798.9 to 1,832.0, Liberal Democrats 698.0 to 630.9.

**Council control under M0** (91 councils callable in both): Conservative 31 to 28, No overall control 31 to 34, Reform UK 14 to 15, Labour 12 to 11, Liberal Democrats 3 to 3. **Six calls change:** Chelmsford, East Suffolk, North Norfolk and Torridge from Conservative to no overall control; Warwick from no overall control to Conservative; Wigan from Labour to Reform UK. Averaging alone moves about 100 seats and six councils, which is a measure of how much a single fit's noise was in PR 219's totals.

**Record of the run:** the output's `code_dirty` flag reads true. The script writes its coverage file (`results/entry_v2027_coverage.json`, new and so untracked) before it checks the folder for uncommitted files; the code itself is commit `4c37eb1` exactly, and nothing else was uncommitted.

## What a later session should take from this

- **The obstacle to both changes is May 2025's county divisions, not the entry wards.** Any change that gives more training rows a history, or gives Reform UK a history it lacked, has now cost Reform UK first places in no-history county divisions three times (PR 220's S1, H, E). A May 2027 forecast should be judged by group; the 2027 councils are almost all wards with a 2023 history, which is H's and E's ground, not May 2025's.
- **H's by-election gain (24 contests, 0.45 points of share error) is the largest of any change on the corrected inputs**, larger than S1's (PR 220: 26 contests on C2, 0.34 points). It is a genuine improvement for wards with a 2023 history, which is most of May 2027. A specification that tests H with the May 2025 no-history group reported apart, or with the training rule for no-history rows left as R's, is the obvious next step; it needs its own pass rules written before it is scored.
- **E's entry effect is consistent but small**: 15 more Reform UK first places than H among 669 won, and the slope 1.194 to 1.177. It does not close the gap.
- May 2027 is the sealed test.
