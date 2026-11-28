# How other UK forecasters have done, and where UK Elections stands

**Research, not for publication.** Compiled 28 November 2026. No page, script or build step reads this folder. Nothing here may go on the site, the scoreboard or social media without Tom's yes. The same rows are in `competitors.json`.

Ground rules used throughout:

- A figure is recorded only from the text of a page that was fetched and read, or from the record of 27 November 2026 where that is stated. Search summaries were used to find pages, never as a source.
- Before any page was fetched, its host's `robots.txt` was read. Hosts that disallow Anthropic's crawlers were not fetched. The fetch log is at the end.
- "Own claim" is the forecaster's statement about itself. "Independent" is a named third party's count. Where the two differ, both are recorded.
- Where this file computes a figure (a sum of seat errors, or a rerun of the site's own back-test), it says so. Nothing has been estimated or filled in.
- A UK Elections figure is either "published" (a forecast that was on the site before the poll) or a "back-test" (a model run after the event on inputs dated before it). A back-test is not a forecast and is never set level with one.

## 1. Council by-elections

### Who publishes a call before polling day

| Forecaster | What is published per contest | Since | Coverage | Track record published | Figure | What it counts | Basis | Date | Ref |
|---|---|---|---|---|---|---|---|---|---|
| PoliticsHome, By-election Breakdown | A named call ("Conservative Hold"), no probability | late 2017 | the week's contests | yes, its own running tally | 80 of 101 | contests it called, as at 19 April 2018 (52 of 60 at 22 February 2018) | own claim | 2018 | [1], [2] |
| PollCheck | A favourite and a chance of winning out of 100, per contest | 2026 at least | appears to be every contest | not found | none | | not sourced | | [3] |
| Andrew Teale, Andrew's Previews | A written preview of each contest | 2016 | every contest | not found | none | | not sourced | | [4] |
| Britain Elects (Britain Predicts model) | No per contest forecast; one comment on the model against five contests | 2025 | occasional | no | none | | own claim | 7 Feb 2025 | [5] |
| Election Maps UK (website) | Results tracker only | May 2025 | every contest, results | no | none | | | read 28 Nov 2026 | [6] |
| Manifold Markets (user markets) | Market probability, odd contests | 2026 | ad hoc | no | e.g. winner at 91% before the poll | one contest | own claim | 17 Apr 2026 | [7] |
| Betting (Smarkets via PoliticalBetting; bookmakers via OLBG) | Odds on single wards | 2021 to 2022; 2026 | one a week or ad hoc | not established | none | | not sourced | | none |

The PoliticsHome column is the only published hit rate found for named calls in council by-elections. It is eight years old, covers different contests, and is a self-reported tally.¹ ² No forecaster was found publishing a by-election hit rate for 2025 or 2026. PollCheck publishes a favourite and a chance for each contest, so a record could be built. But its site disallows Anthropic's crawlers, and no third party that quotes a by-election record could be read.³ No record has been built by scraping.

Britain Votes Now, Bombe, Kronaxis, PollingForecast, Stats for Lefties and Electoral Calculus were searched for. No per contest council by-election forecast was found for any of them. Mark Pack, ConservativeHome and ALDC publish results roundups that list coming contests but make no forecast, as far as could be read. Mark Pack's site blocks Anthropic's crawlers, so that is from search results only.

### UK Elections on the same ground

| Forecaster | Measure | Figure | What it counts | Basis | Date | Ref |
|---|---|---|---|---|---|---|
| UK Elections published forecast | leaders called | 58 of 107 | English council by-elections declared from 11 June to 19 November 2026 and in the research scoring set | published, scored after | 27 Nov 2026 | [20] |
| Same party as last time | leaders called | 55 of 107 | same contests | benchmark | 27 Nov 2026 | [20] |
| Research ward model, PR 185 version | leaders called | 70 of 107 | same contests | back-test | 27 Nov 2026 | [20] |
| Research ward model C2, rebuilt | leaders called | 68 of 107 | same contests | back-test | 28 Nov 2026 | [21] |

The 70 and the 68 are the same model family before and after the corrected poll inputs of PR 211. Quote 68 from now on.²¹ The public scoreboard at `/by-elections/scoreboard/` holds 61 live entries for the published forecast (`data/scoreboard/byelection-forecasts.json`, updated 27 November 2026). Its live research entries begin with the contests of 3 December 2026.

## 2. May council elections

### 2026 (7 May, England)

| Forecaster | Measure | Figure | What it counts | Basis | Date | Ref |
|---|---|---|---|---|---|---|
| PollCheck | ward leader called | 67.7% (1,998 of 2,951) | wards | own claim, carried | May 2026 | [8] |
| PollCheck | council control called | 110 of 136 | councils | own claim, carried | May 2026 | [8] |
| PollCheck | ward vote share error | 5.19 points | 2,951 wards; definition not re-read | own claim, carried | May 2026 | [8] |
| YouGov MRP | average council vote share error | 3.0 points | five main parties, its 45 councils (32 London boroughs, 13 West Midlands areas) | own claim | 29 May 2026 | [9] |
| More in Common | average council vote share error | 3.5 points | five main parties, "all London boroughs, plus Birmingham" | assessed by YouGov | 29 May 2026 | [9] |
| JL Partners | average council vote share error | 4.5 points | five main parties, "every council being contested" | assessed by YouGov | 29 May 2026 | [9] |
| YouGov MRP | largest party by vote share called | 35 of 45 | councils | own claim | 29 May 2026 | [9] |
| More in Common | national seat totals, root mean square error | 79 | seats, main parties | independent, carried | 2026 | [10] |
| Britain Votes Now | as above | 108 | as above | independent, carried | 2026 | [10] |
| Politics UK | as above | 108 | as above | independent, carried | 2026 | [10] |
| PollCheck | as above | 140 | as above | independent, carried | 2026 | [10] |
| The Elections Centre | as above | 201 | as above | independent, carried | 2026 | [10] |
| Bombe | as above | 231 | as above | independent, carried | 2026 | [10] |
| Britain Elects | as above | 314 | as above | independent, carried | 2026 | [10] |
| Kronaxis | as above | 570 | as above | independent, carried | 2026 | [10] |
| UK Elections published forecast | ward leader called | 56.0% (1,623 of 2,897) | wards | published | 7 May 2026 | [22] |
| UK Elections research ward model C2 | ward leader called | 68.5% (1,764 of 2,576) | wards in the research dataset | back-test | 28 Nov 2026 | [21] |
| UK Elections published forecast | council control called | 58 of 87; 48 of the 68 common councils | councils where control can be scored | published | 27 Nov 2026 | [23] |
| UK Elections research blend | council control called | 57 of 68 | councils | back-test | 27 Nov 2026 | [23] |
| UK Elections published forecast | council vote share error, five parties | 5.64 on YouGov's 45; 5.92 on More in Common's 33; 4.96 on all 136 | councils; computed once, script not in the repo | published, scored after | 27 Nov 2026 | [24] |
| UK Elections published forecast | national seat totals, root mean square error | 314 | 4,884 of 5,036 seats, five main parties; script not in the repo | published, scored after | 27 Nov 2026 | [24] |

Two corrections to the record of 27 November:

1. **YouGov's page does not say "33" or "136".** It names More in Common's coverage as all London boroughs plus Birmingham, and JL Partners' as every council contested, and counts "131 lower-tier authorities".⁹ The 33 is an inference (32 boroughs plus Birmingham). The 136 is the count of councils used elsewhere. Each error is over that pollster's own councils, not a shared set, and YouGov does not say which average it uses.
2. **The PollCheck and Mark Pack figures were not re-read.** pollcheck.co.uk and theweekinpolls.substack.com both disallow Anthropic's crawlers in `robots.txt` (read 28 November 2026). Their figures here are carried from the record of 27 November 2026 and must be checked by hand before any use. A research agent could not reproduce More in Common's 79 from the More in Common seat totals it found, which may mean Pack scored a different More in Common release. This is unresolved.

No forecaster other than PollCheck was found publishing ward level or council control accuracy for 2026. Nobody had published an independent check of PollCheck's figures that could be read. The BBC projected national share and Sky's national equivalent vote are on hosts that block Anthropic's crawlers; only secondary copies were found, so they are not recorded.

### 2025 (1 May, England)

Net seat change forecasts against the result, from Stephen Fisher's table, which he says is taken from Mark Pack's compilation.¹¹ The sum of absolute errors over five parties is arithmetic done here.

| Forecaster | Con | Lab | LD | Green | Reform | Sum of absolute errors | Basis | Ref |
|---|---|---|---|---|---|---|---|---|
| Actual | -675 | -189 | +163 | +44 | +677 | | | [11] |
| Politics UK | -545 | -183 | +203 | +44 | +522 | 331 | independent compilation | [11] |
| Electoral Calculus | -471 | -32 | +68 | -1 | +474 | 704 | independent compilation | [11] |
| Elections Etc (Fisher) | -350 | -140 | +75 | +65 | +375 | 785 | independent compilation | [11] |
| Britain Elects | -538 | +72 | +104 | +17 | +311 | 850 | independent compilation | [11] |
| Robert Hayward | -475 to -525 | -25 to +25 | +70 to +80 | +20 to +40 | +400 to +450 | ranges | independent compilation | [11] |
| Sam Freedman | -500 to -600 | "Roughly" zero | +50 to +150 | "Small" gains | +350 to +500 | ranges | independent compilation | [11] |

Fisher's own reading: "all substantially underestimated Reform".¹¹ The site published no national seat change forecast for 2025 that could be found, and no ward level or council control score for 2025 from any forecaster was found. The research model's May 2025 back-test (607 of 1,399 wards for the corrected model; 694 with standing rates) is in `research/ward-model-2026-11/REBUILD_RESULTS.md`, line 35. It has no rival figure to sit beside.

### 2024 (2 May, England)

| Forecaster | Con | Lab | LD | Green | Basis | Ref |
|---|---|---|---|---|---|---|
| Actual | -473 | +186 | +104 | +74 | | [12] |
| Elections Etc (Fisher) | -390 | +320 | +100 | (Others including Green -30; actual +183) | own claim | [12] |
| Robert Hayward | "-400 or more" | +200 to +250 | +100 | +30 | independent compilation | [12] |

YouGov's 2024 local review names Reigate and Banstead as its main miss; its figure tables did not render in the fetch, so no number is recorded. The site's engine replay of May 2024, run in August 2026, called 82.7% of 1,259 wards (`data/backtests/may-2024-summary.json`). It is a back-test, and nobody else published a 2024 ward score to compare it with.

## 3. Westminster general elections

### 2024 (4 July): final seat projections

Final MRP projections as tabled by the British Polling Council, with the result.¹³ The sum of absolute seat errors over seven parties is arithmetic done here, against the House of Commons Library totals (Labour 411, Conservative 121, Liberal Democrats 72, SNP 9, Plaid Cymru 4, Reform UK 5, Green 4).¹⁴ The BPC's own result row has Labour 412, which counts the Speaker.

| Forecaster | Con | Lab | LD | SNP | PC | Reform | Green | Error sum | Basis | Ref |
|---|---|---|---|---|---|---|---|---|---|---|
| Result | 121 | 411 | 72 | 9 | 4 | 5 | 4 | | | [14] |
| Stonehaven | 115 | 420 | 67 | 22 | 4 | 2 | 1 | 39 | independent | [13] |
| YouGov | 102 | 431 | 72 | 18 | 3 | 3 | 2 | 53 | independent | [13] |
| More in Common | 126 | 430 | 52 | 16 | 2 | 2 | 1 | 59 | independent | [13] |
| JL Partners | 111 | 442 | 58 | 15 | 3 | 1 | 1 | 69 | independent | [13] |
| Focaldata/Prolific | 108 | 444 | 57 | 15 | 2 | 2 | 1 | 75 | independent | [13] |
| Electoral Calculus/Find Out Now | 78 | 453 | 67 | 19 | 3 | 7 | 3 | 104 | independent | [13] |
| Survation | 68 | 470 | 59 | 14 | 4 | 15 | 3 | 141 | independent | [13] |
| UK Elections GE engine, back-test | 108 | 457 | 26 | 37 | 2 | 0 | 1 | 144 | back-test, computed here | this file |

Survation's own page of 2 July gave Labour 484; the BPC and Survation's post-mortem use 470.¹⁷ The site's row is on 649 seats and its error sum is taken against the official totals less Montgomeryshire and Glyndwr (Labour 410). Its Liberal Democrat shortfall (26 against 72) and SNP excess (37 against 9) are the largest of any row.

### 2024: seats called correctly

The only independent seat by seat score found is Peter Inglesby's leaderboard.¹⁵ It counts a seat as called when the party with the highest predicted share wins, and a predicted tie as wrong. The page states percentages and counts but no denominator; 631 (Great Britain less the Speaker's seat) fits every row. Martin Rosenbaum's count of wrong winners for 13 of the same models¹⁶ reconciles with it exactly as 631 less the number wrong (YouGov 631 less 58 is 573; electionmaps 631 less 62 is 569; the Economist 631 less 76 is 555).

