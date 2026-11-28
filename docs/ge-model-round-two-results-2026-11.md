# Westminster seat model, round two: results

28 November 2026. **Verdict: both redesigned steps failed their rules, so there
is no combined arm, no live plan and no dry run of one.** The three measurement
faults are fixed; they move no seat in either back-test. The live forecast is
unchanged: `scripts/run-ge-predictions.mjs` and `data/calibration/` are
untouched, and every new step is behind an option that is off by default.

The rules were fixed in `docs/ge-model-round-two-spec-2026-11.md`, committed
(87ada76) before any scored run. Each phase was run once with
`node scripts/run-ge-round-two.mjs <phase>`, except the baseline, which was run
twice for a reason given in section 1. Every figure below is read from the file
named beside it.

"Seats called right" counts seats where the party with the largest predicted
share is the party of the candidate who won. "Share error" is the mean absolute
error in seat vote share, averaged over Labour, Conservative, Liberal
Democrats, Reform UK and Green, in percentage points. The 2024 back-test has
649 seats (Montgomeryshire and Glyndwr has no row), the 2019 back-test 650.

## 1. Measurement faults and the new baselines

**Files:** `data/backtests/ge-round-two-baseline-2026-11.json`,
`data/backtests/ge-round-two-live-standing-dry-run-2026-11.json`,
`data/backtests/ge-2024.json`, `data/backtests/ge-2019.json`.

| fault | fix | changes the live forecast? | applied? |
|---|---|---|---|
| "Scottish Green Party" not folded into "Green Party" in the back-test | `canonParty()` in `scripts/run-ge-backtest.mjs` folds it; the harness imports it instead of a copy | No: the live script already folds it | Yes |
| Polled parties given half their national share where they do not stand (Labour in Northern Ireland, the SNP in England) | `src/lib/geStandingParties.js`, `opts.excludeParties`: no share for a party that stood somewhere at the last election but in none of the nation's seats, read from the base results | Yes, in shares; no seat changes hands today (below) | Behind the flag only |
| `ge-2024.json` rows are not the headline arm | `snapshot.rows_arm: "stm_unwound"` and a description in the file | No | Yes |

**Back-test bookkeeping, before and after the Scottish Green fix**
(`ge-2024.json` and `ge-2019.json`, regenerated): seats called right
unchanged, 505 of 649 (2024, May 2024 polls) and 593 of 650 (2019). The 2024
share error for the May 2024 polls arm falls from 5.06 to 5.04 points (Green
3.46 to 3.34). The 2019 share error is 7.90 both times, to two decimals.

**Baselines after both fixes**, the reference for every rule below
(`ge-round-two-baseline-2026-11.json`, `results.<year>.baseline`):

| | 2024 | 2019 |
|---|---|---|
| seats called right | 505 of 649 | 593 of 650 |
| England | 435 of 543 | 490 of 533 |
| Scotland | 29 of 57 | 56 of 59 |
| Wales | 28 of 31 | 33 of 40 |
| Northern Ireland | 13 of 18 | 14 of 18 |
| share error | 5.08 | 7.95 |
| leaderboard basis (section 4) | 490 of 630 | |

The standing rule changes no seat's call in either election
(`seats_changed_by_standing_rule` is empty for both). Its share error is a
little higher than the canonicalisation-only arm (2024 5.04 to 5.08; 2019 7.90
to 7.95) for two reasons that are measurement, not model: the shares taken from
non-standing parties are spread over the rest, including Labour, which the
May 2024 polls already had too high; and the per-party errors are now averaged
over the seats where a party stands, not over every seat. Seat totals, 2024
baseline (won in brackets): Labour 457 (410), Conservative 108 (121), SNP 37
(9), Liberal Democrats 26 (72), Plaid Cymru 2 (4), Green 1 (4), Reform UK 0
(5). 2019: Conservative 334 (365), Labour 215 (202), SNP 45 (48), Liberal
Democrats 32 (11), Plaid Cymru 4 (4).

**The baseline was run twice.** The first run (kept as
`data/backtests/ge-round-two-baseline-first-run-2026-11.json`) excluded the
polling's "Other" residual in Northern Ireland in 2024, because the notional
2019 results carry an "Other" label in Great Britain seats. The specification
says "Other" is outside the rule, so the code was corrected to match it (a test
now covers it) and the phase re-run. Every figure is identical in the two runs.

