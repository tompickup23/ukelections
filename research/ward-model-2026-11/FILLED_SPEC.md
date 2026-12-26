# Giving a forecast ward its own past result: specification

26 December 2026. Written and committed before any forecast here was scored. **Research only.** Nothing on the site, in the engine or in `docs/preregistration-2027.md` changes.

## Question

C2's data has no earlier contest for 1,861 of the 3,258 wards it covers for May 2027 (`V2027_RESULTS.md`). If each such ward is given its own last ordinary result, and the fitted model is left alone, does C2 call more wards?

This is not arm H (`ENTRY_RESULTS.md`) or PR 221 (`HISTORY_RESULTS.md`). Those changed the training contests. Here no training row, fitted model, setting or poll changes. Only the forecast ward's own inputs do.

## The fill

`filled_history_build.py` takes the joined ward contests of 26 December 2026 and adds up every candidate's votes by lane, as the dataset does. Its check against the dataset is in `results/filled_build.json`.

For a forecast ward, the latest ordinary contest under the same ONS code before the cut-off gives:

- `prev_rel_*`: each standing lane's share less that lane's mean for the same year in the training data;
- `prev_gap_years` and `has_prev`;
- `prev_nat_stand_*`: the training data's standing rates on that contest's day, blank if it has none;
- whether Others are assumed to stand, where the standing rule is used.

## Tests

**A. May 2026, outside London.** The January model of `JANUARY_SPEC.md`: trained to 31 January 2026, polls to 29 January, no candidate lists.

- **A1, recovery.** Wards with a filled contest before 31 January 2026. Arms: own history as the model holds it (native), blanked, filled.
- **A2, old history only.** Wards with a filled contest dated 7 November 2022 or earlier, so at least 3.5 years old, as most 2027 wards' history will be. Arms: blanked, filled with that contest.

**B. May 2023, in councils that vote in 2027.** The 2,677 contests of 4 May 2023 that the dataset lacks, built by PR 221 from `wards-2027-baselines.json`. Those with a filled contest before that day form the test. C2 is trained on the dataset before 4 May 2023, with polling day polls. The parties that stood are given to both arms, because the 2027 standing rule would wrongly put Reform UK in nearly every 2023 ward. Arms: blanked, filled.

## Pass rules

Every one must hold.

1. **Recovery (A1).** On wards with both, filled calls no fewer than native less 1% of the wards.
2. **Old history helps in 2026 (A2).** Filled calls more wards than blanked, the 95% interval is above zero, and the share error is lower.
3. **It helps in 2023 (B).** The same three conditions.
4. **No group is harmed.** In neither A2 nor B is there a group whose interval lies wholly below zero. The groups are January's council types in A2 and regions in B.
5. **Not one lucky fit.** Filled calls more than blanked in A2 and in B under each of the 8 seeds.

Intervals: councils resampled 10,000 times, seed 20261127. Share error: mean absolute error over all six lanes. "Called" means the lane with the largest forecast share is the lane with the largest actual share.

**If it passes,** the fill meets condition 4 of the common terms in `JANUARY_ADDENDUM_DRAFT.md` and can be used at vintage 1 if the owner adopts C2. **If it fails,** vintage 1 is locked without it. Neither outcome changes anything by itself.

## Reported, not part of the rules

- Wards of May 2026 with no history in the dataset that the fill reaches.
- "Same party as last time" on the B wards.
- Success on the 2027 mix, using A2's rates for wards that would be filled.

## Known in advance

- On May 2026, native (1,359 of 1,940) and blanked (1,139) have been scored. So has C2 by age of history (64.5% at 3.5 years or more). A is therefore not a blind test; A1 mostly tests the plumbing.
- The B wards have been scored once without history: 1,416 of 2,677, by a model with 35 relabelled rows. They have never been scored with it.
- The settings were chosen on contests up to May 2026, so B has some hindsight, equally in both arms.
- B asks whether 2019 results help in 2023, when Reform UK stood in about 5% of these wards. A2 covers a cycle in which Reform UK rose. Neither repeats 2023 to 2027 exactly.
- The dataset's year means come from the contests it holds, not every contest of that year. The live run would have the same limit.

## Run rule

Fit once, score once. The fit prints no score. Any rerun is reported with its reason.
