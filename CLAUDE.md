# UK Elections Notes

Astro static site for UK-wide election intelligence — `ukelections.co.uk`.

## Commands

```bash
npm test
npm run check
npm run build                          # build without OG cards, about 4 min for 4,328 pages (31 Dec 2026)
BUILD_OG=1 npm run build               # full build with every OG card, 1,077 on 31 Dec 2026 (slow, see timing note below)
npm run ge:refresh                     # one-command polling refresh → GE pipeline rerun → Restore Britain overlay
```

A build needs `data/history/dc-historic-results.json`, which is gitignored. In a
new worktree, link it from the main checkout or the build stops with `ENOENT`.

## Build pipeline (production cron, vps-main)

Production does **not** deploy via GitHub Actions. The Westminster polling
publication runs independently on vps-main at 04:30 UTC:

```
30 4 * * * /opt/aidoge-monitoring/cron-alert.sh ukelections-polling-refresh 'cd /root/ukelections-polling-publisher && git fetch origin && git reset --hard origin/main && UKE_ON_VPS_MAIN=1 /usr/bin/node scripts/publish-polling-update.mjs >> /var/log/ukelections-refresh.log 2>&1'
```

`scripts/publish-polling-update.mjs` is the source of truth for this release
path: Westminster polling refresh → GE/mayoral output refresh → tests → full
build → rendered-site gate → immutable snapshot deployment. It deliberately
does not invoke the unrelated Census, Democracy Club or static-data phases in
`refresh-pipeline.mjs`; a failure there must not strand fresh national polling.
The cron wrapper alerts on a non-zero exit. Its dedicated publisher checkout
resets to `origin/main` before each run, so expected generated data from the
previous run cannot block the next one. Run it locally with
`npm run publish:polling -- --no-deploy` to exercise every gate except the
production swap.

**The first step installs packages when the lockfile changes (25 Dec 2026).**
The checkout reset every night but nothing installed, so the server kept old
packages, security updates included. `scripts/lib/publisher-packages.mjs` runs
`npm ci` in `.cache/deps/next` when `package-lock.json` differs from the hash
stamped in `node_modules`, checks the result against the lockfile (npm exits 0
when an optional native binary fails to download), then swaps the folders and
keeps the old one in `.cache/deps/previous/`. A failed install logs
`! Packages:` and publishes with the previous packages. A dependency update that
installs but breaks the build still stops the publication: revert it on main and
the next run reinstalls. The publisher's `node_modules` began as a link to
`/root/ukelections/node_modules`; its first install replaces the link with its
own folder, so the two checkouts no longer share packages.

**The scoreboard logger is a second soft step, straight after the contest
refresh (Nov 2026).** `scripts/scoreboard-log.mjs --state=.cache/scoreboard/site-forecasts.json`
records each upcoming council by-election's forecast in
`data/scoreboard/byelection-forecasts.json`; a capture before 07:00 on polling
day is what makes an entry live on `/by-elections/scoreboard/`. The log lives in
`.cache/` because this checkout resets and never commits; the Friday sweep folds
it into the tracked ledger with `--merge-only`. See `data/scoreboard/README.md`.

**The by-election tally and barometer are the next two soft steps (Dec 2026).**
The cron calls `publish-polling-update.mjs`, which calls
`scripts/nightly-byelection-tally.mjs` and then
`scripts/nightly-byelection-barometer.mjs`. Each runs the ordinary builder and
keeps the committed files, with a warning, if the result has lost contests,
seats, months or a complete period, or changed a winner without a hand-verified
source. The tally never reads the gitignored archive; the barometer cannot be
rebuilt without it, so a missing or old archive leaves the committed months up.
The tally's `as_at` stops the day before the first contest with no winner, and
the log names that contest. Neither result is committed by the nightly.
`tests/nightly-publisher-steps.test.mjs` is in the publishing gate so neither
step can be dropped unnoticed; it reads the script, not the data, so a tally
fault can never fail the gate.

**The by-election contest refresh inside it is a deliberate soft step, and it
warns on most nights.** It reaches two Democracy Club APIs across an ~8 minute
sweep, and DC rate-limits a few requests in a run that long, so the step exits
non-zero and the log carries:

```
! Refresh local by-election contest files failed (exit 2). Continuing on the
  contest data already committed; the freshness gate below will stop the run
  if it is too old.
```

**That line is not an outage.** Exit 2 is the generator's partial-success code:
it has written the corpus and is reporting the handful of fetches that got no
answer, which it deliberately does not cache so the next run retries them. It
fired on 14 of roughly 15 runs to 24 Sep 2026 while every one of those runs
deployed. A hard step here would let a DC hiccup strand validated national
polling, which is the one thing this script exists to prevent; the freshness
assertions in `test:polling-publish` are what actually decide whether the
contest data is too stale to publish. **Judge the run by the gate, not by this
warning.** What *would* matter is this line plus a failing freshness test, or
the line disappearing entirely for weeks, which would mean the sweep had
stopped running rather than started succeeding.

To ship a merged change yourself, without waiting for the 04:30 cron. **You
rarely need this** — the cron resets to `origin/main`, so a merged PR is live
by the next morning regardless. Use it when something must be live today:

