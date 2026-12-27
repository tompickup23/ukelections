# UK Elections research library, December 2026, release 5

This is a private research snapshot. Start with `years.csv` for coverage, `ward_coverage.csv` for every verified English ward due in May 2027, and `ordinary_checked.csv` for the conservative English ward series. For the latest model features use `model_inputs_current.csv` and join its ward column to the id in `latest_2027.csv`. Open `elections.sqlite` with any SQLite client. It needs no connection or account.

## December review

The review starts with the 103 wards missing from release 2 and its 62 outstanding ordinary election comparisons. The two ledgers are `ward_gap_review.csv` and `history_review.csv`. The first includes sources for each boundary decision and the actual returns used for the old wards. The second includes the decision, changes and the original archive reference. The decision source is the evidence used in the review. An archive reference alone does not establish that the declaration was accessible.

| Council | Previously missing | Added to current inputs | Sensitivity only |
| --- | ---: | ---: | ---: |
| Canterbury | 16 | 16 | 0 |
| Cheshire East | 41 | 41 | 0 |
| East Riding of Yorkshire | 16 | 14 | 2 |
| Middlesbrough | 16 | 16 | 0 |
| Somerset | 14 | 8 | 6 |
| **Total** | **103** | **95** | **8** |

Release 3 brought 52 wards into the standard file. Release 4 added 26 more. Release 5 adds 17 documented inferences, taking the standard set to 4,397 of 4,405 wards covering 6,986 of 6,998 seats. See `boundary_review.csv` for each of the 51 rechecked wards, the report paragraphs, evidence, predecessors and method. Each of the 103 has a model input. For the eight in `conditional_wards.csv`, the available records leave too much uncertainty to use them in the standard file.

