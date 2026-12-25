# Draft addendum to the May 2027 pre-registration

**Draft only, 25 December 2026. Not applied.** `docs/preregistration-2027.md` is unchanged, and only the owner can adopt one of these. Evidence: `JANUARY_RESULTS.md`.

**Recommended: version C, both models locked and C2 named.** C2 called more of the same wards without lists than U1 did with them. U1 stays in as a sealed check because C2 has no forecast for 438 wards, leans on ward history that most 2027 wards lack in its data, and because the pre-registration promised U1 a score.

To adopt one, paste the version's text and then the common terms at the end of `docs/preregistration-2027.md`, with the date filled in. It must be done before any 2027 vintage is locked.

---

## Version A: C2 named, U1 not locked

> ### Addendum, [date]: the ward model replaces U1
>
> The named forecast for 6 May 2027 is now **C2**, the ward model in `research/ward-model-2026-11/`. U1 is withdrawn before any 2027 vintage was locked. U2, the sealed comparator, is withdrawn with it, because both need the May 2026 engine, which could not be run for 2027 by the lock date.
>
> On 1,940 May 2026 wards outside London, C2 called 1,359 without candidate lists and with polls to 29 January 2026. U1 called 1,153 with lists and polls to 24 April. C2 has no forecast for 438 of the 3,696 verified wards. With those counted as misses, and most wards' past results missing from its data, the same evidence puts C2 behind U1 (56.2% against 58.0%).

**Use this only if U1 cannot be run by the lock date.**

## Version B: U1 stays named

> ### Addendum, [date]: U1 is kept, and what vintage 1 assumes
>
> U1 remains the named forecast. The ward model C2 was compared with it on 1,940 May 2026 wards outside London and called more of them: 1,359 without candidate lists, against U1's 1,153 with them. U1 is kept because it was registered first, covers every verified ward, and does not depend on ward history missing from C2's data. C2 is not locked.
>
> U1 has no rule for which parties stand before nominations. For vintage 1 it uses the standing rule in the common terms. That rule has not been tested on U1.

**This goes against the rule fixed before scoring, and the addendum would have to say so.** It also needs the gaps listed in PR 249 closed by 31 January.

## Version C: both locked, C2 named (recommended)

> ### Addendum, [date]: the ward model is named, and U1 is locked beside it
>
> The named forecast for 6 May 2027 is now **C2**, the ward model in `research/ward-model-2026-11/`. **U1 is locked at the same vintages and sealed**: its hash is published, and its contents are held back until the election is scored. U2 is locked as before if it can be run.
>
> On 1,940 May 2026 wards outside London, C2 called 1,359 without candidate lists and with polls to 29 January 2026. U1 called 1,153 with lists and polls to 24 April. The rule for choosing between them was committed before the scores.
>
> C2 is weaker in two places. It has no forecast for 438 of the 3,696 verified wards, in ten councils redrawn for 2027. Without a ward's past results it did no better than U1. Counting both, on the data it holds today, the same evidence puts C2 behind U1 over the whole list (56.2% against 58.0%). Both models will be scored in full after the election, whichever does better.
>
> If U1 cannot be run by the lock date, C2 is locked alone, and the note says why.

**If the owner would rather name U1 with both locked**, use version B's reasons with C2 sealed in U1's place.

---

## Common terms, for every version

> 1. **What was already known.** A dry run of C2 for 2027 was made on 28 November 2026 and has been read. U1 has produced no 2027 forecast. This change is therefore not blind to C2's 2027 figures. No 2027 result exists.
> 2. **C2 as locked** is the single fit tested in `JANUARY_RESULTS.md`: the inputs, settings and seed (20261127) of `V2027_SPEC.md`, trained on every contest before the lock date. The manifest records the hash of the code, data, settings and polls.
> 3. **Who stands at vintage 1.** No candidate lists exist. Reform UK, Labour, the Conservatives, the Liberal Democrats and the Green Party are assumed to stand in every ward. Others are assumed where another candidate stood at the ward's last scheduled election. Every ward's page says this is an assumption. The statements of persons nominated replace it at vintage 2.
> 4. **Ward history.** Each 2027 ward's last scheduled result from `data/identity/wards-2027-baselines.json` is given to C2 as that ward's own history, if this has been specified, tested and committed before the lock. The training contests do not change. If it has not, vintage 1 is locked without it and says so.
> 5. **Polls.** The site's 14 day average on the lock date, from Great Britain polls only, as the site's series now is. C2's past averages also included some United Kingdom samples.
> 6. **Wards with no forecast** stay blank and count as misses. One model never fills another's gaps.
> 7. **Win chances.** None is published for C2 until a calibration fitted on May 2026 alone has been committed.
> 8. **No switching.** The model named at vintage 1 stays named at vintages 2 and 3.
> 9. **Scoring** follows section 3, for every locked model. It also gives the wards each called on those that all of them forecast, with an interval from resampling councils; the whole list, with blanks as misses; and wards with and without an earlier result in C2's data.
> 10. **Publication** of each vintage still needs the owner's yes.
