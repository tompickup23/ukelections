# Election schedule verification | 3 December 2026

Baseline: UK Elections `16e0694`, calendar checked 24 October 2026. UK Councils registry SHA-256 `92aaf1637f58501fdf1bee272d72923e2b49249f428fe53259175ba6727d4f1d`. The 296-profile denominator is the registry joined to the pinned England 2026/27 council tax table. The registry was read only. Barnsley and Sheffield use the two existing importer predecessor joins.

## Baseline

The English billing set has 220 verified records, 65 unverified records and 11 records marked abolished. The importer admits 174 schedules. It excludes another 46 verified records because the quote does not contain the next year. No record is missing after the two existing predecessor joins. The Surrey record is incorrectly keyed to Surrey Heath; review identity before any downstream import.

The remaining 122 profiles are listed below. A blank year is retained until primary text supports it. An election of a proposed successor is not an ordinary election of the existing council.

| GSS | Council | Class | Existing status | Existing year | Import gap |
|---|---|---|---|---:|---|
| E06000001 | Hartlepool | Unitary authority | unverified |  | No verified year |
| E06000006 | Halton | Unitary authority | unverified |  | No verified year |
| E06000008 | Blackburn with Darwen | Unitary authority | unverified |  | No verified year |
| E06000009 | Blackpool | Unitary authority | unverified |  | No verified year |
| E06000013 | North Lincolnshire | Unitary authority | unverified |  | No verified year |
| E06000021 | Stoke-on-Trent | Unitary authority | unverified |  | No verified year |
| E06000025 | South Gloucestershire | Unitary authority | unverified |  | No verified year |
| E06000030 | Swindon | Unitary authority | verified | 2030 | Year not in quote |
| E06000031 | Peterborough | Unitary authority | unverified |  | No verified year |
| E06000033 | Southend-on-Sea | Unitary authority | unverified |  | No verified year |
| E06000038 | Reading | Unitary authority | unverified |  | No verified year |
| E06000039 | Slough | Unitary authority | unverified |  | No verified year |
| E06000040 | Windsor and Maidenhead | Unitary authority | unverified |  | No verified year |
| E06000043 | Brighton and Hove | Unitary authority | verified | 2027 | Year not in quote |
| E06000044 | Portsmouth | Unitary authority | unverified |  | No verified year |
| E06000047 | County Durham | Unitary authority | verified | 2029 | Year not in quote |
| E06000055 | Bedford | Unitary authority | verified | 2027 | Year not in quote |
| E06000056 | Central Bedfordshire | Unitary authority | verified | 2027 | Year not in quote |
| E07000011 | Huntingdonshire | Non-metropolitan district | unverified |  | No verified year |
| E07000012 | South Cambridgeshire | Non-metropolitan district | unverified |  | No verified year |
| E07000033 | Bolsover | Non-metropolitan district | unverified |  | No verified year |
| E07000035 | Derbyshire Dales | Non-metropolitan district | unverified |  | No verified year |
| E07000036 | Erewash | Non-metropolitan district | unverified |  | No verified year |
| E07000041 | Exeter | Non-metropolitan district | unverified |  | No verified year |
| E07000042 | Mid Devon | Non-metropolitan district | unverified |  | No verified year |
| E07000043 | North Devon | Non-metropolitan district | unverified |  | No verified year |
| E07000044 | South Hams | Non-metropolitan district | unverified |  | No verified year |
| E07000047 | West Devon | Non-metropolitan district | unverified |  | No verified year |
| E07000062 | Hastings | Non-metropolitan district | unverified |  | No verified year |
| E07000063 | Lewes | Non-metropolitan district | unverified |  | No verified year |
| E07000067 | Braintree | Non-metropolitan district | unverified |  | No verified year |
| E07000071 | Colchester | Non-metropolitan district | unverified |  | No verified year |
| E07000076 | Tendring | Non-metropolitan district | unverified |  | No verified year |
| E07000082 | Stroud | Non-metropolitan district | unverified |  | No verified year |
| E07000083 | Tewkesbury | Non-metropolitan district | unverified |  | No verified year |
| E07000084 | Basingstoke and Deane | Non-metropolitan district | unverified |  | No verified year |
| E07000085 | East Hampshire | Non-metropolitan district | unverified |  | No verified year |
| E07000086 | Eastleigh | Non-metropolitan district | verified | 2027 | Year not in quote |
| E07000088 | Gosport | Non-metropolitan district | verified | 2028 | Year not in quote |
| E07000089 | Hart | Non-metropolitan district | unverified |  | No verified year |
| E07000092 | Rushmoor | Non-metropolitan district | unverified |  | No verified year |
| E07000094 | Winchester | Non-metropolitan district | unverified |  | No verified year |
| E07000095 | Broxbourne | Non-metropolitan district | unverified |  | No verified year |
| E07000099 | North Hertfordshire | Non-metropolitan district | verified | 2028 | Year not in quote |
| E07000102 | Three Rivers | Non-metropolitan district | unverified |  | No verified year |
| E07000103 | Watford | Non-metropolitan district | unverified |  | No verified year |
| E07000107 | Dartford | Non-metropolitan district | unverified |  | No verified year |
| E07000110 | Maidstone | Non-metropolitan district | verified | 2028 | Year not in quote |
| E07000113 | Swale | Non-metropolitan district | unverified |  | No verified year |
| E07000114 | Thanet | Non-metropolitan district | unverified |  | No verified year |
| E07000119 | Fylde | Non-metropolitan district | unverified |  | No verified year |
| E07000122 | Pendle | Non-metropolitan district | unverified |  | No verified year |
| E07000125 | Rossendale | Non-metropolitan district | verified | 2028 | Year not in quote |
| E07000128 | Wyre | Non-metropolitan district | unverified |  | No verified year |
| E07000131 | Harborough | Non-metropolitan district | unverified |  | No verified year |
| E07000135 | Oadby and Wigston | Non-metropolitan district | unverified |  | No verified year |
| E07000137 | East Lindsey | Non-metropolitan district | unverified |  | No verified year |
| E07000145 | Great Yarmouth | Non-metropolitan district | unverified |  | No verified year |
| E07000148 | Norwich | Non-metropolitan district | unverified |  | No verified year |
| E07000149 | South Norfolk | Non-metropolitan district | unverified |  | No verified year |
| E07000175 | Newark and Sherwood | Non-metropolitan district | unverified |  | No verified year |
| E07000193 | East Staffordshire | Non-metropolitan district | unverified |  | No verified year |
| E07000194 | Lichfield | Non-metropolitan district | unverified |  | No verified year |
| E07000195 | Newcastle-under-Lyme | Non-metropolitan district | verified | 2030 | Year not in quote |
| E07000207 | Elmbridge | Non-metropolitan district | abolished |  | Abolition record; identity and order to review |
| E07000208 | Epsom and Ewell | Non-metropolitan district | abolished |  | Abolition record; identity and order to review |
| E07000209 | Guildford | Non-metropolitan district | abolished |  | Abolition record; identity and order to review |
| E07000210 | Mole Valley | Non-metropolitan district | abolished |  | Abolition record; identity and order to review |
| E07000211 | Reigate and Banstead | Non-metropolitan district | abolished |  | Abolition record; identity and order to review |
| E07000212 | Runnymede | Non-metropolitan district | abolished |  | Abolition record; identity and order to review |
| E07000213 | Spelthorne | Non-metropolitan district | abolished |  | Abolition record; identity and order to review |
| E07000214 | Surrey Heath | Non-metropolitan district | abolished |  | Abolition record; identity and order to review |
| E07000215 | Tandridge | Non-metropolitan district | abolished |  | Abolition record; identity and order to review |
| E07000216 | Waverley | Non-metropolitan district | abolished |  | Abolition record; identity and order to review |
| E07000217 | Woking | Non-metropolitan district | abolished |  | Abolition record; identity and order to review |
| E07000220 | Rugby | Non-metropolitan district | unverified |  | No verified year |
| E07000221 | Stratford-on-Avon | Non-metropolitan district | unverified |  | No verified year |
| E07000223 | Adur | Non-metropolitan district | unverified |  | No verified year |
| E07000226 | Crawley | Non-metropolitan district | unverified |  | No verified year |
| E07000228 | Mid Sussex | Non-metropolitan district | unverified |  | No verified year |
| E07000235 | Malvern Hills | Non-metropolitan district | unverified |  | No verified year |
| E07000237 | Worcester | Non-metropolitan district | unverified |  | No verified year |
| E07000238 | Wychavon | Non-metropolitan district | unverified |  | No verified year |
| E07000241 | Welwyn Hatfield | Non-metropolitan district | unverified |  | No verified year |
| E07000242 | East Hertfordshire | Non-metropolitan district | verified | 2027 | Year not in quote |
| E08000002 | Bury | Metropolitan district | unverified |  | No verified year |
| E08000011 | Knowsley | Metropolitan district | unverified |  | No verified year |
| E08000012 | Liverpool | Metropolitan district | verified | 2027 | Year not in quote |
| E08000013 | St Helens | Metropolitan district | verified | 2030 | Year not in quote |
| E08000039 | Sheffield | Metropolitan district | unverified |  | No verified year |
| E09000002 | Barking and Dagenham | London borough | verified | 2030 | Year not in quote |
| E09000003 | Barnet | London borough | verified | 2030 | Year not in quote |
| E09000004 | Bexley | London borough | verified | 2030 | Year not in quote |
| E09000005 | Brent | London borough | verified | 2030 | Year not in quote |
| E09000006 | Bromley | London borough | verified | 2030 | Year not in quote |
| E09000007 | Camden | London borough | verified | 2030 | Year not in quote |
| E09000008 | Croydon | London borough | verified | 2030 | Year not in quote |
| E09000009 | Ealing | London borough | verified | 2030 | Year not in quote |
| E09000010 | Enfield | London borough | verified | 2030 | Year not in quote |
| E09000011 | Greenwich | London borough | verified | 2030 | Year not in quote |
| E09000012 | Hackney | London borough | verified | 2030 | Year not in quote |
| E09000013 | Hammersmith and Fulham | London borough | verified | 2030 | Year not in quote |
| E09000014 | Haringey | London borough | verified | 2030 | Year not in quote |
| E09000015 | Harrow | London borough | verified | 2030 | Year not in quote |
| E09000016 | Havering | London borough | verified | 2030 | Year not in quote |
| E09000017 | Hillingdon | London borough | verified | 2030 | Year not in quote |
| E09000018 | Hounslow | London borough | verified | 2030 | Year not in quote |
| E09000019 | Islington | London borough | verified | 2030 | Year not in quote |
| E09000020 | Kensington and Chelsea | London borough | verified | 2030 | Year not in quote |
| E09000021 | Kingston upon Thames | London borough | verified | 2030 | Year not in quote |
| E09000022 | Lambeth | London borough | verified | 2030 | Year not in quote |
| E09000023 | Lewisham | London borough | verified | 2030 | Year not in quote |
| E09000024 | Merton | London borough | verified | 2030 | Year not in quote |
| E09000025 | Newham | London borough | verified | 2030 | Year not in quote |
| E09000026 | Redbridge | London borough | verified | 2030 | Year not in quote |
| E09000027 | Richmond upon Thames | London borough | verified | 2030 | Year not in quote |
| E09000028 | Southwark | London borough | verified | 2030 | Year not in quote |
| E09000029 | Sutton | London borough | verified | 2030 | Year not in quote |
| E09000030 | Tower Hamlets | London borough | verified | 2030 | Year not in quote |
| E09000031 | Waltham Forest | London borough | verified | 2030 | Year not in quote |
| E09000032 | Wandsworth | London borough | verified | 2030 | Year not in quote |
| E09000033 | Westminster | London borough | verified | 2030 | Year not in quote |

