# UK Elections research library, 26 December 2026

This is a private research snapshot. Start with `years.csv` for coverage, `ward_coverage.csv` for every verified English ward due in May 2027, and `ordinary_checked.csv` for the conservative English ward series. For the latest model features use `model_inputs_current.csv` and join its ward column to the id in `latest_2027.csv`. Open `elections.sqlite` with any SQLite client. It needs no connection or account.

## What changed

The previous trial had 41,400 ordinary ward and date records after removing 66 county results attached to districts. The combined series has 46,351. May 2023 was the main gap. The 2023 series rose from 1,846 to 4,797. The full 2027 input builder can now read all 2,334 history fills from candidate votes, including 11 council corrections. No fill falls back to rounded baseline shares.

An older server cache reproduced the missing November Democracy Club export byte for byte, including its SHA-256. The new download adds 89 ballots across all tiers. The 1,127 changed records include metadata and ordering changes. They do not imply 1,127 count corrections. The Drive results and local archive CSVs were identical to the older local copies. The Drive LEAP file labelled 2009–2026 actually ends in 2017.

## Choosing records

- `ballots` and `candidates` contain 37,960 Democracy Club ballots and 205,659 candidate records. Join on `ballots.id = candidates.ballot`. The identifier is specific to the election and its date. `coded_ballots` adds `matched_code`, including 16,553 links to the annual archive and 1,119 additional ONS division links. The annual links require the same date, council and unique set of candidate vote counts and election statuses, including repeated votes. Keep county divisions (E58) separate from wards (E05). A missing code does not imply no election.
- `leap_annual` holds Andrew Teale's 16 annual files from 2006 to 2022, excluding 2020. It has 293,654 source rows, including unopposed records and historic codes. Keep these separate from `leap` and `drive_dc`, which overlap. The named archive years do not guarantee complete UK coverage. Do not add counts across sources.
- `ordinary_history` holds one full-slate share vector per ward code and date. Each candidate vote is counted once, including in multi-member wards. The six fractions are Conservative, Green, Labour, Liberal Democrat, Reform UK and Others. The matching stood flags distinguish absence from zero. Treat this as a research series. It carries earlier values forward when a comparison disagrees. `exceptions.csv` lists 72 review cases, including ten settled by council corrections. The checked CSV excludes the other 62 and restricts the series to English wards. The 12 corrections and their sources are in `reviewed`. The archive and a second slate agreed on lane and vote counts for 153 repaired records, including comparisons with LEAP.
- `annual_contests` groups 61,326 named returns by date, council and ward. The four records with no ward name stay in the raw table. `annual_parties` provides the 226,430 corresponding party totals and candidate vote fractions, retaining source party labels. This includes concurrent by-elections and Scottish first preferences. Never infer a winner from a first preference share. Zero-vote unopposed returns have no shares.
- `division_history` keeps 7,846 English county results separate. It uses the 2009 and 2013 LEAP county polling days and ordinary DC returns for 2017, 2021, 2025 and 2026. Council and division names are as supplied in each source. All 1,315 returns from 2025 and 2026 match a unique division in the corresponding ONS year. For earlier years, 21 unresolved date or vote comparisons have no code and three agree on vote totals by party and candidate but need a winner check. Filter these statuses before using the series. Early codes are often missing. Do not assume continuity by name.
- `exclusions` records 12 by-elections on ordinary polling days, one wrongly assigned Lancashire by-election and two one-day duplicates removed from the prior series. The early archive does not always identify a concurrent by-election. The checked file contains 46,217 English records after the known exclusions and unresolved disagreements.
- `by_elections` is the site's separately reconciled GB principal-council tally, 2,881 contests through 23 December. Keep STV winner records separate from vote-share analysis. `may_2026` and `nominations_2026` are distinct Drive extracts. Nominations are not results.
- `commons_1918_2019` holds 17,698 constituency records over 28 general elections. Use election and boundary set together. Preserve published codes such as 1974F and 1974O, and treat negative sentinel values as missing. `commons_2024` and `commons_2024_candidates` are the archived House of Commons Library results. `notional_2019` is on 2024 boundaries. `referendum_2016` contains counting areas. Source CSV columns are text, with blank fields stored as null.
- `features`, `matrix`, `centroids`, `lsoa_wd23`, `lsoa_wd24`, `lsoa_wd25` and `polls` supply context. The polls are the 575 entries in the December trial's GB series. The feature file's resident count is scaled by four. Use it only on the model's scale. Historical tests need date-appropriate inputs. The feature matrix includes later elections.
- `ward_list`, `wards_2027`, `redrawn_2027`, `input_coverage` and `model_inputs` describe the research targets. Join the last table's ward field to the other tables' id. `prior_for_2027` is a same-code lookup before May 2026, not a reconstruction of every route the model uses. `model_inputs.csv` contains features, no predictions. The training fit, pre-registration and public forecasts are unchanged.

