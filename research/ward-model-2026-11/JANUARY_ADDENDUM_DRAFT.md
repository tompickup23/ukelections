# Draft addendum to the May 2027 pre-registration

**Draft only, fifth version, 28 December 2026. Not applied.** `docs/preregistration-2027.md` is unchanged, and only the owner can adopt one of these. The first version is of 25 December, the second of 26 December, the third and fourth of 27 December; all are in the history of this file. The fourth moved to repaired data (`REPAIR.md`). This one changes term 4: C2 is not given candidate lists at any vintage.

**Recommended: version C, both models locked and C2 named.** The recommendation has not changed. The evidence behind it has.

## What has changed since the first version

| | First version | Now |
|---|---|---|
| Verified councils and wards | 158 councils, 3,696 wards | 194 councils, 4,405 wards |
| Wards C2 can forecast | 3,258 | 4,397 |
| Redrawn wards with no forecast | 438 | 8 |
| Covered wards with no past result | 1,861 in C2's data | 9 |
| Expected rate on covered wards, C2 against U1 | 63.8% against 61.0% | 69.1% against 62.2% |
| Expected rate on the whole list, blanks as misses | 56.2% against 58.0% | 68.9% against 62.2% |

- **C2's lead is now clear of zero on the whole list:** 6.7 points, 95% interval 3.2 to 10.2. In the second version, with 323 wards blank, it was 2.6 points and could have been chance.
- **65 results behind the tests had been copied wrongly.** Repairing them cost C2 0.8 points in January's test and changed no verdict (`REPAIR.md`).
- **The repair exposed a fault in C2 that matters after nominations.** Three fixes were tested on 28 December and none passed (PR 297), so term 4 now keeps candidate lists out of C2. See the fourth weakness in version C.
- **124 of the 430 redrawn wards rest on inferences from documents** (`V2027_TRIAL3.md`). The rate given to them comes from redrawn wards of May 2026, whose old parts were measured on the map, so it may be a little kind to them.
- **These rates are arithmetic, not a forecast of the score.** They give each 2027 ward the rate at which each model called the May 2026 wards most like it. They were worked out after those scores were known.

Sources: `JANUARY_RESULTS.md`, `FILLED_RESULTS.md`, `REDRAWN_RESULTS.md`, `V2027_TRIAL3.md` and `CHANCES_RESULTS.md`; new arithmetic in `results/repaired/addendum_evidence.json`. Where those notes and `REPAIR.md` differ, `REPAIR.md` is right.

To adopt one, paste the version's text and then the common terms at the end of `docs/preregistration-2027.md`, with the date filled in. It must be done before any 2027 vintage is locked. **If coverage changes before then, rerun `addendum_evidence.mjs` and update the figures.**

---

## Version A: C2 named, U1 not locked

> ### Addendum, [date]: the ward model replaces U1
>
> The named forecast for 6 May 2027 is now **C2**, the ward model in `research/ward-model-2026-11/`. U1 is withdrawn before any 2027 vintage was locked. U2, the sealed comparator, is withdrawn with it, because both need the May 2026 engine, which could not be run for 2027 by the lock date.
>
> On 1,940 May 2026 wards outside London, C2 called 1,345 (69.3%) without candidate lists and with polls to 29 January 2026. U1 called 1,151 (59.3%) with lists and polls to 24 April. C2 has no forecast for 8 of the 4,405 verified wards. With those counted as misses, the same evidence puts C2 at 68.9% and U1 at 62.2%.

**Use this only if U1 cannot be run by the lock date.**

## Version B: U1 stays named

> ### Addendum, [date]: U1 is kept, and what vintage 1 assumes
>
> U1 remains the named forecast. The ward model C2 was compared with it on 1,940 May 2026 wards outside London and called more of them: 1,345 without candidate lists, against U1's 1,151 with them. U1 is kept because it was registered first and covers every verified ward, where C2 leaves 8 blank. C2 is not locked.
>
> U1 has no rule for which parties stand before nominations. For vintage 1 it uses the standing rule in the common terms. That rule has not been tested on U1.

**This goes against the rule fixed before scoring, and the addendum would have to say so.** The case for it is weaker than in the first version, because C2 no longer lacks ward history or most of the redrawn wards. It also needs the gaps listed in PR 249 closed by 31 January.

## Version C: both locked, C2 named (recommended)

