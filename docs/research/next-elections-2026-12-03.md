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

## Checkpoint

Primary-source review is in progress. This inventory does not verify or change any election year. UK Councils C1 has no merged PR at the initial check, so step 2 is held.