| Forecaster | Seats called correctly | Own claim | Ref |
|---|---|---|---|
| YouGov | 573 (90.8%) | 92% [17] | [15], [16] |
| electionmaps | 569 (90.2%) | | [15], [16] |
| Sam Freedman | 564 (89.4%) | | [15] |
| The Economist | 555 (88.0%) | | [15], [16] |
| Manifold | 555 (88.0%) | | [15] |
| Exit poll | 552 (87.5%) | | [15] |
| Britain Predicts (New Statesman) | 551 (87.3%) | | [15], [16] |
| Focaldata | 551 (87.3%) | | [15], [16] |
| More in Common | 548 (86.8%) | | [15], [16] |
| JL Partners | 540 (85.6%) | | [15], [16] |
| Electoral Calculus STM | 538 (85.3%) | | [15] |
| Financial Times | 538 (85.3%) | | [15], [16] |
| Ipsos (18 June MRP, mid campaign) | 538 (85.3%) | | [15], [16] |
| Survation | 531 (84.2%) | 83.8%, Brier 0.243 [18] | [15], [16] |
| Electoral Calculus MRP | 508 (80.5%) | | [15], [16] |
| Savanta (mid campaign) | 497 (78.8%) | | [15], [16] |
| We Think | 497 (78.8%) | | [15], [16] |
| **UK Elections GE engine, back-test** | **491 of 630 (77.9%)** | | this file |

