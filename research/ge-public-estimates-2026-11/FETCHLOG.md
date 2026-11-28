# Fetch log

All times UTC, 28 November 2026. Before any page on a host was fetched, its `robots.txt` was read with curl and parsed with Python's `urllib.robotparser` for ClaudeBot, Claude-User, Claude-Web and anthropic-ai. A page was fetched only if all four were allowed for that path, or the host answered 404 for `robots.txt` (no file). A host whose `robots.txt` answered 403, a challenge page or no response was treated as not fetchable. Web searches were used to find pages, never as the source of a figure or a term.

## robots.txt by host (first sweep, 22:56:29 to 22:56:40)

| Host | Finding | Fetched? |
|---|---|---|
| cdn.economistdatateam.com | 403 | no |
| www.economist.com | ClaudeBot, Claude-User, Claude-Web, anthropic-ai disallowed | no |
| flo.uri.sh (Flourish embeds) | 403 | no |
| public.flourish.studio | ClaudeBot disallowed | no |
| electionmaps.uk | Claude agents named; root allowed | yes |
| www.electoralcalculus.co.uk | 404 (no file); host intermittently unreachable (000) at 22:58 to 22:59, so fetches waited until it answered | yes |
| yougov.co.uk | 404 (no file) | no page fetched |
| yougov.com | allowed; no Claude group | yes |
| survation.com, www.survation.com | allowed | yes |
| moreincommon.org.uk, www.moreincommon.org.uk | allowed | yes |
| jlpartners.co.uk, www.jlpartners.co.uk | Claude agents named; root allowed | yes |
| focaldata.com, www.focaldata.com | allowed | yes |
| wethink.report | allowed | yes |
| savanta.com | allowed (its 2024 MRP page served a firewall page in the earlier competitor research) | no |
| www.ipsos.com | Claude agents named; root and `/sites/default/files/` allowed | yes |
| www.newstatesman.com, sotn.newstatesman.com | allowed | yes (terms only) |
| samf.substack.com | allowed | no (seat material is in paid posts) |
| manifold.markets | allowed | yes (terms only) |
| ig.ft.com | allowed | no |
| www.ft.com | ClaudeBot, Claude-Web, anthropic-ai disallowed | no |
| www.bbc.co.uk | ClaudeBot, Claude-Web, anthropic-ai disallowed | no |
| docs.google.com | all agents disallowed at root | no |
| github.com | allowed; repositories read through the GitHub API with `gh` | via API |
| raw.githubusercontent.com | 404 (no file) | no |
| electionsetc.com, www.britishpollingcouncil.org, www.statsforlefties.com | allowed | no |
| www.electionpolling.co.uk, principalfish.co.uk | 404 | no |
| stonehaven.uk, www.stonehaven.co, stonehaven.consulting, nowcast.electionmaps.uk | no usable answer | no |
| www.poliwave.com | ClaudeBot, Claude-Web, anthropic-ai disallowed (read 23:01) | no |
| www.ukelect.co.uk | 403 (read 23:01) | no |
| jonskeet.uk | 404 (no file) | yes (introduction page only) |

