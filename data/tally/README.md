# Council by-election tally: the record

Who won each council by-election in Great Britain from 1 January 2016. Every page,
chart and card about "wins since a date" reads these files and nothing else.

| file | what it is | written by |
|---|---|---|
| `council-byelections.json` | one row per ballot, with `as_at`, the last day covered | `scripts/build-byelection-tally.mjs` |
| `council-byelections-2016-2024.json` | the same rows for 1 January 2016 to 4 July 2024, a closed record | `scripts/build-tally-2016-2024.mjs` |
| `reconciliation.json` | our count against each source, year by year, with every difference and its reason | the same script |
| `2016-2024/` | the dated, hashed snapshots cut to what the count needs, and the decisions made by hand | see "2016 to 2024" |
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
`two_records_agree`, `auto_ingested_dc`, `pending`.

## 2016 to 2024

The council by-elections before 5 July 2024 are finished, so they are built by
hand from files saved once and are never fetched again.

| file in `2016-2024/` | what it is |
|---|---|
| `sources.json` | address, access time and sha256 of each of the 427 files read |
| `democracy-club.json` | Democracy Club's by-elections, cut to party, votes and who was elected |
| `leap.json` | the Local Elections Archive Project's by-elections, cut the same way |
| `elections-centre.json` | counts by year and party, and keys to match contests; not its rows |
| `councils.json` | council names, type and nation |
| `decisions.json` | every choice made by hand, with its reason and sources |

No candidate is named in any of them. **Never fetch Democracy Club's file on a
schedule:** its robots file asks automated clients to stay out, so one
deliberate download was taken on 24 December 2026. The archive project is
CC BY-SA 3.0: credit it wherever these years appear. No licence was found for
the Elections Centre file, so its rows are not kept here. Its "previous party"
is the ward's last winner and must never fill `defending`.

To change a decision, edit `decisions.json`, then run:

    node scripts/build-tally-2016-2024.mjs
    node scripts/build-byelection-tally.mjs

The first script stops if a decision matches no contest. `--check` compares and
writes nothing. The nightly never runs it.

### What counts as reconciled

- Democracy Club and the archive project must both hold the contest, on the same
  day, with the same seats and winners. The Elections Centre is a third check
  for England and Wales to March 2020.
- A contest that only one of the two holds needs a second source in
  `decisions.json`: the council's own result, or a named report.
- Where they differ on who won or how many seats, a third source settles it.
- Anything left is `unexplained`. `reconciled_from` is the first day after the
  last year with one, and no period that starts earlier can be complete. The
  build also refuses a complete period without the snapshots.

Democracy Club gives the archive project as its own source for 186 of these contests (15
in 2016, 128 in 2017 and 43 in 2018). For those the two are one source, and the
Elections Centre is the second.

The Electoral Management Board for Scotland's log gives a separate count for
Scotland: 112 entries for these years, of which 111 are our 111 Scottish
contests and one, Paisley Southeast on 14 December 2021, was cancelled. It gives
Corstorphine/Murrayfield as 2 March 2023, where both files say 9 March.

### Rules used for these years

- A seat filled without a poll is not a win. One candidate means no poll.
- An ordinary election put off to a later day is not a by-election.
- A poll whose result was declared void filled no seat, so it is not a win. There
  is one: Higher Croft, Blackburn with Darwen, 23 March 2017.
- Votes are left blank where the two files differ, and shares with them.
- `provenance` is `two_records_agree` unless a decision says better.
- `defending` is null throughout, so gains and losses start on 19 June 2026.

## Party labels

One rule: **a row is one registered party, by its Electoral Commission register
number.** So:

| on the ballot paper or in a source | row | why |
|---|---|---|
| The Brexit Party (to 3 January 2021), Reform UK | Reform UK | one registered party, renamed on 4 January 2021 |
| UK Independence Party (UKIP) | its own row | a different registered party, still separate |
| Labour Party, Labour and Co-operative Party | Labour | joint candidates of the Labour Party |
| Green Party, Scottish Green Party | Green Party | two registered parties that never stand against each other, one row as elsewhere on the site |
| Yorkshire First, Yorkshire Party | Yorkshire Party | one registered party, renamed |
| Independent, no description, local groups with "Independent" in the name | Independents, not a party | the rule used since July 2024 |