Where the two disagree: YouGov claims 92%; the independent count is 90.8%, because its 10 predicted ties count as wrong (with the ties, 583 of 631 is 92.4%, arithmetic).¹⁶ ¹⁷ Survation claims 83.8%; the independent count is 84.2%.¹⁸ Other rankings depend on the measure: on Labour's seat total alone, Britain Predicts was closest (418 against 412).¹⁶

### What the site's 77.5% is

Read from `scripts/run-ge-backtest.mjs`, `data/backtests/ge-2024.json`, `data/calibration/ge-win-probability.json` and `src/lib/nationalPolling.js`, and reproduced here with `runBacktest()` (503 of 649 exactly).

- **Engine.** `predictConstituencyGE` (`src/lib/electionModel.js`) with `useSTM: true`, `geDampening: 1.0`, Census 2021 constituency demographics and no British Election Study priors. It is the engine as it stood when run on 9 August 2026 (snapshot `ge-backtest-2024-2026-08-09`), not as it stood in 2024. Its design had the 2024 result in view.
- **Polls.** `UK_WESTMINSTER_2024_MAY_AVERAGE`: Labour 44.0, Conservative 24.0, Reform UK 12.0, Liberal Democrats 9.0, Green 7.0, SNP 3.0, Plaid Cymru 0.5, Other 0.5. Labelled fieldwork 15 April to 1 May 2024 and "Cross-pollster average (YouGov, Opinium, Savanta, Redfield)". It has no source URL and is rounded to whole points. These are pre-campaign polls, two months before polling day, not final polls. Swing is taken from the 2019 result (House of Commons Library CBP-8749).
- **Baseline.** The 2019 constituency result where the 2024 seat keeps its slug (439 seats), and `data/history/ge-notional-2019.json` elsewhere (210 seats).
- **Seats.** 649 of 650. Montgomeryshire and Glyndwr drops out because no baseline matched. All 18 Northern Ireland seats are included, on the same swing as Great Britain, and so is the Speaker's seat.
- **Result.** Seat leader matched the winner in 503 of 649 (77.5%). Uniform national swing on the same polls and baseline: 462 (71.2%). The same engine with the actual 2024 national shares: 506 (78.0%).
- **Where the figure lives.** Only in `summary.stm_real_polling` and in `ge-win-probability.json` (`leader_won: 503`, `n: 649`). The per seat rows stored in `ge-2024.json` are a different arm (actual national shares, then the anti-attenuation step).
- **A scoring fault, found here and not fixed.** `canonParty()` merges every independent candidate in a seat into one "Independent" entry before the winner is taken. In Birmingham Hall Green and Moseley (Labour 12,798; independents 7,142 and 6,159) and Bradford West (Labour 11,724; independents 11,017 and 3,547) the merged figure beats Labour, so the script records an independent winner where Labour won. The 77.5% arm calls Labour in both, so against the true winners it scores 505 of 649 (77.8%). The published figure is left alone here; correcting it is a separate change.
- **How it compares in kind.** The rivals above are forecasts published before polling day on final polls. The site's figure is a back-test run two years later on pre-campaign polls, with an engine designed after the result. It covers Northern Ireland, which most rivals do not score. On Great Britain alone, less the Speaker and Montgomeryshire and Glyndwr, and with the two seats corrected, it is 491 of 630 (77.9%). That is the closest like for like reading available, and it is below every forecast on the independent leaderboard (lowest 497 of 631). The pre-campaign poll input explains part of the gap; it is not evidence the engine would have matched the field on final polls, which was not tested.

