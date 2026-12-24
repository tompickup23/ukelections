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
in git; without it, its rows are carried over from the committed file. The party
defending each seat is read again on every run, archive or not.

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
`parties_standing` (one `{party, label, votes}` per ballot label; `votes` adds
up that label's candidates and is null where a count is not held for every
candidate, and always under the single transferable vote), `provenance`,
`basis` (which input it came from), `source`, `defending`, and `left_out`,
whose `seats`, `shares` and `changes` are each null or the reason the contest
is not in that count.

`party` is a key that `shortPartyLabel()` and `partyColour()` take. `label` is
the name on the ballot paper. Independent also holds registered local parties
with "Independent" in their name, so print it as "Independents, not a party"
and list the parties under Other by `label`.

`provenance`, best first: `hand_verified_declaration`,
`hand_verified_two_sources`, `corrected_against_declaration`,
`auto_ingested_dc`, `pending`.

## Who was defending

`defending` is null, or `{seats, provenance, sources}`: one `{party, label}` for
each seat, the party the member sat for when the seat fell vacant. It is filled
only where a source names that party:

1. `council_record`: the council's own list or page names the member's party. A
   list counts when it is dated within 183 days before the vacancy, gives the
   same ward, is later than any change of party in the log, has no ordinary
   election between it and the vacancy, and agrees with the change log.
2. `two_published_sources`: two independent published sources name the same
   party. An older council list may be one of them.
3. `hand_verified_two_sources`: `data/contests/local-byelection-holders.json`.
4. `published_roundup`: `previous` in `data/results/local-byelections.json`, matched by polling day and ward.

Tiers 1 and 2 are in `data/contests/local-byelection-holder-records.json`, one
entry for each contest from its `covers_from` day, which sets `holders_from`:

- `seats`: one for each seat, with `party` (the ballot label), `member`,
  `vacancy_logged`, `reason` (resignation, death, disqualification, or null
  where no source says), and where they apply `elected_as` (the member had
  changed party) and `council_group` (a council group that has never been on a
  ballot paper, counted as Independent).
- `sources`: address, access date and `kind` (`council_live`,
  `council_archived`, `published`). Each address is in
  `local-byelection-holder-sources.json` with its fetch time and sha256.
- `disagrees_with`: an older record that gives another party. Without it, a
  difference leaves the contest out and the build prints a warning.
- `seats: null` with `not_established` and `tried`. `sources_differ: true` also
  removes what an older record says, because named sources contradict each other.

The member's name is for checking the entry. Never print it on a tally page.

Everything else stays null, with the reason in `left_out.changes`. Never fill it
from the ward's last election: a ward with several councillors can have several
parties, and members change party. So these two are not used either, though
`data/seats/` holds them: the `derived` tier of `seats-defended.json`, and the
single-source entries in `hand-recorded.json`. A party's own body, or a partisan
site, is never the only source for an entry in tiers 1 and 2.

The two published sources used most are Open Council Data UK's log of
councillor changes and the weekly vacancy notes on LocalCouncils.co.uk. The
first is under an Attribution ShareAlike licence, so credit it wherever these
counts appear. The author of the second is a serving councillor, so it is only
ever used beside another source.

`node scripts/report-tally-holders.mjs --built` prints the coverage and the
defended, gained, lost and net seats for each period. Do not type those figures.

`seatChanges(contests)` counts them. A seat a party both defended and won is
held; net is won less defended; `flows` says who took seats from whom.

## Votes

`votesCast()` in `src/lib/byElectionTally.ts` uses the contests that have a
`winning_share`: one seat, a count for every candidate, two candidates or more.
Contests for several seats are out because each voter has several votes. Scottish
contests are out because our record holds who was elected and no first
preferences: a party with no counted contest reads "no full count held", never
nought. An average share under 20 contests is blank. Change in share belongs to
the barometer and must not be printed on a tally page.

## Where the contests are listed

A tally page lists all its contests up to 200, and above that the latest 100 by
whole polling days. Every contest is on its year page,
`/by-elections/archive/<year>/`. A test on the built site checks each one.

## Counting

Use `tallyPeriod(contests, period, asAt)` from `scripts/lib/byelection-tally.mjs`.
It returns the contests, the seats, one row for each party that stood, and
`leader`, which is null when `tied` is true; `level` then lists the parties.

Credit Democracy Club wherever these figures appear.