- Two parties that stood against each other are never merged. A test looks for a
  contest where two labels in one row, other than Independents, met.
- A party that no longer stands keeps its row, or its line under Other, wherever
  it won or stood.
- A party has its own row from 20 contests in the whole record. The rest are
  named one by one under Other.
- `decisions.json` holds the archive project's short codes and the registered
  name each stands for. Two codes could not be resolved and are kept as printed:
  BPP (Tupton, 2016) and Republic (Claremont, 2017).

## Party pages

`/by-elections/tally/party/<party>/` for each party that has stood in 20 or more
contests in the whole record, and `/by-elections/tally/party/`, every ballot name
A to Z. All are made by `src/lib/tallyParties.ts` from the contests above.
Independents and "Other parties and local groups" are not parties and have no
page. The list and the pages for parties with 20 or more contests since 5 July
2024 are offered to search engines, as many as the 16 page limit leaves room
for, most contests first.

## Which pages search engines are offered

Three tally pages, the year pages for 2024, 2025 and 2026, the party list and
nine party pages: the 16 allowed. A further indexed year page takes the place of
the party page with fewest contests since July 2024. The 15 earlier starting points are `noindex, follow`, because each is
largely the same list with more on the end. The year pages for 2016 to 2023 are
`noindex, follow` and out of the sitemap until the first batch is indexed; then
change `isIndexedYear()` in `src/lib/byElections.ts`.

## Who was defending

`defending` is null, or `{seats, provenance, sources}`: one `{party, label}` for
each seat, the party the member sat for when the seat fell vacant. It is filled
only where a source names that party:

1. `council_record`: the council's own list or page names the member's party. A
   list counts when it is dated within 183 days before the vacancy, names the
   party or says independent (a group status is not enough), gives the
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
- `archive_check`: what the Local Elections Archive Project (Andrew Teale,
  CC BY-SA 3.0) gives as the party before the poll. It is a third check and never
  a source: the archive counts a gain from the party last elected, so `reads` is
  `same`, `last_elected` (it gives `elected_as`, and the member had since changed
  party) or `differs`. A contest for several seats is not read.
- `seats: null` with `not_established` and `tried`. `sources_differ: true` also
  removes what an older record says, because named sources contradict each other.

The member's name is for checking the entry. Never print it on a tally page.

One function, `settledHolder()` in `scripts/lib/seat-holders.mjs`, reads this
record for the contest pages and the scoreboard. After changing an entry run,
in this order:

    node scripts/build-byelection-tally.mjs
    node scripts/sync-contest-holders.mjs
    node scripts/build-seats-defended.mjs

and correct `previous` in `data/results/local-byelections.json` if the contest
is there, keeping the old party in `previous_corrected` and saying so in `note`.
`tests/seat-holders-agree.test.mjs` fails until all four agree.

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
defended, gained, lost and net seats for each period, then the evidence tier
behind every contest and every seat that changed hands. Do not type those figures.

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

## The chart over time

`src/components/TallyOverTime.astro` draws one chart on every tally page. The
build draws the page's own period; the script then lets the reader change the
start, the end, the measure and the parties. Both run `src/lib/tallyOverTime.ts`,
which counts each polling day with `tallyPeriod()` and `seatChanges()` and adds
the days up, so there is one count. The page carries a compact series made from
this record at build time (`src/lib/tallyOverTimeData.ts`): the date, the parties
standing, the winners and, where known, the previous holders. It begins at the
earliest open-ended period that is complete, so a longer record shows itself.

A new measure is one entry in `MEASURES`. A shared view is a fragment
(`#from=...&to=...&show=...&hide=...`) on the main tally page, so it makes no
new address to index. May election days are the first Thursday in May.

## Counting

Use `tallyPeriod(contests, period, asAt)` from `scripts/lib/byelection-tally.mjs`.
It returns the contests, the seats, one row for each party that stood, and
`leader`, which is null when `tied` is true; `level` then lists the parties.

Credit Democracy Club wherever these figures appear, and the Local Elections
Archive Project as well where they start before 5 July 2024.