### 2019 (12 December): final seat forecasts

From Elections Etc's review of the 2019 forecasts.¹⁹ The actual row is the same table's (Labour 203 there includes the Speaker; the official Labour figure is 202). No 2019 seats called correctly figure was found for any forecaster.

| Forecaster | Con | Lab | LD | SNP | PC | Green | Ref |
|---|---|---|---|---|---|---|---|
| Actual | 365 | 203 | 11 | 48 | 4 | 1 | [19] |
| Nigel Marriott | 366 | 200 | 12 | 49 | 3 | 1 | [19] |
| Forecast UK | 358 | 203 | 20 | 46 | 4 | 1 | [19] |
| Electoral Calculus | 348 | 227 | 13 | 41 | 2 | 1 | [19] |
| UKElect | 348 | 217 | 17 | 44 | 4 | 1 | [19] |
| Datapraxis MRP | 344 | 221 | 14 | 47 | 4 | 1 | [19] |
| YouGov MRP | 339 | 231 | 15 | 41 | 4 | 1 | [19] |
| Best for Britain/Focaldata MRP | 337 | 235 | 14 | 41 | 3 | 1 | [19] |

Fisher, Kenny and Shorrocks found simple uniform change models did better on average than more complex ones, MRP included.¹⁹ The site has no 2019 back-test.

## 4. A plain reading

**Where the site leads.** Nowhere on a like for like basis. On its own research ground, the research model beats the site's published by-election forecast and the "same party" benchmark (68 against 58 and 55 of 107), but no outside forecaster has a published score on those contests. On council control, the research blend's 57 of 68 (83.8%) is above PollCheck's 110 of 136 (80.9%) as a rate, but it is a back-test on the 68 easier councils, against a published forecast on all 136.

**Where it trails.** Every published comparison that can be set even roughly beside a site figure has the site behind:

- May 2026 wards: published 56.0% against PollCheck's 67.7%. The research model's 68.5% is level as a rate, but on fewer wards and as a back-test.
- May 2026 council vote shares: published 5.64, 5.92 and 4.96 against YouGov 3.0, More in Common 3.5 and JL Partners 4.5 on each rival's coverage.
- May 2026 national seat totals: published 314, level with the second worst organisation in Pack's ranking.
- 2024 general election: below every forecast on the independent seat count, and the largest seat error sum in the BPC set, even as a back-test.

