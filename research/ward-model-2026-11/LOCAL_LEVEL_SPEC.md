# A local correction for Reform UK's share: specification

Written 28 December 2026, before any corrected forecast below was made or scored. **Research only.** Nothing on the site, the engine, a calibration or a published forecast reads anything here.

## Question

Where C2 had Reform UK too low (or too high) at one May election, does adding that miss back, place by place, improve its forecasts of the next contests nearby?

## What was already seen, so not a clean test

- **Lancashire** (the county council area with Blackpool and Blackburn with Darwen) prompted this. C2 had Reform UK 6.0 points low there in May 2025 and 7.7 low in May 2026. A correction learned from the first must help in the second, so **Lancashire and the North West cannot decide the result.** They are reported only.
- C2 had Reform UK low across England in both Mays, so a national correction would also help in May 2026. The question is whether *local* adds to that.
- `OOT_CENSUS_REGION_RESULTS.md`: a regional correction with the national miss taken out, all parties, was not supported. `NEWPARTY_RESULTS.md`: a correction for wards new to Reform UK overshot. `LEVEL_RESULTS.md`: a level per party was not supported.
- May 2026 has been scored many times. A pass is support, not proof.

## Base

C2's stored forecasts on the repaired data, `~/ukelections-research-cache/repaired-2026-12-27/bridge_level_predictions.pkl`. Not refitted. Each was made only from contests dated before it.

## The miss, and how it is applied

Let M be the latest May election with C2 forecasts before the contest (May 2025 for contests up to and including 7 May 2026; May 2026 for later ones). For each scheduled ward of M where Reform UK stood, the miss is logit(actual share) minus logit(C2's final Reform UK share), shares floored at 0.3%.

The correction is added to C2's final Reform UK share on the logit scale, where Reform UK stands. The other parties keep their proportions and fill the rest. No other party gets a correction.

## Arms

- **N, national (yardstick, not a candidate).** The mean miss over all M's wards.
- **R, regional.** N plus (region's mean miss minus N) times n / (n + 20), n being the region's wards in M.
- **L, local.** N plus (nearby mean miss minus N) times w / (w + 20). The nearby mean weights every ward of M by exp(-(distance / 25 km)^2 / 2), w being the sum of those weights. Distance is between ward midpoints from the committed boundary files, matched by ward code; otherwise the council's midpoint, otherwise the midpoint of its county's divisions. A ward that cannot be placed gets N.

Fixed in advance and not tuned: full strength, 20, 25 km. R and L are the only candidates. Both at half strength are reported, and cannot pass.

## Tests

- **T1.** 2,576 scheduled wards of 7 May 2026, corrected from May 2025.
- **T2.** By-elections after 1 May 2025 and before 7 May 2026, corrected from May 2025.
- **T3.** By-elections after 7 May 2026, corrected from May 2026.

T2 and T3 matter because C2's by-election forecasts are refitted monthly and may have learned the miss already, as a 2027 forecast fitted on May 2026 also will. Rows C2 cannot forecast stay misses for every arm.

## Pass rules

A candidate passes only if all six hold. "Called" is wards whose first placed party was named correctly. "Error" is mean absolute share error in points over lanes with a forecast or an actual share.

1. **T1 against C2:** more called, with the 95% interval above zero (10,000 paired resamples of whole councils, seed 20261228), and error no higher.
2. **T1 against N:** more called than N and error no higher. Otherwise the gain is national, not local.
3. **T1 without the North West:** called no fewer than C2 and no fewer than N, and error no higher than either.
4. **T1, no overshoot:** the gap between wards where Reform UK is named first and wards it led is smaller than C2's, and so is the size of its average share miss.
5. **T2:** called no fewer than C2, error no higher.
6. **T3:** called no fewer than C2, error no higher.

If both pass, the one with the lower T1 error is preferred.

## Reported, not in the rules

- Lancashire and the North West, for every arm.
- **Does the miss persist?** Across May 2026 wards, by council, the correlation between L's local part (L minus N) and the actual miss (minus its mean), with and without the North West.
- The nearby part alone for by-elections, if rule 5 or 6 fails, to say whether the national or the local part did it.

## If it fails

The finding is that a past local miss does not carry reliably. No other distance, strength or party set is tried on the strength of these scores, and the 2027 forecast stays as it is. A pass would support a second, sealed 2027 forecast beside C2, for Tom to decide; it changes nothing by itself.

## Checks before any score is read

The run stops unless uncorrected C2 gives 1,672 of 2,576 in T1. One run; any rerun after a score is seen is reported.