```bash
ssh vps-main
cd /root/ukelections && git pull --ff-only --autostash && git log --oneline -1   # see the pull-fights-output note under Deployment
npm ci                                                                          # the nightly installs only its own checkout
npm test --silent
rm -rf dist .astro node_modules/.vite && npm run build                          # ~4 min on the Mac, 4,328 pages
rm -rf /tmp/uke-deploy-x && cp -a dist /tmp/uke-deploy-x                        # never deploy the shared dist
set -a; . /opt/dashboard/.env; set +a
wrangler pages deploy /tmp/uke-deploy-x --project-name ukelections --branch main --commit-dirty=true
```

`BUILD_OG=1` renders the OG cards. It is **set by the nightly publisher** and
costs it ~8-9 minutes (see the measured table below); it stays opt-in for local
iteration builds, which is why `npm run build` on its own skips the Satori pass.
Pages only advertise a card when one was actually built.
(`UKE_ON_VPS_MAIN=1` makes it deploy the local dist instead of rsyncing).

**Timing — the OG pass is expensive, and the old "~3 min" was wrong.** Measured
on this Mac 20 Aug 2026, same tree, back to back:

| build | wall clock |
|---|---|
| `npx astro build` (3,820 pages, no cards) | 165s |
| `BUILD_OG=1 npx astro build` (+811 cards) | 2,059s |

So the Satori pass costs ~31 min for 811 cards, ~2.3s each — roughly 6× the
300-400ms/card the code comments claim. That Mac run was under heavy load
(load avg 21), so treat it as an upper bound rather than a clean number.

That Mac figure never transferred. On vps-main the card pass costs ~8-9 minutes,
not ~31, and the whole nightly finishes in 22-27 minutes. The measured table is
under the OG section below; this block is kept only because the ~2.3s/card
number is still the best evidence of how much a *loaded* machine inflates the
Satori pass.

**Per-page OG cards are ON in the nightly, and production loses them again
between runs (verified 24 Sep 2026).** `publish-polling-update.mjs` passes
`{ env: { BUILD_OG: "1" } }` to its build step and its cards are real: its own
deployment answers `200 image/png` for `/og/index.png`.

