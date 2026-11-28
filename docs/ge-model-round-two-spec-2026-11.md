# Westminster seat model, round two: specification

28 November 2026. **Written and committed before any scored run.** Every rule
and number used to judge a step is fixed here. Each configuration below is run
once, by `scripts/run-ge-round-two.mjs`, in the order of the sections; nothing
is changed after a score is seen, and a failure is reported as a failure.

This round carries the code of two open studies of the same day: PR 230
(`claude/model-ge-nations-aabc96`: diagnosis, back-test harness, a 2019
back-test, the separate-nations step) and PR 231
(`claude/ge-local-strength-signal`: council results carried to the 2024
seats). Both failed their own rules. What they found, and what this round
changes because of it, is in the results files they committed
(`docs/ge-model-nations-results-2026-11.md`,
`docs/ge-model-local-strength-results-2026-11.md`).

**The live forecast does not change in this round.** Every new step sits behind
an option of `predictConstituencyGE` that is off by default.
`scripts/run-ge-predictions.mjs` and every file under `data/calibration/` are
untouched.

## Terms

- **Seats called right**: seats where the party with the largest predicted
  share is the party of the candidate with the most votes (`actualWinnerOf()`
  in `scripts/run-ge-backtest.mjs`).
- **Major-party share error**: mean absolute error in seat vote share,
  averaged over Labour, Conservative, Liberal Democrats, Reform UK and Green,
  in percentage points (`score()` in `scripts/lib/ge-backtest-harness.mjs`).
- **Seats called right for a party**: seats that party won and the arm called
  for it.
- **The 2024 back-test**: 649 seats, the 2019 result (actual where the seat is
  unchanged, notional otherwise) moved by the May 2024 Great Britain polling
  average (`UK_WESTMINSTER_2024_MAY_AVERAGE`) against the UK 2019 result, with
  Census demographics; `seats2024()` and `runArm()` in the harness.
- **The 2019 back-test**: 650 seats, the 2017 result on the same boundaries
  moved by the Great Britain polls with fieldwork ending 23 September to
  9 October 2019, against the UK 2017 result; `scripts/run-ge-backtest-2019.mjs`.

## 1. Measurement faults (their own commit)

### 1a. "Scottish Green Party"

`canonParty()` in `scripts/run-ge-backtest.mjs` (and the copy in the harness)
did not fold "Scottish Green Party" into "Green Party". The polling's "Green
Party" covers both, so every Scottish seat got a half-national Green share
added by the model beside the real Scottish Green one, and Scottish Green
votes at the target election were scored against nothing.

**Fix:** fold it, as `scripts/run-ge-predictions.mjs` already does. The harness
imports the one canonicaliser instead of keeping a copy.

**Live forecast:** unchanged. The live script already folds it; the fix brings
the back-test into line with the live model.

### 1b. A share for a party that does not stand in a nation

`predictConstituencyGE` gives any polled party absent from a seat's last
result half its national share. So Northern Ireland seats got Labour at about
17% in the 2024 back-test, where it does not stand, and English seats got an
SNP share.

**Fix, by rule, not a hand list** (`src/lib/geStandingParties.js`): read from
the seats' base results which parties had a candidate in each nation. A party
that stood somewhere in the United Kingdom at the last election but in none of
a nation's seats gets no share in that nation (removed after the national
swing, and again before the final normalisation). Outside the rule: a party
that stood nowhere at the last election (a new party, for example Restore
Britain in the live polling) and the polling's "Other" residual; both keep the
existing treatment. Applied through `opts.excludeParties`, off by default.

