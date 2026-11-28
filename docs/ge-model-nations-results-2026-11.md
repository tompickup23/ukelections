# Results: separate national swings for Scotland and Wales

28 November 2026. **Verdict: fail.** Three of the eleven rules fixed in
`docs/ge-model-nations-spec-2026-11.md` failed. The live forecast is unchanged;
nothing here is wired into it.

Run once: `node scripts/run-ge-backtest-nations.mjs`, after the specification
was committed (commit 30b74fe). **Output:** `data/backtests/ge-nations-2026-11.json`.
Every figure below is read from that file. "Called right" counts seats where
the model's first party is the candidate who won; "MAE" is the mean absolute
error in seat vote share, averaged over Labour, Conservative, Liberal Democrats,
Reform UK and Green, in percentage points.

## The rules

| rule | current | nations | |
|---|---|---|---|
| 1. 2024 seats called right, more than current | 505 | 514 | pass |
| 2. 2024 England, no fewer | 435 | 427 | **fail** |
| 2. 2024 Scotland, no fewer | 29 | 44 | pass |
| 2. 2024 Wales, no fewer | 28 | 30 | pass |
| 2. 2024 Northern Ireland, no fewer | 13 | 13 | pass |
| 3a. 2024 major-party MAE, no higher | 5.06 | 4.93 | pass |
| 3b. 2024 SNP MAE in Scottish seats, no higher | 4.78 | 3.79 | pass |
| 3c. 2024 Plaid Cymru MAE in Welsh seats, no higher | 4.74 | 3.70 | pass |
| 4a. 2019 seats called right, no fewer | 593 | 582 | **fail** |
| 4b. 2019 major-party MAE, no higher | 7.90 | 8.36 | **fail** |

Seats: 649 in 2024 (Montgomeryshire and Glyndŵr has no row, see the
diagnosis), 650 in 2019. The current arm is the existing one; the harness
reproduced `runBacktest` seat for seat before scoring (505 of 649).

## What happened

**Scotland, 2024: the change works.** Called right went from 29 to 44 of 57.
Twelve seats moved from SNP to Labour and four from SNP to Conservative, all
correctly; one seat moved from a right SNP call to a wrong Conservative one.
SNP seats called fell from 37 to 20 (9 won).

**Wales, 2024: small gain.** 28 to 30 of 31, with Plaid Cymru MAE down a
point: one seat moved to the Liberal Democrats and one to Plaid Cymru, both
right.

**England, 2024: eight seats lost, and not because of the split.** Seventeen
English seats moved from Conservative to Labour (ten of them had been right)
and one the other way. The reported-only decomposition arm, which keeps one
Great Britain swing but measures the past on Great Britain rather than the UK,
loses the same English seats (428 of 543). So the English loss comes from
measuring England's change from England's own 2019 result (Conservative 47.2%)
rather than from the UK-wide figure (43.6%). That deepens the Conservative fall
and, with the May 2024 polls already 9 points high on Labour, hands Labour more
Conservative seats. Put plainly: the current arm's mismatch between a UK past
and a GB poll partly offsets the poll's Labour error, and correcting one
without the other costs seats.

**2019: worse in Scotland and England.** Scotland fell from 56 to 51 of 59:
six seats moved from a right Conservative call to a wrong SNP one. The Scottish
polls available at the 9 October 2019 cut-off (YouGov 3 September, Panelbase
20 June and 17 May) had the Conservatives at 18.7%, 35% below their 2017 share
in Scotland (28.6%). The GB average used by the current arm had them 21% below
the UK 2017 figure (33.5% against 42.3%). On the day the Scottish Conservatives
fell 12%, to 25.1%, so the Scottish polls pointed further the wrong way. England fell from 490 to 484, again through Conservative
seats moved to Labour. Wales was level at 33 of 40 but its MAE rose from 8.1
to 9.5: the summer 2019 Welsh polls had Labour at 26.7% against 40.9% on the
day.

| | 2024 current | 2024 nations | 2024 GB-consistent (reported only) | 2019 current | 2019 nations | 2019 GB-consistent (reported only) |
|---|---|---|---|---|---|---|
| called right | 505 | 514 | 500 | 593 | 582 | 590 |
| England | 435 | 427 | 428 | 490 | 484 | 488 |
| Scotland | 29 | 44 | 31 | 56 | 51 | 56 |
| Wales | 28 | 30 | 28 | 33 | 33 | 32 |
| Northern Ireland | 13 | 13 | 13 | 14 | 14 | 14 |
| major-party MAE | 5.06 | 4.93 | 5.06 | 7.90 | 8.36 | 8.43 |

Seat totals, 2024 (won in brackets): Labour 457 current, 483 nations (410);
Conservative 108, 97 (121); SNP 37, 20 (9); Liberal Democrats 26, 27 (72);
Plaid Cymru 2, 3 (4).

## What can and cannot be read from this

- Because seats are scored independently and England's polling would be
  untouched, an arm that changed Scotland and Wales only can be read off these
  per-nation results without running anything: 2024, 435 + 44 + 30 + 13 = 522;
  2019, 490 + 51 + 33 + 14 = 588, below 593. **It would fail rule 4a too**,
  because the 2019 Scottish polls were the problem there. This is arithmetic on
  the results above, not a tested configuration, and is not a recommendation.
- The 2024 Scottish gain is real for 2024, but the one other election
  available says Scottish polling taken months before a campaign can point the
  wrong way. One good and one bad election is not evidence for a live change.
- The England finding is the more useful one: the current arm's UK past
  quietly offsets part of the poll error on Labour. Any later change that
  "fixes" the past to Great Britain or England will look like a loss in the
  2024 back-test for that reason, not because it is wrong.

## What a later session would need, if it reopened this

Not a recommendation to make it live: the test failed. For the record, a
change of this kind would need, before any live use: a new specification with
its own rules (not a re-run of this one); a refit of `data/calibration/ge-win-probability.json`
(`scripts/calibrate-ge-win-probability.mjs`, fitted on the Westminster
back-test's seat rows, and read by `scripts/run-ge-predictions.mjs` for win
probabilities, share intervals and seat ranges), because the engine changes
(`regional-dampening.json` and the other files there belong to the ward model
and are not read by the Westminster back-test); a nightly Scottish and Welsh Westminster poll feed, which
the site does not have (the Scottish and Welsh constants in
`src/lib/nationalPolling.js` are marked as placeholders); and a fix for the
Northern Ireland Labour entry, which is wrong in both arms.

No dry run of the live forecast was written, because the rules failed.

## Files

- `docs/ge-model-nations-spec-2026-11.md`: the specification, committed first.
- `src/lib/geNationSwing.js` and `opts.nationPolling` in `predictConstituencyGE`:
  the method, off by default; `tests/ge-nation-swing.test.mjs`.
- `scripts/run-ge-backtest-nations.mjs`: the run; `data/backtests/ge-nations-2026-11.json`: its output.
- `data/polling/nations/*.json`: the Scottish and Welsh polls, from Wikipedia
  with revision ids, via `scripts/extract-wikipedia-nation-polls.mjs`.
