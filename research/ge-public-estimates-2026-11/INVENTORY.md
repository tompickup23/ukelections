# Who published seat-level general election estimates, and on what terms

**Research, not for publication.** Compiled 28 November 2026. Nothing on the site reads this folder.

How this was compiled: the list of 2024 forecasters starts from the sources that Peter Inglesby's leaderboard collected (its scraper and parser files name where each came from), the British Polling Council's MRP table, and the earlier competitor research in `research/competitors-2026-11/`. For each, the publisher's own page and terms were read where `robots.txt` allowed. Every request is in `FETCHLOG.md`. Where something was not read, the row says so; an entry marked "not found" means it was looked for and not found, not that it does not exist.

"Usable" means all three of: a seat-level file published before polling day; a publisher's stated term that allows this use; and a host whose `robots.txt` allowed the fetch.

## 1. The 2024 general election (4 July 2024)

| Forecaster | What was published per seat | Date | Seat file now | Reuse terms as stated by the publisher | robots.txt | Usable |
|---|---|---|---|---|---|---|
| **Ipsos** (MRP) | vote share estimate with low and high bounds, eight parties, 632 GB seats | page 18 June 2024; fieldwork 7 to 12 June | yes: Excel workbook on ipsos.com, linked from the MRP page | "Polls appearing on this website are deemed to be in the public domain and therefore may be used in whole or in part as long as attribution is made to the appropriate Ipsos entity that conducted the work" (Ipsos, n.d., "Permission to use Documents"). The same page's copyright section reserves copying "without our prior written permission", so the workbook is used, attributed, and not redistributed. | allowed | **yes** |
| YouGov (MRP) | vote shares per seat | final release before polling day (date not re-read here) | Inglesby's parser reads one YouGov CSV; current availability not checked | YouGov's public data licence: CC BY-NC 4.0, plus additional terms: "You may not use bots, crawlers, or automated scripts to extract or copy the Licensed Data without our express written permission", and no use "for commercial AI applications, predictive analytics, or resale" (YouGov, 2025) | yougov.com allowed | **no**: an automated download by an AI agent is what the extra terms bar. A copy downloaded by hand, for non-commercial research, appears to be within the licence; see `ASSESSMENT.md` |
| The Economist (forecast) | vote shares per seat | Inglesby collected it on dates from 2 June to 3 July 2024 | CSV on cdn.economistdatateam.com (per Inglesby's scraper) | terms not read: economist.com bars Anthropic's crawlers | economist.com disallowed; CDN 403 | **no** |
| The Economist with We Think (MRP) | vote shares per seat, 632 seats | GitHub repository created 26 June 2024; fieldwork 30 May to 21 June | yes: CSV in `TheEconomist/britain-mrp-2024-estimates` | the repository carries no licence. We Think's own terms: "All intellectual property rights on this website and its content are reserved. You may not use or reproduce any material without permission" (We Think, n.d.) | github.com allowed | **no**: no licence, so default copyright applies |
| Election Maps UK (nowcast) | winner and shares per seat | to 4 July 2024 | Flourish embed (per Inglesby's scraper) | no terms found on electionmaps.uk | flo.uri.sh 403; public.flourish.studio bars ClaudeBot | **no** |
| Sam Freedman | a named winner per seat | final post 3 July 2024 (per a search result; not read) | seat calls are in paid Substack posts; subscriber spreadsheets on Google Sheets | not found | Substack allowed; docs.google.com disallows all agents | **no** |
| Britain Predicts (New Statesman) | shares per seat | Inglesby collected it on dates from 1 June to 3 July 2024 | paywalled | New Statesman terms read; no grant of reuse found | allowed | **no** |
| Financial Times | shares per seat (interactive) | to 4 July 2024 | interactive page only | not read: ft.com bars ClaudeBot | ig.ft.com allowed; ft.com disallowed | **no** |
| Focaldata with Prolific (MRP) | shares per seat | final call, June 2024 (date not read) | Google Sheets link on the blog post | no terms page found on focaldata.com | docs.google.com disallows all agents | **no** |
| More in Common (MRP) | shares per seat | final 2024 MRP (page address `mrp-3-july`) | the 2024 MRP address now redirects to More in Common's July 2025 MRP page; the 2024 file was not found | no terms page found; site footer links only privacy and cookie policies | allowed | **no** |
| JL Partners (MRP) | shares per seat | listed in the BPC's 2024 MRP table | not found | not found | allowed | **no** |
| Survation (MRP) | shares per seat | 2 July 2024 (per `COMPETITORS.md`, ref. 17) | not found on survation.com; a September 2023 Survation sheet appeared in search results but is a different release | terms page not found (404 at the obvious address) | allowed | **no** |
| Electoral Calculus (poll-of-polls STM, and MRP with Find Out Now) | shares and winner per seat | to 3 July 2024 | the site's data page offers result files only, not prediction files | no terms or reuse statement found on the homepage or data page | no robots.txt (404) | **no** |
| Savanta (MRP, mid campaign) | shares per seat | mid campaign (per the leaderboard) | not read: savanta.com served a firewall page in the earlier research | not read | allowed | **no** |
| Stonehaven (MRP) | interactive seat tool | 3 July 2024 (per a search result; not read) | interactive only (per a search result; not read) | not read | no usable robots.txt | **no** |
| Manifold (prediction market) | market prices per seat | to 4 July 2024 | JSON (per Inglesby's parser) | "for your information and personal use only"; no copying or distribution "for any commercial purpose" without permission (Manifold, n.d., section 2) | allowed | **no** |
| Exit poll (BBC, ITV, Sky) | winner probabilities per seat | 22:00 on polling day | | not read: bbc.co.uk bars ClaudeBot | disallowed | out of scope: published after polls closed |

Collections of other people's estimates, not forecasters: Peter Inglesby's APOGEE (GitHub `inglesp/apogee`, processed seat files for about twenty sources, no licence; the rights in each file rest with its publisher) and Jon Skeet's comparison site. Neither was used as a data source. Tactical voting sites in Inglesby's collection (Stop the Tories, GetVoting, tactical.vote, tacticalvote.co.uk) publish recommendations, not forecasts, and are out of scope.

**Result for step 3:** one 2024 file is usable, Ipsos's mid-campaign MRP. No average of two or more sources can be scored under the terms as read.

## 2. Today: estimates for the next general election

| Publisher | What is published per seat | How often | Latest seen | Terms | robots.txt | Basis |
|---|---|---|---|---|---|---|
| YouGov (MRP) | shares and winner per seat | occasional: three MRPs since July 2024 were found by search (articles 52437, 53059, 55618); only 55618 was read | fieldwork 23 August to 18 September 2026 (YouGov, 2026) | CC BY-NC 4.0 with the extra terms above | allowed | page read |
| More in Common (MRP) | shares per seat; data tables offered as an Excel download ("Get the data") | periodic: the July 2025 page refers to an April 2025 model, and a June 2026 model exists; cadence not established | fieldwork 5 to 28 June 2026, data tables `jul26-mrp-datatables-final-3.xlsx` (More in Common, 2026) | none found | allowed | page read; file not downloaded |
| Electoral Calculus | predicted winner and shares per seat, from a poll of polls; also commissioned MRPs (April 2026, for PLMR) | appears monthly: the page carries "Commentary for end-October 2026" | "Prediction based on opinion polls from 05 Oct 2026 to 26 Oct 2026" (Electoral Calculus, 2026) | none found | no robots.txt | page read |
| Election Maps UK (nowcast) | seat projection | not established | not read in detail | none found | allowed | homepage read |
| PollCheck (seat tracker) | seat projection | not established | not read | not read | bars AI agents | existence from search results only |
| UKElect | forecast pages (addresses dated 11 February and 9 April 2026) | not established | not read | not read | 403 | existence from search results only |
| Poliwave | seat projection | not established | not read | not read | bars ClaudeBot | existence from search results only |
| Britain Predicts (New Statesman) | not established for this parliament | | not read | no reuse grant in its terms | allowed | not checked |

No current publisher was found that offers seat estimates under an open licence that would cover a site republishing them. YouGov's licence is the nearest, and it excludes automated collection and commercial predictive use.

## References

Electoral Calculus (2026) *Current prediction*. Available at: https://www.electoralcalculus.co.uk/prediction_main.html (Accessed 28 November 2026).

Inglesby, P. (n.d.) *APOGEE: Aggregating PredictiOns for the General ElEction*. GitHub repository `inglesp/apogee`. Available at: https://github.com/inglesp/apogee (Accessed 28 November 2026).

Ipsos (2024) *Ipsos MRP estimates Labour could win 453 seats and the Conservatives 115*, 18 June. Available at: https://www.ipsos.com/en-uk/uk-opinion-polls/ipsos-election-mrp (Accessed 28 November 2026). Data: *ipsos-mrp-2024-constituency-estimates-data.xlsx*, sheet "Constituency data".

Ipsos (n.d.) *Legal*, "Permission to use Documents" and "Copyright and Trademark". Available at: https://www.ipsos.com/en-uk/legal (Accessed 28 November 2026).

Manifold (n.d.) *Terms of Use*, section 2. Available at: https://manifold.markets/terms (Accessed 28 November 2026).

More in Common (2026) *The final MRP of Keir Starmer's premiership*, "Methodology". Available at: https://www.moreincommon.org.uk/research/the-final-mrp-of-keir-starmers-premiership/ (Accessed 28 November 2026).

The Economist (2024) *britain-mrp-2024-estimates*, README. GitHub repository. Available at: https://github.com/TheEconomist/britain-mrp-2024-estimates (Accessed 28 November 2026).

We Think (n.d.) *Terms and conditions*, "Intellectual Property". Available at: https://wethink.report/terms-and-conditions/ (Accessed 28 November 2026).

YouGov (2025) *Public data license*, last updated 7 March 2025. Available at: https://yougov.com/en-gb/about/terms/public-data-license (Accessed 28 November 2026).

YouGov (2026) *YouGov MRP shows Labour would be the largest party in a hung parliament were an election held tomorrow*. Available at: https://yougov.com/en-gb/articles/55618-yougov-mrp-shows-labour-would-be-the-largest-party-in-a-hung-parliament-were-an-election-held-tomorrow (Accessed 28 November 2026).