Of the 62 historical comparisons, council records settled 61. For St Jude, [Portsmouth’s register of terms](https://democracy.portsmouth.gov.uk/mgUserInfo.aspx?UID=140) confirms the missing election flag for Hugh Mason on 2 May 2024. His vote count is unchanged. Belvedere in Bexley relies on [civicAPI](https://civicapi.org/results/elections/71543) to corroborate the archived counts. All 62 are in the checked English series. For a stricter sample omit the single row marked `history_secondary`.

## What changed

The previous trial had 41,400 ordinary ward and date records after removing 66 county results attached to districts. The combined series has 46,351. May 2023 was the main gap. The 2023 series rose from 1,846 to 4,797. The full 2027 input builder can now read all 2,334 history fills from candidate votes, including 11 council corrections. No fill falls back to rounded baseline shares.

An older server cache reproduced the missing November Democracy Club export byte for byte, including its SHA-256. The new download adds 89 ballots across all tiers. The 1,127 changed records include metadata and ordering changes. They do not imply 1,127 count corrections. The Drive results and local archive CSVs were identical to the older local copies. The Drive LEAP file labelled 2009–2026 actually ends in 2017.

## Choosing records

- `ballots` and `candidates` contain 37,960 Democracy Club ballots and 205,659 candidate records. Join on `ballots.id = candidates.ballot`. The identifier is specific to the election and its date. `coded_ballots` adds `matched_code`, including 16,553 links to the annual archive and 1,119 additional ONS division links. The annual links require the same date, council and unique set of candidate vote counts and election statuses, including repeated votes. Keep county divisions (E58) separate from wards (E05). A missing code does not imply no election.
- `leap_annual` holds Andrew Teale's 16 annual files from 2006 to 2022, excluding 2020. It has 293,654 source rows, including unopposed records and historic codes. Keep these separate from `leap` and `drive_dc`, which overlap. The named archive years do not guarantee complete UK coverage. Do not add counts across sources.
- `ordinary_history` holds one full-slate share vector per ward code and date. Each candidate vote is counted once, including in multi-member wards. The six fractions are Conservative, Green, Labour, Liberal Democrat, Reform UK and Others. The matching stood flags distinguish absence from zero. The 62 decisions are labelled `history_council` or `history_secondary`. Ten earlier council corrections remain in `exceptions.csv` for audit. The table `history_edits` holds 12 field changes for the 62 decisions. In `reviewed_candidates`, select the reviewed vote, party, party code and elected columns. The original columns remain available. The 12 corrections and their sources are in `reviewed`. The archive and a second slate agreed on lane and vote counts for 153 repaired records, including comparisons with LEAP.
- `annual_contests` groups 61,326 named returns by date, council and ward. The four records with no ward name stay in the raw table. `annual_parties` provides the 226,430 corresponding party totals and candidate vote fractions, retaining source party labels. This includes concurrent by-elections and Scottish first preferences. Never infer a winner from a first preference share. Zero-vote unopposed returns have no shares.
- `division_history` keeps 7,846 English county results separate. It uses the 2009 and 2013 LEAP county polling days and ordinary DC returns for 2017, 2021, 2025 and 2026. Council and division names are as supplied in each source. All 1,315 returns from 2025 and 2026 match a unique division in the corresponding ONS year. For earlier years, 21 unresolved date or vote comparisons have no code and three agree on vote totals by party and candidate but need a winner check. Filter these statuses before using the series. Early codes are often missing. Do not assume continuity by name.
- `exclusions` records 12 by-elections on ordinary polling days, one wrongly assigned Lancashire by-election and two one-day duplicates removed from the prior series. The early archive does not always identify a concurrent by-election. The checked file contains 46,279 English records after filtering for English wards and applying the known exclusions.
- `by_elections` is the site's separately reconciled GB principal-council tally, 2,881 contests through 23 December. Keep STV winner records separate from vote-share analysis. `may_2026` and `nominations_2026` are distinct Drive extracts. Nominations are not results.
- `commons_1918_2019` holds 17,698 constituency records over 28 general elections. Use election and boundary set together. Preserve published codes such as 1974F and 1974O, and treat negative sentinel values as missing. `commons_2024` and `commons_2024_candidates` are the archived House of Commons Library results. `notional_2019` is on 2024 boundaries. `referendum_2016` contains counting areas. Source CSV columns are text, with blank fields stored as null.
- `features`, `matrix`, `centroids`, `lsoa_wd23`, `lsoa_wd24`, `lsoa_wd25` and `polls` supply context. The polls are the 575 entries in the December trial's GB series. The feature file's resident count is scaled by four. Use it only on the model's scale. Historical tests need date-appropriate inputs. The feature matrix includes later elections.
- `ward_list`, `wards_2027`, `redrawn_2027`, `input_coverage` and `model_inputs` describe the research targets. Join the last table's ward field to the other tables' id. `prior_for_2027` is a same-code lookup before May 2026, not a reconstruction of every route the model uses. `model_inputs.csv` contains features, no predictions. The training fit, pre-registration and public forecasts are unchanged.

## Birmingham declarations

Archived Birmingham City Council returns settled the last four disputes from 7 May 2026. The review compares each full candidate list. Links lead to dated captures of the declarations.

| Ward | Candidate | Democracy Club | Council |
| --- | --- | ---: | ---: |
| [Acocks Green](https://web.archive.org/web/20260809122412/https://www.birmingham.gov.uk/info/50385/election_2026_candidates/3196/acocks_green_ward_election_2026) | Lu O’Shea | 567 | 577 |
| Acocks Green | Sanjeev Mehta | 907 | 987 |
| [Alum Rock](https://web.archive.org/web/20260809122420/https://www.birmingham.gov.uk/info/50385/election_2026_candidates/3198/alum_rock_ward_election_2026) | Karen Jayne Strangward | 114 | 114 |
| [Bartley Green](https://web.archive.org/web/20260811125730/https://www.birmingham.gov.uk/info/50385/election_2026_candidates/3201/bartley_green_ward_election_2026) | Sheila Ann Kelly-Trow | 269 | 269 |
| [Sparkbrook & Balsall Heath East](https://web.archive.org/web/20260813175654/https://www.birmingham.gov.uk/info/50385/election_2026_candidates/3248/sparkbrook_and_balsall_heath_east_ward_election_2026) | Nowshed Abu | 663 | 643 |

## Choosing May 2027 inputs

| CSV | Wards | Seats | Use |
| --- | ---: | ---: | --- |
| `model_inputs_strict.csv` | 4,273 | 6,750 | Earlier boundary review and existing codes |
| `model_inputs_matched.csv` | 4,310 | 6,827 | Adds 37 inferences matching both published electorate columns |
| **`model_inputs_current.csv`** | **4,397** | **6,986** | Recommended for research. Adds 87 documented inferences |
| `model_inputs_sensitivity.csv` | 4,405 | 6,998 | Adds 8 scenarios covering 12 seats. Keep the evidence_route flag out of the features |

Each tier recalculates national and council standing rates across its own rows. When comparing the 4,302 wards in release 2 with the current file, only these rates for Others changed. All 4,405 targets are on the verified calendar. This designation concerns the election schedule. Boundary links have their own evidence levels. Eight unopposed wards still lack a previous vote share. Candidate availability remains an assumption until nominations. Hoylake & Meols has two seats under [article 3 of the Wirral order](https://www.legislation.gov.uk/uksi/2026/1045/made).

`model_inputs.csv` replays the trial method on the 4,397 standard rows. Its nine missing previous results include Idle & Thackley. The previous contest can be a by-election. `latest_2027.csv` separates the most recent ordinary poll from that contest. It includes **all** targets, so join to your chosen inputs on id = ward. There are 3,959 same-code results, 438 predecessor proxies and eight unopposed wards with blank shares. Among same-code results, 18 go back to 2019. Never use a future result in a historical test.

Each current tier applies nine declaration reviews and the postponed Bradford and Tamworth polls to trial features. The June polls have no comparable national standing rates, so those previous national fields are blank. See `input-check.json` for the eleven rechecked wards. The ready totals count the full sensitivity set. See current and current_seats for standard coverage. Use `council_review.csv` for the nine declaration decisions and URLs. The public baselines, historical trial files and generic engine remain separate.

### Boundary evidence

- The 306 earlier redraws include Stainsby Hill filled from Democracy Club and a Wirral seat-count correction. Existing limitations on North Yorkshire's provisional proposals and inferred splits still apply.
- For 17 further wards one old ward uniquely matches both published electorate columns, allowing half an elector for rounding the projection. For another 20 wards, whole polling districts match both totals exactly. Eight of those 20 are new in release 3, six in East Riding and two in Cheshire East. The district groups follow report descriptions and are checked for reuse. Matching totals cannot establish identical geometry.
- Of the 44 documented inferences from release 3, 36 follow the [Cheshire East scheme](https://www.cheshireeast.gov.uk/pdf/elections/electoral-review/cec-wardingproposalreport-v5-final-20240315.pdf) checked against draft and [final decisions](https://www.lgbce.org.uk/sites/default/files/2025-05/cheshire_east_final_recommendations_report_0.pdf). Paragraph 25 explains small register differences. Whole districts supply the weights. Split districts are excluded. The two Crewe East successors share a single old origin, so neither requires a division of its votes. Six Canterbury wards use [council descriptions](https://haveyoursay.canterbury.gov.uk/polling-district-review-2026) and new district counts checked against adopted changes. Two Middlesbrough wards use retained old areas, excluding the additions at Boyds and Stainsby Hall Farm.
- For documented groups with counts, the included units must reach 80% of the relevant base electorate. Weights are normalised over included units. `input_ratio` compares workbook and report counts, or covered and total new consultation counts for Canterbury. It can slightly exceed one across different vintages. It does not measure exact overlap. The cover field stays blank when overlap is unknown. Gawsworth excludes AST4, including its projected growth.
- In release 4, 20 more wards meet the count threshold. Nine use new Canterbury district counts grouped by previous ward. Greenhill uses the two original districts and omits the changed edge. The other ten use old district counts with unmeasured fragments omitted. A further six wards retain a single old origin. Changes within that origin need no estimate of the transferred vote.
- Release 5 adds 17 inferences. For those rows, `inferred_counts` records the working electorate totals by old ward. These are arithmetic reconstructions conditional on the named transfers. Retain the original values in the linked sources for verification. The `reference_units` codes identify the old wards used in the calculation, even where several districts in that ward contribute. An empty `input_ratio` on a balance means the old contributions reconcile to the total without an omission. It does not certify exact geometry.
- Middlesbrough’s 20 old and new totals balance at 99,075. The script checks all old and new totals jointly. The eight previously open cases use the linked changes, including the gains to Nunthorpe, the loss from Central and the two old Park End districts identified by the council. Other wards retain their previous inputs. In Cheshire East, Brereton and Dane Valley have opposing changes in both years. Bollington and Tytherington differ from their joint workbook base by two in both years. In East Riding, the Bridlington calculation isolates the incoming district CD. South Hunsley retains a single origin using North Ferriby and Swanland, with Welton omitted. The parish consultation reports a two-property realignment on the outer Swanland boundary.
- In Somerset, calculate Kingsdown and Bower together using the two sides of Fairfax and Bridgwater Without. Treat Burnham and Highbridge jointly. The two proposed northern splits are within the same old division. Omit 303 unresolved electors in the north and 41 at the Huntspill edge. The Highbridge South allocation reserves the amount used in the earlier Highbridge North calculation. For the two northern Yeovil divisions the schemes share the Lyde and western districts. Omit the undivided Combe contribution across the pair. The review table gives the base, reference districts, omissions and source documents for each row.
- For the eight remaining scenarios, `largest` uses one principal old ward in four cases and `equal` gives the identified old wards equal weight in four. Yeovil Central uses scheme 91 in the main submission 1155426, which includes parts of Yeovil South. The submission also contains a different South Somerset alternative. Reference units identify the old wards. They do not imply whole districts moved. In particular, the largest arm is a judgement about the main predecessor, with no measured percentage. The other 4,397 rows also use standing rates recalculated on the full 4,405 when in this file. For a standard run use the current file directly.
- To replace these assumptions, look for final district lists with electorate counts for split pieces or an authorised address-level crosswalk. A shared polling station alone cannot establish a boundary. Check the findings and references for the affected rows in `boundary_review.csv`. The references distinguish submissions, draft proposals and final decisions.
- `predecessors.csv` shows each old ward, weight, source and evidence. Old-ward votes are historical proxies. No votes on a new boundary have been observed. The model population feature uses the council ratio of scaled residents to electors for the new groups. No restricted shapefiles were used.

[Stockton's council results](https://www.stockton.gov.uk/article/23067/Election-results) agree with the secondary shares for Hartburn and Ingleby Barwick South. Hartburn polled on [22 June](https://www.stockton.gov.uk/article/10505/Stockton-on-Tees-Borough-Council-election-results). The council labels Ingleby results as awaiting confirmation. See `candidate_changes` for six count changes across Stockton and Kirklees and `reviewed_candidates.reviewed_votes` for the corrected totals. The raw DC rows are unchanged. Earlier limitations on North Yorkshire's provisional proposals and inferred electoral splits still apply.

## Unopposed wards

`unopposed_context.csv` lists the eight wards with no 2023 poll. These are separate from the eight uncertain boundaries. Three have 2019 estimates in the UKE baseline archive. Each estimate was checked against the 2019 candidate shares and the archived small-area weights. Billinghay Rural has a subsequent [by-election declaration](https://www.n-kesteven.gov.uk/sites/default/files/2023-12/Declaration%20of%20Results%20%28Billinghay%20Rural%20Ward%29.pdf). All 862 candidate votes agree with the archived candidates. The other four have no comparable context in these sources. The context columns are for research only. Keep ordinary shares blank in every unopposed case.

## Accuracy of the archived forecasts

`accuracy_2026.csv` is a retrospective check on 7 May 2026 outside London. It counts a correct call when the group with the largest forecast vote share finished first by aggregate candidate votes. The six groups include pooled Others. The measure does not score individual seats or council control. The files were already scored in earlier research and no model was refitted. These scores do not measure 2027 performance.

| Group | Contests | C2 first calls | U1 first calls | C2 mean absolute share error |
| --- | ---: | ---: | ---: | ---: |
| Wards | 1,734 | 1,217 (70.2%) | 1,037 (59.8%) | 5.16 points |
| County divisions | 426 | 270 (63.4%) | 216 (50.7%) | 4.92 points |
| Combined | 2,160 | 1,487 (68.8%) | 1,253 (58.0%) | 5.11 points |

This combines 1,940 January cases and 459 redraw cases with 239 in both. In a redraw use the rescaled parts forecast. Otherwise use the saved January C2 forecast, switching only the 134 cases missing a prior where the history experiment found one. C2 uses January polling information and its standing rule. Reconstructed U1 uses April polls and candidate lists. Only scheduled contests with a forecast from both models and a checked result count. The U1 file also has 81 Surrey contests with no C2 forecast and 20 by-elections. Outcomes use the corrected ordinary and division files, so U1 totals can differ from earlier studies. The original January C2 subset still scores 1,359 of 1,940 (70.1%) before switching routes.

Across 10,000 resamples of whole councils, the 95% interval for C2 is 66.1% to 71.7%. The paired advantage over U1 is 10.8 percentage points with a 95% interval of 7.3 to 14.3 points. The comparison spans 102 councils. These intervals describe variation across the councils in this test. The combined method was checked after the results were known. Use the original studies for the prespecified comparisons.

## Example queries

```sql
SELECT route, count(*) AS wards, sum(w.seats) AS seats
FROM input_coverage JOIN ward_list w USING(id) GROUP BY route;

SELECT id, name, council FROM input_coverage JOIN ward_list USING(id)
WHERE route LIKE 'inferred scenario %' ORDER BY council, name;

SELECT b.id, b.matched_code, c.name, c.party, c.votes, c.elected
FROM coded_ballots b JOIN candidates c ON b.id = c.ballot
WHERE b.id = 'local.stockton-on-tees.stainsby-hill.2023-05-04'
ORDER BY c.votes DESC;
```

## Sources and reproduction

Credit [Democracy Club](https://democracyclub.org.uk/data_apis/data/), [Andrew Teale, Local Elections Archive Project](https://www.andrewteale.me.uk/leap/downloads) (CC BY-SA 3.0), the House of Commons Library (CBP-8647 and CBP-10009), Electoral Commission, ONS, the named councils and the Local Government Boundary Commission for England. Earlier Stockton shares use Wikipedia (CC BY-SA 4.0). Source terms vary. Keep this working copy private. See `sources.csv` for input hashes and `SHA256SUMS` for the packaged data. The two JSON coverage files capture the archive build and model check separately.

On the original Mac use the research checkout with its existing cache link, the source folder below, the prior reviewed extracts and the raw pages. For the frozen version use the saved December archive and indexed history. A live refresh changes the vintage. The model flag leaves the tracked calendar summary alone.

```sh
# From the checkout root, for a live refresh only
node scripts/ingest-dc-historic-results.mjs --scope=2027 --model-inputs --fresh
# From research/ward-model-2026-11
L="$HOME/ukelections-research-cache/election-library-2026-12/r5"
uv run --frozen --with openpyxl python library_wards.py "$L"
uv run --frozen python election_library.py --out "$L" --drive "$L/drive01" --previous "$L/september.json"
uv run --frozen python library_check.py "$L"
uv run --frozen python library_export.py "$L"
uv run --frozen python library_verify.py "$L"
```

The r5 folder links to the frozen annual, drive01, geo, review, evidence and wards directories and the September, cases and 2022 files via r4. The checks folder holds the downloaded review material. The archive builder needs the existing research cache, including the corrected second-trial history and bridge, old ward features, annual CSVs and council evidence. Keep the linked wards/cant.xlsx workbook and the redrawn-2026-12 cache. The verifier also compares r2, r3 and r4 when available. The scripts do not download these files. The SQLite database and CSVs in the ZIP can be used independently.
