# Council results in the Westminster seat model: specification

28 November 2026. Written and committed **before any scored run**. Each arm below is run once on the 2024 back-test; nothing in this file changes after the score. Research only: no default changes, and the live forecast does not change.

The signal and its description are in `docs/ge-model-local-strength-method-2026-11.md`.

## What is being compared

**Current arm (C).** `run-ge-backtest.mjs`'s `stm_real_polling` configuration, unchanged: 2019 result in each seat (notional where boundaries changed), Strong Transition Model swing from the 2019 result to the May 2024 polling average, Census 2021 demographics, the default tactical overlay, the legacy incumbent-loss step. It calls **505 of 649** seats against the per-candidate winner (`actualWinnerOf`), with major-party share error (mean of the five parties' mean absolute errors) **0.05060**, from `data/backtests/ge-2024.json`, `summary.stm_real_polling`.

**Arms L1 and L2.** C plus one new step, 2.35, after the incumbency step and **before** the tactical overlay, so the overlay picks its challenger from the adjusted shares. Supplied through a new option, `opts.localStrength`; without it `predictConstituencyGE` is unchanged.

## The step

For seat s and party p, from `data/features/ge-local-strength-signal-2024.json`:

- `stood_p` = share of the seat's covered LSOAs where p had a candidate; `coverage` = covered LSOAs over all the seat's LSOAs.
- **Measured coverage** `c_p = coverage x stood_p`, between 0 and 1: the share of the seat where p's council vote was actually measured.
- **Council share where it stood** `L_p = shares_p / stood_p` (no step for p when `stood_p` is 0).
- `B_p` = the seat's base result share (the 2019 result the model starts from).
- `D_p = L_p - B_p`.
- **Centre** `Dbar_p` = the c-weighted mean of `D_p` over every seat in the back-test with a signal record (England and Wales): `sum(c_p D_p) / sum(c_p)`. It uses only the signal and the 2019 baselines, never a 2024 figure. Subtracting it removes the gap between council and general election vote levels (Liberal Democrats about 4.5 points above, Conservatives about 16 below), so the step moves only where a party is strong relative to its own average, and the c-weighted shifts sum to zero for each party across seats.

Then, on the shares after swing and incumbency:

`f_p <- max(0, f_p + w x c_p x (D_p - Dbar_p))`, with **w = 0.5**.

The model's later steps (tactical overlay, demographic floors and ceilings, legacy incumbent loss, normalisation to 100%) run as before.

**Where w comes from.** A rule, not a fit: with no out-of-sample estimate of how much council strength carries to a general election, the council pattern and the swing model's own pattern get equal say where the council vote is fully measured, and the council say falls linearly to nothing as measured coverage falls. The repo cannot supply a fitted value: it has no 2017 to 2019 back-test, lacking an LSOA to 2010-constituency lookup and a December 2019 polling average (method note, last section). For the record, the 2024 description showed least-squares slopes of D on the arm's error between 0.15 and 0.35 for the four parties with a usable signal; w was not set from them, and 0.5 is above all of them.

**Parties.**

- **L1:** every lane the signal reports except Other: Labour, Conservative, Liberal Democrats, Green Party, Reform UK, Plaid Cymru. In practice Reform UK and Plaid Cymru move little, because their measured coverage is near zero almost everywhere.
- **L2:** Liberal Democrats and Green Party only, the two parties whose concentration the description found the swing model missing.

Seats outside England and Wales, and seats with no covered LSOAs, get no step.

**L1 is the primary arm.** If both pass, L1 is the one a live version would be built from; L2 is reported to show whether the gain comes from the concentrated parties alone.

## Pass rules

Each arm is judged against C separately, on the same 649 seats, with winners by `actualWinnerOf` (the per-candidate winner).

1. **More seats called:** more than 505 of 649.
2. **Liberal Democrats up, not paid for by the big two:** Liberal Democrat seats called correctly rise, and the fall in Conservative plus Labour seats called correctly, taken together, is no larger than that rise.
3. **Share error no higher:** major-party share error no higher than 0.05060 (the same `metrics()` calculation the back-test uses).
4. **No English region worse by more than two seats called correctly,** over the nine English regions, using the region on the signal record (which places the fourteen Cumbria, North Yorkshire and Somerset seats whose records carry none).

An arm passes only if it meets all four. Results are reported whatever they show: seat totals by party for each arm beside C and the 2024 result, and the seats gained and lost by name.

## What is fixed before the run

- The signal file as committed in 6dbe843 (`data/features/ge-local-strength-signal-2024.json`).
- w = 0.5, the two party sets, the centre rule and the step position above.
- The scorer: `metrics()` and `actualWinnerOf()` from `scripts/run-ge-backtest.mjs`, unmodified.
- One run of each arm. A fault found after the score is reported, not fixed and rerun.