## Result

The review adds 17 verified years and replaces eight existing verified source quotes with explicit-year council text. The billing set now has 237 verified, 48 unverified and 11 abolished records. The importer selection rule would admit 199 schedules, compared with 174 before; 97 remain excluded. This is a source-data calculation, not a new UK Councils build measurement. Its pinned assertions will need updating when the repin is authorised to proceed.

The Surrey county record used Surrey Heath's GSS code. It now uses E10000030 and a separate Surrey Heath record uses E07000214. SI 2026/264, articles 2, 5(5) and 46, establishes the district's abolition. No election year was assigned to it.

The original calendar schema and method text are unchanged. Held records use an unknown pattern rather than retaining an unsupported pattern label. The companion provenance file retains the October recorded read date for unchanged evidence; only freshly read sources get 3 December. Public check labels use these per-record dates. The audit JSON contains the fixed denominator, all 122 review outcomes, source passages, read dates and statutory references. Search results were leads, not evidence. No year was calculated, rolled forward or borrowed from another authority.

Where current pages describe existing-boundary elections separately from a proposed successor, only the existing authority is considered. No new postponement or reorganisation instrument is asserted from a council announcement. Conflicting or qualified material is held as unverified.

## Counts

Nation counts cover the whole source file. Class counts cover the 296 billing profiles only. The extra English record is the identity correction, not an extra billing profile.

