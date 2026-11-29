# Comparing our forecasts with other forecasters: publication rules

Written 29 November 2026. Applies to every page, card, feed, data file and social post that states how
accurate a UK Elections forecast has been, or sets it beside another forecaster's figure.

**This is not legal advice.** Nobody who wrote it is a lawyer. It is a careful publisher's checklist,
built from a short reading of the primary sources listed in section 1. It aims to keep the site well
inside the law as a reader of those sources would understand it, and to be fair to the people whose
work we compare against. Section 4 lists the questions to put to a solicitor if the owner wants
certainty.

## 1. What the sources say

Each point gives the source, the provision and a short quotation from the text read on
29 November 2026. Where a page could not be read that day, it says so and nothing is quoted.

**Comparative advertising.** The Business Protection from Misleading Marketing Regulations 2008
(SI 2008/1276) define comparative advertising as advertising that "identifies a competitor or a
product offered by a competitor" (reg. 2(1)). Regulation 4 says it is "permitted only when the
following conditions are met", among them that "it is not misleading" (reg. 4(a)), "it compares
products meeting the same needs or intended for the same purpose" (reg. 4(c)), "it objectively
compares one or more material, relevant, verifiable and representative features" (reg. 4(d)) and "it
does not discredit or denigrate" a competitor (reg. 4(f)). Available at:
https://www.legislation.gov.uk/uksi/2008/1276/regulation/4 (Accessed 29 November 2026).

Whether our forecast pages are "advertising" at all is open: the regulations define it as a
representation "made in connection with a trade, business, craft or profession in order to promote
the supply or transfer of a product" (reg. 2(1)). The site sells nothing. We follow regulation 4
anyway, because its conditions are simply what a fair comparison looks like.

**The CAP Code.** The UK Code of Non-broadcast Advertising (CAP Code) requires marketers to "hold
documentary evidence to prove claims that consumers are likely to regard as objective" (rule 3.7).
Comparisons with identifiable competitors "must compare products meeting the same needs or intended
for the same purpose" (rule 3.33), "must objectively compare one or more material, relevant,
verifiable and representative feature[s]" (rule 3.34) and "must not discredit or denigrate another
product, marketer, trade mark" (rule 3.41). The Code covers a marketer's own website where the content
is "directly connected with the supply or transfer of goods, services" (Introduction, I(h)), and
excludes "editorial content" (II(k)). Available at:
https://www.asa.org.uk/type/non_broadcast/code_section/03.html and
https://www.asa.org.uk/type/non_broadcast/code_folder/scope-of-the-code.html (Accessed 29 November
2026). The scope page read that day still refers to an earlier edition; check the current Code PDF
before relying on the scope point.

**Defamation.** A statement is not defamatory unless its publication "has caused or is likely to cause
serious harm to the reputation of the claimant" (Defamation Act 2013, s. 1(1)); for a body that "trades
for profit" that means serious financial loss (s. 1(2)). Honest opinion is a defence where the
statement is one of opinion, its basis is indicated and "an honest person could have held the opinion
on the basis of" a fact that existed (s. 3). Available at:
https://www.legislation.gov.uk/ukpga/2013/26/section/1 and /section/3 (Accessed 29 November 2026).
A wrong figure about a rival's accuracy is the plain risk here: truth is the defence, so every figure
must be the rival's own published figure or a named independent count, quoted exactly.

**Malicious falsehood.** A false statement about a business, published maliciously, can be actionable
without proof of special damage where it is likely to cause financial loss (Defamation Act 1952, s. 3).
The legislation.gov.uk page tried on 29 November 2026 did not load, so this is cited, not quoted. Our
protection is the same as for defamation: publish only what a source says, and correct quickly.

**Copyright and database right.** Copyright protects works, not facts; a single accuracy figure is a
fact. But a database ("a collection of independent works, data or other materials which" are
systematically arranged and "individually accessible", Copyright, Designs and Patents Act 1988,
s. 3A(1)) can carry database right "if there has been a substantial investment in obtaining,
verifying or presenting the contents" (Copyright and Rights in Databases Regulations 1997, reg. 13(1)).
It is infringed by whoever "extracts or re-utilises all or a substantial part of the contents"
without consent (reg. 16(1)), and repeated extraction of small parts can add up (reg. 16(2)). Fair
dealing "for the purpose of criticism or review" needs "a sufficient acknowledgement" (CDPA 1988,
s. 30(1)); that exception is for copyright, and its reach over database right was not checked.
Available at: https://www.legislation.gov.uk/ukpga/1988/48/section/3A,
https://www.legislation.gov.uk/uksi/1997/3032/regulation/13, /regulation/16 and
https://www.legislation.gov.uk/ukpga/1988/48/section/30 (Accessed 29 November 2026).
So: quote a rival's headline figure, never copy its table, chart or seat-by-seat file.

**Names and marks.** Naming a forecaster in plain text to identify whose figure it is, is what a
comparison requires. Logos, house typefaces and colour schemes are not needed and are not used.
Whether any forecaster's name is a registered trade mark, and how trade mark law treats it in a
comparison, was not checked (the Trade Marks Act 1994 page tried on 29 November 2026 did not load).

