# May 2027 ward list and baselines: method, sources and first-cut results

Built 27 November 2026 by `scripts/build-wards-2027.mjs`. Data only: no page, engine or forecast reads these files yet.

- `data/identity/wards-2027.json`: the councils in scope, the wards or divisions that vote on 6 May 2027, seats up where a source gives them, and the source of each fact.
- `data/identity/wards-2027-baselines.json`: one baseline record per listed ward, with its method, the most recent by-election kept apart, and the notional validation result.

This is a first cut. Where a fact could not be established it is blank with a note. Nothing is estimated to fill a gap.

## 1. Scope

England only. Scotland (STV) and Wales are out of scope for this cut, as `docs/preregistration-2027.md` section 4 already says for the forecast.

The councils are those in `data/identity/councils-2027.json`:

- the 158 verified English councils (block `verified`);
- the 65 English councils not yet verified, as a separate block (`block: "unverified"`). Of these, the 59 that `councils-2027-cycle-evidence.json` marks `due_by_cycle` have their wards listed. The 6 marked `not_due_by_cycle` are recorded with the reason and no wards: Adur, Hastings, Huntingdonshire, South Cambridgeshire, Stroud and Worcester.

Nothing in the unverified block should be treated as confirmed that the council votes in 2027.

## 2. Sources

| Key | Source | Retrieved | Used for |
|---|---|---|---|
| `wd26` | ONS, Wards (May 2026) Boundaries UK BGC, as committed in `data/geography/wd26-bgc.geojson` | in repo | The current ward set for each council |
| orders | legislation.gov.uk: every UK Statutory Instrument titled "(Electoral Changes) Order" made in 2023, 2024, 2025 and 2026 (103 orders). Article 1 of each; the whole order for the 52 that change an in-scope council's wards in 2024 or later | 27 November 2026 | Which councils are redrawn for 2027, the new wards and councillors, small boundary transfers, and who retires in 2027 |
| `dc2027` | Democracy Club Candidates API, results endpoint: every local result, any year, for the councils in `councils-2027.json`. Built on vps-main on 16 November 2026 by `scripts/ingest-dc-historic-results.mjs --scope=2027` (snapshot `dc-historic-results-2027-955d88d58a38`) and copied read-only from there (credit Democracy Club; licence not yet confirmed) | 16 November 2026; copied 27 November 2026 | 2023 ordinary results and winners for the councils elected whole in 2023; by-elections |
| `dc` | Democracy Club ward results, England 2016 to April 2026. Drive library: `DOGE/Elections & Demographics/01 Election results (ward, 2016-2026)/ward_results_2016-2026_candidates.csv` (credit Democracy Club; licence not yet confirmed) | copied 27 November 2026 | 2022 to 2024 ordinary results; by-elections to April 2026; the notional validation |
| `may2026` | `data/results/may-2026/local-and-mayor.merged.json`, joined to ONS codes by `data/identity/wards-may-2026.json` | in repo | May 2026 ordinary results, the same actuals the yardstick uses |
| `leap2022` | Andrew Teale, Local Elections Archive Project, all local election results for 2022, `https://www.andrewteale.me.uk/2022/leap-2022-05-05.zip` (CC BY-SA) | 27 November 2026 | 2022 results |
| `leap2019` | The same archive, 2019, `https://www.andrewteale.me.uk/2019/leap-2019-05-02.zip` | 27 November 2026 | 2019 context only, and 2019 winners for seats up |
| `appends` | `data/history/byelection-appends.json` | in repo | By-elections since May 2026 |
| lookups | ONS LSOA (2021) to ward best-fit lookups for the 2023, 2024 and 2025 ward sets, and LSOA population-weighted centroids. Drive library: `03 Geography and lookups/`. The 2022 lookup is `data/features/lsoa21-to-ward.json` | copied 27 November 2026 | The notional method and its validation |

Each output's `inputs` block records the sha256 of every input file. The build refuses the `dc2027` file unless the sha256 of its `results` array is the hash its own snapshot recorded on 16 November (`955d88d5...`, also in `councils-2027-baselines.json`). Inputs from outside the repo sit in `.cache/wards-2027/` (gitignored); section 9 says how to get them back.

robots.txt was read before each web fetch. legislation.gov.uk allows these paths with a five-second crawl delay, which the fetch script keeps. Andrew Teale's site disallows only its upload pages. `candidates.democracyclub.org.uk` disallows everything (`Disallow: *`), so nothing was fetched from it for this work; the `dc2027` file is the one Tom's own pipeline built on 16 November. See section 10.

