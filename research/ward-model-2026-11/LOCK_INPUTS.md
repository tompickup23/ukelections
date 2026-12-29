# Data and ward fixes before the May 2027 lock

28 December 2026. Research. No stored or published forecast is changed. Code: `lock_inputs.py`. Figures: `results/lock_inputs.json`.

## The May 2026 results

The site's corrected results differ from the models' data in 13 wards. They are now the same. Another three corrected wards (Woodham Ferrers, Crosland Moor and Brook) are not in the models' data. No other row changes, and no later contest uses any of the 13 as its previous result.

**North Richmond: two candidates count as independents, not Reform UK.** The site already had this; the models' data did not.

- The statement of persons nominated (10 April 2026, Democracy Club's archived copy) leaves their description blank. Democracy Club lists them as independent and Wikipedia as "No party description".
- Three Green candidates are blank on the same statement, so a blank box alone does not settle it. Those three are explained: Wikipedia cites the local Green Party on an administrative error. We found no such explanation for these two.
- Against: the council's results page labels them Reform UK.

Acocks Green and Sparkbrook and Balsall Heath East still have a count listed as unresolved in the corrections file.

## Three redrawn wards

| New ward | Old wards, share of electors |
|---|---|
| Wilmslow East and Dean Row | Dean Row 48.0%, Wilmslow East 25.5%, Handforth 19.4%, Wilmslow West and Chorley 7.2% |
| Wilmslow West | Wilmslow West and Chorley 86.1%, Wilmslow East 13.9% |
| Burnham-on-Sea South and Highbridge North | Highbridge and Burnham South 83.6%, Burnham on Sea North 16.4% |

**Wilmslow.** The Commission adopted the council's line here (Cheshire East draft report, para 98; kept in the final report, para 90). Electors by polling district come from the council's workbook, December 2023. One district, 8FC1, is divided: 605 of its 1,319 electors must go east to reach the Commission's 8,460, and the rest leaves the west one elector from its 8,156. The council's own 2030 forecast implies fewer going east.

**Burnham.** Whole districts account for 4,372 of the Commission's 5,232 electors. The other 860 can only come from the old Burnham on Sea North. Working from the northern side gives 818. This is arithmetic: no document we found names the streets, so the ward is marked as inferred.

The other 123 inferred wards take the splits of the second reading, without pieces under 1%.

## What moves

Both models were refitted privately. With neither fix, the code returns the stored fourth trial (largest difference under 0.01 points). Compared with that, over 4,397 wards:

| | Wards with a different first party | Largest lead among them | Median move | Largest move |
|---|---|---|---|---|
| `mixN`, results only | 67 | 1.9 points | 0.39 | 5.8 |
| `mixN`, both fixes | 68 | 2.0 points | 0.39 | 6.6 |
| C2, results only | 159 | 4.3 points | 0.80 | 6.2 |
| C2, both fixes | 159 | 4.3 points | 0.81 | 6.2 |

No party's average share moves by more than 0.2 points. Correcting 13 results shifts every fit slightly, so near ties change hands across the country. Those changes say nothing about the wards concerned; they show how little a narrow lead means. C2 is the less steady of the two.

This does not measure accuracy. The forecast to be locked will be run once, with these inputs, on the polls of the lock day.

## Files

The corrected data and ward splits are in `~/ukelections-research-cache/lock-2027`, outside git, with their hashes in the results file. The splits stay private because most of the council documents behind them state no open licence.