> ### Addendum, [date]: the ward model is named, and U1 is locked beside it
>
> The named forecast for 6 May 2027 is now **C2**, the ward model in `research/ward-model-2026-11/`. **U1 is locked at the same vintages and sealed**: its hash is published, and its contents are held back until the election is scored. U2 is locked as before if it can be run.
>
> On 1,940 May 2026 wards outside London, C2 called 1,345 (69.3%) without candidate lists and with polls to 29 January 2026. U1 called 1,151 (59.3%) with lists and polls to 24 April. The rule for choosing between them was committed before the scores.
>
> C2 has four known weaknesses.
>
> - **Its forecasts for 430 redrawn wards rest on the old wards they are made of**, and for 124 of those the make-up is inferred from documents. Another 8 have no forecast. With those counted as misses, the same evidence puts C2 at 68.9% and U1 at 62.2%.
> - **It gets more wards right but not the party totals.** In that test it named the Liberal Democrats first in 448 wards, and they won 360. It named the Conservatives first in 164, and they won 232. U1's totals were closer for three of the six party groups.
> - **It has done worst when support moved sharply.** It called 49.6% of wards in May 2025.
> - **It cannot use candidate lists.** Given the lists for May 2026 it called 1,220 of the 1,940 wards, fewer than without them, because a small change in how many wards Labour contests moves every forecast at once. Three fixes were tested and none passed. So it assumes who stands at every vintage (term 4), and will give a share to some parties that have no candidate in a ward.
>
> Both models will be scored in full after the election, whichever does better.
>
> If U1 cannot be run by the lock date, C2 is locked alone, and the note says why.

**If the owner would rather name U1 with both locked**, use version B's reasons with C2 sealed in U1's place.

---

## Common terms, for every version

> 1. **What was already known.** Runs of C2 for 2027 were made on 28 November, twice on 26 December and three times on 27 December 2026, and have been read. U1 has produced no 2027 forecast. This change is therefore not blind to C2's 2027 figures. No 2027 result exists.
> 2. **Which wards.** The list is `data/identity/wards-2027.json` as at the lock, limited to councils whose 2027 election is verified: 194 councils and 4,405 wards on 26 December 2026. It replaces the 158 councils in section 1. The manifest records the list's hash. A council verified later joins at the next vintage and is scored from that vintage only.
> 3. **C2 as locked** is the single fit tested in `JANUARY_RESULTS.md`: the inputs, settings and seed (20261127) of `V2027_SPEC.md`, trained on every contest before the lock date. The manifest records the hash of the code, data, settings and polls.
> 4. **Who stands.** No candidate lists exist at vintage 1. Reform UK, Labour, the Conservatives, the Liberal Democrats and the Green Party are assumed to stand in every ward. Others are assumed where another candidate stood at the ward's last scheduled election. Every ward's page says this is an assumption.
>    - **C2 keeps this assumption at vintages 2 and 3.** The statements of persons nominated are not given to it. From vintage 2, every ward's page also lists the parties that are standing, and says where the forecast assumed otherwise. No share is removed or shared out again by hand.
>    - **This changes only if** a fix passes rules set before its scores are seen, and a dated addendum adopts it before vintage 2 is computed.
>    - **U1 is not affected.** It uses the statements from vintage 2, as section 2 already says.
> 5. **Ward history.** Where C2's data holds no earlier contest for a ward, its last scheduled result is given to C2 as that ward's own history. The training contests do not change. This was specified, tested and passed in `FILLED_RESULTS.md`: on 1,147 May 2026 wards with results at least three and a half years old, C2 called 766 with them and 661 without.
> 6. **Redrawn wards** are forecast from the old wards they are made of, where council lists or published review documents give the parts, by the method that passed in `REDRAWN_RESULTS.md`: 320 of 459 called, against U1's 248. Wards whose split would have to be assumed stay blank. Each inferred ward is marked in the locked file.
> 7. **Polls.** The site's 14 day average on the lock date, from Great Britain polls only, as the site's series now is. C2's past averages also included some United Kingdom samples.
> 8. **Blank wards** count as misses. One model never fills another's gaps.
> 9. **Win chances and expected seats.** None is published for C2 at any 2027 vintage. Three methods were tested and all failed (`CHANCES_RESULTS.md`). The calibration of win probabilities in section 3 is therefore not scored for C2.
> 10. **No correction for wards where Reform UK is new.** Two were tested and both failed (`NEWPARTY_RESULTS.md`).
> 11. **No switching.** The model named at vintage 1 stays named at vintages 2 and 3.
> 12. **Scoring** follows section 3, for every locked model. It also gives the wards each called on those that all of them forecast, with an interval from resampling councils; the whole list, with blanks as misses; and redrawn wards apart from the rest.
> 13. **Publication** of each vintage still needs the owner's yes.

---

## What the owner decides

1. **Which version.** Before 31 January 2027.
2. **Whether the ward list widens** from 158 councils to 194 (term 2). If not, strike term 2 and rework the figures for the 158.
3. **Whether the 124 inferred wards are good enough to lock.** If not, C2 covers 4,273 wards and the figures must be reworked. The evidence is in PR 294, not merged or reviewed ward by ward.

## Still to do before a lock

- Rerun C2 on the lock date's polls and contests, and record the manifest.
- Close the gaps in PR 249, or lock C2 alone.
- Correct Hoylake and Meols in the ward list: the order gives it 2 seats, not 3 (SI 2026/1045, article 3(4)). PR 294 does this.
- Lock on the repaired data (`REPAIR.md`), not the dataset named in `V2027_SPEC.md`.
- Optional, before vintage 2: test another fix for the jump, with its rules set first and on contests not yet scored. Without one, term 4 stands and C2 is not given candidate lists.
