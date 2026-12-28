# Draft addendum to the May 2027 pre-registration

**Draft only, sixth version, 28 December 2026. Not applied.** `docs/preregistration-2027.md` is unchanged, and only the owner can adopt one of these. Earlier versions are in the history of this file. The fifth named C2. **This one names `mixN`,** a mix of three methods that beat C2 in a test fixed in advance.

**Decided by the owner on 28 December 2026: version C, with `mixN` named and C2 and U1 locked beside it.** Versions A and B stay here as the record of what else was considered. The addendum itself is still to be applied, once the two choices about the ward list under "What the owner decides" are made.

## What `mixN` is

The average, on the logit scale, of three forecasts for each party in a ward: two kinds of tree model, which give more weight to recent contests and can see recent results nearby, and the swing in the polls since the ward's last result. C2 is a single tree model that sees only the ward's own past.

## Evidence

| | `mixN` | C2 | U1 |
|---|---|---|---|
| **May 2024, 1,901 wards, January form, tested once with rules fixed first** | 1,384 (72.8%) | 1,365 (71.8%) | not run |
| Share error in that test, points | 7.74 | 7.92 | not run |
| May 2026, 1,940 wards outside London, January form | 1,389 (71.6%) | 1,345 (69.3%) | 1,151 (59.3%) with lists and polls to 24 April |
| Expected rate on the whole 2027 list, blanks as misses | 71.6% | 68.9% | 62.2% |
| 2027 wards forecast, of 4,405 | 4,397 | 4,397 | none yet |

- **Only the May 2024 row is a fair test of `mixN` against C2.** The mix was chosen after about 35 variants had been scored on six other elections, May 2026 among them, so the other rows flatter it. There the gain was 0.18 points of share error (95% interval 0.11 to 0.24) and 19 wards (2 to 37).
- **The expected rates are arithmetic, not a forecast of the score.** They give each 2027 ward the rate at which each model called the May 2026 wards most like it, and were worked out after those scores were known.
- **`mixN` also passed a check on the two kinds of ward it had not been tried on:** 802 of 1,147 with a filled past result (C2 766), and 323 of 459 redrawn (C2 320).
- **On the 2027 wards it names a different party first from C2 in 456 of 4,397,** mostly close ones.

Sources: `SEALED_2024_RESULTS.md` and `V2027_TRIAL4.md`, in PR 300; `EXPLORE_RESULTS.md`, in PR 299. For C2 and U1: `JANUARY_RESULTS.md`, `FILLED_RESULTS.md`, `REDRAWN_RESULTS.md`, `V2027_TRIAL3.md` and `REPAIR.md`, which is right where they differ. **PRs 299 and 300 must be merged before `mixN` can be adopted,** because the addendum points to their code.

To adopt one, paste the version's text and then the common terms at the end of `docs/preregistration-2027.md`, with the date filled in. It must be done before any 2027 vintage is locked. **If coverage changes before then, rerun `v2027_mixn_compare.py` and update the figures.**

---

## Version A: `mixN` named, nothing locked beside it

> ### Addendum, [date]: the ward model replaces U1
>
> The named forecast for 6 May 2027 is now **`mixN`**, the ward model in `research/ward-model-2026-11/`. U1 is withdrawn before any 2027 vintage was locked. U2, the sealed comparator, is withdrawn with it, because both need the May 2026 engine, which could not be run for 2027 by the lock date.
>
> On 1,901 wards of May 2024, scored once under rules fixed first, `mixN` called 1,384 from January polls and without candidate lists. It has no forecast for 8 of the 4,405 verified wards.

**Use this only if U1 cannot be run by the lock date and the owner does not want C2 locked.**

## Version B: U1 stays named

