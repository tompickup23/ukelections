# Results: published 2024 seat estimates scored against the result

**Research, not for publication.** Scored once on 28 November 2026 at 23:04 UTC by `score.mjs`, under the rule in `SPEC.md` (committed as `c521723` before the score was run). Full output in `results.json`. Nothing on the site changed.

## What could be scored

One 2024 seat file is usable under its publisher's terms: Ipsos's MRP, page dated 18 June 2024, fieldwork 7 to 12 June 2024, three weeks before polling day (Ipsos, 2024). Every other file in `INVENTORY.md` was ruled out by its terms, by `robots.txt`, or because it could not be found. So the "share average" and "majority call" ensembles fixed in `SPEC.md` contain one source and give exactly Ipsos's calls. **No average of several forecasters was tested.** The figures below say what one mid-campaign MRP, and that MRP blended with the site, would have done.

## Mapping

Ipsos's workbook has 632 rows. 573 matched a repository seat by ONS code and 58 by name (the 77 repository seats without a code); one did not map: Montgomeryshire and Glyndwr (W07000102), which `data/backtests/ge-2024.json` does not hold. Ipsos has no Northern Ireland rows, so 18 Set A seats are uncovered. No seat was matched by hand.

## Seats called

Set A is all 649 seats in `ge-2024.json`; Set B is the 630 Great Britain seats in it, less Chorley.

| Source or ensemble | Set B, 630 GB seats | Set A, 649 seats | Set A, seats covered |
|---|---|---|---|
| Ipsos alone | **537 (85.2%)** | 538 | 538 of 631 |
| Share average (Ipsos only) | 537 | 538 | 538 of 631 |
| Majority call (Ipsos only) | 537 | 538 | 538 of 631 |
| Ipsos blended half and half with the site | **513 (81.4%)** | 531 | all 649 (site alone in NI) |
| Share average blended with the site | 513 | 531 | all 649 (site alone in NI) |
| Majority call blended with the site | 537 | 555 | all 649 (site alone in NI) |
| The site's back-test arm alone | **490 (77.8%)** | 508 | all 649 |

Percentages are arithmetic done here. Blended rows use the site's shares alone in the 18 Northern Ireland seats, which Ipsos does not cover (`SPEC.md`, section 7).

**Why the majority-call blend equals Ipsos.** With one source, the "fraction of sources" calling a party is 1 for Ipsos's call and 0 elsewhere, so half of it (0.5) outweighs the site's share for any other party in every Great Britain seat. It is Ipsos's call relabelled, not a real blend.

## Reconciliation with other figures

- **Ipsos against the leaderboard.** `COMPETITORS.md` records Ipsos (18 June MRP) at 538 of 631 on Peter Inglesby's leaderboard. The 631 is Great Britain less the Speaker, so it includes Montgomeryshire and Glyndwr, which Set B lacks. Ipsos's estimates there are Labour 0.3333 and Conservative 0.3319, a Labour call, and Labour won. 537 on Set B plus that seat is 538 of 631: the two counts agree exactly.
- **The site against its published figure.** The back-test arm reproduces 505 of 649 when scored the back-test's own way (the script checks this before scoring). Under `SPEC.md` it is 490 of 630 on Set B, not the 491 in `COMPETITORS.md`, because in Torridge and Tavistock the arm predicts Conservative and Labour level at 0.326 each. The back-test's sort happens to list Conservative first, and the Conservatives won; `SPEC.md` counts a predicted tie as not called, as the leaderboard does. Eastleigh is a second predicted tie (Conservative and Labour 0.297 each), wrong either way.
- **Set A for the site is lenient in Northern Ireland.** Every Northern Ireland party falls in the Other bucket, so the rule counts any site call of a Northern Ireland party as right when a Northern Ireland party won: 17 of 18 under the rule against 13 by exact party. That is why the site's Set A count is 508 rather than 505, and why Set A should not be used to compare the site with Ipsos, which has no Northern Ireland rows. Set B is the headline.

