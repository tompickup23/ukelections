# Westminster seat model: where the 2024 back-test misses, seat by seat

28 November 2026. Description only: nothing here changes the model, the
back-test or the live forecast.

**Script:** `scripts/diagnose-ge-backtest.mjs`, using the seat loop in
`scripts/lib/ge-backtest-harness.mjs`. **Output:** `data/backtests/ge-2024-diagnosis.json`.
Every figure below is read from that file unless another file is named.

**The arm diagnosed** is the Strong Transition Model (STM) arm fed the May 2024
polling average: `runBacktest({ mode: "stm", useRealPolling: true })` in
`scripts/run-ge-backtest.mjs`, reported as `summary.stm_real_polling` in
`data/backtests/ge-2024.json`. Before reporting anything, the diagnosis script
checks that the harness gives the same predicted share for every party in every
seat as that function (`snapshot.parity_with_run_ge_backtest`: 649 rows, 505
called right in both).

**A note on the stored rows.** The per-seat rows in `data/backtests/ge-2024.json`
are not this arm. They are `stm_unwound`: the STM arm fed the *actual* 2024
national shares, then stretched by the anti-attenuation step. That is why a
first look at those rows found 42 of 57 Scottish seats missed; on the real
polling arm the figure is 28 of 57 (below).

## 1. The headline

| | seats | called right |
|---|---|---|
| STM, May 2024 polls (the arm diagnosed) | 649 | 505 (77.8%) |
| Uniform national swing, same polls | 649 | 464 |

649, not 650: Montgomeryshire and Glyndŵr has no row because its slug in
`data/identity/pcons-ge-next.json` does not match the 2024 record in
`data/history/dc-historic-results.json`. Labour won it, which is why the actual
Labour total in the evaluated seats is 410, not the 411 Labour won.

Seats called against seats won (count of evaluated seats, by party):

| party | called | won |
|---|---|---|
| Labour | 457 | 410 |
| Conservative | 108 | 121 |
| Liberal Democrats | 26 | 72 |
| SNP | 37 | 9 |
| Reform UK | 0 | 5 |
| Green Party | 1 | 4 |
| Plaid Cymru | 2 | 4 |
| Independent | 0 | 6 |
| Northern Ireland parties and the Speaker | 18 | 18 |

## 2. Misses by nation and English region

"Signed error" is the mean over seats of predicted share minus actual share, in
percentage points, for each party (seats where the party had a predicted or an
actual share). Positive means the model had the party too high.

| nation | seats | missed | Lab | Con | LD | Reform | Green | SNP | Plaid |
|---|---|---|---|---|---|---|---|---|---|
| England | 543 | 108 | +9.1 | +0.2 | -3.5 | -2.1 | -0.7 | | |
| Scotland | 57 | 28 | -6.2 | +1.2 | -2.0 | +3.0 | +4.3 | +4.4 | |
| Wales | 31 | 3 | +11.1 | +1.7 | -2.0 | -3.5 | -0.9 | | -4.7 |
| Northern Ireland | 18 | 5 | +15.2 | +0.7 | | +3.9 | +1.0 | | |

| English region | seats | missed | Lab | Con | LD | Reform | Green |
|---|---|---|---|---|---|---|---|
| South East | 91 | 25 | +9.4 | -0.9 | -8.0 | -0.8 | +1.4 |
| South West | 58 | 24 | +10.5 | +0.9 | -11.0 | -0.2 | +0.4 |
| East of England | 61 | 19 | +7.1 | +0.6 | -3.0 | -3.8 | +0.6 |
| London | 75 | 11 | +13.0 | -2.9 | +0.5 | -0.1 | -4.3 |
| West Midlands | 57 | 11 | +10.3 | +1.7 | -2.6 | -4.9 | +0.4 |
| East Midlands | 47 | 9 | +7.1 | +0.7 | -0.6 | -4.9 | +0.3 |
| North West | 73 | 5 | +9.8 | +1.8 | -1.7 | -3.4 | -2.0 |
| Yorkshire and the Humber | 54 | 3 | +6.2 | +0.7 | -0.9 | +0.1 | -2.3 |
| North East | 27 | 1 | +4.5 | 0.0 | -0.8 | -1.6 | -0.8 |

