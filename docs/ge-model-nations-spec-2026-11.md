# Specification: separate national swings for Scotland and Wales

28 November 2026. Written and committed before any scored run. Nothing in it
changes the live forecast.

## Why

The diagnosis (`docs/ge-model-diagnosis-2026-11.md`) found 28 of 57 Scottish
seats missed in the 2024 back-test, 21 of them "SNP called, Labour won". Fed
the actual Great Britain change, the model calls none of those 21; fed the
actual Scottish change, it calls 17. The Great Britain poll cannot see a swing
that happens in one nation.

## The change

Today every Great Britain seat is moved, by the Strong Transition Model in
`predictConstituencyGE`, by the change from `polling_past` (the UK-wide 2019
result) to `polling_now` (a Great Britain poll average). Under this change:

- **Scotland**: past = Scotland's own result at the base election; now = the
  mean of Scottish Westminster voting intention polls.
- **Wales**: the same, with Welsh polls.
- **England**: past = England's result at the base election; now = the Great
  Britain average with Scotland and Wales taken out by **vote weights**:

  `England[p] = (GB[p] - wS * Scotland[p] - wW * Wales[p]) / (1 - wS - wW)`

  where wS and wW are Scotland's and Wales's shares of Great Britain valid
  votes at the base election, summed from `data/history/dc-historic-results.json`.
  Negative values are floored at 0, SNP and Plaid Cymru are set to 0, and the
  result is rescaled to sum to 1. Vote weights, not electorate weights, because
  the poll average is a share of voters, and the base-election vote split is
  what turns nation shares into a GB share.
- **Northern Ireland**: no Great Britain poll covers it. Today the model moves
  Northern Ireland seats by the Great Britain pair, which changes nothing for
  the Northern Ireland parties (they are in neither) but adds Labour at half
  its GB poll share where Labour does not stand (diagnosis section 2). That is
  wrong in shares and changes no call. It is **left exactly as it is** in both
  arms, so the comparison measures only the nation split; fixing it is a
  separate change.

Party keys: Conservative, Labour, Liberal Democrats, Reform UK (Brexit Party
and UKIP summed), Green Party, SNP, Plaid Cymru and Other (the remainder). Past
results use the same keys, everything else in Other, because a party named in
the past but absent from the poll reads as a 100% loss under STM (the
construction error found and fixed in the 2019 back-test, diagnosis section 8).
The history file lists the Scottish Greens as "Scottish Green Party", which the
back-test does not map to "Green Party"; that stays as it is in both arms.

## Implementation

- `src/lib/geNationSwing.js`: pure functions (poll folding, poll selection,
  averaging, the England derivation, per-nation polling).
- `predictConstituencyGE(..., opts)` gains `opts.nationPolling`
  (`{ aggregate, ge2024_baseline }`), which replaces the polling pair for that
  seat. Absent, the function is unchanged.
- `scripts/run-ge-backtest-nations.mjs` runs both back-tests with both arms and
  applies the rules below. `--inputs-only` prints the inputs and scores nothing.
- No change to `run-ge-backtest.mjs`, `run-ge-predictions.mjs`, any calibration
  file or any page.

## The polls

Source: Wikipedia, read from the rendered `/wiki/` page (its `robots.txt`
disallows `/w/`, the raw-text route), each row naming the pollster whose
published tables are the primary source. Extracted by
`scripts/extract-wikipedia-nation-polls.mjs`, every row kept in the file with
its pollster, client, fieldwork dates and sample:

| test | nation | file | page and revision |
|---|---|---|---|
| 2024 | Scotland | `data/polling/nations/scotland-westminster-2023-11-01-to-2024-05-01.json` | Sub-national opinion polling for the 2024 United Kingdom general election, revision 1379471958 |
| 2024 | Wales | `data/polling/nations/wales-westminster-2023-11-01-to-2024-05-01.json` | same |
| 2019 | Scotland | `data/polling/nations/scotland-westminster-2018-01-01-to-2019-10-09.json` | Opinion polling for the 2019 United Kingdom general election, revision 1374586459 |
| 2019 | Wales | `data/polling/nations/wales-westminster-2018-01-01-to-2019-10-09.json` | same |

