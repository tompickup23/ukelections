# Pre-registration: the May 2027 council forecasts (3 November 2026)

**Amended 28 December 2026: read this with the addendum at the end.** It names a different model, widens the ward list from 158 councils to 194, and takes precedence wherever it differs from sections 1 to 4, which are left as first written.

Status: protocol, committed before any 2027 forecast exists. Nothing is published by it. The 2027 gate is passed on the London-free basis Tom set on 3 November 2026 (section 1). Tom chose the 7 May engine with the candidate steps as the 2027 base on 3 November 2026 (`docs/decision-2027-engine-base.md`) and asked for the 2027 forecasts to be pre-registered in more than one form. This note fixes now what will be locked, when, how it will be scored, and what is still blocked.

## 1. Why London does not decide this

No London borough votes on 6 May 2027; they next vote in 2030. The 158 English councils verified for 6 May 2027 (`data/identity/councils-2027.json`) are:
- 29 metropolitan boroughs;
- 64 districts inside a county that voted in May 2025;
- 65 other unitaries and districts.

The May 2026 gate failed only on London (`docs/local-engine-london-v3-2026-11.md`). So the relevant comparison for 2027 is outside London, with the party adjustment (Final-C) run over the non-London wards as it will be in a London-free year.

Held out on the yardstick, the 2,261 non-London wards of May 2026, on the full run on 25 April inputs:

| Engine, Final-C over the non-London wards | Called | Metropolitan (718) | No 2025 anchor (1,119) | 2025 county anchor (424) | Reform named first (won 947) |
|---|---|---|---|---|---|
| Polling-day forecast as published (Final-C over all wards) | 1,176 | 367 | 521 | 288 | 1,228 |
| 7 May engine (polls to 24 April) | 1,152 | 319 | 539 | 294 | 677 |
| **Candidate: C1, slate step, C2** (S3 of the second London note) | **1,272** | 409 | 576 | 287 | 1,031 |

Source: `data/transparency/may-2026-london-free-2026-11.json` (`scripts/score-london-free-2026-11.mjs`), built from the full-run and second London outputs. The middle row is one further re-run of the 7 May engine's own Final-C without London; no parameter was chosen for it. It brings the arms scored against May 2026 since 24 October to 20.

**Decided, 3 November 2026: Tom dropped the London condition for 2027**, a year with no London wards. The 2027 gate is therefore the London-free comparison above: the named forecast's engine must call more than the published forecast's 1,176 of 2,261 non-London wards, held out, on the yardstick. The candidate calls 1,272 and passes, by 96 wards. The London result is not hidden:
- It stays in the record (the named form, S3, called 436 London wards against 447 published, on the full run).
- It is stated on the 2027 methodology page.
- The condition returns for any year in which London votes.

Publication of each vintage still needs Tom's yes, and vintage 1 is blocked on the inputs in section 4.

## 2. What is pre-registered

Two forecasts, both run at every vintage on the same inputs:

| Label | Engine | At each lock |
|---|---|---|
| **U1, the named forecast** | `run-bulk-predictions.mjs` at `5e85c84`, plus C1's Step 9b, the slate step and C2's Final-C, as scored in S3 | Published, subject to Tom's yes for that vintage |
| U2, the comparator | The 7 May engine as it stood: Step 9b at its 7 May multipliers, and Final-C aimed at the Westminster poll | Sealed: hash published, file kept in the private Reports repo |

U1 is named now, before any 2027 number exists. The scoring after 6 May reports both.

### Inputs, refreshed at each lock by rules fixed now