> ### Addendum, [date]: U1 is kept, and what vintage 1 assumes
>
> U1 remains the named forecast. The ward model C2 was compared with it on 1,940 May 2026 wards outside London and called more of them: 1,345 without candidate lists, against U1's 1,151 with them. A later mix, `mixN`, called 1,389. U1 is kept because it was registered first and covers every verified ward, where the others leave 8 blank. Neither of them is locked.
>
> U1 has no rule for which parties stand before nominations. For vintage 1 it uses the standing rule in the common terms. That rule has not been tested on U1.

**This goes against the rule fixed before C2 and U1 were scored, and the addendum would have to say so.** It also needs the gaps listed in PR 249 closed by 31 January.

## Version C: `mixN` named, C2 and U1 locked beside it (chosen)

> ### Addendum, [date]: a new ward model is named, with two others locked beside it
>
> The named forecast for 6 May 2027 is now **`mixN`**, the ward model in `research/ward-model-2026-11/`. **C2, the model it was built from, and U1 are locked at the same vintages and sealed**: their hashes are published, and their contents are held back until the election is scored. U2 is locked as before if it can be run.
>
> `mixN` was chosen after about 35 variants had been scored on six past May elections. It was then tested once against C2 on 1,901 wards of May 2024, under rules committed first, from January polls and without candidate lists. It called 1,384 (72.8%) to C2's 1,365, with a lower share error, 7.74 points against 7.92. C2 had already been compared with U1 on 1,940 May 2026 wards outside London: 1,345 against 1,151. `mixN` calls 1,389 of those, but they were among the elections it was chosen on.
>
> `mixN` has six known weaknesses.
>
> - **Its gain over C2 is modest,** and the test that supports it came mostly before Reform UK contested most wards. Reform UK stood in 315 of the 1,901.
> - **It does worst when support moves sharply.** From January polls it called 572 of 1,399 wards (40.9%) in May 2025.
> - **It names the Liberal Democrats first too often and Reform UK too seldom.** On the 1,940 wards of May 2026 it named the Liberal Democrats first in 460, and they won 360. It named Reform UK first in 754, and it won 825.
> - **It is too low on independents and smaller parties,** by about 8 points on average in May 2024 where they stood or were forecast.
> - **Its forecasts for 430 redrawn wards rest on the old wards they are made of**, and for 124 of those the make-up is inferred from documents. Another 8 have no forecast.
> - **It is not given candidate lists.** With them it had a lower share error over six elections but called 49 fewer of 2,576 wards in May 2026, because a small change in how many wards Labour contests still moves many forecasts at once. So it assumes who stands at every vintage (term 4), and will give a share to some parties that have no candidate in a ward.
>
> All locked models will be scored in full after the election, whichever does best.
>
> If U1 cannot be run by the lock date, `mixN` and C2 are locked without it, and the note says why.

**If the owner prefers C2 named,** use the fifth version of this file, and seal `mixN` beside it. **If the owner would rather name U1 with the others locked,** use version B's reasons with `mixN` and C2 sealed in U1's place.

---

## Common terms, for every version