Fourteen English seats carry no region in `pcons-ge-next.json` (Cumbria, North
Yorkshire and Somerset seats with pre-2023 district codes); the harness assigns
them by county.

Two things in these tables are measurement, not model:

- **Scottish Greens.** The back-test's party canonicalisation maps "Green Party"
  but not "Scottish Green Party". The 2024 record lists the Scottish Greens under
  that name in 44 seats, so the model's "Green Party" share and the actual
  "Scottish Green Party" share are scored as two parties. Part of Scotland's
  +4.3 Green error is that label.
- **Northern Ireland Labour.** The model adds any party in the poll but absent
  from a seat's baseline at half its national poll share. Labour does not stand
  in Northern Ireland, so every Northern Ireland seat gets Labour at 22% before
  normalising (about 17% after). It calls no Northern Ireland seat Labour, but
  it is the whole of the +15.2 Labour error there.

## 3. Misses by predicted and actual party

| called | won | misses | where |
|---|---|---|---|
| Labour | Conservative | 45 | England 45 |
| Conservative | Liberal Democrats | 28 | England 28 |
| SNP | Labour | 21 | Scotland 21 |
| Labour | Liberal Democrats | 17 | England 16, Wales 1 |
| SNP | Conservative | 5 | Scotland 5 |
| Labour | Independent | 5 | England 5 |
| Conservative | Labour | 5 | England 5 |
| Conservative | Reform UK | 3 | England 3 |
| Labour | Reform UK | 2 | England 2 |
| Labour | Plaid Cymru | 2 | Wales 2 |
| SNP | Liberal Democrats | 2 | Scotland 2 |
| Conservative | Green Party | 2 | England 2 |
| other pairs, one each | | 7 | Northern Ireland 5, England 2 |

So the three largest groups are 94 of the 144 misses.

## 4. Misses by size of the forecast margin

Margin is the predicted share of the first party minus the second.

| margin (pp) | seats | missed | miss rate |
|---|---|---|---|
| 0 to 5 | 191 | 96 | 50% |
| 5 to 10 | 85 | 21 | 25% |
| 10 to 15 | 60 | 12 | 20% |
| 15 to 20 | 57 | 5 | 9% |
| 20 to 30 | 75 | 3 | 4% |
| 30 and over | 181 | 7 | 4% |

Two thirds of the misses (96 of 144) are seats the model itself called by under
5 points. Seats under 5 points are a coin toss on this arm.

## 5. The three largest miss groups, and what would have called them

Each group was re-run under three oracles that feed the model information only
known after polling day: the actual change in the Great Britain total, in the
seat's nation, or in its region (each as the unweighted mean of the 2024 and
2019 seat shares in that area). They are not forecasts. They say what kind of
knowledge was missing.

| group | misses | fixed by GB actual change | by nation actual change | by region actual change |
|---|---|---|---|---|
| Labour called, Conservative won | 45 | 36 | 38 | 40 |
| Conservative called, Lib Dem won | 28 | 7 | 7 | 19 |
| SNP called, Labour won | 21 | 0 | 17 | 17 |

**Labour called, Conservative won (45, all England).** Mean shares in these
seats: Conservative 58.6 in 2019, predicted 31.8, actual 36.0; Labour 24.8 in
2019, predicted 37.0, actual 29.7. 44 of the 45 were Conservative-held. The
poll average had Labour at 44% against about 34% on the day, and STM hands
gainers the freed share in proportion to their *national* gain, so Labour took
the same 45% cut of the Conservative loss in a seat where it had 25% as in one
where it had 45%. The GB-actual oracle fixes 36 of 45. **What would have had to
be known: the national Labour level.** This is poll error, not a structural
miss. 36 of the 45 had no Brexit Party candidate in 2019, but Reform's predicted
share there (13.8) was only 2.6 points under its actual (16.4), so the missing
candidate is not what lost these seats.