Hosts the earlier competitor research found barred and that were not re-tried here: pollcheck.co.uk and theweekinpolls.substack.com (both disallow Anthropic's crawlers; see `research/competitors-2026-11/COMPETITORS.md`, fetch log).

## GitHub API reads (gh, no file downloaded)

| Time | What |
|---|---|
| 22:55:47 | `inglesp/apogee`: repository metadata (no licence), README, top level, `data/`, `outputs/`, `scrapers/`, `parsers/` listings, and the source of seven scraper and parser files, to learn where each 2024 forecast was taken from |
| 22:57:09 | `TheEconomist/britain-mrp-2024-estimates`: metadata (no licence), listing, README |
| 22:57:19 | repository searches for 2024 constituency forecast data; `chrishanretty` repository list |

## Pages and files

Each row is one request. The sha256 is of the bytes received; pages were kept in a scratch folder outside the repository and are not committed.

| Time | URL | Status | robots | sha256 |
|---|---|---|---|---|
| 22:57:36 | https://yougov.com/en-gb/terms | 404 text/html;charset=UTF-8 | robots allowed | f4c8a545867b2916... |
| 22:57:37 | https://yougov.com/en-gb/legal | 404 text/html;charset=UTF-8 | robots allowed | 2ecfd6440041f1ee... |
| 22:57:38 | https://www.electoralcalculus.co.uk/ | 200 text/html | robots none(404) | b8d0e49d4210d54c... |
| 22:57:38 | https://electionmaps.uk/ | 200 text/html;charset=utf-8 | robots allowed | 3db05c41b8173d31... |
| 22:57:38 | https://www.moreincommon.org.uk/terms-and-conditions/ | 404 text/html; charset=UTF-8 | robots allowed | 13af8ad10398ed95... |
| 22:57:39 | https://manifold.markets/terms | 200 text/html; charset=utf-8 | robots allowed | 0aa8ceac1c09ca84... |
| 22:57:39 | https://www.focaldata.com/terms | 404 text/html; charset=utf-8 | robots allowed | 0eeaa5a2e2ba2fe5... |
| 22:57:40 | https://www.survation.com/terms-of-use/ | 404 text/html; charset=UTF-8 | robots allowed | 9e140f85002f66e6... |
| 22:57:41 | https://wethink.report/ | 200 text/html; charset=UTF-8 | robots allowed | 5c65625b65ac4438... |
| 22:57:41 | https://www.newstatesman.com/terms-and-conditions | 200 text/html; charset=UTF-8 | robots allowed | 88b63a2eebc0d7eb... |
| 22:57:42 | https://www.jlpartners.co.uk/ | 200 text/html;charset=utf-8 | robots allowed | a6ce48de9d872517... |
| 22:57:42 | https://www.ipsos.com/en-uk/terms-use | 404 text/html; charset=UTF-8 | robots allowed | dc2b4875ed0c9b42... |
| 22:57:50 | https://yougov.com/en-gb | 200 text/html;charset=UTF-8 | robots allowed | 4a8045a46af3e509... |
| 22:57:50 | https://www.moreincommon.org.uk/ | 200 text/html; charset=UTF-8 | robots allowed | aa1133cfdf549d53... |
| 22:57:51 | https://www.focaldata.com/ | 200 text/html | robots allowed | a025bf2f7636e303... |
| 22:57:51 | https://www.survation.com/ | 200 text/html; charset=UTF-8 | robots allowed | 6069a919ccf32100... |
| 22:57:52 | https://www.ipsos.com/en-uk | 200 text/html; charset=UTF-8 | robots allowed | 6a818b857606a924... |
| 22:57:58 | https://yougov.com/en-gb/about/terms/public-data-license | 200 text/html;charset=UTF-8 | robots allowed | 2ca7e4b3814bf503... |
| 22:57:58 | https://yougov.com/en-gb/about/terms/website | 200 text/html;charset=UTF-8 | robots allowed | 47606cae2e51cb2a... |
| 22:57:59 | https://www.ipsos.com/en-uk/legal | 200 text/html; charset=UTF-8 | robots allowed | b83a92db3687706a... |
| 22:57:59 | https://wethink.report/terms-and-conditions/ | 200 text/html; charset=UTF-8 | robots allowed | 6b624bd2555495db... |
| 22:58:00 | https://www.electoralcalculus.co.uk/homepage.html | 200 text/html | robots none(404) | 0ec1f5612ef7c3da... |
| 22:58:24 | https://www.electoralcalculus.co.uk/flatfile.html | 000  | robots none(404) |  |
| 22:59:29 | https://www.electoralcalculus.co.uk/flatfile.html | NOT FETCHED | robots unreadable(000) |  |
| 22:59:55 | https://www.electoralcalculus.co.uk/flatfile.html | NOT FETCHED | robots unreadable(000) |  |
| 22:59:55 | https://www.electoralcalculus.co.uk/prediction_main.html | NOT FETCHED | robots unreadable(000) |  |
| 22:59:55 | https://www.ipsos.com/en-uk/uk-opinion-polls/ipsos-election-mrp | 200 text/html; charset=UTF-8 | robots allowed | 8292a9381aa87e88... |
| 22:59:56 | https://www.moreincommon.org.uk/general-election-2024/mrp-3-july/ | 200 text/html; charset=UTF-8 | robots allowed | 7d466a6c10a4b252... |
| 22:59:56 | https://www.focaldata.com/blog/focaldata-prolific-uk-general-election-mrp-final-call | 200 text/html | robots allowed | e82b3b1c8afbe52a... |
| 22:59:56 | https://electionmaps.uk/nowcast | 200 text/html;charset=utf-8 | robots allowed | 9cb65429b6afa1b9... |
| 22:59:57 | https://manifold.markets/terms | 200 text/html; charset=utf-8 | robots allowed | 0aa8ceac1c09ca84... |
| 23:00:56 | https://www.ipsos.com/sites/default/files/ipsos-mrp-2024-constituency-estimates-data.xlsx | downloaded | robots allowed | 0b45ff40e84c4bb0... |
| 23:00:56 | https://www.electoralcalculus.co.uk/flatfile.html | 200 text/html | robots none(404) | 9434dab4a5a26dbd... |
| 23:00:56 | https://jonskeet.uk/election2024/introduction | 200 text/html; charset=utf-8 | robots allowed | 49b935b3dd71685a... |
| 23:02:25 | https://yougov.com/en-gb/articles/55618-yougov-mrp-shows-labour-would-be-the-largest-party-in-a-hung-parliament-were-an-election-held-tomorrow | 200 text/html;charset=UTF-8 | robots allowed | c2b150b597506fb9... |
| 23:02:26 | https://www.moreincommon.org.uk/research/the-final-mrp-of-keir-starmers-premiership/ | 200 text/html; charset=UTF-8 | robots allowed | 92417621d3742174... |
| 23:02:27 | https://www.poliwave.com/uk/gen/projection | NOT FETCHED | robots disallowed:ClaudeBot,Claude-Web,anthropic-ai |  |
| 23:02:27 | https://www.ukelect.co.uk/HTML/forecasts.html | NOT FETCHED | robots unreadable(403) |  |
| 23:02:27 | https://www.electoralcalculus.co.uk/prediction_main.html | 200 text/html | robots none(404) | 9ef64e97e4c6ecf5... |

Rows marked NOT FETCHED were refused by the rule above at that moment; the Electoral Calculus pages were fetched once its host answered again.

## Searches (used to find pages only)

Ten web searches, 22:56 to 23:01: 2024 constituency forecast datasets and licences; YouGov's 2024 MRP download; Electoral Calculus terms; Survation's final 2024 MRP; JL Partners' 2024 MRP; Sam Freedman's seat predictions; Stonehaven's final 2024 MRP; current MRP seat projections; Electoral Calculus's current prediction; Election Maps UK's nowcast. No figure or term in any document here is taken from a search summary.
