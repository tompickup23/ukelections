# The lock-day run, rehearsed

28 December 2026. Research. No forecast is locked or published. Code: `lock_run.py`.

One script now makes the forecast to be locked by 31 January 2027. It uses the current ward list and the files fixed in `LOCK_FILES.md`. The models are not changed.

## It gives the tested run back

With the polls, date and by-elections of the last private refit (`LOCK_INPUTS.md`), every share is identical for `mixN` and for C2, in all 4,397 wards. The ward list now has Hoylake and Meols at 2 seats without a correction in the code.

## The rehearsal

Run as if 28 December 2026 were the lock date, on that morning's polls.

| | |
|---|---|
| Councils, wards, councillors to elect | 194; 4,405; 6,998 |
| Wards forecast | 4,397. The other 8 would need an assumed make-up, and stay blank |
| Last poll | 23 December 2026 |
| By-elections added since May 2026 | 122 of 136. The other 14 are in wards the feature file does not hold |
| Time | About three and a half minutes |

Against the refit on the polls of 26 December, the first party differs in 68 wards for `mixN` and 69 for C2, and no share moves by more than 2.1 and 2.6 points. The inputs differ by one poll and two days. Many wards are that close.

The lock step was also tried, using the rehearsal's figures, and so was `scripts/preregister-sealed.mjs`. Both test outputs were then deleted.

## What the rehearsal found

- **The polls in git are old.** `data/polling/timeseries.json` there ends on 6 November 2026. The live series is in the checkout the nightly publisher uses. The script now refuses a file whose last poll is over a week old, that was made over two days before the run, or that still has United Kingdom samples.
- **C2 was in the same file as `mixN`.** The plan seals C2, so each model now has its own file. Nothing in the `mixN` file mentions C2.
- **Two faults in the new script,** both fixed: it refused its own record of files at the last step, and a run that failed part way could not be repeated.

It also stops if a by-election held before the run has no result, if a fixed file has changed, if any code is not committed, if the date is not today's, or if the lock was already made. The checks on polls, by-elections, the date and a repeated lock were each made to fail on purpose.

## On the lock date

1. Bring the by-election results up to date and merge them.
2. Copy `data/polling/timeseries.json` from the publisher's checkout.
3. `uv run python lock_run.py lock --date <today> --polls <that file>`
   Keep the Python environment outside this repository and outside the research cache, and call its `python` directly. The script counts any file inside either as an input, and stops at one that is not in the record.
4. On the owner's yes, run the `preregister-sealed.mjs` command it prints, and commit the manifest, the `mixN` file and the polls.
5. The site shows the forecast by itself once the manifest and the file are both committed and the hash matches (`src/lib/wardForecast2027.ts`). Read the pages in a local build before merging.

U1 is not run: the owner decided on 30 December 2026 to lock without it (`docs/preregistration-2027.md`, F).

## One rule for every back-test

Adopted by the owner on 30 December 2026. It applies to tests from that date.

1. **Same wards.** Each test names its list of wards before scoring, and every model is scored on all of it. A ward a model cannot forecast is a miss. A second count covers the wards every model forecast.
2. **Polls and results of the time.** Each election is run as at the plan's lock dates: 31 January, the day statements of persons nominated are published, and late April. A run sees only polls and results from before its date. Where only fieldwork dates are recorded, the end of fieldwork stands in for publication, and the test says so.
3. **All elections, every time.** Every available May is reported, not only the most recent or the best.
4. **Used elections are marked.** An election that helped to choose a model or its settings is labelled as such beside its score.
5. **Rivals.** A rival's figure goes in the same table only if it covers the same wards and measure, and was fixed before the vote. Otherwise it is labelled not comparable.

Today's tests meet only part of this. They have January and polling day versions, not late April. The site's published May 2026 figure covers 2,897 wards; `mixN` has been scored on 2,576 of May 2026, after the event.