**Live forecast:** this does change it (Northern Ireland seat shares at least,
and any seat elsewhere where a non-standing party's share moved a winner). So
it stays behind the flag. `node scripts/run-ge-round-two.mjs live-standing`
writes today's forecast with and without it, seat totals by party and nation
and every seat whose winner changes, to
`data/backtests/ge-round-two-live-standing-dry-run-2026-11.json`, which no page
reads. That uses `scripts/lib/ge-live-replica.mjs`, a copy of the live loop
that must reproduce the committed `data/predictions/ge-next/constituencies.json`
on every seat except Great Yarmouth (rewritten after the main run by the
Restore Britain overlay) before its figures are reported. The owner decides.

### 1c. `data/backtests/ge-2024.json` rows

The file's headline (`summary.stm_real_polling`, 505 of 649) is the STM arm fed
the May 2024 polls; its `rows` are a different arm (`stm_unwound`: actual 2024
national shares, then anti-attenuation).

**Fix:** name the arm in the file: `snapshot.rows_arm` and
`snapshot.rows_arm_description`, written by `run-ge-backtest.mjs`. The rows
themselves are kept, because the data-quality page reads them and changing
which rows are stored would change what that page shows.

**Live forecast:** unchanged (bookkeeping).

### Applying them

1a and 1c change only back-test bookkeeping, so they are applied:
`ge-2024.json` and `ge-2019.json` are regenerated with the fixed
canonicaliser. Any change in their headline figures is reported beside the old
figure. 1b is a research option only.

### Baselines after the fixes

`node scripts/run-ge-round-two.mjs baseline` reports, for 2024 and 2019:

- **canonicalisation only** (1a): the arm the live model corresponds to; on
  2024 it must reproduce `runBacktest()` seat for seat (the harness's parity
  check);
- **the baseline** (1a and 1b): **the reference for every rule below.**

Seats called right overall and by nation, seats called and won by party, share
errors, and for 2024 the leaderboard basis (section 4).

## 2. Nations, version two

PR 230's separate-nations arm also moved England, deriving English polling
from the Great Britain average and measuring England's past on England's own
2019 result; that cost eight English seats in 2024. Version two leaves England
alone.

**Arm N2:** Scottish seats moved by the mean of Scottish Westminster polls
against Scotland's own result at the base election; Welsh seats the same with
Welsh polls; English and Northern Irish seats exactly as the baseline. The
polls, window (91 days to the cut-off, at least three polls) and averaging are
PR 230's: `data/polling/nations/*.json`, `buildNationPolling()` in
`src/lib/geNationSwing.js`, `inputsFor()` in `scripts/run-ge-backtest-nations.mjs`;
cut-offs 1 May 2024 and 9 October 2019. The standing rule (1b) applies in both
arms.

**Pass rules (all must hold):**

1. 2024: seats called right no fewer than the baseline, overall and in each of
   England, Scotland, Wales and Northern Ireland.
2. 2019: the same.
3. 2024 and 2019 added together: more seats called right than the baseline.

**Known before the run, stated so it cannot be claimed as a finding:** PR 230's
per-nation results imply that a Scotland-and-Wales-only arm would have scored
2019 Scotland 51 against 56, because the Scottish polls before October 2019 had
the Conservatives too low. The baselines here differ from PR 230's (fixes 1a
and 1b both touch Scottish seats), so the arm is run rather than read off, but
rule 2 may well fail for the same reason.

## 3. Targeting, version two

PR 231's additive step failed because the council-minus-general-election gap
scales with a party's level, and because seats a party already held read as
decline. Version two uses a ratio, and only for challengers.

### The step (`src/lib/geTargeting.js`, `opts.targeting`, off by default)

For party p in a seat, only where p **did not win the seat at the base
election** and stood there at it, and stood in the council contests covering
the seat:

- c = coverage × stood (the share of the seat where p's council vote was
  measured: the signal's `coverage` times p's `stood`);
- L = p's council share where it stood (signal `shares` / `stood`);
- B = p's share at the base general election in the seat;
- g = logit(L) − logit(B), each share clamped to [0.005, 0.995] first;
- ḡ = the c-weighted mean of g for p over every eligible seat of that
  election, from the signal and the base results only;
- forecast share f is replaced by expit(logit(f) + β × c × (g − ḡ)), after the
  national swing and before the tactical overlay; the final normalisation
  absorbs the change.

**Centring (ḡ) is a design choice made here:** council elections run at a
different level from general elections for every party (Liberal Democrats
above, Labour and Conservatives below), and the national level is the polls'
job. Without centring, β would carry that level, which differs between the
2017 to 2019 and 2019 to 2024 cycles, and would move national shares. With it,
the step only redistributes a party's vote towards the seats where its
council vote ran furthest above its last general election share.

**Arms:** T1, Liberal Democrats and Greens only; T2, Labour, Conservative,
Liberal Democrats, Green, Reform UK and Plaid Cymru. One β per arm, shared by
its parties.

### The signals

- **2024 back-test:** `data/features/ge-local-strength-signal-2024.json`
  (PR 231): council contests after 12 December 2019 and on or before
  1 May 2024, carried to 2024 seats by 2021 LSOA; England and Wales, 575 seats
  with a record.