## 3. The ward list

For each council:

1. **Redrawn for 2027.** Some Electoral Changes Orders say in their explanatory note that they replace the council's wards (or divisions) with new ones "for the purpose of elections held on or after the ordinary day of election of councillors in England in 2027". For those councils, the wards are the names in the order's Schedule 1. The councillors are the numbers there, or the order's uniform rule ("the number of councillors to be elected for each ward is one"). These wards are `boundaries: "new"` and have no ONS code yet. The ward count must equal the count in the order's note, or the council is left `unknown`. Ten verified councils:

   | Council | Order | Wards | Councillors |
   |---|---|---|---|
   | Canterbury | SI 2025/141 | 24 | 40 |
   | Cheshire East | SI 2026/55 | 47 | 82 |
   | Cumberland | SI 2026/1166 | 55 | 55 |
   | East Riding of Yorkshire | SI 2026/53 | 28 | 67 |
   | Middlesbrough | SI 2025/1345 | 20 | 46 |
   | North Yorkshire | SI 2026/1046 | 87 divisions | 89 |
   | Somerset | SI 2026/1047 | 93 divisions | 96 |
   | Stockton-on-Tees | SI 2023/1342 | 27 | 56 |
   | Westmorland and Furness | SI 2026/296 | 35 | 65 |
   | Wirral | SI 2026/1045 | 22 | 66 |

2. **Small transfers in 2027.** Five orders made at a council's request move a parish-led area between named district wards from 2027: Teignbridge (SI 2024/1194), Uttlesford (SI 2024/597) and Wealden (SI 2024/435), and in the unverified block Mid Devon (SI 2024/1373) and Derbyshire Dales (SI 2024/484). The council keeps its May 2026 wards; the 11 named wards are marked `altered_2027`.

3. **Everyone else.** The May 2026 ONS wards for the council (`boundaries: "current"`). No order made since 2023 changes them for 2027.

Wards that an order says elect nobody in 2027 are left out of the list and recorded on the council under `wards_not_voting_2027`: Hanslope and New Bradwell (Milton Keynes, SI 2025/1237, Schedule 2) and St John's (Tunbridge Wells, SI 2024/2, Schedule 2).

### Seats up per ward

The figures in this section are the first cut's. Section 11 corrects them (nine councils counted three seats a ward where one is up) and gives every ward a source or a reason for its blank; read the counts there.

Every figure carries a `seats_up_basis`:

| Basis | Rule | Verified wards |
|---|---|---|
| `elected_2023_same_ward` | Winners at the 2023 ordinary poll in the same ward, whose four-year terms end in 2027 | 2,677 |
| `order_retirement_2027` | The order that drew the current wards says how many of each ward's councillors retire in 2027. This covers 28 councils, all redrawn for 2024 or 2026. Most orders say "one is to retire ... in 2027" of three; Milton Keynes and Tunbridge Wells give a table | 513 |
| `order_schedule_all_out` | Councillors per ward in the 2027 order; all-out council | 438 |
| `elected_2019_same_ward_code` | All-out council: winners in the same ONS ward code in 2019. Kept only where the council's wards then sum exactly to the sourced total in `councils-2027.json` | 15 |
| `blank_total_mismatch` / `blank_2019_unreconciled` | A figure was found but did not reconcile, so it is withheld | 18 |
| null | Not established | 35 |

In councils elected in parts, 28 wards carry `may_not_vote_2027: true`. Each has no 2023 contest on record, although the council's other wards have one. Either the ward skips 2027 in the council's cycle or the record is missing; this cut cannot tell which.

## 4. Baselines

Shares are full-slate party shares, the convention of `scripts/score-may-2026-like-for-like.mjs`: every candidate's votes summed by party, over all votes cast in the ward. "Labour and Co-operative Party" counts as Labour, as in `local-and-mayor.merged.json`. Each baseline also carries `pooled` shares (Reform UK, Labour, Conservative, Liberal Democrats, Green Party, Others).

| Method | Rule |
|---|---|
| `same_ward` | The ward's own last ordinary result on the same boundaries, with date, ballot id, source and candidate row count. For an all-out council it must come from the year of the council's last ordinary poll or later, so an older result is never passed off as current. |
| `renamed` | An explicit old-to-new mapping from a source. None was found in this cut. |
| `notional` | Old wards' results carried to the new ward by the 2021 LSOAs they share. The weights are kept in `notional.weights` (old ward, LSOA count, weight). Used only when at least 80% of the new ward's LSOAs fall in old wards with a result. |
| `none` | No baseline, with a note saying why. |