But **more than one thing deploys this Cloudflare Pages project, and they
disagree about `BUILD_OG`.** On 24 Sep the 03:57 nightly deployed a build with
811 cards, then two later direct uploads (no source commit on the deployment,
landing shortly after #104 and #105 merged) replaced it with a card-less build.
Within the same hour production went from serving `/og/index.png` to serving
`/og-default.png`. Both readings were correct; production had changed underneath.

This is degraded, not broken. `hasOgCard()` returns false in a card-less build,
so those pages honestly advertise the committed default and nothing dangles
(rule 4b). The cost is a generic preview instead of a per-page one until the
next nightly restores them.

**To tell which you have, read the homepage's own `og:image`**, not the card
URL:

```bash
curl -s https://ukelections.co.uk/ | grep -o 'og:image" content="[^"]*"'
# .../og/index.png  → this build has cards
# .../og-default.png → it does not
```

That line is what the build itself decided, so it cannot be fooled the way a
card URL can. **If per-page cards matter for a launch, deploy from the publisher
path or pass `BUILD_OG=1` to whatever you deploy with — a plain `npm run build`
silently drops all of them.**

The paragraph this replaces said cards were off, citing "step 9 runs a plain
`npm run build`". Step 9 is in `refresh-pipeline.mjs`, which runs on no cron, so
it described a build nobody performs. **When a note here explains what the
nightly does, name the script the crontab actually calls.**

History: `BUILD_OG` was absent from ~Apr until 21 Aug 2026 while `BaseLayout`
still pointed every page at `/og/<path>.png` regardless. Production had no
`/og/` directory at all, so every social preview on the site served the HTML
404 body under a 200. The layout now asks `hasOgCard()` first, which makes the
flag genuinely optional in both directions.

**Measured on vps-main, four consecutive nightlies, 21-24 Sep 2026.** The
"genuinely unknown" guess this replaces feared an hour; the real figure is well
under half that.

| step | typical | notes |
|---|---|---|
| polling + GE refresh | ~10s | |
| local by-election contest refresh | ~8 min | Democracy Club sweep, paced to avoid rate limits |
| gate tests | ~4s | |
| build, `BUILD_OG=1` | **~14 min** | 13m42s / 13m56s / 14m10s / 18m28s |
| rendered-site gate | ~10s | |
| **whole nightly** | **~22-27 min** | 03:30 start, deployed before 04:00 |

So the Satori pass costs roughly 8-9 minutes on top of a card-less build, not
the ~31 min the loaded-Mac measurement below suggested. Dropping `BUILD_OG`
remains a safe retreat rather than a regression: `BaseLayout` asks `hasOgCard()`
first and every page falls back to the committed `/og-default.png`.

### Manual deploy from this Mac

```bash
npm run ge:refresh                                          # ~30s
BUILD_OG=1 npx astro build                                  # Pagefind index, every OG card and HTML page; see the timings above
rsync -az --delete dist/ vps-main:/tmp/ukelections-dist/    # ~5s
ssh vps-main 'set -a; . /opt/dashboard/.env; set +a; wrangler pages deploy /tmp/ukelections-dist --project-name ukelections --branch main'   # ~40s
```

The card pass dominates the wall-clock time; without `BUILD_OG` the whole run is a few minutes.

**Never `wrangler pages deploy dist` against `/root/ukelections/dist` directly.**
Cron and other sessions build in that same checkout; a concurrent build empties
dist mid-upload and publishes an empty site (that caused a ~3 min outage on
20 Aug 2026). Check `pgrep -af "astro build"` first, then snapshot before
deploying: `cp -a dist /tmp/uke-deploy-$$ && wrangler pages deploy /tmp/uke-deploy-$$ …`.

**Cross-repo data dependency (10 Aug 2026):** `scripts/aggregate-lsoa-to-ward-demographics.py` and `src/lib/lancashireLcc2025.js` read `/Users/tompickup/clawd/burnley-council/data` directly off disk — a hardcoded absolute path, not an API. Local-only (not in CI); output gets committed. Only works on this Mac with `clawd` present at that exact path.

## Architecture (first written 19 May 2026, checked against the build 31 December 2026)

**Design system**
- Token-driven CSS in `src/styles/global.css` — spacing scale (`--space-*`), type scale (`--text-*`), party-aligned accents (`--accent`, `--accent-2`, `--accent-3`, `--accent-teal`), status palette (`--status-warn-*`, `--status-good-text`, `--status-bad-text`), tooltip surfaces.
- Dark mode follows the system preference, and the header button saves a choice (`uke-theme` in localStorage, set as `data-theme` on `<html>`). Header + footer + tooltips + status callouts all flip cleanly.
- Tailwind has been removed (was dead weight); no utility framework in use.

**Shared components (`src/components/`)**
- `RaceBar.astro` — horizontal stacked race showing top 5-6 party shares with optional candidate sub-labels. Used on homepage hero, Makerfield, scenario panels.
- `HeroClock.astro` — giant Sora-display countdown ("30 days to polling").
- `PartyBars.astro` — vertical list of party-share bars (the workhorse chart).
- `StatCard.astro` — big-number card with optional sparkline + accent + trend annotation.
- `PartyTrendChart.astro` — server-rendered SVG line chart for polling ledger.
- `CommonsHorseshoe.astro` — 650-dot Parliament composition diagram, pure SVG, ideological left-to-right ordering.
- `ConstituencyChoropleth.astro` — interactive UK map (650 constituencies, ONS PCS24 BUC simplified to 218KB) with click-through to seat pages, tooltip with party strip, clickable legend filter.
- `MiniMap.astro` — per-place thumbnail SVG, supports `pcon | lad | ward`. Boundary cache shared at module load, keyed by kind **and fidelity**. `detail="full"` reads a more detailed boundary than the simplified default; the component renders at build time and ships no JS, so the cost is one parse per Astro process. For constituencies "full" is `data/geography/pcon24-bgc.geojson` (Nov 2026): the ONS BGC layer, thinned by `scripts/fetch-pcon24-bgc.mjs` with a shared-border Douglas-Peucker (`scripts/lib/simplify-shared-borders.mjs`) at 1/400 of the smallest adjoining seat's size, which is under a pixel at map scale. The old "full" file, BUC, kept Holborn and St Pancras to 8 vertices and the median seat to 31; BGC gives 77 and about 200. Every seat page uses it, and paths are clipped to the frame and written to 0.1px, so a seat map costs about 8 KB of HTML (median). Councils use BGC as "full" too (`data/geography/lad24-bgc.geojson`, used by the uncovered-council stub pages); wards still use BSC as "full". 77 GE model records carry no `pcon24cd`; the seat page falls back to `data/identity/parliament-lookup-codes.json` for the map code, the same fallback `/your-area/` uses. `pcon24-buc-raw.geojson` stays for geometry tests (region hubs, the Holborn ward aggregation).
- `WardResultsMap.astro`: a council's wards coloured by who topped the poll on 7 May 2026. It reads `data/geography/wd26-bgc.geojson` (Nov 2026): the ONS May 2026 ward layer at BGC, thinned to about a pixel by `scripts/fetch-council-boundaries-bgc.mjs`, which also writes the council file. The BSC file it read before kept the median ward to 14 vertices and the median Camden ward to 8; BGC gives 41 and 24. A map was drawn on 134 council pages on 31 December 2026. `src/lib/wardBoundaryJoin.ts` does the matching: by ONS ward code first; then, for the 17 councils whose wards were redrawn for 2026 and carry Democracy Club slugs in `wards-may-2026.json`, by ward name inside that council; then, for six county councils, to `data/geography/ced26-bgc.geojson` (ONS county electoral divisions, May 2026, each tagged with its county by the fetch script) by code or by name inside the county. A name only matches when it is unique in that council or county, and the one spelling that differs between Democracy Club and ONS is an explicit alias. East Surrey and West Surrey draw no map: ONS holds only the old Surrey County Council divisions, and 11 of the 81 new unitary wards have no division of the same name. The LGBCE or Ordnance Survey boundaries for those wards are open work.
- `Search.astro` — Pagefind UI mount, `/` hotkey, native `<dialog>` modal.

**Per-page elevation (Tier B)**
Every detail page renders data as visual, not text. `/polling/` has a trend chart; `/by-elections/makerfield/` has race-bar hero + Scenario A/B side-by-side; `/councils/` has composition `<PartyBars />`; `/past-results/` has per-party MAE chart; `/seats/[council]/` has accuracy `<StatCard />` row + `<WardResultsMap />` (stub pages for uncovered councils have a LAD mini-map); `/seats/parliament/[slug]/` has side-by-side predicted-vs-actual bars + PCON mini-map.

**OG cards (Tier C)**
- Card list: `src/lib/ogEntries.ts` — the single source of truth for which pages get a card and what's on it. 1,077 entries on 31 December 2026: 650 parliament seats, 156 councils, 182 council by-elections, 38 polling days, 36 tally cards and 15 hub and other pages. The by-election and tally counts grow with the data. Returns `[]` when `BUILD_OG` is unset.
- Endpoint: `src/pages/og/[...slug].png.ts` — renders one 1200×630 PNG per entry.
- Renderer: `src/lib/ogRenderer.ts` — Satori → SVG → Resvg → PNG.
- Each card embeds a mini stacked race bar with real per-page party shares + candidate sub-labels.
- Gated behind `BUILD_OG=1` so iteration builds skip the card pass.
- Fonts: Sora-ExtraBold + Manrope-SemiBold/Regular static TTFs in `data/fonts/`.
- Fallback: `public/og-default.png` for the ~3,000 ward pages and every page on a `BUILD_OG=0` build. Regenerate with `npm run build:og-default` (needs Node ≥ 23); the output is committed. It must stay a **PNG** — the old `/og-card.svg` fallback was inert, since no major social platform renders an SVG `og:image`.

**Search (Tier C)**
- Pagefind via `astro-pagefind` integration. Indexed 4,328 pages on 31 December 2026.
- `<main data-pagefind-body>` scopes the index.
- Lazy-loaded UI via dynamic `<script>` injection — dodges Vite's static analyser.

**Per-place mini-maps (Tier C)**
- LAD24 BUC + WD25 BSC boundaries simplified with mapshaper (152 KB + 2.9 MB).
- d3-geo at build time, no runtime JS.

## Search discovery (Oct 2026)

- **Opening summaries are generated, never typed.** `src/lib/pageSummaries.ts` writes the first paragraph on constituency, ward, council by-election and region pages from the record the page renders. They name no individual and never paraphrase a demographic model step. `tests/page-summaries.test.ts` locks this.
- **Seat swings use the model's GE2024 baseline step**, via `seatSwings()`. Matching 2024 ballot labels against model party names showed the whole projected share as the swing on 649 of 650 seat pages until 4 Oct 2026.
- **Region hubs** (`/seats/parliament/<region>/`, `src/lib/parliamentRegions.ts`) are the crawl path to the 650 seats. Region comes from the ONS code where the model record is wrong or empty; the hub totals are tested against the 2024 allocation.
- **lastmod and RSS pubDate come from the discovery ledger**, stamped by the publisher before deploy. See `docs/discovery-release.md`. Never date a route by the build clock.
- **Search Console baseline and re-measure date:** `docs/seo/README.md`.

## Expected seats (Dec 2026)

Football's expected goals for council by-elections: each party's chance of
winning, added up and set beside what happened. Shown as "Against the polls" in
the league table on tally pages, where at least 75% of the contests are covered
(elsewhere the table says why not and offers the earliest start that works), and
on each declared by-election page. Method and reasons:
`scripts/lib/expected-seats.mjs`. It describes the past; no forecast reads it.

- `scripts/build-expected-seats.mjs` is a soft nightly step that only adds new
  contests. A chance already in `data/transparency/expected-seats.json` never
  changes on its own. The nightly does not commit, so run it by hand after a
  tally rebuild.
- `--refit` rewrites every chance and needs the history archive. Do it when the
  method changes or after a round of May elections, and say so in the changelog.
- A party that was not on the ward's last ballot starts from its national poll
  average, not from nothing. Starting it from nothing put Reform UK at 32
  expected seats since May 2026 instead of about 41, and reversed the finding.

## Tally league table (Dec 2026)

`src/lib/tallyLeague.ts` counts and draws the table on every tally page, at
build and in the browser. One pair of dates drives the table, the chart, the
shared address (`&table=polls`) and the saved picture (`tallyCard.ts`).

- Both views share one scale, net seats: result is won less defended, polls is
  expected less defended, on contests with a chance and a known holder.
- **No verdict words on a party** ("unusually low", "could be luck"). One contest
  can flip them. The grey band is the range nine in ten results would fall in.
- Titles come from the dates by rule and never name a party. Parties go by net,
  then seats won; under 30 contests the order is alphabetical.
- A saved picture needs its fonts inside it, and a font name holding a digit
  must be quoted in the SVG, or it falls back to Times.
- Never add May election seats to by-election seats: the net figures count
  different things.

## Tally pages (Dec 2026)

Every count comes from `data/tally/` (see "By-election tally record" above). The routes are
`/by-elections/tally/` (since the July 2024 general election),
`/by-elections/tally/<start>/` for each starting point in `periods.json`,
`/by-elections/tally/party/` and `/by-elections/tally/party/<party>/`. Year
lists are `/by-elections/archive/<year>/`. Only some are offered to search
engines: the rule is in `data/tally/README.md`.

## The locked May 2027 forecast (30 Dec 2026)

Vintage 1 of the ward forecast for 6 May 2027 is locked and published.
`data/transparency/preregistration-2027-v1.json` is its manifest, with a sha256
for every file. The published model is `mixN`
(`data/forecasts/may-2027/wards-2026-12-30-mixn.json`), with its polls beside
it: 4,397 of 4,405 wards in 194 English councils. A second model, C2, is sealed
and is not in this repository.

- **Never edit the files in `data/forecasts/may-2027/` or the manifest.** A
  forecast file that no longer matches its hash stops every build
  (`src/lib/wardForecast2027.ts`).
- A later vintage is a new file and a new manifest
  (`scripts/preregister-sealed.mjs` refuses to overwrite one). The pages show
  the newest.
- **Any change to the models or to who is assumed to stand needs a dated
  addendum to `docs/preregistration-2027.md` before vintage 2 is computed**,
  with its rules set before its scores are seen.
- Vintage 2 follows the statements of persons nominated (computed as 9 April
  2027, not yet verified) and vintage 3 is 26 to 30 April. Scoring follows
  section 3 of the protocol. Each vintage needs Tom's yes to publish.
- Ward shares and the party named first are shown on each council's own 2027
  page and on ward pages. No win chances, seat counts or seat ranges: each was
  tested and failed (addendum, terms 9 and F).
- To preview an unlocked run, point `UKE_FORECAST_PREVIEW` at a file outside
  the repository. `scripts/audit-seo.mjs` rejects a build that holds one.

## Council pages for 6 May 2027 (Jan 2027)

`/elections/2027/<council>/`, one for each council in
`data/identity/councils-2027.json`, all read through `src/lib/council2027.ts`.

- These pages own "<council> council election 2027". The council page under
  `/seats/` is results and history: its title never says 2027 or forecast, and
  it links across through `Election2027Pointer.astro`. Do not put the forecast
  back on it.
- Only a page with a locked forecast is indexed (194 of 248), in
  `sitemap-council-elections.xml`. The rest are `noindex,follow`, and so are the
  placeholder council pages (`CouncilStub.astro`).
- `ForecastWardMap.astro` draws nothing for the ten councils with new wards in
  2027, until ONS publishes their boundaries.
- `BUILD_OG=1 BUILD_OG_SCOPE=council-elections` renders only these 248 cards.

## Public changelog (Dec 2026)

**Every PR adds one file** saying what readers will see, at
`data/transparency/changelog-copy/<branch name, with / written as -->.json`
(branch `claude/fix-x` gives `claude--fix-x.json`; the PR number is not needed):

```json
{ "category": "pages", "summary": "One or two plain sentences for a reader." }
```

Categories: `data`, `results`, `model`, `pages`, `corrections`. No change for
readers: `{ "omit": true, "reason": "why" }`. If an earlier PR used the same
branch name, name the file `<PR number>.json`. The `validate` check fails a PR
with no copy and prints what to add. Dependabot PRs need none. Do not add to
`changelog-copy.json`, which holds the older entries.

**Nobody runs the builder.** `.github/workflows/changelog.yml` rebuilds
`data/transparency/changelog.json` from GitHub's merge records after each push
to main (and nightly at 02:40 UTC) and commits it to main; the 04:30 publisher
picks it up. So do not commit that file in a PR, except to correct the wording
of a line already published: edit its copy, run
`node scripts/build-changelog.mjs` (needs `gh`) and commit both. A red
`Changelog` run means a merged PR lacks usable copy; the other entries are
still published. Nothing in this touches the polling publisher.

## Sister-site links (Dec 2026)

Constituency and council pages link the same place on UK Demographics, UK
Places, UK Councils and UK Council Tax. **Every address is generated, never
typed.** `npm run sister:refresh` takes one GET of each sister sitemap and
index file into `data/sister-sites/snapshot.json` (URL, access time, sha256),
then `scripts/build-sister-links.mjs` joins by PCON24 or GSS code and writes
`data/sister-sites/links.json`, keeping a link only if it is in the snapshot
sitemap. `src/lib/sisterLinks.ts` reads that file; `SisterSiteLinks.astro`
renders it.

- The snapshot ages out at 60 days: `npm test` fails, and the build renders no
  sister links rather than unchecked ones. It does not stop the nightly.
- `npm run check:sister-links` after a build checks every rendered sister link
  against the snapshot and fails on any Asylum Stats, UK Public Contracts or
  unreviewed AI DOGE link.
- Asylum Stats and AI DOGE are standalone tier and UK Public Contracts is
  anonymous: none is ever a target. `data/identity/contextual-link-reviews.json`
  is now only for hand exceptions (today, the Burnley AI DOGE link).

## Model calibration (21 Aug 2026)

Four fitted corrections sit between the raw model and the published May 2026 forecast. They do not touch the locked May 2027 forecast below. `data/calibration/` also holds the general election win probability, regional dampening and by-election reliability fits. Each lives in `data/calibration/`, each carries its own hold-out validation, and each is fitted by a script you re-run after every real election.

| File | What it does | Fitted by | Held-out effect |
|---|---|---|---|
| `party-bias.json` | subtracts a per-party constant offset (Labour ran 5.8pp hot, Greens 7.5pp cold) | `scripts/calibrate-party-bias.mjs` | +3.1pp winners, -0.90pp MAE |
| `confidence.json` | replaces the old high/medium/low label with a winner probability by predicted margin | `scripts/calibrate-confidence.mjs` | Brier 0.228 vs 0.247 flat |
| `baseline-recency.json` | half-life for blending a ward's earlier contests into its baseline | hold-out sweep, see the file | -0.135pp MAE |
| `reform-regional-multiplier.json` | step 9b uplift multipliers per region tier | `scripts/sweep-uplift-multipliers.mjs` | +1.50pp winners (metropolitan tier) |

**The ward engine takes the election as an input (Dec 2026).** `node scripts/run-bulk-predictions.mjs --election=may-2027` reads its polling day, ward list, history, rosters and output paths from `scripts/lib/local-election-config.mjs`; with no flag it is May 2026, byte for byte as before. The 2027 entry is a dry run of the engine on main, not the pre-registered U1 forecast, and writes only to `.cache/`. It stops at the first missing input, which today is the 2027 ward history.

**A calibration is a property of the model, so refit every one of them whenever the engine changes.** Changing the baseline rule or an uplift multiplier moves the residual error the calibrations describe.

**Never apply a calibration to the election it was fitted on.** Both apply-time libraries refuse it by polling date, and the fitters refuse to run on predictions already carrying a correction. Two circularity bugs were caught this way and one only by comparing the live page against working notes: a fit computed on already-corrected predictions came out a quarter too small and looked fine.

**The "other" uplift tier is deliberately unresolved** at its hand-set 0.85: three folds preferred 0.60 and two preferred 0.85, and taking every fold's pick produced one badly negative fold. It needs a second real election, not another opinion.

## Parliamentary by-elections

Contest files live in `data/predictions/by-elections/`. `<slug>-YYYY-MM-DD.json`
is a contest with a polling day; `<slug>.json` is one that has been announced
but has no date yet. That distinction is load-bearing, not cosmetic:
`loadUpcomingElections` only reads dated files, so an undated contest cannot
reach the homepage countdown and put a hero clock on a date nobody has set,
while `/by-elections/` lists it either way. **Rename the file the day a writ
fixes a polling day.** Holborn and St Pancras is now
`holborn-and-st-pancras-2026-10-08.json`: Camden's 8 September Notice of
Election fixed polling day as 8 October 2026.

Where there is no poll and no field, publish the freshest same-ground actual
vote and label it `classification: signal-only` — never a central forecast. For
a London seat that means the borough election: `build-holborn-byelection.mjs`
aggregates the ten Camden wards inside the seat from the 7 May 2026 result, the
same method that beat the GE prior by 5.5pp of MAE at Arbroath. Compute ward
membership geometrically from the **raw** boundary files; the simplified pair
loses six of the ten wards on a seat this small.

**A centroid test answers "whole ward in or out", and seats are not made of
whole wards.** Holborn and St Pancras is ten whole Camden wards plus "Primrose
Hill (part)", and the test silently drops the part-ward entirely. That is not a
rounding error: adding the whole of Primrose Hill moves Labour 38.6 to 38.0,
Green 29.5 to 28.6, and **puts the Conservatives above Reform for third**. So
always check the Boundary Commission composition against the geometry, publish
the whole-ward figure, and carry the part-ward variant beside it as a bound
rather than burying it. `tests/holborn-byelection-signal.test.mjs` locks the
caveat to the number.

**Validate a derived seat aggregate against a published total.** Running the
all-candidates rule over all twenty Camden wards reproduces the published
borough result exactly (Labour 32.84% on 52,281 votes), which is the evidence
that the ward feed under the seat number is sound. The test asserts it, so feed
drift fails loudly instead of quietly changing a headline.

**Verify at the primary source, not a search summary.** Labour selected Sagal
Abdi-Wali on 9 September; the Green nomination is still contested between Zack
Polanski and Hamza Chowdhury, and nominations do not close until 15 September.
Do not promote selection-seeking names to candidates, or assert that a party is
standing, until its selection or the statutory nominations is published. The
first draft carried a Restore Britain claim from a search synthesis that its
source did not support; it was removed on source-checking.

## By-election data (21 Aug 2026)

Two separate feeds, not interchangeable. **Models** read `data/history/dc-historic-results.json` (gitignored, vps only). **The site's ward scorecard** reads `data/results/local-byelections.json` (tracked, hand-curated). Updating one does nothing for the other.

The Friday 09:00 UTC sweep (`scripts/refresh-byelections.mjs`) writes the tracked sidecar `data/history/byelection-appends.json`, which `scripts/ingest-dc-historic-results.mjs` merges back on every rebuild. It used to write only into the history file, which the nightly ingest rebuilt from scratch, so every sweep was silently discarded within a day. `--from=` and `--pace=` flags exist for backfills; the DC ballots API rate-limits bulk callers.

**The sweep never overwrites a hand-verified row (2 Sep 2026).** Provenance tiers,
best first: `hand_verified_declaration` (the returning officer's own summary),
`hand_verified_two_sources`, `auto_ingested_dc`, `provisional_single_source`.
Only the hand-verified tiers outrank DC; `provisional` sits below it on purpose,
because a provisional row's own note says DC wins. The sweep used to swap the
row object unconditionally, so on the 27 August round it replaced Wandsworth
Trinity's council-declaration row with DC's — turning 3,290 ballots cast into
3,283 valid votes and deleting the note explaining the difference — and did the
same to Dover and Sheffield. It now keeps ours and prints the disagreement
instead: **a DC/hand-verified conflict is a thing to go and look at, not a thing
to apply.** Supersedes of the lower tiers are also non-lossy now: a null in the
incoming row is absence, not a correction, so any figure DC does not publish is
carried forward.

**The contest generator applies the same rule (3 Nov 2026).** The nightly
rebuilds every contest file from DC through `build-local-byelections.mjs`, and
`restoreHistoryCandidates` decides whether the sidecar's counts replace DC's.
It used to let only `hand_verified_declaration` win a disagreement, so a
`hand_verified_two_sources` row lost to DC every night: Wychavon Hartlebury's
Reform UK 238 was committed, and production showed DC's 248. Both hand-verified
tiers now win, and the conflict is printed as `! <ballot> (kept ...; feed
disagrees on ...)`. A fix committed to a contest file alone does not survive
the nightly; it has to be in `byelection-appends.json` with a hand-verified tier.

**Democracy Club's candidates API needs a token (Dec 2026).** It has answered
401 to unauthenticated requests since about 28 November 2026, so the nightly
kept the last good contest files and no results arrived on their own. Every
script that calls `candidates.democracyclub.org.uk` now sends the token through
`scripts/lib/dc-auth.mjs`, which reads `DC_API_TOKEN` or, failing that, the
first line of `~/.config/ukelections/dc-api-token`. The file is there so the
vps-main cron needs no edit. The token is only ever sent to that one host. With
no token configured the scripts behave exactly as before and get the 401.

**The local-contest ingest's live cache is keyed by day.** It previously had no
expiry at all, replayed a 26 April snapshot nightly for four months, and froze
the models' history at 23 April 2026 while looking perfectly healthy. Fully
counted contests become permanent only after 21 days; declared Scottish STV
contests without comparable candidate counts remain live and are published as a
declaration, never as a gradeable result. Tests fail any contest left
`polls_closed` for more than 30 days with neither a result nor a declaration.

## By-election tally record (Dec 2026)

`data/tally/` holds who won each council by-election since 1 January 2016 and the
one list of starting points. Read `data/tally/README.md` before touching it.
The years before 5 July 2024 are a closed record built from saved, hashed files
by `scripts/build-tally-2016-2024.mjs`; the nightly reads it and never rebuilds
it. Do not fetch Democracy Club's by-elections file again: one copy was taken.
Rebuild by hand with `node scripts/build-byelection-tally.mjs --as-at=YYYY-MM-DD`. Scottish winners without counts live in `winner_only` in
`byelection-appends.json`, never in `results`: every forecast reads `results`.
The nightly also rebuilds it, through `scripts/nightly-byelection-tally.mjs`.
`defending` on a contest row is the party the member sat for at the vacancy,
from a named source only; never fill it from the ward's last election.

## Critical rules

1. **Don't render text where a chart can render the data.** The homepage hero + ConstituencyChoropleth + CommonsHorseshoe are the gold standard. Apply the same treatment to any new page.
2. **Use design tokens** — `--space-*`, `--text-*`, `--accent-*`, `--status-*`. Never hardcode hex literals in component CSS.
3. **Every component renders in both light + dark mode** — verify with `@media (prefers-color-scheme: dark)` in your reload cycle.
4. **`BUILD_OG=1` is opt-in for local builds, and the nightly publisher sets it.** So production has per-page cards and your `npm run build` does not. Builds without it skip the Satori card pass and fall back to the committed `/og-default.png`. That is a supported state, not a broken one — the fallback is a real 1200×630 PNG and every page points at it.
4b. **Only advertise an OG card the build actually rendered.** `BaseLayout` asks `hasOgCard()` (from `ogEntries.ts`) before pointing `og:image` at `/og/<slug>.png`. Cloudflare Pages serves a missing path as the HTML 404 body under a **200**, so a dangling card URL doesn't 404 — it silently hands crawlers `text/html` and kills the preview. Add a page to `ogEntries.ts` if you want it to have a card; never hand-write the meta path.
5. **Party colours are saturated by design** — they look fine in both modes; don't dark-mode them.
6. **Boundaries are committed.** `data/geography/*.geojson` files are checked in (raw + simplified). Re-download via the ArcGIS REST pattern at `services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/...`.
7. **Reuse `partyColour()` and `shortPartyLabel()`** — don't create parallel mappings.
8. **OG card sub-labels follow the page's primary data** — candidate names on by-elections, seat counts on councils, % on vote shares.

## Deployment

- GitHub: `tompickup23/ukelections` (source of truth)
- Cloudflare Pages: `ukelections` (production)
- GitHub Pages: `tompickup23.github.io/ukelections/` serves a noindex stub that points at ukelections.co.uk (`scripts/github-pages-stub/`); every other path there answers 404 and hops to the same path on the real site. **It must never serve site content again.** Until Oct 2026 it served a full wget mirror whose canonicals `--convert-links` had rewritten to `index.html`, so Google held an indexable duplicate of the whole site. The wget copy is still taken on every push to main, as the 30-day `site-mirror` workflow artifact.
- `ukelections.pages.dev` serves the same build, so `public/_headers` sends `X-Robots-Tag: noindex` on that host only (absolute-URL rules, Nov 2026). It was answering 200 with index,follow. A Pages `_redirects` file cannot redirect by host; a zone redirect is not possible either, because `pages.dev` is not in our zone. `tests/pages-dev-noindex.test.ts` stops the header ever applying to the real domain.
- Domain: `ukelections.co.uk` (CF Pages custom domain). It is **not** behind Cloudflare Access: a Googlebot fetch returns 200 with no cf-access headers (checked 4 Oct 2026).
- **Merging to main ships to production on its own, at 04:30 UTC the next morning (verified 24 Sep 2026).** The cron `cd`s into its own checkout, `/root/ukelections-polling-publisher`, and runs `git fetch origin && git reset --hard origin/main` before every run. So a merged PR reaches the live site without anyone touching vps-main. Do not do a manual pull "so the change ships" — it ships anyway.
- **`refresh-pipeline.mjs` runs on no schedule at all.** Not in the crontab, not a systemd timer — checked both on 24 Sep 2026. Anything documented as "phase 7x of the nightly" has not run since the 04:30 slot passed to `publish-polling-update.mjs`. That is precisely how the local by-election corpus went unregenerated until five contests that polled on 3 September were still published as "upcoming" a week later; the generator is now a step in the publisher itself. **Before relying on any phase of that file, confirm something actually invokes it.**
- `/root/ukelections` is a *working* checkout, not the production one. The Friday 09:00 sweep uses it (it pulls, commits the by-election sidecar and pushes), and it is where you would do exploratory work. Building and deploying from it is a manual override, not the normal path.
- **A manual pull in `/root/ukelections` fights that checkout's own generated output, twice, and both need handling (2 Sep 2026).** It regenerates ~350 tracked data files and writes new untracked ones, so:
  1. The pull **aborts** on "untracked working tree files would be overwritten" when your commit tracks a contest file the cron also generated locally. List them, confirm they are all under `data/contests/local-byelections/` (generated, and rebuilt by the pipeline anyway), then `rm` exactly those and pull again.
  2. The autostash then **conflicts** on the regenerated files, leaving `UU` markers across hundreds of JSON files. Conflict markers in a data file break the build.

  The resolution is `git reset --hard HEAD`: everything conflicting is pipeline output that the next run regenerates. **Check `data/history/byelection-appends.json` first** (`git status data/history/` and `git stash show --name-only stash@{0}`). That sidecar is the durable by-election record, tracked precisely because the history file is gitignored, and it is the one file in the blast radius that a reset could genuinely lose. The stash survives the reset, so leave it rather than dropping it.
- **Never `wrangler pages deploy dist` from the shared checkout.** A concurrent build empties `outDir` mid-upload and publishes an empty site. `cp -a dist /tmp/uke-deploy-x` and deploy the copy.
- A clean rebuild needs `rm -rf dist .astro node_modules/.vite`, otherwise you get `ERR_MODULE_NOT_FOUND` on prerender chunks.

## Cross-repo lessons (5 Jul 2026)

Hard-won gotchas for this site live in the clawd repo: `/Users/tompickup/clawd/docs/lessons/sister-sites.md` (deploy flows, CSP/Pagefind/Astro 6 gotchas, OG-card standard, em-dash sweep method) and `/Users/tompickup/clawd/docs/lessons/editorial-method.md` (fact-check protocol, factual anchors). Read the relevant one before major work, and append new lessons there, not here.

## Shared agent rules

AGENTS.md is a symlink to this guide. Preserve that link and edit this file.

Strict neutrality applies throughout. This is a public utility election information site. Use no partisan framing, party watch lists or editorial slant. List parties alphabetically or by vote share, never by ideology, and show every party standing a candidate.

UK Demographics HP v7.0 ethnic projections and Census 2021 composition change form the demographic core of the forecast. Document the demographic adjustment on each prediction page.

Public copy must stand on official or named public sources. Forecasts need uncertainty, model version, input snapshot and publication timestamp. Backtests are public product data and belong on every place page. Boundary changes require explicit mapping or a clear caveat.

Use shared components and design tokens, including spacing tokens rather than literal rem or px spacing. Keep Cloudflare Pages as the production host unless a change is explicitly requested.

Data priorities are Democracy Club candidate records and nomination statements, House of Commons Library general election results, Andrew Teale and OpenCouncilData local archives, ONSPD, OS Boundary Line and LSOA geography joins, and polling records with source, fieldwork dates, sample size and method notes. Borough, county, unitary, Westminster, Senedd and Scottish Parliament contests need separate model families.
