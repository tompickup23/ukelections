# The small-piece fault: rules for testing a fix

Written 28 December 2026, before any score. **Research only.** No forecast, stored file, page or pre-registration text changes, whatever the result.

## The fault

A redrawn ward's past result is the weighted mean of its old wards' shares, and a party that did not stand in an old ward counts there as zero. If a party stood in old wards holding 2% of the new ward and won 20% there, its past share is 0.4%. The model reads that as a dreadful result across the ward, not as a party that mostly did not stand. Found in the review of the 124 inferred wards (PR 301): 99 of the 430 redrawn 2027 wards have a party in this position.

**Cover** is the share of the new ward made up of old wards where the party stood.

## The arms

| Arm | Cover under half | Cover from half to whole |
|---|---|---|
| now | diluted share, as today | diluted share |
| **A, the fix** | no past result for that party | diluted share, as today |
| B | no past result for that party | mean share over the old wards where it stood |

Half is the limit already used for the ward's past result and for whether Others stand. It is not tuned. Others is left alone in both arms: it is mostly independents, whose vote does not carry to the next ward. Everything else about `mixN` and C2 stays the same, and the training rows do not change.

An **exposed** ward has one of the five named parties with cover above zero and under half.

## The tests, all under January conditions

1. **Real redrawn wards.** The May 2026 wards of `REDRAWN_SPEC.md` test 1 (past results at least 3.5 years old, as for 2027) and its May 2024 wards (test 2, contests before 31 January 2024).
2. **Joined wards.** For May 2022, 2023, 2024, 2025 and 2026, each ward outside London is joined to its nearest neighbour in the same council that has a past result of the same date. The neighbour's weight is drawn, with a fixed seed, from the covers under half found in the 2027 wards. Inputs and the true result are the weighted means of the two. This assumes each old ward votes evenly, which is the assumption the method already makes. Each ward is the larger part once.

Joined wards supply the numbers. Real ones show whether the answer holds where it matters.

## Rules, fixed now

A **passes** if all five hold for `mixN`, over exposed wards only. Share error is the mean absolute error over parties that stood or were forecast, in points.

1. **Joined wards, all five elections together:** lower share error, with the 95% interval below zero (councils resampled whole, 10,000 times).
2. **Most elections:** lower share error in at least four of the five.
3. **Real redrawn wards, both years together:** share error no higher.
4. **First place:** it calls no fewer than now, less 1% of the exposed wards (joined), and no more than two fewer (real).
5. **No party harmed:** for each party, in joined wards where that party is exposed, the average miss (forecast less result) is no more than one point further from zero.

B is judged by the same rules. It replaces A only if it passes them and beats A over all joined wards where the two differ, with the interval below zero. C2 is reported and decides nothing. Results by party and for cover under 5% are reported and decide nothing.

**If neither passes, nothing changes** and the exposed wards stay listed as a known weakness.

## Known in advance

- Only counts have been seen: 72 of 459 real wards exposed in 2026 and 50 of 178 in 2024, on slightly different counting (Others included).
- These elections have all been scored before for other questions, and `mixN` was chosen on six of them. The comparison here is between versions of `mixN` that differ only in the fix.
- Before scoring, the code must give back the stored January forecasts for ordinary wards. A fault that stops a run may be fixed before a score is read. Any rerun after that is reported.