## Limits for May 2027

4,302 of 4,405 verified wards have input rows, covering 6,810 of 6,998 seats. 103 redraws covering 188 seats lack adequate predecessor evidence. These are in Cheshire East (41), Canterbury (16), East Riding of Yorkshire (16), Middlesbrough (16) and Somerset (14). Eight mapped wards lack a prior count in the current file. An unopposed return supplies no vote share. Who stands remains an assumption until nominations. Hoylake & Meols has two seats under [article 3 of the Wirral order](https://www.legislation.gov.uk/uksi/2026/1045/made). The public calendar is outside this work.

### Two versions of the May 2027 inputs

`model_inputs.csv` is the trial replay. Its nine missing previous results include Idle & Thackley. The previous contest in the trial can be a by-election. `latest_2027.csv` separates the most recent ordinary poll from that contest. It contains 3,959 same-code results, 335 predecessor records and eight unopposed wards with blank shares. Of the same-code results, 18 go back to 2019. Filter by ordinary_date for recency. Never use a future result in a historical test.

`model_inputs_current.csv` applies nine declaration reviews and the postponed Bradford and Tamworth polls to the trial features. It preserves the reference means and 2027 standing assumptions, updating the Others flag and resulting standing rates. The June polls have no comparable national standing rates, so those previous national fields are blank. See `input-check.json` for the eleven rechecked wards. A correct original share can remain unchanged. Use `council_review.csv` for decision notes and council URLs. These decisions apply to the research data. The public baselines, historical trial files and generic engine remain separate.

### Boundary evidence

Of 335 redrawn rows, 306 use the earlier review, with Stainsby Hill now filled from Democracy Club and the Wirral seat count corrected. There are 29 additional **inferences**. For 17 of these, one old ward uniquely matches both published electorate columns in the council workbook and final recommendations, allowing half an elector for rounding the projected count. For the other 12, groups of polling districts match both totals exactly. The groups follow the final report descriptions. Each district is used once at most. See `predecessors.csv` for the workbook, report, old wards and electorate weights. The district list describes the entire new ward. Historical votes are weighted old-ward shares, not observed results on new boundaries. The model population feature uses the council's ratio of scaled residents to electors. Neither method establishes identical boundaries. Exclude the inferred rows for the stricter 4,273-ward set. The documents for each are named in the database. No restricted shapefiles were used.

[Stockton's council results](https://www.stockton.gov.uk/article/23067/Election-results) agree with the secondary shares for Hartburn and Ingleby Barwick South. Hartburn polled on [22 June](https://www.stockton.gov.uk/article/10505/Stockton-on-Tees-Borough-Council-election-results). The council labels Ingleby results as awaiting confirmation. See `candidate_changes` for six count changes across Stockton and Kirklees and `reviewed_candidates.reviewed_votes` for the corrected totals. The raw DC rows are unchanged. Earlier limitations on North Yorkshire's provisional proposals and inferred electoral splits still apply.

## Example queries

```sql
SELECT route, count(*) AS wards, sum(w.seats) AS seats
FROM input_coverage JOIN ward_list w USING(id) GROUP BY route;

SELECT id, name, council FROM input_coverage JOIN ward_list USING(id)
WHERE route = 'unmapped' ORDER BY council, name;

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
L="$HOME/ukelections-research-cache/election-library-2026-12/r2"
uv run --frozen --with openpyxl python library_wards.py "$L"
uv run --frozen python election_library.py --out "$L" --drive "$L/drive01" --previous "$L/september.json"
uv run --frozen python library_check.py "$L"
uv run --frozen python library_export.py "$L"
```

The r2 folder links to the frozen annual, drive01, geo and evidence directories and the September and 2022 source files one level above it. The archive builder needs the existing research cache, including the corrected second-trial history and bridge, old ward features, annual CSVs and council evidence. It does not download those files. The SQLite database and CSVs in the ZIP can be used independently.