`same_ward` joins by ONS code. A ward that holds no LSOA centroid is missing from ONS's best-fit lookups, so its result cannot join by code. For an all-out council, the 2023 result then joins by ward name inside the council (`joined_by: "ward_name_in_council"`; 7 wards). This is safe because such a council has had no ordinary poll since 2023, and an order only takes effect at one.

By-elections are never a baseline. `last_by_election` holds the most recent principal-council by-election in the ward on its current boundaries (294 verified wards have one).

`fallback_2019` is context only and never a baseline. Where a ward has no baseline, it holds the ward's 2 May 2019 result on the same ward code, or that result carried to it by LSOAs from the 2019 wards. It is eight years old by polling day.

LSOAs are counted, not weighted by population. LSOAs are built to hold 1,000 to 3,000 people, so the count is a rough proxy for population. Every LSOA is assigned whole to one ward (best fit).

### A 2026 lookup had to be built

ONS best-fit lookups on hand stop at the 2025 ward set. `scripts/wards-2027-lsoa-to-wd26.mjs` builds the May 2026 one the way ONS builds best-fit lookups: each LSOA goes to the ward holding its population-weighted centroid. Over wards unchanged between the 2025 and 2026 sets, it agrees with ONS's own 2025 lookup on 30,693 of 30,800 LSOAs (99.65%). Five of 33,755 English LSOAs fall outside every generalised ward boundary and are unplaced.

## 5. Validation of the notional method

The notional method was tested on boundary changes that already happened, against the result the new wards actually produced. The script is `scripts/wards-2027-validate-notional.mjs`, and the result is stored under `notional_validation`. The validation uses the Drive results file only.

- **2023 to 2024:** 12 councils redrawn for 2024 (Basildon, Brentwood, Cannock Chase, Dudley, Epping Forest, Harlow, Havant, North Tyneside, Redditch, Stevenage, Tunbridge Wells, Wokingham).
- **2024 to 2026:** 17 councils redrawn for 2026 (Barnsley, Bradford, Calderdale, Coventry, Gateshead, Kirklees, Milton Keynes, Newcastle upon Tyne, Sandwell, Sefton, Solihull, South Tyneside, Sunderland, Swindon, Thurrock, Wakefield, Walsall).

A notional baseline is a year or two older than the result it is scored against, so its raw error mixes geography with movement in opinion. It is compared with two benchmarks:

- `same_ward` on councils whose wards did not change over the same years: the error a perfect carry would still have;
- the council shortcut, which gives every new ward the council-wide result.

"Adjusted" adds the council's own actual change between the two years first, which leaves the geographic error.

MAE is the mean absolute error over the six pooled groups, in percentage points. "Leader" is the share of wards where the baseline's top party topped the poll.

| Pair | Method | Wards | MAE raw | MAE adjusted | Leader raw | Leader adjusted |
|---|---|---|---|---|---|---|
| 2023 to 2024 | notional, redrawn wards | 169 | 4.4 | 4.1 | 85.2% | 85.8% |
| | council shortcut, same wards | 169 | 7.7 | 7.5 | 54.4% | 58.0% |
| | same ward, unchanged councils | 1,036 | 4.6 | 4.3 | 82.2% | 83.0% |
| 2024 to 2026 | notional, redrawn wards | 367 | 13.3 | 5.1 | 38.1% | 67.8% |
| | council shortcut, same wards | 367 | 14.7 | 6.9 | 20.2% | 56.4% |
| | same ward, unchanged councils | 919 | 13.4 | 5.2 | 42.9% | 66.4% |

**Reading.** Carried by shared LSOAs, a redrawn ward's baseline is about as good as an unchanged ward's own result over the same years (4.4 against 4.6 points; 5.1 against 5.2 adjusted). It is clearly better than the council shortcut, which the 26 November diagnosis found made no-baseline wards worse. The large raw errors for 2024 to 2026 come from the movement in opinion between those years, which no baseline method can know; adjusted, both fall to about 5 points. The method is fit to use for 2027 wherever new wards have an ONS or LGBCE boundary to place LSOAs in.

Limits of the test:

- The notional and same-ward rows are scored on different councils.
- In the redrawn councils the 2024 and 2026 polls were whole-council elections, while the earlier polls were mostly by thirds, so slate size differs.
- Councils only partly redrawn (15 and 17) were left out.

The brief's other design, rebuilding unchanged wards from LSOA weights, is reported as a sanity row only. With best-fit lookups an unchanged ward is rebuilt from exactly its own LSOAs, so it reproduces its own result (the rows match `same_ward` to the third decimal) and tests nothing beyond the lookup.