- **2019 back-test:** `data/features/ge-local-strength-signal-2019.json`, new,
  built by `scripts/build-ge-local-strength-signal-2019.mjs` with the same lane
  shares and "latest contest per small area" rule: ordinary council contests
  after 8 June 2017 and on or before 9 October 2019 (the May 2018 and May 2019
  locals; the history file holds no county contests in the window, and Wales
  and Scotland held none), joined by ONS ward code (Drive library ward matrix)
  to 2011 Output Areas (ONS OA11 to WD19 and WD18 lookups; where the matrix's
  code is not a ward of the contest's year, by ward name inside the council)
  and from Output Areas to the 2010-boundary seats (ONS OA11 to PCON11). Coverage as built, before
  any score: see "Coverage of the 2019 signal" below.

### Fitting and scoring

β is fitted on one election and scored on the other, both ways round:

- **Fit:** on the fitting election, every β on the fixed grid −0.50 to 1.50 in
  steps of 0.05 (`TARGETING_BETA_GRID`) is run, and the one with the lowest
  major-party share error is taken (ties to the smaller |β|, then the smaller
  β). Share error, not seats, because it is continuous and seat counts near the
  margin are noise.
- **Main test:** β fitted on 2019, scored on 2024.
- **Check:** β fitted on 2024, scored on 2019. Reported in full; it is a pass
  condition only through rule 1.

**Pass rules, per arm (all must hold):**

1. **Stable coefficient:** the two fitted values have the same sign, neither is
   zero, and the larger in absolute size is at most twice the smaller.
2. Main test: more seats called right than the 2024 baseline.
3. Main test: Liberal Democrat seats called right go up by more than the sum
   of the falls (counted as zero where there is no fall) in Conservative and
   Labour seats called right, against the 2024 baseline.
4. Main test: major-party share error no higher than the 2024 baseline.

If both arms pass, the combined arm takes the one with more 2024 seats called
right on the main test; on a tie, T1.

## 4. Combined arm

Every step that passed (N2 if it passed; the chosen targeting arm if one
passed), together, on both elections, with targeting's β always out of sample:
fitted on 2019 when scoring 2024 and fitted on 2024 when scoring 2019.
Reported by nation and by party, with seats called beside seats won.

If no step passed, there is no combined arm: the file says so and nothing is
run.

**Beats the baseline** means more seats called right than the baseline on 2024
**and** on 2019.

**Leaderboard basis** (from `research/ge-public-estimates-2026-11/SPEC.md` on
the PR 229 branch, so the figure can sit beside the forecasters in
`research/competitors-2026-11/COMPETITORS.md`): Great Britain seats of the 2024
back-test less Chorley (the Speaker's seat), 630; shares folded into the seven
named parties (Conservative, Labour, Liberal Democrats, Reform UK, Green, Plaid
Cymru, SNP) and Other; a predicted tie for the largest share counts as not
called; a call of Other is right when the winner is outside the seven. Shares
are the model's three-decimal published shares, as in PR 229. Reported for the
baseline and, if it exists, the combined arm.

## 5. If the combined arm beats the baseline on both elections

Write `docs/ge-model-round-two-live-plan-2026-11.md`: the Scottish and Welsh
polls a nightly would need and their source; the council signal rebuilt from
results since July 2024 (May 2025 and May 2026) and how often; which
calibrations must be refitted and on what (`data/calibration/ge-win-probability.json`
at least), never applied to the election it was fitted on; and a dry run of
today's forecast under the combined arm, seat totals by party beside the
current live totals, written to a file no page reads. Nothing is switched.

If it does not, no plan is written and no dry run is made.

## Outputs

- `data/backtests/ge-round-two-baseline-2026-11.json`
- `data/backtests/ge-round-two-nations-2026-11.json`
- `data/backtests/ge-round-two-targeting-2026-11.json`
- `data/backtests/ge-round-two-combined-2026-11.json`
- `data/backtests/ge-round-two-live-standing-dry-run-2026-11.json`
- `docs/ge-model-round-two-results-2026-11.md`

## Coverage of the 2019 signal

Read from `data/features/ge-local-strength-signal-2019.json` as built, before
any scored run. Counts are of contests (one ward ballot each) and of 2011
Output Areas.

- `data/history/dc-historic-results.json` holds 4,153 ordinary council
  contests in the window: 2,395 in 2018 (2,391 on 3 May) and 1,758 on 2 May
  2019. 4,119 are joined to Output Areas (3,144 by the matrix's code for the
  contest's own year, 968 by ward name inside the council, 7 by the code in
  the other year's lookup); 34 are not joined.
- The history file holds 2019 contests for 97 councils, well short of the
  roughly 250 English councils that polled that day: Bath and North East
  Somerset, Cheshire East, East Riding and the new Dorset and BCP councils,
  among others, are absent. That, and the councils with no election in the
  window at all (most unitary authorities outside the cycle, and every Welsh
  and Scottish council), sets the coverage.
- **England:** 87,829 of 171,372 Output Areas covered (51.3%); 268 of 533
  seats have coverage of at least a half and 227 have none. Of the covered
  areas, 55,610 take their latest contest from 2019 and 32,219 from 2018.
- **Wales:** none (40 seats, no council election in the window).
- **Scotland and Northern Ireland:** not built (no seat record).
- For comparison, the 2024 signal covers 81.4% of England and Wales LSOAs
  (29,036 of 35,672; Wales 9%), 575 seats with a record.

A seat with no coverage gets no targeting input, so on 2019 the step can act
in at most 306 seats.