**Live dry run of the standing rule** (`ge-round-two-live-standing-dry-run-2026-11.json`,
read by no page). The replica of the live loop reproduced the committed
forecast of 9 November 2026 on 649 of 650 seats; the other, Great Yarmouth, is
rewritten after the main run by the Restore Britain overlay. With the rule,
Plaid Cymru and the SNP get no share in England; Plaid Cymru none in Scotland;
the SNP none in Wales; and Labour, Liberal Democrats, Reform UK, Plaid Cymru
and the SNP none in Northern Ireland (the Conservatives and Greens stood there
in 2024, so they keep a share). **No seat's winner changes, and the seat totals
are identical** (Labour 377, Conservative 145, Liberal Democrats 58, Reform UK
27 before the overlay, SNP 10). The largest share change is Reform UK in
Belfast East, 9.3 points. Restore Britain, which stood nowhere in 2024, keeps
its share everywhere, Northern Ireland included. The rule stays behind its
flag for the owner to decide.

## 2. Nations, version two: fail

**File:** `data/backtests/ge-round-two-nations-2026-11.json`. Scottish and Welsh
seats moved by their own polls against their own base-election result; England
and Northern Ireland exactly as the baseline.

| rule | baseline | N2 | |
|---|---|---|---|
| 2024 overall, no fewer | 505 | 522 | pass |
| 2024 England | 435 | 435 | pass |
| 2024 Scotland | 29 | 44 | pass |
| 2024 Wales | 28 | 30 | pass |
| 2024 Northern Ireland | 13 | 13 | pass |
| 2019 overall, no fewer | 593 | 588 | **fail** |
| 2019 England | 490 | 490 | pass |
| 2019 Scotland | 56 | 51 | **fail** |
| 2019 Wales | 33 | 33 | pass |
| 2019 Northern Ireland | 14 | 14 | pass |
| 2024 and 2019 together, more | 1,098 | 1,110 | pass |