- **History.** The ward history as at the lock date (`scripts/rebuild-history-as-at.mjs`).
- **Polls.** The UK Elections 14-day Westminster average on the lock date (`data/polling/timeseries.json`).
- **C1.** The Step 9b multipliers are refitted by C1's method on council by-elections in the 12 months before the lock (`scripts/fit-candidate-engine-2026-10-24.mjs`, same tiers, same five-contest minimum).
- **C2.** The local-to-Westminster ratio is refitted on the May 2026 local wards outside London, against their GE2024 area shares carried by the polls of the 14 days before 7 May 2026. This is the most recent full local election, and it covers the metropolitan boroughs and districts that vote in 2027. It may be applied to 2027 because it is not fitted on 2027.
- **Baselines.** GE2024 baselines are LSOA-weighted for every council, extending the London fix (`ge2024ForLadByLsoa`). Name matching is not used.
- **Slate step.** Reform's share is scaled by its slate fraction in the wards Step 9b lifts, from the statements of persons nominated. Before nominations close (vintage 1) the fraction is taken as 1 everywhere, and the forecast says so.
- **Calibrations.** The confidence curve is refitted on the candidate's May 2026 output and supplies the win probabilities. The party-bias offset is not applied, because every refit since October cost winners held out.

### Vintages

Each vintage is locked once with `scripts/preregister-sealed.mjs`, which refuses to overwrite a locked manifest. Earlier vintages stay published.

| Vintage | When | Notes |
|---|---|---|
| 2027-v1 | by 31 January 2027 | Party-level; no candidate data |
| 2027-v2 | after the statements of persons nominated are published, computed as by 4pm on Friday 9 April 2027 | Slate step and entrenched-candidate step switched on |
| 2027-v3 | 26 to 30 April 2027 | Final lock |

The 2027 dates are computed, not yet verified. They count back working days from polling day, excluding weekends and the bank holiday of Monday 3 May 2027, the same way that gives the 2026 dates:
- delivery of nominations closes at 4pm on the 19th working day before polling day, which is Thursday 8 April 2027;
- the statement of persons nominated is published by 4pm on the 18th working day, Friday 9 April 2027.

The same count gives nominations closing on Thursday 9 April 2026 and statements due by Friday 10 April 2026. That fits the 2026 record: the SOPN uploads in the rosters locked on 25 April 2026 (`data/candidates/may-2026/` at `2bfb62b`) are dated 9 and 10 April 2026. The 2027 dates are to be checked against the Electoral Commission's 2027 timetable once it is published.

## 3. Scoring after 6 May 2027

- **Conventions.** Exactly the May 2026 yardstick's (`scripts/score-may-2026-like-for-like.mjs`): local FPTP wards only; Labour, Conservative, Liberal Democrats, Reform UK and Green kept, every other party pooled as Others; the leader by full-slate vote share; "Labour Co-operative" not normalised.
- **Actuals.** Councils' own declarations, checked against Democracy Club.
- **Reported, for U1 and U2 at every vintage:**
  - wards called overall and by council type (metropolitan, district in a 2025 county, other);
  - recall per party and Reform named first;
  - MAE and signed bias per party;
  - the calibration of the win probabilities.
- **Comparisons.** Pollcheck's own claimed figure is quoted as a reference if it publishes one, and is not re-scored.
- **Unscored wards.** A ward with no forecast counts as a miss.

## 4. Blocked before vintage 1

- **Ward lists.** `data/identity/wards-2027.json` does not exist. Each council's wards and seats come from its electoral change order or notice. A council with no published list is "seats up unknown" and gets no forecast.
- **Baselines.** 93 of the 158 verified English councils have no 2023 to 2025 ordinary result on this Mac. The Democracy Club file covers May 2026 councils only, and LEAP stops at 2017. A fetch from the server, or another named source, is needed: **Tom**.
- **Unverified councils.** 65 English councils are still unverified, 4 of them disputed. Each needs its order or the council's own page.
- **Out of scope.** Scotland (STV) and Wales (outside the demographic model) have no forecast, and the 2027 pages will say so.

---

# Addendum, 28 December 2026: a new ward model is named, with two others locked beside it

It takes effect on the day it is merged, before any 2027 vintage has been locked. The polling day, the three vintages and the scoring rules do not change. File names below are in `research/ward-model-2026-11/` unless a folder is given.

## A. The models

The named forecast for 6 May 2027 is now **`mixN`**. **C2, the model it was built from, and U1 are locked at the same vintages and sealed**: their hashes are published, and their contents are held back until the election is scored. U2 is locked as before if it can be run. If U1 cannot be run by the lock date, `mixN` and C2 are locked without it, and the note says why.

