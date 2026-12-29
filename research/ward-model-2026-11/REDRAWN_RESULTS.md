# Forecasting wards redrawn for May 2027 from their old parts: results

26 December 2026. Specification: `REDRAWN_SPEC.md`, committed before any score. **Research only.** No page, engine, calibration or published forecast reads this.

## Answer

The method passes all six of its rules. A redrawn ward can be forecast from a list of the old wards it is made of and how many electors came from each. No boundary file is needed.

**Inputs are ready for 306 of the 438 wards (414 of 662 seats).** The other 132 are blank because no list settles what they are made of, not because the method fails there.

## The test

459 wards redrawn for 7 May 2026 in 20 councils, using only what would have been known on 31 January 2026, and past results at least three and a half years old.

| Arm | Winners called | Rate | Share error, points |
|---|---|---|---|
| **Parts and weights** | **317** | **69.1%** | **5.85** |
| Largest old ward only | 310 | 67.5% | 5.90 |
| Every old ward counted equally | 307 | 66.9% | 5.96 |
| Parts, no past result | 276 | 60.1% | 7.14 |
| The site's engine (U1), with candidate lists and April polls | 249 | 54.2% | 7.03 |
| Council or county pattern (the fallback) | 229 | 49.9% | 7.81 |

| Rule | Result | Passed |
|---|---|---|
| 1. Beats the fallback | 88 more, 95% interval 42 to 138, lower share error | Yes |
| 2. Beats U1 on the same wards | 68 more, 34 to 103, lower share error | Yes |
| 3. Within 5 points of wards not redrawn | 69.1% against 60.6% | Yes |
| 4. No group harmed | None | Yes |
| 5. Every seed | 312 to 317 against 229 to 236 | Yes |
| 6. May 2024 redrawing agrees (178 wards, past result only) | 147 against 106, 41 more, 22 to 65 | Yes |

U1's 249 is over these 459 wards. The 106 of 301 quoted elsewhere is a different and harder set. On the 220 wards here that the model's dataset does not hold, U1 called 102, parts 142 and the fallback 103.

Weaker arms: "largest" and "equal" also beat U1 by themselves, so the specification allows them where weights are unknown. The council pattern does not, so **a ward about which nothing is known stays blank**.

### Where it is weaker

- One old part: 72.2% of 270. Several parts: 64.6% of 189.
- Largest part under 60%: 26 of 38 called, too few to read much into.
- The fallback did better in Essex (24 against 22), Thurrock (18 against 14) and Wakefield (21 against 19).
- Intervals come from 20 councils and are wide.
- These wards were scored in November with better inputs, so the test is not blind (see the specification).

### Checks

- The called counts were recomputed by separate code from the published results and agree: 317, 310, 307 and 229.
- **One rerun, after the score.** The feature file's `d_total_residents` is four times the number of residents in every council (North Yorkshire 2,461,984, four times 615,496). The model is trained on that scale, but the test gave each redrawn ward its true count, as the existing bridged-ward code does. With the count put on the model's scale: parts 317, largest 308, equal 304, fallback 229, and all six rules still pass (`*_rescaled` files). The first score decides. The 2027 inputs use the model's scale.
- **The same mismatch is in existing code**, which this study does not edit: `bridge_forecast.py:55`, `history_build.py:210` and `v2027_forecast.py:247`.

## The 438 wards

| Council | Wards | Seats | Built | How | What is missing |
|---|---|---|---|---|---|
| North Yorkshire | 87 | 89 | 87 | 71 by counted electors, 16 equal | Split counts for the 16 |
| Cumberland | 55 | 55 | 55 | Counted electors | |
| Westmorland and Furness | 35 | 65 | 35 | Counted electors, compositions confirmed by their totals | |
| Wirral | 22 | 66 | 22 | The council's own count of every move | |
| Stockton-on-Tees | 27 | 56 | 27 | Old ward whole | A past result for Stainsby Hill |
| Somerset | 93 | 96 | 79 | Counted electors by parish | 14 divisions in Bridgwater, Burnham, Frome, Highbridge, Yeovil and the Mendips |
| Cheshire East | 47 | 82 | 1 | Crewe St Barnabas, old ward whole | A list of new wards by polling district |
| East Riding of Yorkshire | 28 | 67 | 0 | | A list of new wards by polling district |
| Canterbury | 24 | 40 | 0 | | A list of new wards by polling district |
| Middlesbrough | 20 | 46 | 0 | | Council document behind a bot check |

**Seats.** The table uses the ward list. For Hoylake and Meols the list says three councillors; the Commission's final report and Wirral Council's document both say two, so the true total is probably 661. The list is not edited here.

### The four councils added on 26 December 2026

The council workbooks held by the Commission give electors by polling district and existing ward. Their totals match the Commission's table of new wards: exactly for Cumberland (216,592) and Wirral (243,614), within 1 for Somerset and within 21 for Westmorland and Furness. So each new ward's electors can be checked against a printed total. The rule in `redrawn_districts.py` is the same everywhere:

1. Electors whose old and new ward are both named are placed.
2. What is missing from the printed total is placed only if every district it could come from lies in one old ward. Where too many are named, the excess is taken off only if all of them came from one old ward.
3. Anything else lowers the ward's cover. Under 80%, the ward is blank.
4. An old ward cannot give more electors than it has. Any excess over 25 counts against the cover of every ward filled from it by subtraction. This rule was added in the review below.

No number is estimated, but some are found by subtraction, and some compositions are inferred:

- **Cumberland.** The review gives each current district's new ward. 17 of 55 wards match the printed total to the elector before any subtraction. Twelve districts are split between two wards, and their shares follow from the totals. Small street moves that the review does not count stay unplaced; the lowest cover is 90%. In Cleator Moor South 177 electors (5%) are counted as Egremont's though they probably came from Cleator Moor North.
- **Westmorland and Furness.** No list exists. Eight wards have the same number of electors as an old ward of nearly the same name. The rest were proposed from the Commission's report and the ward names, and accepted because they add up: Hesket and Lazonby, for example, is its old ward plus Greystoke, 5,552 electors in both. Every old ward's electors are used once, within 25. Weaker points: Kendal South and Oxenholme takes 991 electors that can only be from Kendal Castle on this reading; Penrith South's 729 are a net figure; a sum that agrees is strong evidence, not proof.
- **Somerset.** The council's schedule gives each parish or parish ward's new division. Town wards are matched by name, so a boundary that moved inside a town is seen only through the total. The schedule prints Blackmoor Vale's parishes as Milborne Port; Milborne Port, Henstridge and Charlton Horethorne add up to that division exactly (4,525), so the others are Blackmoor Vale. It lists Stogumber under Brendon Hills and Coast; its 580 electors fit only Lydeard and Stogumber. In five divisions the names left two choices and geography settled it (`SOMERSET_REST`).
- **Wirral.** The council states every move between wards with its electors, and each appears in the documents of both wards. Nine wards keep the same name and count, the number the Commission gives as unchanged. Two more, Liscard and Upton, change only their names.

### Review of the added wards, 26 December 2026

The 192 added wards were checked before use. **One was withdrawn, leaving 191.** No forecast had been made from them.

- **Fault found.** Burnham-on-Sea South and Highbridge North, and Highbridge South, were both filled from the old Highbridge and Burnham-on-Sea South division, and together took 860 more electors than it has. The likely cause is an old Brent parish ward named Highbridge, with 700 electors, that the schedule does not place. How the 860 divide is not known, so rule 4 counts them against both. Highbridge South falls to 77.5% and is now blank. The other falls to 83.6% and stays.
- **Rule 4 also lowers the cover** of Egremont and Cleator Moor South in Cumberland, to 96% and 95%, for the 177 electors noted above. No weight changes.
- **Checks passed** (`redrawn_review.py`, `results/redrawn_review.json`), for all 306 wards: weights add up; every old ward is in the same council; the old wards behind each new ward join up on the May 2025 boundaries; every past result recomputes. The map check allows about 250 metres, so it would catch a wrong town and not a wrong street.
- **Wirral** was also checked against the "after ward changes" column in the council's documents, which the builder does not use, for Birkenhead and Tranmere and for Rock Ferry and New Ferry. Both agree exactly. Bromborough and Port Sunlight differs by 2.
- **Still inferred.** In 27 of the 191, over a fifth of the electors were found by subtraction: 12 in Somerset, 9 in Cumberland and 6 in Westmorland and Furness. The totals support them but no document states them.

**North Yorkshire.** The council prints each polling district's electors, its new division and its code in February 2024, whose first three letters give the old division. The reading was tested against the council's sentence on each division and against the alphabetical order of the codes. Two disagreements: the sentence for Harlow Hill omits the old Washburn and Birstwith division, from which one district of 147 electors comes by its code; and Appleton Roebuck and Church Fenton is marked "No change", though one district of 173 electors carries a Spofforth code. The codes were followed. The rows add up to 487,167 electors against 483,598 in the Commission's 2024 table; the largest gap in one division is 9%. Where districts from different old divisions are merged under one count, the split is not printed and is not estimated. In 16 divisions that leaves under 80% known, so the old divisions are named but counted equally. Figures are from the initial proposals; the final version was not found.

**Stockton-on-Tees is probably not redrawn at all.** The 2023 Order replaces the 2022 Order under which the May 2023 election was held, with the same 27 ward names and councillor numbers. Its memorandum says the corrections concern the parishes. The maps were not compared. If accepted, these wards can take the ordinary route by their existing codes (E05014858 to E05014884). Their 2023 results come from Wikipedia, a secondary source, because the council's site refuses automated requests; the parser was checked against the archive on East Riding, where all 26 wards agree.

## The inputs file

`~/ukelections-research-cache/redrawn-2026-12/redrawn_2027_inputs.json`, outside git (see `REDRAWN_SOURCES.md`). Its hash (`inputs_sha256`) and the treatment of all 438 wards are in `results/redrawn_2027_coverage.json`. `wards` is keyed by the `id` in `data/identity/wards-2027.json`:

| Field | Meaning |
|---|---|
| `council`, `ward`, `seats_up` | As in the ward list |
| `method` | `parts`, `equal` or `unchanged` |
| `parts` | Old ward code to name and weight; weights sum to 1 |
| `cover` | Share of the new ward's electors whose old ward is known. Under 0.8 for `equal`, where weights are not electors |
| `precision`, `source` | How exact the parts are, and the document |
| `features` | The model's numeric inputs, `region` and `region_code`; `null` where blank. `d_total_residents` is on the feature file's scale |
| `past` | `null`, or `date`, `cover`, `others_stood`, `sources` and `shares` by lane (0 to 1). A lane at 0 did not stand |

To use it: take `features` as the ward's row, turn `past` into the model's inputs with `redrawn_parts.past_inputs(...)` and assume the five main lanes stand, with Others as `past.others_stood`. **No forecast has been made from it.**

## To rerun

`redrawn_backtest_build.py`, `redrawn_backtest_fit.py`, `redrawn_backtest_score.py` (add `--residents-scale 4` and `--rescaled` for the rerun), then `redrawn_leap.py`, `redrawn_stockton.py`, `redrawn_ny.py <text of the review>`, `redrawn_totals.py`, `redrawn_districts.py <folder of text extracts>` (with `uv run --with openpyxl`) `redrawn_2027_inputs.py` and `redrawn_review.py` (with `uv run --with shapely`).