The specification said in advance that this was the likely result. Keeping
England on the baseline did what it was meant to: England is level in both
elections, where PR 230's version cost eight English seats in 2024. But 2019
Scotland still falls from 56 to 51. The three Scottish polls available at the
9 October 2019 cut-off averaged Conservative 18.7% and SNP 39.7%, against a 2017
Scottish result of 28.6% and 36.9% (the file's `inputs`); on the day the
Scottish Conservatives took 25.1%. Nine Scottish seats moved to the SNP: six
from a right Conservative call and one from a right Liberal Democrat call
(North East Fife) became wrong, and two became right (Aberdeen South, East
Renfrewshire). In 2024 the Scottish polls pointed the right way: twelve seats
moved rightly from the SNP to Labour and four from the SNP to the
Conservatives, one moved wrongly from the SNP to the Conservatives, and two
Welsh seats moved rightly from Labour (one each to the Liberal Democrats and
Plaid Cymru).

Share error: 2024 4.97 against 5.08; 2019 8.07 against 7.95. On the
leaderboard basis the arm would score 507 of 630 in 2024; that is reported for
context only, since the arm failed.

## 3. Targeting, version two: both arms fail

**File:** `data/backtests/ge-round-two-targeting-2026-11.json`. A challenger's
share moved on the logit scale by β × coverage × (logit council share − logit
last general election share, less that party's mean gap), fitted on one
election and scored on the other.

**Coverage.** The 2024 signal (PR 231) gives inputs in 473 seats for T1 and 481
for T2. The new 2019 signal (`data/features/ge-local-strength-signal-2019.json`)
covers 51.3% of English 2011 Output Areas and none in Wales, because the
history file holds 2019 contests for only 97 councils; it gives inputs in 295
seats (T1) and 306 (T2).

| | T1: Liberal Democrats and Greens | T2: all six parties |
|---|---|---|
| β fitted on 2019 | −0.05 | 0.10 |
| β fitted on 2024 | 0.35 | 0.35 |
| 1. stable coefficient | **fail** (opposite signs) | **fail** (0.35 is 3.5 times 0.10) |
| 2. main test seats (baseline 505) | 506, pass | 510, pass |
| 3. LD gain against Con and Lab loss | +1 against 0, pass | 0 against 0, **fail** |
| 4. main test share error (baseline 5.08) | 5.09, **fail** | 5.04, pass |
| check: 2019 seats with β fitted on 2024 (baseline 593) | 593 | 590 |

**Why.** On 2019 the fit is flat where it matters: for T1, every β from −0.05
to 0.10 gives a 2019 share error between 7.9471 and 7.9488 (7.9478 at zero),
so the minimum's place is settled by thousandths of a point; larger β only
make it worse, up to 8.40 (`fit.on_2019.path`). The 2018 and 2019 council results, at half coverage
and in a year when the Liberal Democrats surged at local level everywhere, say
almost nothing about where they would gain at the general election seven months
later. On 2024 the fit prefers 0.35, but even there, in sample, T1 at 0.35 calls
502 seats, three fewer than the baseline: the logit step lowers share error a
little without moving the Liberal Democrat seats. Out of sample, T1 changed one
seat (Dorking and Horley, rightly to the Liberal Democrats). T2 changed eleven:
seven became right, two became wrong and two were wrong either way; ten moved
between the Conservatives and Labour and one (Godalming and Ash) from the
Liberal Democrats to the Conservatives, rightly; none moved to the Liberal
Democrats. On the 2019 check, both arms move three wrong Liberal Democrat calls
(Cheadle, Lewes, Winchester) rightly to the Conservatives, and lose as many or
more elsewhere: T1 also moves Battersea, Great Grimsby and Wolverhampton North
East wrongly (593, level), and T2 moves fourteen more seats between Labour and
the Conservatives for a net loss of three (590).

So the concentration PR 230 diagnosed (28 seats called Conservative and 17
called Labour that the Liberal Democrats won in 2024) is not reached by a
council ratio either, at least not one stable across two elections.

## 4. Combined arm and the leaderboard basis

**File:** `data/backtests/ge-round-two-combined-2026-11.json`. No step passed,
so there is no combined arm: the file records `steps: []` and nothing was run.

**Leaderboard basis, 2024** (the rule in `research/ge-public-estimates-2026-11/SPEC.md`
on the PR 229 branch: Great Britain less Chorley, seven named parties and
Other, a predicted tie counted wrong): **the baseline scores 490 of 630**, with
two predicted ties counted wrong. That is the same figure PR 229 reached for
the current arm, as expected, since the fixes changed no seat. For comparison,
`research/competitors-2026-11/COMPETITORS.md` gives the independent
leaderboard's counts on 631 seats: YouGov 573, and lowest 497 (Savanta mid
campaign and We Think) (Inglesby, n.d.). The gap is unchanged by this round.

## 5. Live plan

Not written. The specification makes it conditional on a combined arm beating
the baseline on both elections, and there is none. No dry run of a combined
arm was made.

## What can be read from this

- **The measurement faults were real but cost no seats.** The back-test's 505
  and 593 stand, now with Scottish Greens counted properly and the headline
  arm named in the file.
- **Scottish polling is the split.** Separate Scottish swings help when the
  Scottish polls are right (2024) and hurt when they are not (2019, months
  before the campaign). Two elections, one each way, is not grounds for a live
  change. A later test could ask whether polls nearer the election, or a blend
  of Scottish and Great Britain change, holds up on both; that would need its
  own specification.
- **Council results do not locate Liberal Democrat gains well enough to fit
  out of sample.** Neither the additive (PR 231) nor the logit form survives a
  second election. Wider 2019 coverage (the Drive library's LEAP archive goes
  back to 2009) might steady the 2019 fit; that is untested.

## Files

- Specification: `docs/ge-model-round-two-spec-2026-11.md`.
- Code: `src/lib/geStandingParties.js`, `src/lib/geTargeting.js` (options
  `excludeParties` and `targeting` in `predictConstituencyGE`, both off by
  default); `scripts/run-ge-round-two.mjs`; `scripts/lib/ge-live-replica.mjs`;
  `scripts/build-ge-local-strength-signal-2019.mjs` and
  `scripts/fetch-oa11-lookups.mjs`.
- Tests: `tests/ge-standing-parties.test.mjs`, `tests/ge-targeting.test.mjs`.
- Results: `data/backtests/ge-round-two-*-2026-11.json`.

## Reference

Inglesby, P. (n.d.) *Evaluating Predictions for the General Election: 2024
Leaderboard*. Available at: https://inglesp.github.io/apogee/leaderboard/
(Accessed 28 November 2026).