**Website terms and robots.txt.** A site's terms of use can bind those who use it, and its
`robots.txt` states which automated agents it permits. Neither was tested as law here. We treat both
as binding on us: a host that bars AI agents is not fetched by one, and a figure taken from it stays
marked as carried until the owner re-reads it by hand.

## 2. House rules

Each rule has an identifier so a page, test or review can cite it. "Mechanical" means a test in
`tests/comparison-publication-rules.test.ts` checks it on every run.

**R1. Our own record comes first and stays visible.** Wherever a page states how the published
forecast did, it states that figure. A research back-test may sit beside it, never in its place.

**R2. Three kinds, three labels.** Every accuracy figure is one of: a *published forecast* (on the
site before the count, scored afterwards); a *back-test* (a model run after the event on earlier
inputs); *another forecaster's figure*. The label says which, on the figure itself. Mechanical: every
row in `data/transparency/model-record.json` has a `kind`, and every rival row a `basis`.

**R3. A back-test is never set against a live forecast without saying so in the same sentence or
label.** "Our research model's back-test", not "our model".

**R4. Every rival figure is published, exact, dated, attributed and linked.** It is the rival's own
published figure or a named independent publisher's count, copied exactly as published, with the
publisher, the document title, its date, the date we read it, and a link. Mechanical: every rival row
has a `source` that resolves to an entry with a publisher, title, date and URL.

**R5. Say whose count it is.** A rival's figure about itself is labelled "own figure". A named third
party's count is labelled "independent". A competitor's statement about another forecaster is
labelled "assessed by <competitor>" and never used on the homepage. Mechanical: `basis` is one of
`own`, `independent`, `competitor_assessment`, and the label rendered beside each rival row comes from
it.

**R6. Like for like only where it is.** A comparison is called like for like only where the wards,
councils or seats and the measure are the same, and a row says so with `comparable_with_uke: true`.
Everywhere else the comparison carries the words that the figures are not on the same basis.
Mechanical: the homepage block renders that sentence whenever any row in it is not comparable.

**R7. No superlatives.** No "most accurate", "best", "beats", "leading", "number one" or similar
about our forecasts, in copy, meta descriptions, cards or feeds. Show the figures and let readers
judge. Mechanical: a short banned list is checked against the rendered homepage and
`/forecast-record/`, and against the sources of every page and component.

**R8. Where we trail, show it as plainly as where we lead.** The homepage comparison shows each test
whichever way it falls.

**R9. No reproduction.** No rival chart, table, seat-by-seat file or logo is reproduced. We redraw
headline figures in our own chart style from the numbers alone.

**R10. No denigration.** Describe a rival's figure; never characterise the rival. No adjectives about
other forecasters, their methods or their motives.

**R11. Carried rows.** A figure from a host whose `robots.txt` bars AI agents is marked "carried,
not re-read" with the date it was recorded, is never fetched by an agent, and is not used on the
homepage or in any headline, card or meta description until the owner has re-read it by hand and the
data file records that re-read. Mechanical: rows from a source with `carried: true` cannot reach the
homepage block.

**R12. People are not set beside numbers.** A named individual and a headline statistic never share an
asset. Forecasts published by individuals are shown under the publication's title, and the person is
named only in the reference list.

**R13. Corrections.** Every comparison page carries a contact line for any forecaster who thinks a
figure is wrong. A correction is checked against the primary source, applied, and logged with its date
in `data/transparency/changelog-copy.json` and on `/changelog/`.

**R14. One source of truth.** Accuracy figures on pages read from `model-record.json` or the scorecard
file it cites, never from a number typed into a template.

## 3. What may and may not be said

May: "On 7 May 2026 our polling-day forecast named the leading party in 1,623 of 2,897 wards (56.0%).
PollCheck's own figure for its projection is 67.7% of its 2,951 wards (carried from a reading on
27 November 2026, not re-read). The figures are not on the same basis." That sentence belongs on
`/forecast-record/`; R11 keeps it off the homepage until the owner re-reads the source.

May not: "We beat YouGov." "The most accurate forecast in Britain." "Our model called 68.5% of wards"
(that is a back-test, and must say so). A rival figure with "about" or "~" in front of it. A rival
figure without a date and a link.

## 4. Questions for a solicitor

1. Do our forecast record and homepage comparison count as "advertising" under the Business Protection
   from Misleading Marketing Regulations 2008, or as editorial content outside the CAP Code, given that
   the site sells nothing but is run by a private individual?
2. Does quoting a single headline accuracy figure from each of several forecasters, with attribution,
   risk infringing database right in their published results, and does the criticism or review
   exception extend to database right?
3. Where a forecaster's website terms forbid automated access or reuse, does quoting a figure from a
   page the owner read by hand create any contractual exposure?

## 5. Public summary

The short version for readers is on `/forecast-record/`, under "How we compare".
