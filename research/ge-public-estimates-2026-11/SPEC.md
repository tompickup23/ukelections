# Scoring rule: published 2024 seat estimates against the result

**Research, not for publication.** Written and committed on 28 November 2026 before any published seat file was scored. Nothing on the site reads this folder. The rule below is applied once; any later change to it is recorded as a change, with the reason, and the first result is kept beside the second.

## 1. What is scored

The question is how many seats an estimate called correctly at the general election of 4 July 2024, where a seat is called when the party with the largest estimated share in that seat is the party of the candidate who won it.

## 2. Seats

Two seat sets are scored, both taken from `data/backtests/ge-2024.json` as it stands on `origin/main` at commit `519dc7c`:

- **Set A, all 649.** Every row of that file. It covers the United Kingdom less Montgomeryshire and Glyndwr, which the file does not hold.
- **Set B, Great Britain, 630.** The rows of Set A whose `country` is not `northern_ireland`, less Chorley (the Speaker's seat). This is the nearest set to the 631 seats of the independent leaderboard (Inglesby, n.d.), which is Great Britain less the Speaker; the one seat between them is Montgomeryshire and Glyndwr.

## 3. The actual winner

The winner of each seat is the `actual_winner` field of that file. It is set by `candidateWinner()` in `scripts/run-ge-backtest.mjs`: the candidate with the most votes, with party names canonicalised by that script's `canonParty()`. Independents are not merged for this purpose.

## 4. Party labels

Each source's party columns are mapped to eight buckets: Conservative, Labour, Liberal Democrats, Reform UK, Green Party, Plaid Cymru, SNP, and Other. Any party not among the first seven, in a source or in the site's shares, goes to Other (in the site's shares, Other is the sum of all such parties; independents and the Speaker included). A call of Other counts as correct when the actual winner is any party outside the seven named ones (for example, an independent or the Speaker). An "NA" or blank share is read as 0.

## 5. Ties and missing seats

- **Predicted tie.** If two or more buckets share the largest value in a seat, the seat is counted as not called (wrong), as the leaderboard does.
- **Seat the source does not cover, or cannot be matched.** Counted as not called in the headline figure for that source alone. The figure on the seats the source does cover is reported beside it. Every seat in the source that does not map to the repository's seats, and every repository seat the source lacks, is listed.
- **Mapping.** A source row is matched to a repository seat by ONS 2024 constituency code (`pcon24cd` in `data/identity/pcons-ge-next.json`); where the repository has no code for a seat, by name after lower-casing, replacing "&" with "and", and removing punctuation and spaces. Nothing is matched by hand.

## 6. The site's own shares

The site's back-test shares are the per-seat predictions of the arm that scores 505 of 649: `runBacktest()` imported from `scripts/run-ge-backtest.mjs`, with `mode: "stm"`, `useRealPolling: true`, the 2019 baseline with `data/history/ge-notional-2019.json`, and `data/features/pcon-demographics.json`. The stored `rows` of `ge-2024.json` are not used for shares, because they are a different arm fed the actual 2024 national result. The scoring script re-runs that arm and stops if it does not reproduce 505 of 649.

## 7. Ensembles, fixed now

"Usable sources" are the 2024 files listed as usable in `INVENTORY.md`: a seat level file published before polling day whose publisher's stated terms allow this use, and which was fetched in line with the host's `robots.txt`.

1. **Each usable source alone.**
2. **Share average.** The plain mean, bucket by bucket, of the shares of every usable source that publishes shares and covers the seat. No weights, no renormalising.
3. **Majority call.** The bucket called by the largest number of usable sources covering the seat. A tie between buckets in the count is counted as not called.
4. **Each of 1 to 3 blended half and half with the site:**
   - share based (1 and 2): 0.5 × source shares + 0.5 × site shares, bucket by bucket;
   - majority call (3): 0.5 × the fraction of covering sources calling each bucket + 0.5 × site shares, bucket by bucket;
   - in a seat no usable source covers (for example, Northern Ireland for a Great Britain source), the blend is the site's shares alone. This is stated beside every blended figure.

If only one source is usable, ensembles 2 and 3 are the same calls as that source alone; they are reported as such rather than dropped, and the assessment says that no average of sources could be tested.

## 8. Outputs

- Seats called by each source and ensemble, on Set A and Set B, with the count on covered seats.
- The seats every usable source missed (Set B).
- The seats where the site's arm was right and each ensemble wrong, and the reverse (Set B).
- Where a source's Set B count differs from its leaderboard count in `research/competitors-2026-11/COMPETITORS.md`, the difference, and the reason where it can be told.

## Reference

Inglesby, P. (n.d.) *Evaluating Predictions for the General Election: 2024 Leaderboard*. Available at: https://inglesp.github.io/apogee/leaderboard/ (Accessed 28 November 2026).