> 1. **What was already known.** Runs of C2 for 2027 were made on 28 November, twice on 26 December and three times on 27 December 2026. `mixN` was run for 2027 on 28 December. All have been read. U1 has produced no 2027 forecast. This change is therefore not blind to the 2027 figures of C2 or `mixN`. No 2027 result exists.
> 2. **Which wards.** The list is `data/identity/wards-2027.json` as at the lock, limited to councils whose 2027 election is verified: 194 councils and 4,405 wards on 26 December 2026. It replaces the 158 councils in section 1. The manifest records the list's hash. A council verified later joins at the next vintage and is scored from that vintage only.
> 3. **`mixN` as locked** is the model tested in `SEALED_2024_RESULTS.md`: the method, settings and seeds of `explore_near.py`, run by `v2027_mixn.py`. No past result dated on or after the lock date is used in any part of it. **C2 as locked** is the single fit tested in `JANUARY_RESULTS.md`: the inputs, settings and seed (20261127) of `V2027_SPEC.md`. Both are trained on every contest before the lock date. The manifest records the hash of the code, data, settings and polls.
> 4. **Who stands.** No candidate lists exist at vintage 1. Reform UK, Labour, the Conservatives, the Liberal Democrats and the Green Party are assumed to stand in every ward. Others are assumed where another candidate stood at the ward's last scheduled election. Every ward's page says this is an assumption.
>    - **`mixN` and C2 keep this assumption at vintages 2 and 3,** which still take fresh polls and results. The statements of persons nominated are not given to them. From vintage 2, every ward's page also lists the parties that are standing, and says where the forecast assumed otherwise. No share is removed or shared out again by hand.
>    - **This changes only if** a fix passes rules set before its scores are seen, and a dated addendum adopts it before vintage 2 is computed.
>    - **U1 is not affected.** It uses the statements from vintage 2, as section 2 already says.
> 5. **Ward history,** for `mixN` and C2. Where their data holds no earlier contest for a ward, its last scheduled result is given to them as that ward's own history. The training contests do not change. This was specified, tested and passed in `FILLED_RESULTS.md`: on 1,147 May 2026 wards with results at least three and a half years old, C2 called 766 with them and 661 without; `mixN` called 802 with them.
> 6. **Redrawn wards** are forecast from the old wards they are made of, where council lists or published review documents give the parts, by the method that passed in `REDRAWN_RESULTS.md`: C2 called 320 of 459 and `mixN` 323, against U1's 248. `mixN` places each at the weighted midpoint of its old wards. Wards whose split would have to be assumed stay blank. Each inferred ward is marked in the locked file.
> 7. **Polls.** The site's 14 day average on the lock date, from Great Britain polls only, as the site's series now is. The past averages both models learned from also included some United Kingdom samples.
> 8. **Blank wards** count as misses. One model never fills another's gaps.
> 9. **Win chances and expected seats.** None is published for `mixN` or C2 at any 2027 vintage. Three methods were tested on C2 and all failed (`CHANCES_RESULTS.md`); none has been tested on `mixN`. The calibration of win probabilities in section 3 is therefore not scored for either.
> 10. **No correction for wards where Reform UK is new.** Two were tested on C2 and both failed (`NEWPARTY_RESULTS.md`).
> 11. **No switching.** The model named at vintage 1 stays named at vintages 2 and 3.
> 12. **Scoring** follows section 3, for every locked model. It also gives the wards each called on those that all of them forecast, with an interval from resampling councils; the whole list, with blanks as misses; and redrawn wards apart from the rest.
> 13. **Publication** of each vintage still needs the owner's yes.

---

## What the owner decides

1. **Which version.** Decided on 28 December 2026: version C.
2. **Still open, before 31 January 2027: whether the ward list widens** from 158 councils to 194 (term 2). If not, strike term 2 and rework the figures for the 158.
3. **Still open, before 31 January 2027: whether the 124 inferred wards are good enough to lock.** If not, `mixN` and C2 cover 4,273 wards and the figures must be reworked. The evidence is in PR 294, not merged or reviewed ward by ward.

## Still to do before a lock

- Merge PRs 299 and 300. They are built on PRs 297 and 298, which record tests that failed, so those go in with them.
- Paste version C and the common terms into `docs/preregistration-2027.md`, dated.
- Rerun `mixN` and C2 on the lock date's polls and contests, and record the manifest.
- Close the gaps in PR 249, or lock without U1.
- Correct Hoylake and Meols in the ward list: the order gives it 2 seats, not 3 (SI 2026/1045, article 3(4)). PR 294 does this.
- Lock on the repaired data (`REPAIR.md`), not the dataset named in `V2027_SPEC.md`, with the last 16 corrections of PR 296 added.
- Optional, before vintage 2: test another fix for the jump, with its rules set first and on contests not yet scored. Without one, term 4 stands and neither model is given candidate lists.