**Where no comparison is possible.**

- Council by-elections: nobody publishes a current hit rate.
- May 2025 and 2024 ward or control accuracy: nobody published one.
- 2019 seats called correctly: nobody published one.
- The site's 2026 council control and vote share figures are not on the rivals' councils or definitions.

**Comparable rows.** `comparable_with_uke` is false on every row in `competitors.json`. No site figure is on exactly the same wards, councils or seats with exactly the same measure as an outside figure. The nearest are the general election seat count (630 against 631 seats, a back-test against forecasts) and the council vote share errors (same councils, unknown definitions).

## 5. What could not be sourced, and why

| Item | Why |
|---|---|
| PollCheck by-election record; re-reading PollCheck's May 2026 post-mortem | pollcheck.co.uk disallows Anthropic's crawlers by name |
| Mark Pack's 2026 seat ranking (re-read), his 2024 MRP reviews and his 2025 local review | theweekinpolls.substack.com and markpack.org.uk disallow Anthropic's crawlers |
| Andrew's Previews: whether a favourite is named, any record | andrewspreviews.substack.com and medium.com disallow Anthropic's crawlers |
| Economist and Financial Times 2024 final totals and post-mortems | economist.com and ft.com disallow Anthropic's crawlers; their seat counts here are from the independent leaderboard |
| BBC projected national share and Sky's national equivalent vote, 2026 | bbc.co.uk and news.sky.com disallow Anthropic's crawlers |
| Vote UK forum, PoliticalBetting, OLBG, britpolls.co.uk | robots.txt disallows Anthropic's crawlers |
| House of Commons Library briefings, Guardian, British Election Study, UKElect | robots.txt could not be read (403 or challenge), so treated as not fetchable |
| Savanta's own 2024 page | blocked by a firewall page; Savanta figures here are from the independent leaderboard |
| Britain Predicts' full 2024 seat table | paywalled; only Labour 418 and Conservative 114 read |
| Ward level or council control accuracy for any forecaster in 2024 or 2025 | none published that could be found |
| Any 2019 seats called correctly figure | none found |
| Electoral Calculus's own reviews of 2024, 2025 or 2026 | no page found |
| Post-mortems from Britain Votes Now, Bombe, Kronaxis, Politics UK, Election Maps UK, Stats for Lefties, Focaldata, Survation, Opinium, Find Out Now, JL Partners for 2026 | none found by search |
| A peer reviewed ranking of 2024 forecasts | none found within the time given |
| The 2019 official result at the primary source | not fetched; the 2019 actual row is the compiling table's |

One third party comparison site (`uk-elections.jasontc.net`) was read and judged unreliable: its Elections Etc row for 2026 carries Fisher's 2025 Reform forecast, and its scores have no visible derivation. It is not used.

## 6. What a fair public comparison would need

Tom's rule: an outside forecaster goes on the public scoreboard only with a dated public source or its agreement, never scraped.

**Could go on now, from a dated public source, as retrospective rows only.**

- General election 2024: the BPC's MRP table, the independent seat count and Rosenbaum's wrong winner counts are dated, public and readable. They could sit in a retrospective table beside the site's back-test. That table would have to label the site's row as a back-test on pre-campaign polls, show it on the 630 GB seats, and correct or footnote the two miscoded seats first.
- May 2026: YouGov's three council vote share errors, each on its own councils, as stated by YouGov.
- May 2025: Fisher's compilation of net seat changes.

**Needs recording by hand by Tom, or agreement.**

- PollCheck. Its per contest favourites are the only current by-election series found, and the natural rival on the scoreboard. Because its robots.txt bars AI agents, every entry must be recorded by Tom by hand before polls open, with the time and address, or PollCheck must agree to share them. Asking is the better course. The same applies to its May 2026 figures.
- Mark Pack's 2026 seat ranking: the figures need re-reading by hand, and the More in Common figure checking, before any public use.
- Andrew's Previews: only if Tom reads the previews and they name a favourite; otherwise there is nothing to score.

**Cannot be made fair without more work on the site's side.**

- **By-elections.** Only live entries count. The site's live record and the live research record started too recently to set against anyone. Each outside call has to be captured before 07:00 on polling day, as the scoreboard's rule already requires.
- **May 2027.** The fair test is one set of wards and councils, one definition per measure, fixed before polling day. The site needs to publish its ward, control, council share and national seat figures before the poll. Rivals' figures then come from their own dated pages, scored by the site on the same definitions and labelled as the site's scoring.
- **General elections.** A fair comparison needs a forecast published before polling day. Until then the site's 2024 figure belongs in a methodology note, not a league table.

## References

[1] PoliticsHome (2018a) *By-election Breakdown 22/02/2018*. Available at: https://www.politicshome.com/members/article/new-byelection-breakdown-22022018 (Accessed 28 November 2026).

[2] PoliticsHome (2018b) *By-election Breakdown 19/04/2018*. "So far we have predicted 80 out of 101 results correctly." Available at: https://www.politicshome.com/members/article/new-byelection-breakdown-19042018 (Accessed 28 November 2026).