## The seats every usable source missed (Set B)

With one source this is Ipsos's 93 misses. By actual winner and Ipsos's call:

| Actual winner | Ipsos called | Seats |
|---|---|---|
| Conservative | Labour | 40 |
| Liberal Democrats | Conservative | 31 |
| Independent | Labour | 5 |
| Labour | Conservative | 4 |
| Labour | SNP | 3 |
| Conservative | SNP | 2 |
| Liberal Democrats | Labour | 2 |
| Reform UK | Labour | 2 |
| Reform UK | Conservative | 1 |
| Green Party | Labour | 1 |
| Liberal Democrats | SNP | 1 |
| Labour | Reform UK | 1 |

The full list, with the site's call beside each, is `every_source_missed_set_b` in `results.json`. Most of the misses are Conservative holds called for Labour (40) and Liberal Democrat wins called for the Conservatives (31).

## Where the site was right and the ensemble wrong (Set B)

| Ensemble | Site right, ensemble wrong | Ensemble right, site wrong | Net |
|---|---|---|---|
| Ipsos alone (and both one-source ensembles) | 19 | 66 | +47 |
| Ipsos blended with the site | 13 | 36 | +23 |

The 13 seats the blend lost that the site alone had right:

| Seat | Actual | Site | Ipsos |
|---|---|---|---|
| Basildon and Billericay | Conservative | Conservative | Labour |
| Bognor Regis and Littlehampton | Conservative | Conservative | Labour |
| Bromsgrove | Conservative | Conservative | Labour |
| Central Suffolk and North Ipswich | Conservative | Conservative | Labour |
| Chippenham | Liberal Democrats | Liberal Democrats | Conservative |
| Goole and Pocklington | Conservative | Conservative | Labour |
| Meriden and Solihull East | Conservative | Conservative | Labour |
| Na h-Eileanan an Iar | Labour | Labour | SNP |
| Salisbury | Conservative | Conservative | Labour |
| South Northamptonshire | Conservative | Conservative | Labour |
| West Suffolk | Conservative | Conservative | Labour |
| Wokingham | Liberal Democrats | Liberal Democrats | Conservative |
| Wyre Forest | Conservative | Conservative | Labour |

Ipsos alone also lost Brighton Pavilion (Green), Faversham and Mid Kent, North West Leicestershire, North West Norfolk, Suffolk Coastal and Tonbridge, which the site had right; the blend kept those six. All 19 are in `results.json`.

## Against the top of the leaderboard

On the leaderboard's own count, YouGov called 573 of 631 (90.8%) (`COMPETITORS.md`, section 3). On Set B under this rule the site's arm is 490 of 630 (77.8%), a gap of 13.0 points. Ipsos alone (85.2%) closes 7.5 points of it, about 57%; Ipsos blended with the site (81.4%) closes 3.7 points, about 28%. The seat sets differ by one seat (Montgomeryshire and Glyndwr), so these are close but not exact like-for-like figures. The arithmetic is done here.

## Limits

- One source, from mid campaign. On the leaderboard Ipsos's 18 June release shares eleventh to thirteenth place of seventeen rows with Electoral Calculus's poll of polls and the Financial Times (538 each). An average of several final releases may score differently in either direction; this study could not test one under the terms as read, and no figure for it is given.
- The site's arm is a back-test run in 2026 on pre-campaign polls with an engine designed after the result; Ipsos's file is a forecast published before the event. They are not the same kind of thing, and neither is the published product of the other.
- The blend weight (half and half) was fixed in advance and not tuned. No other weight was tried.

## Reference

Ipsos (2024) *Ipsos MRP estimates Labour could win 453 seats and the Conservatives 115*, 18 June, and data file *ipsos-mrp-2024-constituency-estimates-data.xlsx*, sheet "Constituency data". Available at: https://www.ipsos.com/en-uk/uk-opinion-polls/ipsos-election-mrp (Accessed 28 November 2026).