| Scope | Verified before | Verified after | Unverified before | Unverified after | Abolished before | Abolished after |
|---|---:|---:|---:|---:|---:|---:|
| Billing profiles | 220 | 237 | 65 | 48 | 11 | 11 |
| England | 228 | 245 | 65 | 48 | 11 | 12 |
| Scotland | 32 | 32 | 0 | 0 | 0 | 0 |
| Wales | 22 | 22 | 0 | 0 | 0 | 0 |
| London borough | 33 | 33 | 0 | 0 | 0 | 0 |
| Metropolitan district | 33 | 33 | 3 | 3 | 0 | 0 |
| Non-metropolitan district | 104 | 115 | 49 | 38 | 11 | 11 |
| Unitary authority | 50 | 56 | 13 | 7 | 0 | 0 |

## Changed records

Every changed billing record is listed here, including held records whose review note changed. The linked source is the date source or evidence supporting the hold. The audit JSON records additional pattern and conflicting evidence. A search link is explicitly a search, not a verified source.

| GSS | Council | Result | Source or review |
|---|---|---|---|
| E06000001 | Hartlepool | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Hartlepool&results-count=100) |
| E06000006 | Halton | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Halton&results-count=100) |
| E06000008 | Blackburn with Darwen | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Blackburn%20with%20Darwen&results-count=100) |
| E06000009 | Blackpool | 2027 | [Source](https://www.blackpool.gov.uk/your-council/the-council/council-constitution-and-plans/blackpool-council-constitution-1/part-1-summary-and-explanation) |
| E06000013 | North Lincolnshire | 2027 | [Source](https://www.northlincs.gov.uk/your-council/about-elections-and-voting/elections-and-voting-information/local-elections/) |
| E06000021 | Stoke-on-Trent | 2027 | [Source](https://www.stoke.gov.uk/info/20017/elections/774/reapplying_for_postal_votes/2) |
| E06000025 | South Gloucestershire | 2027 | [Source](https://www.southglos.gov.uk/about-council/elections-voting/current-upcoming-elections) |
| E06000031 | Peterborough | 2027 | [Source](https://www.peterborough.gov.uk/council/local-government-reorganisation) |
| E06000033 | Southend-on-Sea | 2027 | [Source](https://www.southend.gov.uk/council-8/local-government-reorganisation-lgr-southend-sea/3) |
| E06000038 | Reading | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Reading&results-count=100) |
| E06000039 | Slough | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Slough&results-count=100) |
| E06000040 | Windsor and Maidenhead | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Windsor%20and%20Maidenhead&results-count=100) |
| E06000043 | Brighton and Hove | 2027 | [Source](https://www.brighton-hove.gov.uk/council-and-democracy/voting-and-elections/upcoming-elections-and-referendums) |
| E06000044 | Portsmouth | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Portsmouth&results-count=100) |
| E06000056 | Central Bedfordshire | 2027 | [Source](https://www.centralbedfordshire.gov.uk/about-your-council/councillors-find-your-councillor/how-become-councillor) |
| E07000011 | Huntingdonshire | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Huntingdonshire&results-count=100) |
| E07000012 | South Cambridgeshire | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=South%20Cambridgeshire&results-count=100) |
| E07000033 | Bolsover | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Bolsover&results-count=100) |
| E07000035 | Derbyshire Dales | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Derbyshire%20Dales&results-count=100) |
| E07000036 | Erewash | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Erewash&results-count=100) |
| E07000041 | Exeter | 2027 | [Source](https://exeter.gov.uk/council-and-democracy/council-information/local-government-reorganisation/) |
| E07000042 | Mid Devon | unverified | [Source](https://www.middevon.gov.uk/your-council/voting-elections/future-election-dates/) |
| E07000043 | North Devon | 2027 | [Source](https://www.northdevon.gov.uk/council/voting-and-elections/reapplying-for-postal-vote) |
| E07000044 | South Hams | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=South%20Hams&results-count=100) |
| E07000047 | West Devon | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=West%20Devon&results-count=100) |
| E07000062 | Hastings | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Hastings&results-count=100) |
| E07000063 | Lewes | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Lewes&results-count=100) |
| E07000067 | Braintree | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Braintree&results-count=100) |
| E07000071 | Colchester | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Colchester&results-count=100) |
| E07000076 | Tendring | 2027 | [Source](https://www.tendringdc.gov.uk/news/more-time-agreed-to-prepare-three-new-community-councils-for-clacton-on-sea-holland-on-sea-and-west-clacton-jaywick-sands) |
| E07000082 | Stroud | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Stroud&results-count=100) |
| E07000083 | Tewkesbury | unverified | [Source](https://tewkesbury.gov.uk/about-the-council/voting-and-elections/elected-representatives/) |
| E07000084 | Basingstoke and Deane | 2027 | [Source](https://www.basingstoke.gov.uk/future-councils) |
| E07000085 | East Hampshire | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=East%20Hampshire&results-count=100) |
| E07000089 | Hart | 2027 | [Source](https://www.hart.gov.uk/voting-and-elections/6-may-2027-information-candidates-and-agents) |
| E07000092 | Rushmoor | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Rushmoor&results-count=100) |
| E07000094 | Winchester | 2027 | [Source](https://www.winchester.gov.uk/no-listing/devolution-and-local-government-reorganisation) |
| E07000095 | Broxbourne | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Broxbourne&results-count=100) |
| E07000099 | North Hertfordshire | 2028 | [Source](https://www.north-herts.gov.uk/current-elections-and-councillor-vacancies) |
| E07000102 | Three Rivers | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Three%20Rivers&results-count=100) |
| E07000103 | Watford | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Watford&results-count=100) |
| E07000107 | Dartford | 2027 | [Source](https://www.dartford.gov.uk/council-democracy/devolution-local-government-reorganisation) |
| E07000110 | Maidstone | 2028 | [Source](https://maidstone.gov.uk/home/primary-services/council-and-democracy/voting-and-elections/local-and-parish-elections) |
| E07000113 | Swale | unverified | [Source](https://swale.gov.uk/your-council/be-a-councillor) |
| E07000114 | Thanet | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Thanet&results-count=100) |
| E07000119 | Fylde | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Fylde&results-count=100) |
| E07000122 | Pendle | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Pendle&results-count=100) |
| E07000125 | Rossendale | 2028 | [Source](https://www.rossendale.gov.uk/elections-voting/elections/2) |
| E07000128 | Wyre | unverified | [Source](https://www.wyre.gov.uk/elections/general-information-1) |
| E07000131 | Harborough | 2027 | [Source](https://www.harborough.gov.uk/news/article/1972/local_government_re-organisation_update) |
| E07000135 | Oadby and Wigston | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Oadby%20and%20Wigston&results-count=100) |
| E07000137 | East Lindsey | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=East%20Lindsey&results-count=100) |
| E07000145 | Great Yarmouth | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Great%20Yarmouth&results-count=100) |
| E07000148 | Norwich | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Norwich&results-count=100) |
| E07000149 | South Norfolk | 2027 | [Source](https://www.southnorfolkandbroadland.gov.uk/council/devolution-for-norfolk) |
| E07000175 | Newark and Sherwood | 2027 | [Source](https://www.newark-sherwooddc.gov.uk/news/2026/government-provides-further-update-local-government-reorganisation) |
| E07000193 | East Staffordshire | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=East%20Staffordshire&results-count=100) |
| E07000194 | Lichfield | unverified | [Source](https://www.lichfielddc.gov.uk/council/devolution-local-government-reorganisation) |
| E07000214 | Surrey Heath | abolished | [Source](https://www.legislation.gov.uk/uksi/2026/264/made) |
| E07000220 | Rugby | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Rugby&results-count=100) |
| E07000221 | Stratford-on-Avon | unverified | [Source](https://www.stratford.gov.uk/council-democracy/local-government-reorganisation-and-devolution.cfm) |
| E07000223 | Adur | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Adur&results-count=100) |
| E07000226 | Crawley | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Crawley&results-count=100) |
| E07000228 | Mid Sussex | 2027 | [Source](https://www.midsussex.gov.uk/election-and-voting/elections-and-results/upcoming-elections) |
| E07000235 | Malvern Hills | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Malvern%20Hills&results-count=100) |
| E07000237 | Worcester | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Worcester&results-count=100) |
| E07000238 | Wychavon | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Wychavon&results-count=100) |
| E07000241 | Welwyn Hatfield | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Welwyn%20Hatfield&results-count=100) |
| E07000242 | East Hertfordshire | 2027 | [Source](https://www.eastherts.gov.uk/elections-and-voting/changes-postal-voting) |
| E08000002 | Bury | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Bury&results-count=100) |
| E08000011 | Knowsley | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Knowsley&results-count=100) |
| E08000039 | Sheffield | unverified | [Statutory search only](https://www.legislation.gov.uk/all/data.feed?title=Sheffield&results-count=100) |
| E09000004 | Bexley | 2030 | [Source](https://www.bexley.gov.uk/about-council/democracy-and-elections/voting-and-elections/elections/local-elections) |
| E09000006 | Bromley | 2030 | [Source](https://www.bromley.gov.uk/elections-voting/councillors) |
| E10000030 | Surrey | County identifier corrected | [SI 2026/264, art.3](https://www.legislation.gov.uk/uksi/2026/264/made) |

## Still unverified

| GSS | Council | Reason |
|---|---|---|
| E06000001 | Hartlepool | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E06000006 | Halton | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E06000008 | Blackburn with Darwen | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E06000038 | Reading | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E06000039 | Slough | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E06000040 | Windsor and Maidenhead | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E06000044 | Portsmouth | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000011 | Huntingdonshire | Reviewed 2026-12-03. The council states a cycle and a past election, but this review did not establish an explicit next ordinary year. No year was carried forward. |
| E07000012 | South Cambridgeshire | Reviewed 2026-12-03. The council distinguishes its May 2026 election from possible successor elections. No next ordinary year for this authority was established. |
| E07000033 | Bolsover | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000035 | Derbyshire Dales | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000036 | Erewash | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000042 | Mid Devon | Reviewed 2026-12-03. The future-election table qualifies the district election as subject to reorganisation, while a later council update says existing district elections will go ahead in May 2027. Held unverified because the published sources disagree. |
| E07000044 | South Hams | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000047 | West Devon | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000062 | Hastings | Reviewed 2026-12-03. The new timetable concerns proposed successor authorities. No next ordinary year for the existing borough was established. |
| E07000063 | Lewes | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000067 | Braintree | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000071 | Colchester | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000082 | Stroud | Reviewed 2026-12-03. The material reviewed identifies elections elsewhere or proposed successors. No next ordinary district year was established. |
| E07000083 | Tewkesbury | Reviewed 2026-12-03. The election pages give a borough poll in May 2027, but the council also publishes a statement that shadow elections replace existing elections. Held unverified with both passages recorded. |
| E07000085 | East Hampshire | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000092 | Rushmoor | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000095 | Broxbourne | Reviewed 2026-12-03. A reference to elections in the area does not identify the next ordinary election of this authority. |
| E07000102 | Three Rivers | Reviewed 2026-12-03. Council material reviewed concerns likely successor elections. It does not establish the next ordinary election of the existing district. |
| E07000103 | Watford | Reviewed 2026-12-03. Council material reviewed concerns proposed successor elections. It does not establish the next ordinary election of the existing borough. |
| E07000113 | Swale | Reviewed 2026-12-03. A council page gives 6 May 2027, but the earlier record reports a different date on another council page. The conflicting page could not be re-read, so the date remains unverified. |
| E07000114 | Thanet | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000119 | Fylde | Reviewed 2026-12-03. The dated material obtained concerns parish elections. No next ordinary borough year was established. |
| E07000122 | Pendle | Reviewed 2026-12-03. The dated material obtained concerns proposed successor elections. No next ordinary borough year was established. |
| E07000128 | Wyre | Reviewed 2026-12-03. The general elections page gives May 2027 without identifying the existing borough, while the reorganisation page describes shadow elections. The type of election remains unresolved. |
| E07000135 | Oadby and Wigston | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000137 | East Lindsey | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000145 | Great Yarmouth | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000148 | Norwich | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000193 | East Staffordshire | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000194 | Lichfield | Reviewed 2026-12-03. The reorganisation update says existing councils will vote in May 2027. The council election schedule could not be re-read to resolve the existing conflicting timetable. Held unverified. |
| E07000220 | Rugby | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000221 | Stratford-on-Avon | Reviewed 2026-12-03. The council timetable identifies existing district boundary elections in May 2027. A current whole-council pattern source could not be read; the older electoral order specifies thirds. Held pending verification of the later whole-council resolution. |
| E07000223 | Adur | Reviewed 2026-12-03. The council states there will be no Adur election in 2027 and discusses a proposed successor election in 2028. No next ordinary Adur year was established. |
| E07000226 | Crawley | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000235 | Malvern Hills | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000237 | Worcester | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000238 | Wychavon | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E07000241 | Welwyn Hatfield | Reviewed 2026-12-03. A reference to elections in the area does not identify the next ordinary election of this authority. |
| E08000002 | Bury | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |
| E08000011 | Knowsley | Reviewed 2026-12-03. The explicit 2027 date obtained concerns parish elections. A later boundary review is not evidence of the next ordinary borough election. |
| E08000039 | Sheffield | Reviewed 2026-12-03. The statutory search and council pages obtained did not establish the next ordinary election year for this existing authority. No year inferred from past polls or neighbouring councils. |

## UK Councils gate

C1 must merge before step 2 starts. At the review checkpoint, branch `data/local-links-2026-12` has no merged PR. No UK Councils file has been changed, imported or built by this task. The published dossier measurement remains 70 C2 built and 226 absent, with the election schedule component at 174 built and 122 absent. The projected schedule selection is 199 built and 97 absent, subject to a later repin and clean build. The overall C2 count cannot be inferred from the schedule gain alone.

Required order: merge C1 before the UK Councils work begins; merge UK Elections before the final UK Councils pin is accepted. A branch-head pin must be replaced with the UK Elections merge commit and SHA-256 before UK Councils merges.

## Re-run

```sh
cd /Users/tompickup/wt/uke-next-elections-2026-12
export PATH=/Users/tompickup/.nvm/versions/node/v22.23.4/bin:$PATH
npx vitest run tests/next-elections.test.ts tests/council-next-elections-provenance.test.ts
npm test
npm run validate:backend
npm run check
```

## Local validation

The focused schedule and provenance suites pass all 19 tests. The full suite has 1,365 passing tests, 17 skipped tests and two failures already present at the baseline commit. Backend validation passes. Astro check reports zero errors and zero warnings, with 65 hints. No full build or browser suite was run in this step; the PR workflow uses unit tests, backend validation and Astro check because the full historic data corpus is not committed.

The existing failures are `tests/byelection-feeds.test.mjs`, whose scorecard ends on 19 November and exceeds the fourteen-day freshness limit, and `tests/declaration-sources.test.mjs`, which lists ten contests on 10 December without a declaration source or hand-read-only reason. Those files were not edited. The initial hosted run also failed on these same tests. A final head-specific hosted result is recorded in the PR Handoff comment.