- **`mixN`** is the average, on the logit scale, of three forecasts for each party in a ward: two kinds of tree model, which give more weight to recent contests and can see recent results nearby, and the swing in the polls since the ward's last result.
- **C2** is a single tree model that sees only the ward's own past. It is not the step called C2 in section 2, which is part of U1.

All locked models will be scored in full after the election, whichever does best.

### Why the named model changes

| | `mixN` | C2 | U1 |
|---|---|---|---|
| May 2024, 1,901 wards, scored once with rules fixed first | 1,384 (72.8%) | 1,365 (71.8%) | not run |
| Share error in that test, points | 7.74 | 7.92 | not run |
| May 2026, 1,940 wards outside London | 1,389 (71.6%) | 1,345 (69.3%) | 1,151 (59.3%) |

`mixN` and C2 were run as they would be on 31 January of each year, without candidate lists. U1's May 2026 figure had candidate lists and polls to 24 April.

- **Only the May 2024 rows are a fair test of `mixN` against C2.** `mixN` was chosen after about 35 variants had been scored on six other May elections. May 2026 was one of them, so its row flatters `mixN`.
- In the May 2024 test `mixN` called 19 more wards (95% interval 2 to 37) and its share error was 0.18 points lower (0.11 to 0.24).

Sources: `SEALED_2024_RESULTS.md`, `EXPLORE_RESULTS.md`, `V2027_TRIAL4.md` and `REPAIR.md`.

### Known weaknesses of `mixN`

- **Its gain over C2 is modest,** and the test that supports it came mostly before Reform UK contested most wards. Reform UK stood in 315 of the 1,901.
- **It does worst when support moves sharply.** From January polls it called 572 of 1,399 wards (40.9%) in May 2025. C2, given the same general election inputs, called 605.
- **It names the Liberal Democrats first too often and Reform UK too seldom.** On the 1,940 wards of May 2026 it named the Liberal Democrats first in 460, and they won 360. It named Reform UK first in 754, and it won 825.
- **It is too low on independents and smaller parties,** by about 8 points on average in May 2024 where they stood or were forecast.
- **Its forecasts for redrawn wards rest on the old wards they are made of.** There are 430, and for 124 the make-up is inferred from documents. Another 8 wards have no forecast.
- **It can misread a small piece of an old ward.** Where a party stood in old wards making up less than half of a redrawn one, its low combined share is read as its result across the whole ward. In the fourth trial this touched at least one party in 99 of the 430. A fix was tested on five past elections and failed (`SMALL_PIECE_RESULTS.md`), so the fault remains.
- **It is not given candidate lists** (term 4), so it will give a share to some parties that have no candidate in a ward.

## B. The three decisions on coverage and data

1. **The ward list widens to 194 councils and 4,405 wards,** from the 158 councils in section 1. These are the English councils whose 2027 election is verified in `data/identity/wards-2027.json`. Another 29 are not verified, and get no forecast unless they are verified later (term 2).
2. **The 124 inferred redrawn wards are included.** They are in five councils: Cheshire East (46), East Riding of Yorkshire (26), Canterbury (24), Middlesbrough (20) and Somerset (8). Each was checked a second time against council and boundary review documents. 122 were judged safe, 2 safe with a note, and none unsafe (`INFERRED_WARDS_RESULTS.md`). The two with a note are Burnham-on-Sea North, Berrow and Brean in Somerset, and West Wolds in the East Riding. Passing West Wolds was a judgement.
3. **The last corrections to the May 2026 results go into the models' data before the final run.** `data/results/may-2026/council-corrections.json` corrects 81 wards. In 13 of them the models' data still holds different figures, and another 3 are not in that data. The 13 are brought into line, except that North Richmond is settled first: the two files differ there on whether two candidates stood for Reform UK or as independents. The 3 are used, corrected, wherever those wards are scored or serve as a past result.

With these, `mixN` and C2 cover 4,397 of the 4,405 wards, as in the fourth trial.

## C. Terms

