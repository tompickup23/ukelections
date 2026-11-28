# Council results in the Westminster seat model: results

28 November 2026. Run once under `docs/ge-model-local-strength-spec-2026-11.md` (committed first, a09924e; code and tests committed before the run, 8e6442a). Research only: nothing changed in the live forecast, the default back-test or any calibration. Every figure below is from `data/backtests/ge-2024-local-strength.json` unless stated; seats are 2024 constituencies, counted by the per-candidate winner (`actualWinnerOf`), 649 in the back-test.

## Answer

**Neither arm passes. Both call fewer seats than the current arm.**

- **L1** (step for every party): 495 of 649 against 505. Liberal Democrat seats called correctly 31 against 25 (plus 6), but Conservative and Labour together minus 16. Share error 0.0529 against 0.0506. Four English regions worse by three or more. Fails all four rules.
- **L2** (Liberal Democrats and Greens only): 503 of 649 against 505. Liberal Democrats plus 3, Conservative and Labour together minus 5. Share error 0.0519. No region worse by more than one. Fails rules 1, 2 and 3; passes rule 4.

Before the scored run the new script reproduced the current arm exactly (505 of 649, share error 0.05060426831906513), and the step fired in 481 seats under L1 and 480 under L2 (`--check`). No fault was found or fixed after the score.

## Pass rules

| Rule | L1 | L2 |
|---|---|---|
| 1. More than 505 of 649 seats called | no (495) | no (503) |
| 2. Liberal Democrats up, Conservative plus Labour not down by more | no (plus 6; minus 16) | no (plus 3; minus 5) |
| 3. Share error no higher than 0.05060 | no (0.05287) | no (0.05191) |
| 4. No English region worse by more than two | no (East of England minus 5; East Midlands, West Midlands, South East minus 3) | yes |
| **Passes** | **no** | **no** |

## Seat totals

Seats called first by each arm, the 2024 result, and seats called correctly. Northern Ireland parties and the Speaker are the same in every arm and are left out.

| Party | Called, C | Called, L1 | Called, L2 | Won in 2024 | Correct, C | Correct, L1 | Correct, L2 |
|---|---|---|---|---|---|---|---|
| Labour | 457 | 486 | 462 | 410 | 384 | 388 | 384 |
| Conservative | 108 | 73 | 99 | 121 | 70 | 50 | 65 |
| Liberal Democrats | 26 | 32 | 30 | 72 | 25 | 31 | 28 |
| SNP | 37 | 37 | 37 | 9 | 9 | 9 | 9 |
| Reform UK | 0 | 0 | 0 | 5 | 0 | 0 | 0 |
| Green Party | 1 | 1 | 1 | 4 | 1 | 1 | 1 |
| Plaid Cymru | 2 | 2 | 2 | 4 | 2 | 2 | 2 |
| Independent | 0 | 0 | 0 | 6 | 0 | 0 | 0 |

The 2024 column counts per-candidate winners, with the Speaker's seat counted separately (`result_2024` in the output).

Share error by party (mean absolute error, 649 seats): Labour 0.0969 (C), 0.0974 (L1), 0.0991 (L2); Conservative 0.0338, 0.0403, 0.0346; Liberal Democrats 0.0440, 0.0463, 0.0458; Green 0.0346, 0.0366, 0.0358; Reform UK 0.0438, 0.0436, 0.0441.

Seats called correctly by English region, C, L1, L2: North East 26, 26, 26; North West 68, 69, 69; Yorkshire and the Humber 51, 51, 51; East Midlands 38, 35, 37; West Midlands 46, 43, 46; East of England 42, 37, 42; London 64, 65, 63; South East 66, 63, 66; South West 34, 36, 33.

## Seats gained and lost

