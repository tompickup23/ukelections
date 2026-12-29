# Open sources for the wards redrawn for May 2027

Read on 26 December 2026. No Local Government Boundary Commission for England (LGBCE) shapefile was downloaded, opened or used.

## What defines a new ward

| Source | Licence, in the publisher's words | What it gives |
|---|---|---|
| Electoral Changes Orders, legislation.gov.uk | "All content is available under the Open Government Licence v3.0 except where otherwise stated" | Names and councillor numbers. A ward is "the area identified on the map by reference to the name of the ward", so not what it is made of |
| OS Boundary-Line | OS product page: "it's covered by the Open Government Licence (OGL)" | Not the 2027 wards yet. October 2026 release notes: "Boundary-Line only represents the boundaries that are currently operational; future dated or unsigned SIs will not be included." Preoperative files were found only for East and West Surrey |
| ONS ward and parish lookups | Open Government Licence v3.0 | May 2026 is the newest found. No May 2027 layer or lookup |
| LGBCE final reports, including electors in each new ward | No open licence found. "The mapping in this report is based upon Ordnance Survey material ... Unauthorised reproduction infringes Crown copyright and database right." | Text on contested boundaries only. Counts of unchanged wards, mostly without names |
| LGBCE electorate proformas (spreadsheets from councils) | None stated | Electors, parish and existing ward by polling district. Four downloaded on 26 December 2026 with the owner's permission: Cumberland, Somerset, Westmorland and Furness, Wirral |
| Councils' 2026 polling district reviews | See below | New ward by polling district: what the method needs |

So before May 2027 the new wards can be described only from the councils' polling district reviews, their electorate workbooks and the Commission's printed totals. None of these states an open licence except Somerset's site.

## Council by council

| Council | Order | 2026 review | Terms stated | Holds |
|---|---|---|---|---|
| North Yorkshire | SI 2026/1046 | [Initial proposals](https://www.northyorks.gov.uk/sites/default/files/2026-07/Interim%20review%202026%20initial%20proposals.pdf) | "© 2026 North Yorkshire Council"; no open licence found | New division, old code, parish, electors |
| Cumberland | SI 2026/1166 | [Proposals](https://www.cumberland.gov.uk/sites/default/files/2026-09/pd_review_-_proposals_-_final.pdf) | "© Cumberland Council 2026" | New ward, current district, parish. No electors |
| Somerset | SI 2026/1047 | Consultation schedule on the council's Citizen Space site | "All content is available under the Open Government Licence v3.0, except where otherwise stated" | New district, parish or parish ward, new division. No electors or old division |
| Westmorland and Furness | SI 2026/296 | Schedule on the council's consultation site | "© Westmorland & Furness Council 2026" | Old ward, district, electors. New wards only in comments, so not used |
| Wirral | SI 2026/1045 | [22 ward documents](https://haveyoursay.wirral.gov.uk/51032/widgets/154525/documents) | None found for the documents; the platform's terms bar reuse without the owner's consent | Electors before and after, and how many move to which ward |
| Middlesbrough | SI 2025/1345 | Appendix 1, Corporate Affairs Committee, 1 September 2026 | Not read | Site refuses automated requests |
| East Riding of Yorkshire | SI 2026/53 | Survey closed, documents not found | Not read | |
| Cheshire East | SI 2026/55 | None found | "© Cheshire East Council" | |
| Canterbury | SI 2025/141 | None found for the new wards | "All such rights are reserved" | |
| Stockton-on-Tees | SI 2023/1342 | Not needed | | Same 27 wards as SI 2022/966 |

## Whole parishes, parts of parishes, or no parish

Counted from the review text by a rough script, so read as approximate. "Parish wards" means at least one listed area is part of a parish.

| Council | Whole parishes only | Some parish wards | Some or all unparished | Not read by the script |
|---|---|---|---|---|
| Cumberland (55) | 2 | 35 | 13 | 5 |
| Somerset (93) | 55 | 30 | 0 seen | 8 |

A parish list alone would therefore define few Cumberland wards but over half of Somerset's. For the other councils there was no schedule to count from, or the electors are already printed (North Yorkshire, Wirral). LGBCE's reports say how many wards keep their boundaries: Wirral 9, Westmorland and Furness 7, East Riding 6, Middlesbrough 5, Cumberland 2. They name only Crewe St Barnabas (Cheshire East), so only that ward was carried over.

## Past results

| Councils | Source | Licence |
|---|---|---|
| Cumberland, North Yorkshire, Somerset, Westmorland and Furness (2022); Cheshire East, East Riding, Wirral (2023) | Andrew Teale, Local Elections Archive Project, council pages. All 323 old wards matched | CC BY-SA 3.0 |
| Stockton-on-Tees (2023), 26 of 27 wards | Wikipedia, 2023 Stockton-on-Tees Borough Council election | CC BY-SA 4.0 |
| Canterbury (2023) | Declarations on the council's site, not yet read | Rights reserved |
| Middlesbrough (2023) | Not read; the council's site refuses automated requests | |

## How it was read, and what is committed

Web pages and public PDFs were read as text; the original files were not kept. The owner then allowed 26 downloads, kept outside git in `~/ukelections-research-cache/redrawn-2026-12/downloads/`: the four workbooks above and Wirral's 22 ward documents. The rows taken from North Yorkshire's review, the results by ward and the inputs file stay outside git. This repository holds code, test results, how each ward was treated, and a few counts quoted in `REDRAWN_RESULTS.md` to explain a decision. Wirral's counts of electors moved between wards were taken out of the code in review and are kept outside git; an earlier branch, `claude/wards-2027-redrawn-more`, still shows them. Whether counts taken from a council document with no open licence may be published is a decision for the owner.