1. **What was already known.** Runs of C2 for 2027 were made on 28 November and on 26 and 27 December 2026. `mixN` was run for 2027 on 28 December, and both were run again that day to test the splits of the 124 wards. All have been read. U1 has produced no 2027 forecast. This change is therefore not blind to the 2027 figures of C2 or `mixN`. No 2027 result exists.
2. **Which wards.** The list is `data/identity/wards-2027.json` as at the lock, limited to councils whose 2027 election is verified. The manifest records its hash. A council verified later joins at the next vintage and is scored from that vintage only.
3. **The models as locked.** `mixN` is the model tested in `SEALED_2024_RESULTS.md`: the method, settings and seeds of `explore_near.py`, run by `v2027_mixn.py`. No past result dated on or after the lock date is used in any part of it. C2 is the single fit tested in `JANUARY_RESULTS.md`, with the inputs, settings and seed (20261127) of `V2027_SPEC.md`. Both are trained on every contest before the lock date, on the repaired data (`REPAIR.md`) with the corrections in B3. The manifest records the hash of the code, data, settings and polls.
4. **Who stands.** No candidate lists exist at vintage 1. Reform UK, Labour, the Conservatives, the Liberal Democrats and the Green Party are assumed to stand in every ward. Others are assumed where another candidate stood at the ward's last scheduled election. Every ward's page says this is an assumption.
   - **`mixN` and C2 keep this assumption at vintages 2 and 3,** which still take fresh polls and results. With real lists `mixN` had a lower share error over six elections but called 49 fewer of 2,576 wards in May 2026, because a small change in how many wards Labour contests moves many forecasts at once (`V2027_TRIAL4.md`). From vintage 2, every ward's page also lists the parties that are standing, and says where the forecast assumed otherwise. No share is removed or shared out again by hand.
   - **This changes only if** a fix passes rules set before its scores are seen, and a dated addendum adopts it before vintage 2 is computed.
   - **U1 uses the statements from vintage 2,** as section 2 says. Before then it uses the assumption above, which has not been tested on U1.
5. **Ward history,** for `mixN` and C2. Where their data holds no earlier contest for a ward, its last scheduled result is given to them as that ward's own history. The training contests do not change. On 1,147 May 2026 wards with results at least three and a half years old, C2 called 766 with them and 661 without (`FILLED_RESULTS.md`, `REPAIR.md`); `mixN` called 802 with them (`V2027_TRIAL4.md`).
6. **Redrawn wards** are forecast from the old wards they are made of, by the method that passed in `REDRAWN_RESULTS.md`. On 459 redrawn wards of May 2026, C2 called 320 and `mixN` 323, against U1's 248 (`REPAIR.md`, `V2027_TRIAL4.md`).
   - `mixN` places each ward at the weighted midpoint of its old wards.
   - The 124 inferred wards take the splits of the second reading, which are fuller than the first. Pieces under 1% are left out, because they are balancing figures. The two southern Wilmslow wards are the exception: their splits are set from Cheshire East Council's scheme of March 2024 before the lock.
   - Wards whose split would have to be assumed stay blank. Each inferred ward is marked in the locked file.
7. **Polls.** The site's 14 day average on the lock date, from Great Britain polls only. The past averages both models learned from also included some United Kingdom samples.
8. **Blank wards** count as misses. One model never fills another's gaps.
9. **Win chances and expected seats.** None is published for `mixN` or C2 at any 2027 vintage. Three methods were tested on C2 and all failed (`CHANCES_RESULTS.md`); none has been tested on `mixN`. The calibration of win probabilities in section 3 is therefore not scored for either.
10. **No correction for wards where Reform UK is new.** Two were tested on C2 and both failed (`NEWPARTY_RESULTS.md`).
11. **No switching.** The model named at vintage 1 stays named at vintages 2 and 3.
12. **Scoring** follows section 3, for every locked model. It also gives the wards each called on those that all of them forecast, with an interval from resampling councils; the whole list, with blanks as misses; and redrawn wards apart from the rest, with the 124 inferred ones shown separately.
13. **Publication** of each vintage still needs the owner's yes.

