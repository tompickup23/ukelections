# U1 and the ward model on the same wards, under January conditions: specification

Written 25 December 2026, before any arm was scored on the wards below. **Research only.** Nothing on the site, the engine, a calibration or the published forecast reads anything here, and nothing here changes `docs/preregistration-2027.md`. Every new file is prefixed `january_` or `JANUARY_`.

## The question

The May 2027 council forecast is due to be locked by 31 January 2027. No candidate lists will exist then: nominations close in April. Two models could carry it:

- **U1**, the named forecast of `docs/preregistration-2027.md`. It called 1,272 of the 2,261 May 2026 wards outside London (`data/transparency/may-2026-london-free-2026-11.json`), with candidate lists.
- **C2**, the ward model of this folder. It called 1,764 of 2,576 May 2026 wards, London included (`REBUILD_RESULTS.md`), knowing which parties stood.

Those two figures cover different wards, and neither was made under January's conditions. This study scores both models on the same wards, with C2 denied the lists.

## What existed before

- **No score of C2 without candidate lists was found.** `V2027_SPEC.md` reports how often its standing rule gets a May 2026 slate right (1,425 of 2,576 wards). No results file, note or script on `main` applies the rule and scores the forecast.
- **U1's ward by ward output was not stored.** The model log of 3 November 2026 says it lived only in that session's scratch folder. It is rebuilt here from the recorded inputs (`docs/local-engine-full-run-2026-11.md`), and must reproduce the published figures exactly before it is used.

## Wards, fixed now

**The common set is 1,940 wards**: every scheduled ward of 7 May 2026 outside London that both models forecast. It covers 102 councils.

| Council type | Wards | Councils |
|---|---|---|
| Metropolitan borough | 633 | 32 |
| Unitary or county, no 2025 county result to lean on ("no anchor") | 890 | 43 |
| District in a county that voted in May 2025 ("2025 county") | 417 | 27 |

The council types are `councilType` in `scripts/replay-may-2026-c2-london.mjs`, as in the pre-registration. U1's 2,261 wards also hold:

- **301 wards that C2 did not forecast**, because their boundaries were redrawn and its feature file has no row for them: 216 no anchor and 85 metropolitan;
- **20 by-elections held the same day.** C2's published May figure leaves these out, and the 2027 ward list has none.

Neither group is in the common set. Nothing is added or dropped after a score is seen.

## Scoring, fixed now

The functions of `scripts/score-may-2026-like-for-like.mjs` are imported, not copied, by one script that scores every arm the same way. The actual results are `data/results/may-2026/local-and-mayor.merged.json`.

- **Lanes**: Reform UK, Labour, Conservative, Liberal Democrats, Green Party, and Others for everyone else. "Labour Co-operative" is not merged into Labour, which is the yardstick's default.
- **Ward called**: the lane with the largest forecast share is the lane with the largest actual share, on full slates. A ward with no forecast is a miss.
- **Share error**: the mean absolute error in percentage points over every lane with a forecast or an actual share, as the yardstick has it. An arm that forecasts a party that did not stand adds lanes to its own average, and small errors there can flatter it. So a second figure divides by all six lanes in every ward, the same denominator for every arm.
- **Named first against won**, for each lane, overall and by council type.

## Arms

| Arm | Which parties stand | National polls | Training contests |
|---|---|---|---|
| **U1** | Candidate lists locked on 25 April 2026 | Average to 24 April 2026 | History to 25 April 2026 |
| **C2 lists** | The parties that did stand | 14 days to polling day | Before 7 May 2026 |
| **C2 rule** | The standing rule | 14 days to polling day | Before 7 May 2026 |
| **C2 January** | The standing rule | As on 31 January 2026 | Before 31 January 2026 |

**C2 January against U1 is the comparison that decides.** The other two show where any difference comes from.

### U1

The arm scored as S3 in `docs/local-engine-london-v2-2026-11.md`: the 7 May engine at `5e85c84`, run on the inputs of the full-run note, then the refitted Step 9b, the slate step and Final-C over the wards outside London.