[3] PollCheck (2026) per contest by-election pages. Not fetched: pollcheck.co.uk disallows Anthropic's crawlers. Existence known from search results only.

[4] Teale, A. (n.d.) *Andrew's Previews Books*. Available at: https://www.andrewteale.me.uk/leap/book.php (Accessed 28 November 2026).

[5] Walker, B. (2025) 'Labour rout in council by-elections', *Britain Elects*, 7 February. Available at: https://britainelects.substack.com/p/labour-rout-in-council-by-elections (Accessed 28 November 2026).

[6] Election Maps UK (2026) homepage. Available at: https://electionmaps.uk (Accessed 28 November 2026).

[7] Manifold Markets (2026) *Who will win the Narborough and Whetstone by-election in Leicestershire County Council?* Resolved 17 April. Available at: https://manifold.markets/Tetraspace/who-will-win-the-narborough-and-whe (Accessed 28 November 2026).

[8] PollCheck (2026) *Post-mortem: 2026 English local elections*. Available at: https://www.pollcheck.co.uk/locals-2026-post-mortem (Accessed 27 November 2026, before its robots.txt was read; not re-read).

[9] English, P. (2026) *How YouGov accurately called the 2026 local elections*. YouGov, 29 May. Available at: https://yougov.com/en-gb/articles/54868-how-yougov-accurately-called-the-2026-local-elections (Accessed 28 November 2026).

[10] Pack, M. (2026) 'How did the local election predictions perform?', *The Week in Polls*. Available at: https://theweekinpolls.substack.com/p/how-did-the-local-election-predictions (Accessed 27 November 2026; not re-read, robots.txt disallows Anthropic's crawlers).

[11] Fisher, S. (2026) 'Local election seat projections for 2026', *Elections Etc*, 25 March, Table 3. Available at: https://electionsetc.com/2026/03/25/local-election-seat-projections-for-2026/ (Accessed 28 November 2026).

[12] Fisher, S. (2025) 'Local election seat projections for 2025', *Elections Etc*, 30 April, Table 3. Available at: https://electionsetc.com/2025/04/30/local-election-seat-projections-for-2025/ (Accessed 28 November 2026).

[13] British Polling Council (2024) *The Performance of the Polls in the 2024 General Election*, 8 July, MRP overview table. Available at: https://www.britishpollingcouncil.org/the-performance-of-the-polls-in-the-2024-general-election/ (Accessed 28 November 2026).

[14] House of Commons Library (2024) *Results for the UK general election on 4 July 2024 by party*. Available at: https://electionresults.parliament.uk/general-elections/6 (Accessed 28 November 2026).

[15] Inglesby, P. (n.d.) *Evaluating Predictions for the General Election: 2024 Leaderboard*, 'Correct seat calls'. Available at: https://inglesp.github.io/apogee/leaderboard/ (Accessed 28 November 2026).

[16] Rosenbaum, M. (2024) 'Election prediction models: how they fared', 6 July. Available at: https://rosenbaum.org.uk/election-prediction-models-how-they-fared/ (Accessed 28 November 2026).

[17] English, P. (2024) *How YouGov's seat and vote projections fared at the 2024 UK general election*. YouGov, 5 July. Available at: https://yougov.com/en-gb/articles/49968-how-yougovs-seat-and-vote-projections-fared-at-the-2024-uk-general-election (Accessed 28 November 2026). See also Wells, A. (2024) *A summary of YouGov's review into our 2024 general election performance*, 18 December. Available at: https://yougov.com/en-gb/articles/51186-a-summary-of-yougovs-review-into-our-2024-general-election-performance (Accessed 28 November 2026).

[18] Hanretty, C. (2024) *2024 general election MRP model post-mortem*. Survation, 5 July, p. 6 (Table 1, p. 2). Available at: https://britishpollingcouncil.org/wordpress/wp-content/uploads/2025/04/ge24-survation-mrp-postmortem.pdf (Accessed 28 November 2026).

[19] Fisher, S., Kenny, J. and Shorrocks, R. (2024) 'How did the election forecasts do in 2019?', *Elections Etc*, 29 May. Available at: https://electionsetc.com/2024/05/29/how-did-the-election-forecasts-do-in-2019/ (Accessed 28 November 2026).

[20] UK Elections (2026a) `research/ward-model-2026-11/README.md`, by-election table (leaders called on 107 contests). Repository tompickup23/ukelections, main at `ed32715`.

[21] UK Elections (2026b) `research/ward-model-2026-11/OOT_CENSUS_REGION_RESULTS.md`, table "Leaders called and share error"; `REBUILD_RESULTS.md`, item 1. Main at `ed32715`.

[22] UK Elections (2026c) `research/ward-model-2026-11/BRIDGE_RESULTS.md`, line 30 (polling day forecast, 1,623 of 2,897). Main at `ed32715`.

[23] UK Elections (2026d) `research/ward-model-2026-11/CONTROL_RESULTS.md`, "Answer" and "Each arm on its own coverage". Main at `ed32715`.