**Where it cannot be used yet.** The 438 wards in the ten councils redrawn for 2027 have no ONS boundary, so there are no LSOAs to place. They stay `none` until the LGBCE final recommendation boundaries are loaded (section 8).

## 6. Summary

From `wards-2027.json` `summary` (printed by the build):

| | Verified | Unverified (flagged) |
|---|---|---|
| Councils | 158 | 65 (59 listed, 6 not due) |
| Wards listed | 3,696 | 1,170 |
| of which new boundaries for 2027 | 438 (10 councils) | 0 |
| of which altered by a small transfer | 7 | 4 |
| Baseline `same_ward` | 3,233 | 1,159 |
| Baseline `renamed` | 0 | 0 |
| Baseline `notional` | 1 | 0 |
| **No baseline** | **462** | **11** |
| Wards with seats up known | 3,643 (6,083 seats) | 1,150 (1,824 seats) |
| Wards with a by-election on current boundaries | 294 | 124 |

Verified baselines by year of result: 2,168 from 2023, 33 from 2024 and 1,033 from May 2026.

The one notional baseline is Idle and Thackley (Bradford). Its May 2026 result is missing from the merged results file, so the 2023 wards are carried to it.

**Where the 462 gaps are.**

- 438 are the new wards above.
- The other 24 are single wards in 13 councils elected whole in 2023 that have no 2023 ballot in either Democracy Club file. A ward returned unopposed has no votes and no result to record, which is the likely reason for most of them; this has not been checked ward by ward.

The 93-council gap that `docs/preregistration-2027.md` section 4 named is closed for every council whose wards are current.

## 7. Reconciliation

| Count | Councils | Seats |
|---|---|---|
| `councils-2027.json`, English verified | 158 | 3,643 sourced, for 81 councils |
| This file, English councils listed | 217 (158 verified, 59 unverified due by cycle) | 7,427 known, for 197 councils; 20 councils unknown |
| Rivals' published English total, as given in the brief | 215 | 7,554 |

The differences are not forced into agreement:

- **Councils, 217 against 215.** This file lists every council that `councils-2027-cycle-evidence.json` says is due by cycle, verified or not. Rivals' list was not fetched, so which two councils differ is not established. The first place to look is the 59 unverified councils, where the cycle evidence file names four disputed earlier.
- **Seats, 7,427 against 7,554.** 7,427 counts only councils with a sourced or fully reconciled seat figure. The 20 councils without one are Crawley, East Lindsey, Eastleigh, Hyndburn, Kingston upon Hull, Lichfield, Mid Devon, North Devon, Pendle, Peterborough, Ribble Valley, Rugby, Sheffield, South Hams, St Albans, Staffordshire Moorlands, Tunbridge Wells, West Devon, West Oxfordshire and Worthing. Most are councils elected in parts with one or two wards whose 2027 seat is not established. Their seats would add to the 7,427, but this file cannot say by how many, nor whether the result would match 7,554.
- **Against `councils-2027.json`.** Its 3,643 sourced seats are inside the 7,427. In 71 verified councils, the per-ward seats sum exactly to its sourced total. Two councils differ; see section 10.

## 8. Gaps and next steps

1. **Boundaries for the 438 new wards.** The notional method is validated but needs the LGBCE final recommendation boundaries for the ten redrawn councils, or ONS's May 2027 ward layer when it is published. Until then these wards have no baseline. The old wards' results are all on hand to carry once the boundaries are loaded.
2. **24 single-ward gaps** in councils elected whole in 2023, probably wards returned unopposed. Each council's 2023 declaration settles it.
3. **The 28 `may_not_vote_2027` wards** and the 35 wards with no seat figure need each council's cycle checked. Each council's notice of election, due by late March 2027, settles both.
4. **The unverified block** needs each council's order or own page, as section 4 of the pre-registration says.
5. **The validation could be rerun** on the 2027-scope export, which covers more councils than the Drive file. Not done in this cut.

## 9. Rebuilding

```bash
node scripts/wards-2027-fetch-orders.mjs        # legislation.gov.uk, 5 s between requests
node scripts/build-wards-2027.mjs               # writes both files and prints the summary
node scripts/wards-2027-fetch-retirement-orders.mjs   # nine 2022/2023 orders (section 11)
node scripts/wards-2027-fetch-leap2023.mjs      # LEAP 2023 council pages (section 11)
node scripts/wards-2027-seats-up.mjs            # the seats pass; must follow every build
node scripts/wards-2027-seats-up.mjs --check    # exit 1 if the pass would change the file
npx vitest run tests/wards-2027.test.mjs
```

