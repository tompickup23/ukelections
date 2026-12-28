# May 2024, used once: `mixN` against C2: results

28 December 2026. **Research only.** Rules and code: `SEALED_2024_SPEC.md` and `sealed_2024.py`, committed before any score (`f4dcdd0`). Figures: `results/repaired/sealed_2024_results.json`.

## Verdict

**`mixN` passes all four rules, in both forms.** It is recommended to replace C2 in the draft addendum for the January 2027 lock. Tom decides, and nothing has changed.

The gain is real but modest: about 0.17 points of share error, and 15 to 19 more wards of 1,901.

## Scores, 1,901 wards in 107 councils

| | C2 | `mixN` | Difference (95% interval) |
|---|---|---|---|
| January: share error | 7.92 | 7.74 | -0.18 (-0.24 to -0.11) |
| January: wards called | 1,365 (71.8%) | 1,384 (72.8%) | +19 (2 to 37) |
| Polling day: share error | 7.17 | 7.00 | -0.17 (-0.24 to -0.10) |
| Polling day: wards called | 1,402 (73.8%) | 1,417 (74.5%) | +15 (-7 to 38) |

## The rules

| Rule | January | Polling day |
|---|---|---|
| 1 and 2. Share error lower, interval below zero | Yes | Yes |
| 3. No more than 19 fewer wards called | Yes | Yes |
| 4. No party's average miss more than 1 point worse | Yes | Yes |

## Reported, not in the rules

- **Nearby results earned their place.** `mix`, without them, has intervals that include zero: -0.05 (-0.10 to 0.01) in January and -0.03 (-0.10 to 0.03) on polling day.
- **Randomised trees alone are worse than C2** on share error in both forms, +0.19 and +0.21. That supports not locking them on their own.
- **Independents and smaller parties are the largest miss for both models.** Where Others stood or were forecast, both had them 8 points too low on average on polling day and about 12.5 to 13 in January. This is the clearest target for the next improvement.
- **Reform UK is 6.5 points too high in January for both models.** The standing rule puts it in all 1,901 wards and it stood in 315. Polling day form, with the real candidates, has it 1.7 too high.

## Limits

- One election, mostly before Reform UK contested most wards. It supports the method, not any claim about Reform UK in 2027.
- May 2024 was in the data the models' settings were chosen on. Both arms share those settings.
- May 2024 is now used. It cannot serve as a fresh test again.
- `mixN` has not been run on the 2027 wards.

## Checks and runs

- One scored run. Before it, the code reproduced round three's May 2023 forecasts exactly in both forms.
- C2 and `mixN` were recounted with separate code, and every figure matched.
- Every result dated 2 May 2024 or later was replaced with random numbers. The models' inputs did not change in either form.
- **The January leak named in the specification is closed.** Over the six earlier Mays it changes no ward count for C2 or `mixN`; `mixN`'s share error moves from 6.55 to 6.56.
