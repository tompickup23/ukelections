# Council results as a Westminster seat signal: method and checks

28 November 2026. **Research input for the GE 2024 back-test only.** No page reads anything described here, and the live forecast does not change.

## The question

The seat model (`predictConstituencyGE` in `src/lib/electionModel.js`) moves each seat's last general election result by national poll change. Back-tested from 2019 with the May 2024 polling average it calls 505 of 649 seats, and it gives the Liberal Democrats 26 seats against the 72 they won (`research/competitors-2026-11/COMPETITORS.md`; `data/backtests/ge-2024.json`, `summary.stm_real_polling`). A national swing cannot see where a party's vote concentrated between elections. Council elections can. This note builds that signal for every 2024 constituency in England and Wales and describes how it relates to what happened, before any model uses it.

It differs from the failed ward model test (`research/ward-model-2026-11/STRENGTH_RESULTS.md`) in direction. That test fed local strength into a ward model as extra inputs to a fitted learner, and the inputs made it more inertial. Here council results are aggregated up to a seat whose model has no local information at all, and nothing is fitted.

## Files

| File | What it is |
|---|---|
| `scripts/lib/ge-local-strength-lib.mjs` | Pure helpers: party lanes, full-slate shares, latest contest per LSOA, seat aggregation |
| `scripts/build-ge-local-strength-signal.mjs` | Generator |
| `data/features/ge-local-strength-signal-2024.json` | The signal: one record per seat, coverage tables, council checks, every dropped contest by id |
| `scripts/describe-ge-local-strength-signal.mjs` | The description below |
| `data/backtests/ge-local-strength-signal-description-2024.json` | Its output |

## Window

Ordinary principal council contests (not by-elections) dated after the general election of 12 December 2019 and on or before **1 May 2024**. That is the last fieldwork day of `UK_WESTMINSTER_2024_MAY_AVERAGE` in `src/lib/nationalPolling.js`, the polling average the back-test feeds the model, so the signal knows nothing the polls did not. The local elections of 2 May 2024 fall outside it. In practice the window holds the polls of 6 May 2021 (including the elections postponed from 2020), 5 May 2022 and 4 May 2023, plus twelve delayed ordinary contests in June 2021, May and June 2022 and June 2023 (`contests.by_date` in the output).

## Inputs