**Conservative called, Liberal Democrats won (28, all England).** Mean shares:
Liberal Democrats 27.6 in 2019 (second in 27 of the 28), predicted 19.6,
actual 42.7; Conservative 57.2, predicted 31.1, actual 31.4. The model had the
Conservative share right and the Liberal Democrat share 23 points low. Across
Great Britain, by the party's 2019 position:

| LD 2019 position | seats | LD 2019 | LD predicted | LD actual | LD won | LD called |
|---|---|---|---|---|---|---|
| first | 11 | 48.4 | 37.5 | 53.0 | 11 | 11 |
| second | 98 | 27.5 | 19.7 | 33.7 | 58 | 15 |
| third or lower | 504 | 7.9 | 6.0 | 6.8 | 3 | 0 |

The Liberal Democrat vote fell nationally and rose by six points where the
party was second: a **concentration of one party's vote**. No national or
nation-level swing can produce that (both oracles fix 7 of 28); a regional
swing gets 19 because the South West and South East carry the gain. What would
have had to be known is a targeting signal: where the party was second, and
where it was campaigning. That is the subject of the parallel local-strength
session, not this one.

**SNP called, Labour won (21, all Scotland).** Mean shares: SNP 48.0 in 2019,
predicted 36.9, actual 30.4; Labour 19.7 in 2019 (second in 10, third in 11),
predicted 30.2, actual 43.6. The Great Britain poll moved Labour by the GB gain
and the SNP by its small GB-wide fall (3.9% to 3.0% of the UK vote), which is
much smaller than the fall in Scotland, where its share went from 45% to 30%.
The GB-actual oracle fixes none of the 21; the nation-actual oracle fixes 17.
**What would have had to be known: a Scotland-level swing.** Part 2 tests
exactly that with Scottish polls.

**Is the Conservative collapse proportional to prior share?** Broadly, yes.
STM keeps the same proportion of every seat's Conservative share (predicted
retention 53% to 55% in every band). The actual retention by 2019 Conservative
share band was 46% (under 30%), 51% (30 to 45), 57% (45 to 55), 55% (55 to 65)
and 51% (65 and over). Proportional loss fits the loser well; the miss is on
the gainers' side.

## 6. What the optional steps do in the back-test

`run-ge-backtest.mjs` passes `useSTM: true`, `geDampening: 1` and Census 2021
`demographics`. It passes **no** `besPrior`, **no** `mp` and **no** by-election
shares. Two steps run because of defaults rather than anything passed: the
tactical-voting overlay (on unless `applyTacticalVoting: false`) and the legacy
"incumbent loss" heuristic (runs whenever `opts.mp` is absent).

Seats in which each step changed something (of 649): English-identity floor
456, age-structure adjustment 246, legacy incumbent loss 134, tactical voting
58, independent ceiling 7, Reform demographic ceiling 0.

Each switched off in turn, everything else as is:

| run | called right | major-party MAE | Con | Lab | LD |
|---|---|---|---|---|---|
| as run | 505 | 5.06pp | 108 | 457 | 26 |
| tactical overlay off | 505 | 5.02pp | 119 | 450 | 22 |
| demographics off | 499 | 5.41pp | 91 | 472 | 28 |
| legacy incumbent loss off (`mp: {}`) | 506 | 5.09pp | 107 | 457 | 27 |
| all three off | 500 | 5.39pp | 106 | 462 | 23 |

(MAE: mean absolute error in seat share, averaged over Labour, Conservative,
Liberal Democrats, Reform UK and Green.) The demographic steps are worth six
seats and a third of a point of share error. The tactical overlay moves eleven
seats between Labour, Conservative and Liberal Democrats and nets to zero. The
legacy heuristic costs one seat. `besPrior` and `mp` contribute nothing because
they are not switched on, and `besPrior` cannot be: `data/features/pcon-mrp-priors.json`
is fitted on survey waves that run past July 2024.

## 7. Two input facts worth knowing

- **The "past" and "now" cover different areas.** `polling_past` is
  `UK_WESTMINSTER_2019_GE_RESULT` (UK-wide, Conservative 43.6%, Labour 32.1%);
  `polling_now` is a Great Britain poll average. The Great Britain 2019 result
  summed from the history file's 632 GB seats is Conservative 44.7%, Labour
  32.9%. So the Conservative fall is measured from a figure 1.1 points too low
  and the Labour gain from one 0.8 points too low.
