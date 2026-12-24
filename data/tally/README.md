# Council by-election tally: the record

Who won each council by-election in Great Britain from 5 July 2024. Every page,
chart and card about "wins since a date" reads these files and nothing else.

| file | what it is | written by |
|---|---|---|
| `council-byelections.json` | one row per ballot, with `as_at`, the last day covered | `scripts/build-byelection-tally.mjs` |
| `periods.json` | the only list of starting points | the same script; edit `PERIODS` in it |
| `ballot-register.json` | names, council type, nation and seats for each ballot, from Democracy Club's Every Election | read on 24 December 2026; holds no result |

`node scripts/build-byelection-tally.mjs --as-at=YYYY-MM-DD` moves the end date
on. `--check` compares and writes nothing. The archive of older results is not
in git; without it, its rows are carried over from the committed file.

## The nightly rebuild

The cron on vps-main runs `scripts/publish-polling-update.mjs`, which calls
`scripts/nightly-byelection-tally.mjs` as a soft step. That script uses the
builder above and adds the rules for a run nobody is watching:

- It never reads the archive. New results come from
  `data/history/byelection-appends.json` and the contest files.
- A committed row stays when tonight's inputs drop it, lose its winner or give
  it on weaker evidence.
- `as_at` moves to the latest polling day with every winner in, and never back.
  One contest with no winner holds it at the day before; the log names it.
- If a period would lose contests or seats or stop being complete, or a winner
  would change without a hand-verified source, the committed files stay.

Nothing is committed: the checkout resets every night and starts again from the
files on main. Rebuild by hand and commit now and then to move that floor up,
and to apply a correction the nightly refuses.

## The rule

- A win is one seat filled at a poll. Print contests beside seats.
- "Since" a date starts the day after it (`counts_from`). A fixed period runs to the end of its last day.
- Under the single transferable vote the elected candidate's party wins the seat. No share, majority or swing.
- Parties level on seats share a rank. A tie names no leader.
- The City of London, Northern Ireland, parish, mayoral, Westminster and devolved contests never enter.
- A contest with no winner on record stays in the file, with the reason, and makes every period that holds it incomplete.
- A period with `complete: false` must not be shown. `incomplete_because` says why.

## A contest row

`ballot_paper_id`, `date`, `council_slug`, `council`, `ward_slug`, `ward`,
`ward_gss`, `tier` (council type), `nation`, `voting_system`, `seats`,
`winners` (one `{party, label}` per seat, never a person's name),
`votes` (cast for candidates), `winning_share` and `margin` (percentage points
over second place), each null where the record does not support it,
`parties_standing` (one `{party, label}` per ballot label), `provenance`,
`basis` (which input it came from), `source`, and `left_out`, whose `seats` and
`shares` are each null or the reason the contest is not in that count.

`party` is a key that `shortPartyLabel()` and `partyColour()` take. `label` is
the name on the ballot paper. Independent also holds registered local parties
with "Independent" in their name, so print it as "Independents, not a party"
and list the parties under Other by `label`.

`provenance`, best first: `hand_verified_declaration`,
`hand_verified_two_sources`, `corrected_against_declaration`,
`auto_ingested_dc`, `pending`.

## Counting

Use `tallyPeriod(contests, period, asAt)` from `scripts/lib/byelection-tally.mjs`.
It returns the contests, the seats, one row for each party that stood, and
`leader`, which is null when `tied` is true; `level` then lists the parties.

Credit Democracy Club wherever these figures appear.