`build-wards-2027.mjs --check` compares against the first cut alone, so it reports a difference once the seats pass has run. Rebuild, then rerun the pass.

Copy these inputs into `.cache/wards-2027/` first:

- **The 2027-scope Democracy Club export,** read-only from vps-main, where it was built on 16 November 2026. The build checks its hash:

  ```bash
  scp vps-main:/tmp/uke-2027-ingest/data/history/dc-historic-results-2027.json .cache/wards-2027/
  ```

  That copy sits under `/tmp` on the server and may not survive a reboot. Rerunning `node scripts/ingest-dc-historic-results.mjs --scope=2027` would rebuild it, but the API now needs a key, and a fresh fetch would carry a different hash.
- **The Drive files:**

  ```bash
  rclone copyto "doge:DOGE/Elections & Demographics/01 Election results (ward, 2016-2026)/ward_results_2016-2026_candidates.csv" .cache/wards-2027/ward_results_2016-2026_candidates.csv
  ```

  and likewise `lsoa21_to_ward_wd23.csv`, `lsoa21_to_ward_wd24.csv`, `lsoa21_to_ward_wd25.csv` and `lsoa21_population_weighted_centroids.csv` from `03 Geography and lookups/`.
- **The two LEAP CSVs,** unzipped from the URLs in section 2.

Check each file against the sha256 in the output's `inputs` block.

## 10. For Tom: errors found and things to check

- **Somerset seats in `councils-2027.json`.** It gives 110 seats up. The Somerset (Electoral Changes) Order 2026 (SI 2026/1047) replaces the divisions from 2027 with 93 divisions and 96 councillors (90 single-member, three two-member). 110 looks like the council's size before the order. Not edited here.
- **North Yorkshire.** `councils-2027.json` leaves seats blank; SI 2026/1046 gives 87 divisions and 89 councillors from 2027.
- **Cambridge.** Its 2023 winners sum to 16 against 14 seats up in `councils-2027.json`. Per-ward seats are withheld until that is checked.
- **Tunbridge Wells.** The May 2026 ONS layer and the May 2026 ballots carry a ward "Rural Tunbridge Wells" (E05015805) that is not in SI 2024/2, whose Schedule 1 has "Goudhurst, Lamberhurst & Horsmonden" instead. It looks like a later renaming, but no source for that is on hand, so its 2027 seat is left blank.
- **The 2027-scope export is only in `/tmp` on vps-main** (`/tmp/uke-2027-ingest/`). It is now the main source for 2,688 baselines. It may be worth keeping somewhere durable.
- **Access.** At Tom's instruction on 27 November 2026, the export was read from vps-main with `ssh ls`, `find`, `sha256sum` and one `scp` copy. Nothing on the server was changed.
- **A disclosure.** While checking whether Democracy Club could be read, two requests were sent to `candidates.democracyclub.org.uk`: one results API call, which returned 401, and one CSV export. They went in the same command that first read its robots.txt, which disallows all paths. Nothing from either response was kept or used.

## 11. Seats up: the second pass (13 December 2026)

`scripts/wards-2027-seats-up.mjs` runs after the build and rewrites `wards-2027.json` in place. When first written it changed no other file; since section 12 it also writes the baselines. The rules are in `scripts/lib/wards-2027-seats.mjs`. Every ward now carries:

- `cycle`: its council's cycle (`all_out`, `thirds` or `halves`). Council rows carry `cycle_code` and `cycle_source`. For verified councils the source is `councils-2027.json`. For the seven unverified councils with no stored cycle (Bolsover, Braintree, Dartford, East Hampshire, East Staffordshire, Tewkesbury, Wychavon) it is `councils-2027-cycle-evidence.json`, where Democracy Club's results show a whole-council poll in 2019 and in 2023. No council in scope elects by halves: Adur and Hastings do, and neither is due in 2027.
- `seats_up_source`: where the figure came from (a Democracy Club ballot id, an order's title, URL and quote, or a LEAP page). Where seats up is null it is null too, and `seats_up_null_reason` and `seats_up_null_note` say why.

### New sources

| Key | Source | Retrieved | Used for |
|---|---|---|---|
| `orders2023` | legislation.gov.uk: the Electoral Changes Orders that redrew Bolton (SI 2022/964), Oldham (SI 2022/778), Southampton (SI 2023/204), Stockport (SI 2022/1135), Tameside (SI 2022/661), Trafford (SI 2022/1375), West Lancashire (SI 2022/1179), Wigan (SI 2022/1372) and Wolverhampton (SI 2022/967) for a whole-council poll in 2023. Read into `data/identity/wards-2027-retirement-orders-2023.json` with the quoted article and each order's hash | 13 December 2026 | Seats up in those nine councils |
| `leap2023` | Andrew Teale, Local Elections Archive Project, one results page per council for 4 May 2023 (CC BY-SA 3.0). Read into `data/identity/wards-2027-leap-2023.json`: each ward polled, its seats, LEAP's note, and whether it was returned unopposed. 85 councils: every council in scope that elects by thirds except City of Lincoln, plus the all-out councils with a blank ward. Twelve councils (City of Lincoln and eleven all-out) link from LEAP's 2023 index to their own results pages, which were not read | 13 December 2026 | A second source for every 2023 figure in a council elected in parts; unopposed wards; casual vacancies |

legislation.gov.uk's robots.txt sets a five-second crawl delay, which the order script keeps. LEAP's robots.txt disallows only its upload pages and sets no delay; the script waits three seconds anyway. Neither script refetches a cached page.

### What changed

1. **Nine councils had three seats a ward up where one is.** Each held a whole-council poll on new wards in 2023 and returns to thirds. Each order says (article 4(3) in Bolton's) that of the councillors elected for a ward in 2023, one is to retire in 2024, one in 2026 and one in 2027. The first cut counted all three 2023 winners as up in 2027: 534 seats over 178 wards, now 178. Basis `order_retirement_2027`.
2. **Thirteen wards that filled two seats in 2023 in a council elected in parts.** LEAP names the councillor the second seat replaced (Manchester, Ardwick: "Resignation of Bernard Priest"). A councillor elected to a casual vacancy holds office only until the predecessor would have retired (Local Government Act 1972, s.90), and in a council electing by thirds that is 2024 or 2026, not 2027. So one seat is up. Basis `elected_2023_less_casual_vacancy`. This settles Cambridge, which section 10 flagged: its 2023 winners summed to 16 because Castle and Coleridge each filled a vacancy, and its 14 wards now match the 14 seats in `councils-2027.json`.
3. **Five wards returned unopposed in 2023**, which Democracy Club's results do not hold: Alston and Hothersall (2 seats), Bowland, and Clayton-le-Dale and Salesbury in Ribble Valley; Bourne Vale in Lichfield; Ipstones in Staffordshire Moorlands. Basis `elected_2023_unopposed`.
4. **Liverpool, Waterfront North** has a 2023 poll in LEAP that is not in Democracy Club's file. Basis `elected_2023_leap_only`.

Of the 701 thirds wards that keep `elected_2023_same_ward`, 690 have a LEAP record and all 690 agree with Democracy Club on the seats filled; the other 11 are City of Lincoln's. In all-out councils, 64 councils' ward seats sum to the council size that `councils-2027.json` sources, and none differs.

### Counts after the pass

| | Verified | Unverified (flagged) |
|---|---|---|
| Councils with wards listed | 158 | 59 |
| Wards | 3,696 | 1,170 |
| of which all-out / thirds | 2,628 / 1,068 | 801 / 369 |
| Wards with seats up known | 3,662 (was 3,643) | 1,151 (was 1,150) |
| Seats up on those wards | 5,742 (was 6,083) | 1,819 (was 1,824) |
| Wards with seats up null | 34 | 19 |

Councils elected in parts: 82 councils, 1,437 wards, 1,405 seats up, 32 wards blank.

Section 7's reconciliation becomes 7,208 seats known for 200 councils, with 17 unknown (was 7,427 for 197). The fall is the nine councils above. Cambridge, Ribble Valley and Liverpool became complete.

### Why the 53 blank wards are blank

| Reason | Wards | Meaning |
|---|---|---|
| `no_2023_poll_in_either_source` | 27 | Thirds council; neither Democracy Club nor LEAP has a 2023 poll in the ward. Usually a ward with fewer councillors skipping this year of the cycle (West Oxfordshire 10, Hyndburn 4). Probably not voting in 2027, but not set to zero. |
| `no_2023_result_on_hand` | 12 | All-out council; no 2023 result in Democracy Club, and LEAP links the council to its own results page, which was not read. Probably unopposed. |
| `withheld_2019_unreconciled` | 9 | All-out council (East Lindsey 7, North Devon 1, West Devon 1); the 2019 figure cannot be checked against a sourced total. |
| `ward_code_newer_than_2023` | 3 | St Albans (Marshalswick East and Jersey Farm; Marshalswick West) and Sheffield (Stocksbridge and Upper Don). The ward's ONS code is newer than 2023, so the 2023 winners cannot be read as this ward's. |
| `ward_not_in_order` | 1 | Tunbridge Wells, Rural Tunbridge Wells (section 10). |
| `only_casual_vacancy_2023` | 1 | West Oxfordshire, Ducklington: its only 2023 contest filled a vacancy, so it probably has no seat due in 2027. |

Each council's notice of election, due by late March 2027, settles all of them. The 12 `no_2023_result_on_hand` wards could be settled sooner from each council's 2023 declaration.

### Tests

`tests/wards-2027.test.mjs` now also checks that every ward has a cycle and either a source or a stated reason; that no ward puts up more seats than it filled in 2023, and none more than one in a council elected in parts; that Democracy Club and LEAP agree wherever both hold the 2023 poll; that each council's ward seats sum to its own totals and no all-out council differs from its sourced size; that each thirds council with a sourced size puts within one seat of a third of it up (St Albans and Worthing are short by exactly their blank wards, and are listed); and that the nine councils carry one seat a ward from their orders.

### Not changed, for Tom

- **PR 219's research dry run** (`data/forecasts/research/wards-2027-dryrun.json`, `research/ward-model-2026-11/v2027_*`) read the first-cut seats, so its seat totals count three seats a ward in the nine councils. Its defended-seat rule for `order_retirement_2027` takes the lowest-polling May 2026 winners, which does not fit these councils: the 2027 retiree is the 2023 winner with the most votes (Bolton's order, article 4(4)). It is unpublished research; rerun it before using its seat totals.
- No page reads `wards-2027.json`, so nothing on the site changes.

## 12. Calendar, corrections and checks (26 December 2026)

`scripts/lib/wards-2027-corrections.mjs`, called by `scripts/wards-2027-seats-up.mjs`, brings both files into line with `councils-2027.json` and applies `data/identity/wards-2027-corrections.json`, where every correction is listed with its page, quote and date read. The pass now also writes the baselines file. Rerun it when either input changes:

`node scripts/wards-2027-seats-up.mjs --history=<Democracy Club results file>`

**Why the files were amended, not rebuilt.** The full build reads `dc-historic-results-2027.json` (results sha256 `955d88d5...`). That export is no longer on vps-main or on the Mac that ran the build, and nor are the cached orders and lookups. A rebuild would have lost sourced results.

### Before and after

| | Before | After |
|---|---|---|
| English councils verified | 158 | 194 |
| English councils not verified | 65 (59 with wards listed) | 29 (23 with wards listed) |
| Wards listed in verified councils | 3,696 | 4,405 |
| Wards listed in unverified councils | 1,170 | 432 |
| Wards with seats up blank, both blocks | 53 | 0 |
| Seats up, verified councils | 5,742 | 6,999 |
| Seats up, unverified councils | 1,819 | 597 |
| Wards with no baseline, outside the ten redrawn councils | 35 | 34 |

The list is 29 wards shorter because those wards have no seat due in 2027. They are named on their council's row, in `wards_not_voting_2027`.

### Councils moved to verified: 36

**17 from the public calendar**, which verified them after the list was built: Basingstoke and Deane, Blackpool, Dartford, Exeter, Harborough, Hart, Mid Sussex, Newark and Sherwood, North Devon, North Lincolnshire, Peterborough, South Gloucestershire, South Norfolk, Southend-on-Sea, Stoke-on-Trent, Tendring, Winchester.

**19 from a page read for this work** that says elections take place in 2027: Braintree, East Staffordshire, Erewash, Fylde, Lichfield, Malvern Hills, Mid Devon, Norwich, Oadby and Wigston, Rugby, Rushmoor, South Hams, Stratford-on-Avon, Tewkesbury, Thanet, Watford, West Devon, Windsor and Maidenhead, Wyre. Eighteen are the council's own page. Thanet's is the Local Government Boundary Commission for England's page on its review of the district's wards. Wyre's is the weakest: it is undated and does not name the council. These 19 are not yet in the public calendar, so `/elections/2027/` does not list them as verified.

### Councils still not verified: 29

- **Only a term of office ending in 2027 (9):** Bury, Halton, Hartlepool, Knowsley, Pendle, Portsmouth, Reading, Sheffield, Slough. A term record is not an election notice, the rule the public calendar already uses.
- **The council's site refused automated reading (7):** Blackburn with Darwen, Bolsover, East Lindsey, Great Yarmouth, Lewes, Swale, Wychavon. A person needs to open the page.
- **A page that does not settle it (7):** Broxbourne, Colchester, Crawley, Derbyshire Dales, East Hampshire, Three Rivers, Welwyn Hatfield.
- **No sign of a 2027 election (6, no wards listed):** Adur and South Cambridgeshire say they have none; Hastings, Huntingdonshire, Stroud and Worcester give a cycle or terms that point to another year.

### Sample check of the May 2023 baselines

2,958 baselines dated 2023, outside the ten redrawn councils, were put in a random order (seed 20261226) and the first 330 looked up on their council's own page. 98 could be read. The rest were PDF or social media links, which were not opened, or pages that refused automated reading, so the sample leans towards councils that publish results as web pages.

| Result | Wards |
|---|---|
| Same votes for every party | 90 |
| Every listed candidate agrees, but the page omits one | 2 |
| Differ by one or two votes (all Stratford-on-Avon) | 4 |
| Differ by 28 votes, under one point (Borough Green and Platt) | 1 |
| Differ by more than one point (Oadby Brocks Hill) | 1 |

The rate of material error is 1 in 98 (1.0%), under the 2% limit set for this check. Counting any difference at all it is 6 in 98 (6.1%). Four of the 98 are Blackpool wards, checked against the council's figures as already held in `data/results/blackpool-2023.json`. The cause at Oadby Brocks Hill is known: the council first published lower figures and its Returning Officer later corrected them.

A wider check compared all 1,015 baselines in councils whose 2023 results LEAP hosts: 997 were identical, 12 differed slightly and 6 by more.

### Baselines corrected or added: 12

Each uses the council's published votes and has a second source. LEAP agrees on eight: Blackpool Waterloo; Great Yarmouth Nelson; Medway Watling; and Moordown, Newtown and Heatherlands, Redhill and Northbourne, Westbourne and West Cliff, and Winton East in Bournemouth, Christchurch and Poole. For four the second source is Wikipedia, which is weaker because it may copy the council: Ashfield Jacksdale and Westwood (added; there was no result), Mansfield Lindhurst, Oadby Brocks Hill, and Borough Green and Platt in Tonbridge and Malling.

### Found but not changed

One source only, so left as they were: Brighton and Hove (Hanover and Elm Grove, Hollingdean and Fiveways, Wish), Central Bedfordshire Stotfold, North Lincolnshire (Ashby Central, Axholme Central), Tendring (Dovercourt Tollgate, St James, Weeley and Tendring) and the four Stratford-on-Avon wards. In Redcar and Cleveland, Loftus, LEAP differs but the council's page agrees with ours.

### Seats and wards with no past result

- Of the 53 blanks, 24 now have a figure and 29 wards have no seat due. Ten of the 29 rest on LEAP alone (Eastleigh Botley, four in Hyndburn, two in Kingston upon Hull, Crawley Tilgate, two in Rugby); the rest on councillors' terms or an order.
- Seven wards outside the ten redrawn councils had no past result of any kind. All seven were returned unopposed in 2023, so there are no votes to find. LEAP does hold a 2019 vote for Fulstow (East Lindsey), added as context.
- Of the 34 wards still without a baseline, 29 were unopposed in 2023 and say so in their note. The other five are not proven: Kelsey Wold (West Lindsey) and Castle, Glen, Lincrest and Morton (South Kesteven).

## 13. Archive recovery and Wirral, 26 December 2026

The September server page cache still held all 37,871 Democracy Club records. Filtering those in the original order and restoring the metadata from the tracked council summary reproduced the November file's SHA-256 and the hash of its results array exactly. The original export and seven other files (Drive results, three ward lookups, centroids and two LEAP files) are back in the Mac's ignored `.cache/wards-2027`, checked against the eight hashes in the committed baseline inputs. This does not restore the whole archive of statutory instruments.

The separate December model file is generated with `node scripts/ingest-dc-historic-results.mjs --scope=2027 --model-inputs`. Use the original cache for reproducing the seat list. See [the research library](../research/ward-model-2026-11/ELECTION_LIBRARY.md) for the current archive, inputs, exclusions and private local files.

[Wirral's 2026 order, article 3](https://www.legislation.gov.uk/uksi/2026/1045/made) gives Hoylake & Meols two councillors. The parser missed the words “in relation to which” and gave it the general rule of three. The 22 wards therefore elect 65 councillors. The verified ward list now contains 6,998 seats in 4,405 wards. Earlier trial files and the public calendar remain as recorded.