[24] UK Elections (2026e) council vote share and seat total scores computed once on 27 November 2026 from the ward forecasts and `data/results/may-2026/local-and-mayor.merged.json`; the script is not in the repository. Recorded in the private Reports plan of 26 to 28 November 2026, section 21.

Footnote numbers in the text (¹ to ²⁴) refer to the same numbered entries.

## Fetch log

All times UTC on 28 November 2026. robots.txt was read with curl (and, for the general election host set, Python's `robotparser`) for ClaudeBot, Claude-User, Claude-Web, anthropic-ai and `*` before any page on the host was fetched. Times marked "about" are from tools that did not stamp each call.

**robots.txt findings by host**

| Host | Finding | Read at |
|---|---|---|
| pollcheck.co.uk | disallows Anthropic's crawlers by name (finding of 27 Nov 2026); never fetched | |
| theweekinpolls.substack.com | ClaudeBot, Claude-Web, anthropic-ai: Disallow / | 21:45 and 21:47 |
| markpack.org.uk | ClaudeBot, Claude-Web, anthropic-ai: Disallow / | 21:47 and 21:50 |
| andrewspreviews.substack.com | ClaudeBot, Claude-Web, anthropic-ai: Disallow / | 21:47:01 |
| medium.com | ClaudeBot: Disallow / | 21:50:39 |
| olbg.com | ClaudeBot, Claude-Web, anthropic-ai: Disallow / | 21:48:09 |
| vote-2012.proboards.com | ClaudeBot, Claude-Web: Disallow / | 21:48:09 |
| politicalbetting.com | ClaudeBot, Claude-Web, anthropic-ai: Disallow / | 21:48:09 |
| britpolls.co.uk | ClaudeBot, anthropic-ai: Disallow / | about 21:50 |
| economist.com | all four Claude agents disallowed | about 21:50 |
| ft.com | ClaudeBot, Claude-Web, anthropic-ai disallowed | about 21:50 |
| bbc.co.uk, bbc.com | ClaudeBot, Claude-Web, anthropic-ai, Claude-SearchBot: Disallow / | 21:52:09 |
| news.sky.com | Claude agents named in AI groups, disallowed | 21:52:10 |
| commonslibrary.parliament.uk, researchbriefings.files.parliament.uk, theguardian.com, britishelectionstudy.com, ukelect.co.uk | robots.txt not readable (403 or challenge); not fetched | about 21:50 |
| www2.politicalbetting.com, britainelects.newstatesman.com | unreachable | 21:48 to 21:50 |
| yougov.com | `*` allows articles; no Claude group | 21:45 and 21:54:23 |
| electionsetc.com | `*` disallows /wp-admin/ only | 21:46 and 21:54:32 |
| britishpollingcouncil.org | allowed | about 21:50 |
| electionresults.parliament.uk | allowed | about 21:52 |
| inglesp.github.io, raw.githubusercontent.com | no robots.txt (404) | 21:48 |
| rosenbaum.org.uk | allowed; /wp-admin/ only | 21:48 |
| britainelects.substack.com | `*` rules only (/action/, /publish, /sign-in) | 21:47:01 |
| politicshome.com | `*` disallows /cdn-cgi/ only | 21:47:01 |
| electionmaps.uk | Claude agents in the `*` group, which blocks /config, /search, /account only | 21:47:01 |
| newstatesman.com, sotn.newstatesman.com | Claude agents not named; `*` allows | 21:47 to 21:49 |
| andrewteale.me.uk | `*` rules only | 21:50:46 |
| manifold.markets | allows all | 21:50:27 |
| news.exeter.ac.uk | allows all | 21:48:09 |
| moreincommon.org.uk, survation.com, wethink.report, jlpartners.co.uk, focaldata.com, ipsos.com (ClaudeBot barred from image paths only), savanta.com, cambridge.org, ueaeprints.uea.ac.uk, politicsuk.org | allowed | 21:47 to 21:50 |
| electoralcalculus.co.uk | 404 (no file) on one read, unreachable on another; fetched only for the 2024 MRP page | 21:47 to 21:49 |
| uk-elections.jasontc.net | no robots.txt (serves HTML) | 21:50:15 |
| en.wikipedia.org | allowed | 21:50:59 |
| factrail.ai, pollcheck.substack.com, conservativehome.com | allowed (pollcheck.substack.com not fetched) | 21:49:45 |

**Pages fetched**

| URL | Time | Used |
|---|---|---|
| https://britainelects.substack.com/p/labour-rout-in-council-by-elections | about 21:47 | [5] |
| https://www.politicshome.com/members/article/new-byelection-breakdown-22022018 | about 21:47 | [1] |
| https://www.politicshome.com/members/article/new-byelection-breakdown-19042018 | about 21:48 | [2] |
| https://electionmaps.uk | about 21:47 | [6] |
| https://factrail.ai/news/reform-uk-five-eight-council-seats-november-26-2026 | about 21:49 | HTTP 500, not used |
| https://conservativehome.com/2026/09/04/recent-council-by-election-results-and-forthcoming-contests-2/ | about 21:50 | title only, not used |
| https://news.exeter.ac.uk/faculty-of-humanities-arts-and-social-sciences/record-breaking-council-by-election-trends-means-more-candidates-winning-with-little-support-study-warns/ | about 21:50 | context only (not a forecaster) |
| https://manifold.markets/Tetraspace/who-will-win-the-narborough-and-whe | about 21:51 | [7] |
| https://www.andrewteale.me.uk/ and /leap/book.php | about 21:51 | [4] |
| https://www.andrewteale.me.uk/previews | about 21:51 | redirects to a blocked host; not followed |
| https://yougov.com/en-gb/articles/54868-how-yougov-accurately-called-the-2026-local-elections | 21:46 to 21:52, and 21:54:23 | [9] |
| https://electionsetc.com/2026/03/25/local-election-seat-projections-for-2026/ | about 21:46, and 21:54:32 | [11] |
| https://electionsetc.com/2025/04/30/local-election-seat-projections-for-2025/ | about 21:47, and 21:54:40 | [12] |
| https://electionsetc.com/2026/05/07/understanding-the-local-elections-projected-national-share-pns-in-2026/ | about 21:49 | no figures |
| https://www.moreincommon.org.uk/latest-insights/more-in-common-s-final-projections-ahead-of-the-2026-elections/ | about 21:48 | context only |
| More in Common final election briefing PDF (2026) | 21:48:36 | no accuracy content |
| https://www.moreincommon.org.uk/latest-insights/2025-local-elections-what-happened | about 21:52 | no accuracy content |
| https://news.exeter.ac.uk/?p=27087 | about 21:49 | context only |
| New Statesman Britain Elects article, 28 April 2026 | about 21:49 | context only |
| https://yougov.com/en-gb/articles/49372-yougov-at-the-2024-local-and-mayoral-elections and 54778 | about 21:49 and 21:54 | 2024 locals text; tables did not render |
| uk-elections.jasontc.net homepage and /data/data.js | 21:50:23 | judged unreliable, not used |
| https://en.wikipedia.org/wiki/2026_United_Kingdom_local_elections, and API wikitext for the 2024, 2025 and 2026 pages | 21:51 to 21:53:10 | pointer only, no figures used |
| https://inglesp.github.io/apogee/ and /apogee/leaderboard/ | 21:48:31, 21:48:44 | [15] |
| https://raw.githubusercontent.com/inglesp/apogee/main/build_leaderboard.py | 21:48:53 | scoring rule |
| https://rosenbaum.org.uk/election-prediction-models-how-they-fared/ | 21:48:31 | [16] |
| https://yougov.com/en-gb/articles/49968-..., 49950-..., 51186-..., 26828-..., 26898-... | 21:48:32 to 21:51:30 | [17]; 2019 context |
| https://www.moreincommon.org.uk/research/more-in-common-projects-labour-will-gain-a-majority-of-over-200-seats-on-4-july/ and /our-2024-election-polling-lessons-learned/ | 21:50:26 to 21:50:27 | cross-check of [13] |
| https://savanta.com/ (2024 MRP page) | 21:49:31 | firewall page, not used |
| https://www.survation.com/survation-mrp-labour-99-certain-to-win-more-seats-than-in-1997/ | 21:49:31 | Survation 484 |
| https://wethink.report/news-hub/news/we-think-mrp-historical-low-for-the-conservatives/ | 21:49:31 | cross-check |
| https://jlpartners.co.uk/final-jl-partners-srp-model-project-labour-winning-442-seats | 21:49:33 | cross-check of [13] |
| https://www.focaldata.com/blog/focaldata-prolific-uk-general-election-mrp-final-call | 21:49:34 | cross-check of [13] |
| https://www.ipsos.com/en-uk/uk-opinion-polls/ipsos-election-mrp | 21:49:34 | Ipsos date |
| https://www.electoralcalculus.co.uk/blogs/ec_vipoll_20240626.html and homepage probes | 21:49:35 to 21:53:29 | cross-check; no review page found |
| https://sotn.newstatesman.com/ Britain Predicts method page | 21:49:35 | no final numbers |
| https://www.britishpollingcouncil.org/the-performance-of-the-polls-in-the-2024-general-election/ | 21:50:27 | [13] |
| Survation post-mortem PDF and Electoral Calculus submission PDF on britishpollingcouncil.org | 21:51:05 | [18]; context |
| cambridge.org article; ueaeprints.uea.ac.uk PDF | 21:50:30 to 21:50:31 | off topic, not used |
| https://electionsetc.com/2024/05/29/how-did-the-election-forecasts-do-in-2019/ | 21:51:29 | [19] |
| https://electionsetc.com/2024/07/03/sixth-and-final-combined-forecast-for-the-2024-general-election/ | 21:51:30 (429), 21:54:01 | cross-check (Savanta, We Think, EC STM totals) |
| Two New Statesman articles, 3 and 4 July 2024 | 21:51:59, 21:52:01 | Britain Predicts 418; exit poll |
| https://electionresults.parliament.uk/general-elections/6 and /5 | 21:52:10, 21:54:02 | [14]; /5 is the 2019 notional result, not used |