- **Democracy Club results**, `data/history/dc-historic-results.json` (gitignored; sha256 in the output). In the window it holds 6,565 ordinary contests in about 100 councils a year: 2,287 on 6 May 2021 (103 councils), 2,536 on 5 May 2022 (131), 1,734 on 4 May 2023 (96), and eight delayed contests in June 2021 to June 2023. The Drive library copy (`ward_results_2016-2026_candidates.csv`) holds the same ballots in this window and adds nothing.
- **May 2023 supplement**, `data/identity/wards-2027-baselines.json`: the full-slate shares of the May 2023 contests in the councils that next vote in 2027, built from a Democracy Club export (`dc2027` in that file's sources). It adds 2,688 contests not in the history file, all in May and June 2023, bringing the contests used on 4 May 2023 to 4,411 in 210 councils.
- **Ward codes.** Democracy Club ballots carry slugs, not ONS codes. The code comes from the `gss` column of the Drive library ward matrix (`DOGE/Elections & Demographics/07 Models (Reform propensity)/ward_contests_v2.csv`, copied to `.cache/ge-local-strength/`); the supplement carries its own `gss_code`.
- **Geography.** ONS LSOA 2021 to ward best-fit lookups for the 2022, 2023, 2024 and 2025 ward sets (`data/features/lsoa21-to-ward*.json`); the ONS ward 2025 to county division 2025 lookup (Drive library `03 Geography and lookups/ward25_to_ced25_lookup.csv`, in `.cache/ge-local-strength/`); the ONS LSOA 2021 to constituency 2024 lookup (`data/features/lsoa21-to-pcon24.json`).

## Method

1. **Contest shares, full slate.** Every candidate's votes summed by party lane over all votes cast for candidates, as `research/ward-model-2026-11/README.md` defines it. Lanes: Labour (with Labour and Co-operative), Conservative, Liberal Democrats, Green Party, Reform UK (including joint "Reform UK and ..." descriptions), Plaid Cymru, and Other (every independent and every other party). In a three-seat ward a party fielding three candidates gets all three candidates' votes. A party fielding fewer candidates than seats is understated against one fielding a full slate; the shares are left as cast and the limit is stated here.
2. **Contest to LSOAs.** A ward code takes the LSOAs the ONS best-fit lookups assign to it (any of the four ward vintages). A county division code takes the LSOAs of the 2025 wards inside it. 8,592 contests join through a ward lookup and 574 through the division lookup.
3. **Each LSOA's result** is its **most recent** contest in the window. Where two contests on the same day cover it (a county division and a district ward polled together on 6 May 2021), the two are averaged with equal weight.
4. **Seat aggregate.** For each seat, the plain mean over its covered LSOAs. Each LSOA counts once: LSOA counts stand in for population, as in `ge2024ForLadByLsoa` (`src/lib/localElectionTarget.js`).
5. **Coverage** is the seat's covered LSOAs over all its LSOAs in the constituency lookup.

**Wards that did not vote in the window** leave their LSOAs uncovered. Nothing is carried from before the window and nothing is filled in. Coverage records the gap and any use of the signal must scale by it.

**Parties that did not stand.** In the seat aggregate a party scores zero in an LSOA where it had no candidate. The file also records `stood`, the share of covered LSOAs where it had one. So `shares[p] / stood[p]` is the party's mean share where it stood, and `coverage x stood[p]` is the share of the seat where its council vote was actually measured. Among the 466 seats with coverage of at least one half, a party stood in at least 90% of covered LSOAs in: Conservative 439 seats, Labour 377, Liberal Democrats 246, Green Party 161, Reform UK 6. Reform UK barely contested council seats in this window (mean council share 0.4% in those 466 seats), so the signal says almost nothing about it.

**Dropped contests** (listed by id in the output): 35 with no ONS code in the matrix (Gosport, St Helens and St Albans wards on 6 May 2021, among others) and 52 whose code has no LSOAs in the lookups, 45 of them 2021 county divisions redrawn before 2025 and seven wards. 9,166 of 9,253 contests are used.

## Coverage

LSOAs covered, England and Wales, by the region on the seat record (`data/identity/pcons-ge-next.json`). Fourteen records carry no region; they are the seats in Cumbria, North Yorkshire and Somerset, whose 2021 districts were abolished in April 2023, and the generator places them by county.

| Region | Seats | LSOAs | Covered | Coverage | Seats at least half covered | Seats not covered | LSOAs latest 2021 | 2022 | 2023 |
|---|---|---|---|---|---|---|---|---|---|
| London | 75 | 4,994 | 4,988 | 99.9% | 75 | 0 | 0 | 4,988 | 0 |
| East of England | 61 | 3,758 | 3,740 | 99.5% | 61 | 0 | 160 | 267 | 3,313 |
| West Midlands | 57 | 3,574 | 3,309 | 92.6% | 53 | 4 | 2 | 832 | 2,475 |
| East Midlands | 47 | 2,847 | 2,592 | 91.0% | 44 | 3 | 238 | 0 | 2,354 |
| South East | 91 | 5,571 | 5,046 | 90.6% | 82 | 6 | 653 | 380 | 4,013 |
| North West | 73 | 4,567 | 3,616 | 79.2% | 58 | 13 | 7 | 167 | 3,442 |
| Yorkshire and the Humber | 54 | 3,355 | 2,394 | 71.4% | 38 | 13 | 0 | 10 | 2,384 |
| South West | 58 | 3,407 | 2,241 | 65.8% | 38 | 17 | 136 | 414 | 1,691 |
| North East | 27 | 1,682 | 938 | 55.8% | 15 | 9 | 0 | 0 | 938 |
| Wales | 32 | 1,917 | 172 | 9.0% | 3 | 28 | 0 | 172 | 0 |

Source: `data/features/ge-local-strength-signal-2024.json`, `coverage_by_region`. Most covered LSOAs take a 2023 result because that is the latest poll in most councils.

**Where the inputs have no council result in the window** (`coverage_by_lad`): 36 English local authorities by their 2021 codes, among them Buckinghamshire, Cornwall, County Durham, Northumberland, Shropshire, Wiltshire, North Northamptonshire, Cheshire East, Bristol, Wirral, Doncaster, Rotherham, East Riding of Yorkshire, Dorset, and the abolished districts of Cumbria and North Yorkshire. Wales is covered only by Powys and Newport (May 2022). Several of these are places the Liberal Democrats won in 2024 (North Cornwall, Chippenham, Westmorland and Lonsdale, Harrogate and Knaresborough, North Shropshire, among the ten Liberal Democrat winners covered by less than half), so the test below cannot reach them.

**The 2023 all-out councils.** `data/identity/councils-2027.json` lists 212 councils that next vote in 2027. Of its English councils, seven have no May 2023 result in either input: Canterbury, Castle Point, Cheshire East, East Riding of Yorkshire, Middlesbrough, Stockton-on-Tees and Wirral. Four more first polled as new unitaries in May 2022 and have no result here either: Cumberland, North Yorkshire, Westmorland and Furness (none in the inputs) and Somerset (present, 55 divisions on 5 May 2022). Twenty of the 22 Welsh councils (May 2022) are missing. The 32 Scottish councils are outside the test. The raw 2027 export that the supplement came from is on vps-main only and was not read. The obvious fix for every gap above is Andrew Teale's Local Elections Archive Project files for 2021 to 2023, which were not downloaded for this test.

## Checks

**Feed against published council totals.** The candidate votes under the signal, summed by party over a whole council, against the party totals on the election's Wikipedia page (read 28 November 2026). These are secondary pages, not the councils' own declarations.

| Council, poll | Party | Feed (sum of candidate votes) | Published total |
|---|---|---|---|
| South Cambridgeshire, 5 May 2022 | Liberal Democrats | 52,852 | 52,851 |
| | Conservative | 29,671 | 29,624 |
| | Labour | 10,939 | 10,939 |
| | Green | 6,246 | 6,246 |
| | Independent | 1,807 | 1,807 |
| Camden, 5 May 2022 | Labour (incl. Labour Co-op) | 77,587 | 77,587 |
| | Conservative | 26,300 | 26,300 |
| | Liberal Democrats | 24,098 | 24,098 |
| | Green | 8,843 | 6,965 |
| | Independent, Workers Party, TUSC, Let London Live | 2,130 | 2,130 |

Source pages: "2022 South Cambridgeshire District Council election" and "2022 Camden London Borough Council election", English Wikipedia, results summary tables. Eight of ten totals agree exactly and one differs by 47 votes. The Camden Green figure differs by 1,878 votes, and the difference is in the published page, not the feed: that page's own Highgate ward table lists three Green candidates with 1,967, 1,460 and 929 votes (4,356), which is the feed's Highgate Green total; the summary row does not add up to its own ward tables.

**LSOA weighting against vote weighting.** For every council poll with at least ten contests, the output's `council_checks` gives the council-wide share computed both ways. They agree closely where turnout is even: South Cambridgeshire 2022, Liberal Democrats 52.1% by votes and 53.1% by LSOA; Camden 2022, Labour 55.8% and 56.3%; Hertfordshire 2021, Conservative 43.6% and 44.0%. Where turnout varies across wards, LSOA weighting gives low-turnout wards more say than votes do, which is intended: the signal describes where a party is strong, not how many votes it banked.

## Description, before any fitting

For each party, across seats, with every share from 0 to 1:

- **D** = council share minus the seat's 2019 general election share (notional where boundaries changed, `data/history/ge-notional-2019.json`, as the back-test uses);
- **A** = the actual 2019 to 2024 change in its general election share;
- **E** = the 2024 share minus the current arm's forecast (STM, May 2024 polling average, notional baselines, Census demographics: the arm that calls 505 of 649).

E is the error the signal would have to explain to help. Correlation r and least-squares slope are descriptive; none is used as a coefficient anywhere.

| Party | Seats | Stood rule | Mean council share | Mean GE2019 | Mean GE2024 | Mean forecast | r(D, A) | slope | r(D, E) | slope |
|---|---|---|---|---|---|---|---|---|---|---|
| Liberal Democrats | 466 | none | 0.165 | 0.120 | 0.121 | 0.089 | 0.39 | 0.25 | 0.35 | 0.28 |
| | 246 | stood in at least 90% | 0.225 | 0.151 | 0.153 | 0.112 | 0.42 | 0.29 | 0.32 | 0.26 |
| Green Party | 466 | none | 0.085 | 0.030 | 0.075 | 0.067 | 0.48 | 0.31 | 0.45 | 0.35 |
| | 161 | stood in at least 90% | 0.128 | 0.034 | 0.100 | 0.064 | 0.54 | 0.40 | 0.50 | 0.42 |
| Labour | 466 | none | 0.362 | 0.353 | 0.356 | 0.451 | 0.40 | 0.40 | 0.40 | 0.34 |
| | 377 | stood in at least 90% | 0.418 | 0.395 | 0.391 | 0.485 | 0.48 | 0.49 | 0.44 | 0.37 |
| Conservative | 466 | none | 0.298 | 0.462 | 0.248 | 0.249 | 0.75 | 0.63 | 0.35 | 0.15 |
| | 439 | stood in at least 90% | 0.305 | 0.467 | 0.252 | 0.253 | 0.75 | 0.63 | 0.35 | 0.16 |
| Reform UK | 466 | none | 0.004 | 0.023 | 0.155 | 0.132 | 0.35 | 0.68 | 0.14 | 0.21 |
| | 6 | stood in at least 90% | 0.068 | 0.058 | 0.236 | 0.175 | n too small | | | |

Seats: England and Wales, coverage at least one half. Source: `data/backtests/ge-local-strength-signal-description-2024.json`.

Mean E by fifth of D (coverage at least one half, 93 or 94 seats per fifth, lowest D first):

| Party | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Liberal Democrats | +0.004 | +0.009 | +0.018 | +0.043 | +0.084 |
| Green Party | -0.015 | -0.007 | +0.004 | +0.013 | +0.045 |
| Labour | -0.144 | -0.113 | -0.104 | -0.074 | -0.043 |
| Conservative | -0.021 | -0.007 | -0.004 | 0.000 | +0.025 |
| Reform UK | +0.027 | +0.006 | +0.013 | +0.017 | +0.049 |

What this shows:

- **Liberal Democrats.** Where their council share ran furthest above their 2019 general election share (the top fifth, council share on average 19.8 points above), the current arm under-forecast them by 8.4 points on average; in the bottom two fifths it was within one point. That is the concentration the swing model misses, and the council signal locates it.
- **Greens.** The same shape, smaller: under-forecast by 4.5 points in the top fifth, slightly over-forecast in the bottom.
- **Labour.** The arm over-forecasts Labour everywhere (by 10.4 points at the median fifth), because the May 2024 average had Labour at 44% against 34.7% on the day. That level error is the polls'. But the over-forecast is three times larger where Labour's council vote ran below its 2019 share (14.4 points) than where it ran above (4.3). The relative pattern is informative; the level is not, so any use must remove each party's average D.
- **Conservatives.** D tracks the actual fall closely (r 0.75), but the swing model already captures most of that (r with E 0.35, slope 0.15).
- **Reform UK.** The signal is almost empty: Reform UK stood in at least 90% of covered LSOAs in six seats.

The local vote is not the general election vote. Liberal Democrat council shares ran 4.5 points above their general election shares on average, and Conservative ones 16 points below. Taken as levels the signal would distort every seat; only its pattern across seats is usable.

**Can a 2017 to 2019 back-test supply coefficients?** Not from the repo as it stands. It holds the 2017 and 2019 general election results and council results for 2018 and 2019, but no lookup from LSOAs (or wards) to the 2010 constituency boundaries those elections used, and no pre-election polling average for December 2019 in `src/lib/nationalPolling.js`. Any coefficient in the specification must therefore come from a stated rule.
