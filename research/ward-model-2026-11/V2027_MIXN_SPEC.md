# `mixN` on the 2027 wards: specification

Written 28 December 2026, before `mixN` was run on any 2027 ward or on the two May 2026 checks below. **Research only.** Nothing is adopted or published.

## The 2027 run

`mixN` as in `SEALED_2024_SPEC.md`, on the 4,397 wards, inputs, polls (to 23 December 2026) and run date (26 December 2026) of `wards-2027-trial-3-repaired.json`. C2 is refitted in the same run and must equal that file exactly. A redrawn ward is placed at the weighted midpoint of its old wards. The swing part uses the past result C2 is given, and only where that day has a poll average; otherwise C2 with 2024 general election shares stands in.

## Why another check is needed

The tests of `mixN` used wards whose history was already in the model's data. In 2027, 2,334 wards take a filled past result and 430 are redrawn. So `mixN` is run on the same May 2026 wards, in January form, that tested those two methods for C2: 1,147 with a filled result at least three and a half years old, and 459 redrawn. To be harsh, `mixN` is not shown any other result from the ward's own council there.

**Rule, for each group:** share error lower than C2's, and wards called no more than 1% of the group fewer. If a group fails, the draft must say so and must not recommend `mixN` for those wards. These wards have been scored many times for other methods, so this is a safety check, not proof.

Expected rates for the draft are then worked out as in `addendum_evidence.mjs`, after it reproduces C2's 69.1% and 68.9%. Wards with no history at all use the January wards with their history blanked.

## Added the same day: should `mixN` be given candidate lists after nominations?

Written after the results above were seen, before any score below. The draft's term 4 keeps lists from C2 because a small change in how many wards Labour contests moved every forecast. `mixN` is tested on the six Mays (not May 2024) with polling day polls throughout: once with the real lists, once with the standing rule. **The draft gives it lists only if all three hold:** share error is lower with lists over the six elections together; in May 2026 it calls no more than 1% of wards fewer with them; and in May 2026, moving Labour's national rate from 96.3% to 95.8% changes the party first in no more than 2% of wards. Otherwise term 4 stands as it is.
