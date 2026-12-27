# Constituency survey data and the ward model: specification

27 December 2026. Written and committed before any forecast here was scored. **Research only.** Nothing on the site, in the engine or in `docs/preregistration-2027.md` changes.

## Question

C2 uses national polls but no local ones. Does moving its ward forecasts towards what the British Election Study (BES) found in each constituency make them better?

## Data

`data/features/pcon-mrp-priors.json`: voting intention for five parties by constituency, from waves 28 to 30 of the BES internet panel, each constituency pulled towards its region with the weight of 15 respondents. It was committed on 26 April 2026, before the election it is tested on. The site's older engine already reads the BES; C2 never has.

- **It covers 320 of England's 543 constituencies**, with a median of 72 respondents. Respondents on old boundaries were given to the first new constituency listed, so some seats have none and some have the wrong people. The file lists 383, but 63 of those are seats of 2010 (codes E14001000 to E14001062) that its builder took for 2024 seats. Their 3,762 respondents cannot be placed without the ONS lookup, which is not on this machine. This was found when the first run stopped at a check, before any score.
- It is one snapshot, so it cannot be a training input: C2 would have nothing to learn from in earlier years. It is tested as an adjustment to finished forecasts.

## Method

For a ward in constituency c and region r, party p's forecast share is multiplied by exp(k x d) and the ward is rescaled to one. Others are not multiplied. A ward across several constituencies takes the mean of d, weighted by residents. A ward with no survey data is unchanged. n is the number of respondents and w = n / (n + 15).

- **Arm M (against the model):** d = [logit B(c,p) - logit B(r,p)] - w x [mean logit C2(c,p) - mean logit C2(r,p)]. B is the BES share. The C2 means are over January forecasts of the wards of 7 May 2026, five parties rescaled to one. Constituencies with fewer than 3 such wards have no d.
- **Arm G (against 2024):** the same, with the July 2024 general election shares in place of C2's. A party that did not stand there in 2024 has no d.

The strength k is one of 0, 0.1, ... 1.0. It is chosen by share error on nine tenths of the councils and applied to the other tenth, ten times over. So no ward's own result, or its council's, sets its adjustment.

## Tests

1. **May 2026:** the January C2 forecasts of 1,940 wards outside London (`results/january_c2_wards.csv`, arm `jan`), which call 1,359.
2. **By-elections after 7 May 2026:** C2's stored forward forecasts outside London, adjusted with k chosen on all the May wards.
3. **Shuffled surveys:** the whole of test 1 repeated 200 times with constituencies' survey answers swapped at random within their region.

## Pass rules

An arm passes only if every one holds.

1. It calls more of the 1,940 wards than C2, and the interval for the difference is above zero. Two arms are tried, so the interval is 97.5%. Councils are resampled 10,000 times, seed 20261127.
2. Its share error over all six groups is lower, with the 97.5% interval below zero.
3. In no council type is the interval for wards called wholly below zero.
4. On the by-elections it calls no fewer than C2 and its share error is no higher.
5. Its fall in share error is larger than in at least 95% of the shuffled runs.

**If an arm passes,** it is a candidate for the owner to consider for May 2027, not a change. **If neither passes,** C2 stays as it is. Nothing is tuned after the scores. A rerun is allowed only for a fault, and is reported.

## Known in advance

- C2's score on the 1,940 wards, and its lean: too many Liberal Democrat firsts, too few Conservative. No BES comparison with ward results has been made here.
- The survey asks about a general election, not a council one.