## D. What must be done before vintage 1 is locked

This replaces the first three points of section 4. Scotland and Wales stay out of scope.

- Bring the 13 wards in B3 into line, and settle North Richmond.
- Set the splits of the two southern Wilmslow wards, and check Burnham-on-Sea South and Highbridge North. That ward is given a single old division, but about 16% of it appears to come from another.
- Correct Hoylake and Meols in the ward list to 2 seats, not 3 (SI 2026/1045, article 3(4)).
- Commit the ward history and redrawn ward files that the run reads, or record their hashes in the manifest.
- Close the gaps that stop U1 running for 2027, or lock without it and say so.
- Run `mixN` and C2 on the lock date's polls and contests, and record the manifest with `scripts/preregister-sealed.mjs`.

## E. Done since, 28 December 2026

Section D's first three points are done. Nothing here changes the models, the councils or the rules. Working: `research/ward-model-2026-11/LOCK_INPUTS.md`.

- **North Richmond:** the two candidates count as independents, as in the site's results file. The statement of persons nominated leaves their description blank, and both Democracy Club and Wikipedia record no party. Only the council's results page calls them Reform UK.
- **The 13 wards** in B3 are brought into line in the models' data.
- **The two southern Wilmslow wards** have their splits set from the council's scheme, which the Commission adopted, and the counts of electors by polling district.
- **Burnham-on-Sea South and Highbridge North** is given two old divisions, 84% and 16%, in place of one. The 16% is what the published electorates leave over; no document names the streets. It is marked as inferred in the locked file, which makes 125 such wards.
- **Hoylake and Meols** has 2 seats in the ward list, so the 4,405 wards elect 6,998 councillors.
- **The files the run reads** are fixed, the fourth point of section D. There are 36, with a hash for each in `research/ward-model-2026-11/results/lock_files.json`. The run now stops if one has changed or is not in that record (`LOCK_FILES.md`). The polls, new contests and the ward list are still chosen on the lock date.
- **The lock-day run** is one script, `lock_run.py`, rehearsed in full on 28 December 2026 with polls to 23 December (`LOCK_RUN.md`). `mixN` and C2 go to separate files, so C2 can stay sealed. This was another run of both models for 2027 before the lock, as in term C1; its files are private and nothing was locked.

## F. Decided 30 December 2026, before any lock

The models, the councils and the scoring rules do not change.

- **U1 is not locked at vintage 1.** It still cannot be run for 2027: its engine stops at the first missing input, the 2027 ward history. `mixN` and C2 are locked without it, as section A allows. U2 is not locked either, because it runs on the same engine.
- **The owner has agreed that vintage 1 of `mixN` may be published.** C2 stays sealed until the election is scored.
- **What is shown** is each ward's vote shares and the party named first, with the assumption about who stands (term 4) and the model's record in each past May. Term 9 stands: no win chances, no expected seats and no chance of control.
- **No seat range is shown.** One was tested for `mixN` on 30 December 2026 and failed: its 80% range held the result in 65.5% of cases in May 2025, against a limit of 70% set beforehand (`research/ward-model-2026-11/SEAT_RANGE_RESULTS.md`).
- **One rule now covers every back-test** (`research/ward-model-2026-11/LOCK_RUN.md`).

## G. Vintage 1 locked, 30 December 2026

- **The manifest** is `data/transparency/preregistration-2027-v1.json`. It holds the hash of the published `mixN` file, of the sealed C2 file, and of the inputs, including the polls used (`data/forecasts/may-2027/polls-2026-12-30.json`).
- **What went in:** polls to 23 December 2026, and 122 council by-elections held since May 2026, the last on 17 December.
- **What came out:** 4,397 of 4,405 wards, in 194 English councils. The other 8 are blank, as in section A.
- **The polls** were copied from the publishing server early on 30 December. The server rebuilt its file at 04:30 UTC that day, before the lock was run. Its polls and averages were compared and are the same; only the time stamp differs.
- **Two rehearsals** came before it, on 28 and 30 December. Their figures were read, as term C1 says of the earlier runs.
