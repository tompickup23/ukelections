# The small-piece fix: it does not pass

28 December 2026. Research only. Rules: `SMALL_PIECE_SPEC.md`, committed before any score. **No forecast, stored file, page or pre-registration text has changed.**

## Answer

Neither version of the fix passes, so the model stays as it is and the 99 exposed wards for 2027 stay listed as a known weakness.

The fix (arm A) removes a party's past result when the party stood in under half of the new ward. It made forecasts better in 2025 and 2026 and worse in 2022, 2023 and 2024. The rules asked for four elections of five.

## Rules, for `mixN` on exposed wards

| Rule | A, the fix | B |
|---|---|---|
| 1. Joined wards, lower error, interval below zero | **Fails**, narrowly: -0.100 points, -0.201 to +0.0005 | Fails: -0.064, -0.173 to 0.043 |
| 2. Lower error in four of five elections | **Fails**: two of five | Fails: two of five |
| 3. Real redrawn wards, error no higher | Passes: 6.289 against 6.343 | Fails: 6.414 |
| 4. First places | Passes: 904 against 875 joined, 45 against 46 real | Fails: 903 joined, 43 real |
| 5. No party harmed | Passes | Passes |

Rule 1 is close enough to turn on the random draw: a second bootstrap with another seed gave -0.206 to -0.001. Rule 2 does not depend on a draw, so the verdict stands either way.

## By election (joined wards, arm A)

| Election | Exposed wards | First places, fix / now | Share error, fix / now |
|---|---|---|---|
| May 2022 | 265 | 223 / 224 | 6.063 / 5.680 |
| May 2023 | 249 | 205 / 205 | 5.717 / 5.609 |
| May 2024 | 222 | 189 / 189 | 5.897 / 5.703 |
| May 2025 | 38 | 29 / 29 | 4.307 / 5.013 |
| May 2026 | 375 | 258 / 228 | 5.056 / 5.737 |

May 2025 rests on two councils. Real redrawn wards split the same way: worse in May 2024 (26 wards, 6.794 against 6.530), better in May 2026 (43 wards, 5.970 against 6.225).

For C2 alone the fix raised the joined error, 5.684 against 5.621.

## What the misses suggest, after the event

This was seen after scoring and decides nothing.

- Most of the 2026 gain is Reform UK. In the 116 joined wards where it was exposed, the current method put it 11.9 points too low on average, and the fix cut its average miss in size from 12.1 to 4.9 points. In 2022 to 2024 the same change made Reform UK's miss larger.
- A likely reading: a small diluted share carries some true information, that the party was weak locally. It does harm when the party has since risen sharply, because the model carries the low figure forward.
- Pieces under 5% of the ward gained most (129 wards, 6.096 against 6.500 over the five elections).
- In the 2027 list, Reform UK is exposed in only 6 wards. The Greens are in 49, the Liberal Democrats in 31, Labour in 28 and the Conservatives in none. A ward can count for more than one party.

A narrower repair, such as one for Reform UK alone or for pieces under 5%, would be chosen from these scores and could not be tested fairly on the same elections. None is proposed.

## Limits

- Joined wards are made by pairing neighbours and assume each votes evenly across its area. They are not real wards.
- Only 69 real redrawn wards were exposed, 12 of them for Reform UK.
- The five elections had been scored before for other questions.

## Checks

- The code gave back the stored January forecasts for ordinary wards exactly, in all five elections.
- A separate scorer gave the same first places and errors for every election.
- 198 joined wards drawn at random had one neighbour and one weight that explain their cover, past shares and true result together. None used a past result later than the January run date.
- The forecasts were scored once. No setting was changed afterwards.

## Repeat

```bash
uv run python small_piece.py count
uv run python small_piece.py fit      # about four minutes
uv run python small_piece.py score    # stops if already scored
```

Scores: `results/repaired/small_piece_results.json`. The forecasts are in the private research cache. Sources: Democracy Club and council results as repaired in `ordinary_checked.csv`; ward parts as in `REDRAWN_SOURCES.md`.