- **The May 2024 average names no file.** `UK_WESTMINSTER_2024_MAY_AVERAGE`
  says "Cross-pollster average (YouGov, Opinium, Savanta, Redfield)", fieldwork
  15 April to 1 May 2024, with no source URL. The committed extract
  `data/polling/wikipedia/westminster-2019-12-13-to-2024-07-04.json` holds four
  polls in that window (three pollsters), whose plain mean is Labour 44.5,
  Conservative 23.5, Reform UK 11.0, Liberal Democrats 9.5, Green 5.0. The
  constant is close to that, not equal to it.

**Baseline choice.** 439 seats take the actual 2019 result because their 2024
slug matches a 2019 seat, even where the boundary changed; 210 take the
notional result. Using the notional result in all 649 calls 491, fourteen
fewer. Not investigated further here; one visible cause is that the notional
file folds minor parties into a single "Other", which STM then shrinks with the
national "Other".

## 8. A second back-test election: 2017 to 2019

**Possible, and built.** 2017 and 2019 were fought on the same 650 boundaries,
and `data/history/dc-historic-results.json` holds both with identical seat
slugs, so no notional results are needed. `scripts/run-ge-backtest-2019.mjs`
writes `data/backtests/ge-2019.json`.

- **Polling average:** the unweighted mean of the 10 GB and UK polls in
  `data/polling/wikipedia/westminster-2019-05-03-to-2019-12-12.json` (Wikipedia,
  "Opinion polling for the 2019 United Kingdom general election", revision
  1374586459) with fieldwork ending 23 September to 9 October 2019. That window
  copies the timing of the 2024 average: fieldwork ending 64 days before polling
  day, spanning 17 days. The polls: Survation (25 Sep, UK, 1,011), YouGov
  (25 Sep, 1,635; 27 Sep, 1,623; 1 Oct, 1,623; 9 Oct, 1,616), Opinium (27 Sep,
  2,007; 4 Oct, 2,006), BMG (4 Oct, 1,514), ComRes (6 Oct, 2,006), ICM (7 Oct,
  2,013). Mean: Conservative 33.5, Labour 24.0, Liberal Democrats 19.8,
  Brexit Party and UKIP 12.8, Green 4.5, SNP 3.8, Plaid Cymru 0.8.
- **Past:** the 2017 UK result summed from the history file, in the same party
  keys as the 2024 arm's constant (seven named GB parties and "Other").
- **Differences from 2024:** no Census demographics (keyed on 2024 boundaries,
  and Census 2021 post-dates the election).

A construction error was found and corrected before any comparison was run:
the first version put the Northern Ireland parties into the "past" shares by
name, and because they are not in the poll STM read them as a 100% national
loss and removed their whole local share (0 of 18 Northern Ireland seats right).
The past now uses the same keys as the 2024 arm's constant.

Result: **593 of 650 called** (uniform swing 573). England 490 of 533, Scotland
56 of 59, Wales 33 of 40, Northern Ireland 14 of 18. Major-party MAE 7.9pp,
larger than 2024 because the early-October 2019 polls had the Brexit Party at
13% and the Liberal Democrats at 20%, against 2% and 12% on the day. Seats
called: Conservative 334 against 365 won, Labour 215 against 202, Liberal
Democrats 32 against 11, SNP 45 against 48.

## 9. What this says, in short

1. Most misses are seats the model called by under five points (96 of 144).
2. The largest group (Labour over Conservative, 45) is poll error on Labour's
   national level; the actual GB change would have called 36 of them.
3. The Liberal Democrat group (28, and 17 more Labour-over-LD) is concentration
   where the party was second, which no uniform or proportional swing can produce.
4. The Scottish group (21, plus 7 more SNP misses) is a nation-level swing the
   GB poll cannot see; the actual Scottish change would have called 17 of 21.
5. The optional steps matter little: demographics are worth six seats; the
   tactical overlay nets to nothing.