**Cut-off**: the Great Britain average's last fieldwork day. 2024: 1 May 2024
(`UK_WESTMINSTER_2024_MAY_AVERAGE`, fieldwork 15 April to 1 May 2024). 2019:
9 October 2019 (the window `scripts/run-ge-backtest-2019.mjs` takes, set by the
same 64-day lead).

**Selection rule**: every poll whose fieldwork ended in the 91 days ending on
the cut-off; if that gives fewer than 3 polls, the next most recent polls
before the window until there are 3. Nothing after the cut-off.
**Average**: unweighted mean; each party over the polls that print it; Other
is the remainder.

The polls this selects (fieldwork end, pollster, client, sample):

**Scotland 2024** (7 polls, 1 February to 1 May 2024): YouGov 29 Apr (1,043);
Norstat for The Sunday Times 12 Apr (1,086); Redfield & Wilton 7 Apr (1,000);
YouGov 2 Apr (1,100); Redfield & Wilton 11 Mar (1,000); Survation for Quantum
Communications 20 Feb (1,043); Redfield & Wilton 4 Feb (1,000).
Mean: SNP 33.3, Labour 33.3, Conservative 15.7, Liberal Democrats 7.7,
Reform UK 5.0, Green 3.5, Other 1.5.

**Wales 2024** (3 polls, all Redfield & Wilton): 23 Apr (840), 24 Mar (878),
18 Feb (874). Mean: Labour 44.7, Conservative 18.7, Reform UK 15.3, Plaid Cymru
11.3, Liberal Democrats 5.3, Green 4.7.

**Scotland 2019** (window from 11 July 2019 held one poll, so extended to 3):
YouGov for The Times 3 Sep (1,059); Panelbase for The Sunday Times 20 Jun
(1,024) and 17 May (1,021). Mean: SNP 39.7, Conservative 18.7, Labour 17.0,
Liberal Democrats 11.7, Brexit Party and UKIP 8.3, Green 3.0.

**Wales 2019** (window held one poll, extended to 3): YouGov for ITV Cymru
Wales and Cardiff University 28 Jul (1,071), 20 May (1,009) and 5 Apr (1,025).
Mean: Labour 26.7, Conservative 22.3, Brexit Party and UKIP 16.3, Plaid Cymru
14.3, Liberal Democrats 11.7, Green 3.3.

Thin inputs, stated now rather than after: Wales 2024 is one pollster; both
2019 nations reach back to May and April 2019, into the European election
period. These are the polls a forecaster had at those cut-offs.

**Base-election results and weights** (summed from the history file):

| | 2024 test (2019 result) | 2019 test (2017 result) |
|---|---|---|
| Scotland share of GB valid votes | 8.84% | 8.44% |
| Wales share of GB valid votes | 4.95% | 5.02% |
| England now, derived (Lab, Con, Ref, LD, Grn) | 45.1, 25.2, 12.5, 9.3, 7.5 | 24.7, 35.8, 13.1, 21.2, 4.7 |

`node scripts/run-ge-backtest-nations.mjs --inputs-only` prints all of them.

## Pass rules, fixed in advance

The current arm is the existing one: in 2024, `runBacktest({ mode: "stm",
useRealPolling: true })` (505 of 649); in 2019,
`scripts/run-ge-backtest-2019.mjs` (593 of 650). The new arm passes only if
**every** rule holds:

1. **More seats.** 2024: seats called right strictly more than the current arm.
2. **No nation worse.** 2024: in each of England, Scotland, Wales and Northern
   Ireland, seats called right no fewer than the current arm.
3. **Share error no higher.** 2024: (a) the back-test's major-party MAE
   (Labour, Conservative, Liberal Democrats, Reform UK, Green) no higher; (b) SNP
   share MAE over Scottish seats no higher; (c) Plaid Cymru share MAE over Welsh
   seats no higher.
4. **No worse in 2019.** (a) seats called right no fewer; (b) major-party MAE
   no higher.

Ties on seats count as "no worse" for rules 2 and 4a, not as "more" for rule 1.

**Reported, no rule attached**: a decomposition arm that moves every Great
Britain seat by the GB average against the **Great Britain** (not UK) base
result, to show how much of any difference comes from measuring the past on
the right area rather than from splitting the nations; seat totals; the seats
whose call changes.

## Method

Each configuration runs once. Nothing in this file, the module, the poll files
or the rules changes after the score. A failure is reported as a failure.