- **Run 0** (the engine's own polls, history as at 25 April) must equal the polling-day file at `5e85c84` in every ward.
- **Run 1** (the 24 April poll average) then takes the S3 steps. It must give 1,272 of 2,261, with 409, 576 and 287 by council type and the published count of wards each party was named first in.

If either check fails, the study stops.

### C2 lists

The stored forecast of the corrected rebuild (`cache/rebuild/corrected/bridge_level_predictions.pkl`). The new script refits it and must match the stored forecast in every lane of all 2,576 wards. The scorer must give 1,764 of 2,576 on them.

### C2 rule

The same fitted model as C2 lists. Only what the model is told about May 2026 changes. The standing rule is `V2027_SPEC.md`'s, unchanged:

> Reform UK, Labour, Conservative, Liberal Democrats and Green Party stand in every ward. Others stand where any candidate outside those five stood at the ward's last scheduled election. A ward with no earlier scheduled election: Others do not stand.

Candidate lists reach C2 in four places, and all four are rebuilt from the rule: which lanes are forecast and share out the total; the standing flags; the number of lanes standing; and the share of wards each lane contests that day, nationally and within the council. The day's wards are the 2,576 scheduled ones, London included. The 20 same day by-elections are left out, since nobody would know of them in January.

The rule must reproduce the slate errors in `V2027_SPEC.md` on the 2,576 wards.

### C2 January

`V2027_SPEC.md`'s 2027 method, moved back one year.

- **Run date 31 January 2026.** Every contest dated on or after it is removed: from training, from each ward's previous result, and from the yearly means that result is compared with. That takes out 33 by-elections held from February to early May 2026, and May 2026 itself.
- **Polls**: `prepare.poll_anchor` on the run date with `carry_forward=True`, from the pinned Wikipedia extract. It uses the 12 polls with fieldwork ending 16 to 29 January 2026: Reform UK 28.75%, Labour 19.50%, Conservative 18.75%, Liberal Democrats 12.42%, Green Party 13.83%, Others 6.75%. On polling day the model's own average was 26.3%, 18.5%, 18.5%, 11.9%, 15.7% and 9.1%.
- **Settings, features and seed** (20261127) as C2 lists. One fit for each lane.

## Two checks on C2 January, not new candidates

- **No ward history.** 1,804 of the 1,940 common wards have an earlier contest in C2's data. In the 2027 dry run only 1,397 of 3,258 wards do. So the fitted C2 January is asked again with every ward's own history blanked: no previous result, no previous national standing rates, and Others assumed not to stand, as the rule says for such a ward. Nothing is refitted.
- **Fit noise.** C2 January is refitted with seven more seeds (20261128 to 20261134, those of `AVERAGING_SPEC.md`), and the range of wards called is reported. The named result stays the standing seed's.

## The 2027 mix

May 2026's wards are not 2027's. Counted from `data/forecasts/research/wards-2027-dryrun.json` (sha256 `9a433b9f...`), before any score:

| Council type | C2 has an earlier contest | C2 has none | C2 cannot forecast | Verified wards |
|---|---|---|---|---|
| Metropolitan borough | 605 | 59 | 22 | 686 |
| No anchor | 436 | 862 | 392 | 1,690 |
| 2025 county | 356 | 940 | 24 | 1,320 |
| **All** | **1,397** | **1,861** | **438** | **3,696** |

**The weighted figure** takes each model's May 2026 success rate in each cell and weights it by the cell's 2027 wards:

- **an earlier contest**: both models on the common wards of that type that have one (C2 January);
- **none**: both models on all the common wards of that type, with C2's history blanked and U1 as it stands.

**The whole list figure** adds the 438 wards C2 cannot forecast. The pre-registration counts a ward with no forecast as a miss, so C2 scores nothing there. U1 is given its own rate on the 301 redrawn wards of May 2026.

These are weights applied to May 2026 rates. They are not a forecast of how either model will do in May 2027.

## Uncertainty

Councils are resampled with replacement within each council type, 10,000 times, seed 20261127, and the difference in wards called is taken each time. The interval runs from the 2.5th to the 97.5th percentile. Wards in one council tend to go right or wrong together, so resampling single wards would make the interval too narrow. This does not cover the noise of a single fit, which the seven seeds only partly show.

## Decision rule, fixed now

**U1 was registered first, so it stays the named forecast unless C2 January beats it on all five:**

1. **Wards called.** C2 January calls more of the 1,940 than U1, and the 95% interval for the difference is above zero.
2. **Share error.** C2 January's is no higher than U1's, on both denominators.
3. **Council types.** In no council type is U1 clearly ahead, meaning an interval wholly below zero.
4. **Not one lucky poll date.** C2 rule also calls more wards than U1.
5. **The 2027 mix.** C2's weighted figure is higher than U1's.

| Result | Recommendation |
|---|---|
| All five hold | C2 is named |
| C2 January calls no more wards than U1 | U1 stays named |
| Anything else | Not settled. U1 stays named, and the results say which rule failed and what would settle it |

**The rule decides the name only.** In every case the recommendation is to lock both models if both can be run by the lock date, because the pre-registration promised U1 a score, and May 2027 is the first election neither model has seen. If only one can be run, it is locked alone and the note says why. The results must also say plainly:

- if C2 is named but falls behind U1 on the whole list figure, it is recommended only with U1 locked beside it, and the addendum says so;
- whether U1 can be run at all. PR 249 lists what stops it running from `main`.

The draft addendum has one version for each outcome: C2 named, U1 named, and both locked with one named. It is not applied to `docs/preregistration-2027.md`.

## Where the comparison is not even, stated before the scores

| What | Favours |
|---|---|
| U1 had candidate lists; C2 rule and C2 January do not | U1 |
| U1 had polls to 24 April 2026; C2 January stops at 29 January | U1 |
| C2 lists and C2 rule use polls to polling day, 13 days later than U1's | C2 (so neither decides) |
| The standing rule was chosen after its slate errors on May 2026 and May 2025 had been counted | C2 |
| C2's settings were chosen on contests up to early May 2026, so C2 January has a little hindsight | C2 |
| The common set leaves out 301 wards only U1 could forecast | C2 (see the whole list figure) |
| Nearly all the common wards have an earlier contest in C2's data; most 2027 wards do not | C2 (see the no history check) |
| Both designs were picked with May 2026 scores in view: U1's after 20 scored arms, C2's after a longer series in this folder | Both; size unknown |

**U1 has no January version to score.** It has no rule for which parties stand before nominations (PR 249 lists this as a gap), and inventing one here would be a new arm. If C2 January wins despite the first two rows, the missing version does not matter. If it does not, the results must say the question is still open.

## Run rule

One fit of each arm, then one scoring run. A fault that stops a run may be fixed without reading a score. Any rerun after a score is seen is reported with its reason. Nothing is tuned.

## Inputs

| File | sha256 |
|---|---|
| `cache/rebuild/corrected/bridge_level_dataset.pkl` | `3393cfdba3437f46ad2f2b8485e1621b8a38d4c5605ee33c4c4cd9be38de53a8` |
| `cache/rebuild/corrected/bridge_level_predictions.pkl` | begins `bb7586ce` |
| `cache/fit_meta.pkl` | `936d07ee4d9004d1cdd811796f60dbfb1b22a723e7575789b56292c287ac67ad` |
| `data/polling/wikipedia/westminster-2025-04-15-to-2026-04-25.json` | `1da7b7a373f1dee1de3fd55ce2b3e494f0a60db9ff40e56785cfa8fd014dc461` |
| `data/results/may-2026/local-and-mayor.merged.json` | begins `99ff664e` |
| `data/history/dc-historic-results.json` (not in git) | begins `9b017948` |

`cache/` is a symlink to `~/ukelections-research-cache/corrected-2026-11-28`, and is not in git.

## Files and commands

```bash
node research/ward-model-2026-11/january_u1.mjs --run0=<path> --run1=<path>   # checks, then results/january_u1_wards.csv
cd research/ward-model-2026-11 && uv run python january_fit.py                # results/january_c2_wards.csv, january_fit.json
node research/ward-model-2026-11/january_score.mjs                            # results/january_results.json, from the two CSVs
```

Both ward files are committed, so the scores can be rerun from a clone without the cache.
