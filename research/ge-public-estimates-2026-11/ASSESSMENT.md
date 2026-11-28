# Assessment: should the site lean on other forecasters' seat estimates?

**Research, not for publication. The decision is the owner's.** 28 November 2026. Figures are from `RESULTS.md`; terms from `INVENTORY.md`.

## 1. How much of the gap an ensemble closes

The question could only be half answered. One 2024 seat file can be used under its publisher's terms (Ipsos's mid-campaign MRP), so no average of several forecasters was scored.

What was measured, on 630 Great Britain seats under the rule fixed in `SPEC.md`:

| | Seats called | Share of the 13.0 point gap to YouGov (90.8%) closed |
|---|---|---|
| Site's back-test arm | 490 (77.8%) | |
| Site blended half and half with Ipsos | 513 (81.4%) | 3.7 points, about 28% |
| Ipsos alone | 537 (85.2%) | 7.5 points, about 57% |

Three readings follow.

1. **Even a middling outside MRP beat the site's arm by 47 seats net.** Ipsos's 18 June release sits mid-table on the leaderboard, three weeks before polling day, and still called 537 against the site's 490. The site's arm used pre-campaign polls, which explains part of that, but the same engine fed the actual 2024 national result calls 508 of 649 (`data/backtests/ge-2024.json`, `summary.stm`, winner accuracy 0.7827), only three more than the 505 on pre-campaign polls, so poll timing does not explain most of it.
2. **Blending halves the benefit.** Half and half with the site's shares gave 513: better than the site, worse than Ipsos alone. The site's arm was right in 19 seats Ipsos missed, but wrong in 66 Ipsos got. Equal weight gives the weaker input too much say.
3. **What an average of the leading forecasters would score is not known.** The top of the leaderboard (YouGov 573, electionmaps 569, Sam Freedman 564) is far above Ipsos, and averaging usually helps, but no figure is given here because none could be measured under the terms as read.

## 2. What publishing an estimate that leans on others would mean

**Terms.** Of the current publishers, only YouGov states a licence (CC BY-NC 4.0), and its extra terms forbid automated extraction without written permission and incorporation into datasets "for commercial AI applications, predictive analytics, or resale" (YouGov, 2025). A nightly pipeline that fetches seat files is automated extraction. More in Common, Electoral Calculus and Election Maps UK state no reuse terms that were found, so default copyright applies; PollCheck bars AI agents in `robots.txt`. Ipsos's "public domain, with attribution" wording is the most generous found, but it covers Ipsos's own polls only, and this research did not look for an Ipsos MRP for the next election. As things stand, a site forecast built on other people's seat estimates would need written permission from each publisher whose figures it uses.

**Attribution.** Every input would have to be named on the page that uses it: publisher, release, fieldwork dates and link, in the form each publisher asks (YouGov requires "Source: YouGov plc, [Year], © All rights reserved" and a link). Under the site's own rules, a forecast must also show its uncertainty, model version, input snapshot and publication time; an ensemble's input snapshot is the list of releases it averaged, with their dates.

**What the site would add.** If it only averaged others, little: forecasters near the top of the 2024 leaderboard already combined published estimates with their own judgement. What the site has that they do not is its own model, its ward and council data, and a dated public record of its back-tests. An honest page would show the site's own estimate, the published estimates beside it, and the spread between them, rather than folding them into one number that looks like the site's own work.

**How the page would have to describe it.** As an average of named published estimates, with weights stated, not as "our forecast". It must say that the inputs are other organisations' models with their own methods and dates, that some were commissioned by clients, and that the site has not checked their methods. Mixing releases of different ages needs a rule fixed in advance (for example, latest release per publisher within a stated window) or the page drifts towards whichever pollster published last.

**Neutrality and sourcing.** `CLAUDE.md` requires strict party neutrality and public copy standing on named public sources. Averaging is neutral only if the choice of inputs is: every publisher of seat-level estimates in the window has to be included or excluded by a published rule, not by result. Some MRPs are commissioned (Electoral Calculus's April 2026 MRP was for PLMR, per its homepage); the page would need to say who commissioned each, and a rule on whether commissioned releases count. Pollster house effects then pass straight into seat calls, so the page should show which way each input leans relative to the average.

## 3. Alternatives if terms rule it out

1. **Use published estimates privately, as a check on the site's own model.** Read each release by hand, record where the site's seat calls differ from the published consensus, and investigate the seats where the site stands alone. This uses published findings for non-commercial research and keeps the published forecast the site's own. It needs no permission for YouGov's material if the copy is downloaded by a person, not a bot, and is never republished as data. It also gives a dated, honest diagnostic: in 2024, the 66 seats Ipsos got and the site missed would have pointed straight at the site's Liberal Democrat shortfall and Conservative over-call.
2. **Ask the publishers.** A short request to YouGov (legal@yougov.com, as its licence says), More in Common, Electoral Calculus and Election Maps UK for permission to show their latest seat call beside the site's own, with attribution and a link, on a non-commercial public information site. Ipsos needs no request for its published polls, only attribution. Any yes should be in writing and recorded with its scope.
3. **Show published estimates as links, not data.** A seat page could link to each publisher's own page for that seat without reproducing a figure. This needs no permission but adds little for a reader.
4. **Improve the site's own model.** The two sessions already changing the model (nations, local strength) address the same gap from the inside, and the result stays the site's own work.

## 4. Recommendation

For the owner to decide:

- **Do not publish a forecast that averages other forecasters' seat estimates now.** Terms do not allow it for the publishers that matter, the size of the gain from a true multi-source average is unmeasured, and the half-and-half blend that could be measured was worse than the outside source on its own.
- **Do adopt alternative 1:** a private, dated comparison of the site's seat calls against each new public MRP, read by hand, kept in the research folder. It is lawful, cheap, and the 2024 evidence says it would have flagged the site's largest errors.
- **Optionally pursue alternative 2** if a "how others see this seat" panel is wanted before the next general election: ask YouGov, More in Common, Electoral Calculus and Election Maps UK in writing, and do not build anything until the answers are in.
- **If permissions are later granted,** fix the ensemble rule (inputs, window, weights) and score it on 2024 releases before it goes on the site, with the same seat sets and tie rule as `SPEC.md`.

## References

Inglesby, P. (n.d.) *Evaluating Predictions for the General Election: 2024 Leaderboard*. Available at: https://inglesp.github.io/apogee/leaderboard/ (Accessed 28 November 2026).

Ipsos (n.d.) *Legal*, "Permission to use Documents". Available at: https://www.ipsos.com/en-uk/legal (Accessed 28 November 2026).

YouGov (2025) *Public data license*, last updated 7 March 2025. Available at: https://yougov.com/en-gb/about/terms/public-data-license (Accessed 28 November 2026).