**L1 gained 21** (winner; C's call): Bury St Edmunds and Stowmarket (Labour; Conservative), Chelmsford (Liberal Democrats; Labour), Croydon South (Conservative; Labour), Eastleigh (Liberal Democrats; Conservative), Fylde (Conservative; Labour), Godalming and Ash (Conservative; Liberal Democrats), Harpenden and Berkhamsted (Liberal Democrats; Labour), Henley and Thame (Liberal Democrats; Conservative), Kenilworth and Southam (Conservative; Labour), Lichfield (Labour; Conservative), Maidenhead (Liberal Democrats; Conservative), Newbury (Liberal Democrats; Conservative), North Devon (Liberal Democrats; Conservative), Ruislip, Northwood and Pinner (Conservative; Labour), Runnymede and Weybridge (Conservative; Labour), Sittingbourne and Sheppey (Labour; Conservative), South Cotswolds (Liberal Democrats; Conservative), South West Norfolk (Labour; Conservative), Spelthorne (Conservative; Labour), Thornbury and Yate (Liberal Democrats; Conservative), Yeovil (Liberal Democrats; Conservative).

**L1 lost 31** (winner; L1's call): Basildon and Billericay, Bexhill and Battle, Bognor Regis and Littlehampton, Braintree, Bromsgrove, Central Suffolk and North Ipswich, Droitwich and Evesham, East Grinstead and Uckfield, Epping Forest, Faversham and Mid Kent, Gainsborough, Grantham and Bourne, Hamble Valley, Havant, Meriden and Solihull East, North Cotswolds, North West Norfolk, Rayleigh and Wickford, Rutland and Stamford, South Suffolk, Stone, Great Wyrley and Penkridge, Torridge and Tavistock, West Suffolk, West Worcestershire, Windsor, Witham (all Conservative; Labour); Romsey and Southampton North (Conservative; Liberal Democrats); Carshalton and Wallington (Liberal Democrats; Labour); Esher and Walton, Guildford, Lewes (Liberal Democrats; Conservative).

**L2 gained 7**, all Liberal Democrat seats C called Conservative or Labour: Eastleigh, Harpenden and Berkhamsted, Hazel Grove, Henley and Thame, Maidenhead, Newbury, Thornbury and Yate.

**L2 lost 9**: Carshalton and Wallington (Liberal Democrats; Labour), Esher and Walton, Guildford, Lewes (Liberal Democrats; Conservative), Romsey and Southampton North (Conservative; Liberal Democrats), Gainsborough, North Cotswolds, South Suffolk, Torridge and Tavistock (Conservative; Labour).

## Why it failed

Read from the outputs after the score; nothing was changed.

1. **The step subtracts a constant from a gap that scales with the party's level.** It centres each party's council-minus-2019 gap with one number for every seat. But the gap is not constant. Where the Conservatives were strongest in 2019 their council share ran furthest below it: Witham 66.6% in 2019 against 43.9% on the council (gap minus 22.7 points, against a centre of minus 16.1), West Suffolk 65.8% against 41.2%. So the step cut the Conservatives by three to four points in exactly their safest seats (these inputs are from the arm's own step, recomputed with `localStrengthInputs`).
2. **Labour was there to take them.** The May 2024 polling average had Labour at 44% against 34.7% on the day, so the current arm already over-forecasts Labour by about ten points everywhere (method note, description). A few points off the Conservatives in a safe shire seat hands it to an inflated Labour. That is the source of 26 of L1's 31 losses.
3. **Seats the Liberal Democrats already held in 2019 read as weakness.** In Esher and Walton the Liberal Democrats took 45.0% in 2019 and 31.6% on the council; Guildford 39.2% and 31.5%; Lewes 43.4% and 32.7%. Their 2019 general election vote was already concentrated beyond their council vote, so council minus 2019 is negative and the step moved them down by eight to eleven points, losing three seats C had right. The signal finds new concentration (Eastleigh: 29.0% in 2019, 50.6% on the council) but treats existing concentration as decline.

The description in the method note was right that council results locate where the swing model under-forecasts the Liberal Democrats (top fifth of the gap, under-forecast by 8.4 points). The additive, centred form fixed here does not turn that into seats, because of points 1 and 3, and any step that moves shares off the Conservatives is exposed to the polling average's Labour level (point 2).

## What would be worth testing next

Ideas only, untested, and each would need its own specification committed before a run:

- **A proportional form**: move a party by its council share relative to its council average, in ratio to the 2019 share, rather than by a constant-centred difference. That addresses points 1 and 3 directly.
- **The challenger route** the brief named: leave shares alone and let the council ranking choose which progressive party the tactical overlay treats as the challenger. It cannot move a Conservative seat to Labour.
- **Coverage first**: Andrew Teale's Local Elections Archive Project files for 2021 to 2023 would fill the 36 English authorities and 20 Welsh councils with no result here, ten of them holding Liberal Democrat 2024 winners covered by less than half (method note).
- Any of these should be run with the actual 2024 national shares as well as the May average, to separate the signal from the polling average's Labour error.

A live version is not written up, because the step failed (task step 4 applied only on a pass).
