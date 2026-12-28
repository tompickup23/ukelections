# Where could the ward model gain? Exploration plan

28 December 2026. **Research only, and exploratory:** many ideas are compared at once, so nothing here can be adopted on these scores. The output is a ranked list of leads, each needing its own specification.

**Already seen:** C2's own scores and the error breakdown (how many wards C2 would gain if national, regional or council levels were known). No score of any variant below had been seen when this was written.

**Guard against picking noise.** Councils are split in two by the first hex digit of the sha256 of the council name (0 to 7 explore, 8 to f confirm). A variant is chosen on the explore half only, on wards called over the six May elections, and then read once on the confirm half. Both halves share the same election days, so this does not guard against a quirk of a particular year. By-elections are reported for all variants.

**Fitting.** Repaired data; each May fitted only on contests dated before it; by-elections in half-year blocks, fitted on contests before the block. C2's inputs and settings unless stated.

**Variants, alone:** C2; `pts` (target is the share gap in points, not logit); `w365` and `w730` (training weight halves every 1 or 2 years); `ge24` (July 2024 general election shares as inputs from August 2024); `ridge` (linear model); `et` (extremely randomised trees); `swing` (last result plus national change on the logit scale; C2 where there is none).

**Combinations (mean on the logit scale):** C2 with each of the others; `mix4` = C2, ridge, et, swing; `mix4g` = the same with general election inputs; `mix5` = mix4g plus w365.

## Round two, added after round one's scores were seen

Chosen because round one pointed to them, so more exposed to picking noise than round one: `et_w` (et_g with one-year weights), `et_n` (et_g without the 12 national standing rates that make C2 jump), `mix3` = et_g, w365_g, swing; `mix3n` = the same with et_n in place of et_g and w365_n (w365_g without the national rates) in place of w365_g. Also a 95% interval by council, three seeds, and a steadiness check: each party's national standing rate moved 0.6 points up or down, counting wards in May 2025 and May 2026 where the first party changes.
