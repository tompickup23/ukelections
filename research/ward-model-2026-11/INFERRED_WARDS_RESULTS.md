# The 124 inferred wards: what the review found

28 December 2026. Standard fixed first: `INFERRED_WARDS_SPEC.md`. **Research only: no forecast, stored file or pre-registration text was changed.**

## Answer

**All 124 are good enough to lock: 122 safe, 2 safe with a note, none unsafe.** They elect 236 councillors. Verdict for each ward: `results/inferred_wards_verdicts.csv`.

| Council | Wards | Safe | With a note | What names the old wards |
|---|---|---|---|---|
| Cheshire East | 46 | 46 | 0 | The council's March 2024 scheme lists the polling districts of each proposed ward; the Commission's final report gives the changes |
| East Riding of Yorkshire | 26 | 25 | 1 | Draft and final reports, group submissions and the council's electorate workbook |
| Canterbury | 24 | 24 | 0 | The council's 2026 polling district review lists new wards by district |
| Middlesbrough | 20 | 20 | 0 | Draft and final reports and submissions; all 20 old and new totals balance |
| Somerset | 8 | 7 | 1 | The council's 2026 schedule lists new divisions by district |

## The two with a note

- **Burnham-on-Sea North, Berrow and Brean.** PR 294's shares are wrong. The council's schedule puts the Brue and Marine wards of Burnham Without in this division, and both lie in the old Brent division, but PR 294 left them out as uncertain. The totals of the neighbouring divisions put them at about 1,122 electors. Brent is the larger old division, at 57% and not 38%. The forecast moves by 1.0 point at most and names the same party first.
- **West Wolds.** The draft report gives it as "ranging from Cottam to Seaton Ross parishes" (para 55), not as a list. The parish list comes from what the neighbouring wards leave over, and it matches the Commission's electorate exactly in both years. Read strictly, the 35% limit on electors that cannot be placed would fail it, because few of its parishes are named. **Passing it is a judgement**, made because its largest old ward is not in doubt and because giving its three old wards equal shares still leaves the same party first.

## What PR 294's shares leave out

Where part of an old ward moved and the exact number was not printed, PR 294 dropped that part. The second reading estimates it from the totals. Agreement is below 95% in 17 wards, lowest in Burnham (81%), Greenhill in Canterbury (82%) and Shavington (83%). **The fuller shares are generally the better ones** and should be used if the forecast is rerun, except in the two southern Wilmslow wards. There the second reading guessed that part of old Wilmslow East moved west. The council's scheme says all of polling district 8FA1 did, and that part of 8FC1 came the other way, which would be about 7% of Wilmslow East and Dean Row. Those two need their shares set from the scheme first.

## Does it matter to the forecast?

C2 and `mixN` were refitted in a private folder. With PR 294's shares the stored fourth trial came back exactly.

| Shares used | Wards whose first party changes | Largest move in any party's share |
|---|---|---|
| Second reading | 0 of 124 | 5.4 points (Shavington, North Ormesby and Boyds) |
| Least favourable reading of the doubtful wards | 0 of 124 | 6.5 points (West Wolds) |

The doubtful wards given a least favourable reading were West Wolds, St Stephen's, Pallister and Priestfields, Brambles and Thorntree, and Bridlington Central and Old Town.

## A fault this turned up in the model

**A tiny piece of an old ward can move a party's forecast by 15 points.** The model reads any past share above zero as the party's result across the whole ward. In a first run, about 11 electors from Bridlington North, where Reform UK had stood, took Reform UK in North Wolds and Coastal from 29.5% to 14.3%. The piece was a balancing figure, so the runs above drop pieces under 1%, but the fault also applies to larger ones.

**The stored forecast already contains it.** In 99 of the 430 redrawn wards, 27 of them inferred, some party's past share comes from old wards making up less than half of the new one. In Birkenhead and Tranmere under 1% of the ward gives Reform UK a past share of 0.02%, and it is forecast 10.6%. In Prenton it is 2% of the ward, and 11.0%. `inferred_wards_slivers.py` lists them. The size of the error is not known, and nothing has been changed. A fix needs its own rules and a test on past elections.

## Limits

- The second reading saw the same totals as PR 294, so where both rest on totals they can share a mistake. Equal totals do not prove a parish list: in East Riding many other small swaps of districts would give the same sums. The named districts and parishes are the stronger evidence.
- The Cheshire East reader was given the council's later reply in place of its scheme. The scheme was then checked separately. It supports the main old wards of all 46. It differs from the second reading on small pieces: Wilmslow, above; about 3% of Sandbach East and Central; and districts in Knutsford and two Macclesfield wards that add almost no electors. The Commission's later changes account for Dane Valley's 4%.
- The Commission's boundary files and printed order maps were not used, so no boundary was checked on a map.
- This does not cover the 306 wards reviewed earlier. One of them, Burnham-on-Sea South and Highbridge North, is given a single old division, but about 16% of it appears to come from old Burnham North.

## Sources

- Cheshire East Council, *Warding Proposal Report*, version 5, 15 March 2024, sections 4.1 to 4.48. <https://www.cheshireeast.gov.uk/pdf/elections/electoral-review/cec-wardingproposalreport-v5-final-20240315.pdf>
- Local Government Boundary Commission for England, final recommendations: Canterbury (July 2024), Cheshire East (May 2025), Middlesbrough (2025), East Riding of Yorkshire (September 2025), Somerset (2026); draft recommendations for East Riding of Yorkshire (2025) <https://www.lgbce.org.uk/sites/default/files/2025-02/east_riding_of_yorkshire_draft_recommendations_report_0.pdf> and Middlesbrough (July 2024).
- Canterbury City Council and Somerset Council, polling district reviews 2026; electorate workbooks of the five councils.

The readings, with shares and paragraph references for each ward, are kept outside git because most of the council documents state no open licence.

## To repeat

    python inferred_wards_review.py <folder of readings>
    python inferred_wards_effect.py <folder of readings> same    # must give the stored trial back
    python inferred_wards_effect.py <folder of readings> all
    python inferred_wards_slivers.py
