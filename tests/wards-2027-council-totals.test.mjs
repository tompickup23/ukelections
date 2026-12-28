import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { readOrder } from "../scripts/lib/wards-2027-orders.mjs";
import { applyCorrections } from "../scripts/lib/wards-2027-corrections.mjs";

const read = (n) => JSON.parse(readFileSync(`data/identity/${n}.json`, "utf8"));

it("gives redrawn councils the seats their new wards elect", () => {
  const { councils, wards } = read("wards-2027");
  const calendar = new Map(read("councils-2027").councils.map((c) => [c.slug, c.seats_up?.value ?? null]));
  const sum = (slug) => wards.filter((w) => w.council_slug === slug).reduce((s, w) => s + w.seats_up, 0);
  expect(wards.find((w) => w.id === "wirral/hoylake-and-meols").seats_up).toBe(2);
  expect([sum("wirral"), sum("somerset")]).toEqual([65, 96]);
  for (const c of councils.filter((x) => x.boundaries === "new" && calendar.get(x.slug) != null)) {
    expect([c.slug, calendar.get(c.slug), c.council_seats_up]).toEqual([c.slug, sum(c.slug), sum(c.slug)]);
  }
});

it("carries a changed council total to a council that was already verified", () => {
  const row = { slug: "x", block: "verified", wards_listed: 1, council_seats_up: 66, notes: ["Kept."] };
  const none = { councils_verified: [], wards_not_voting: [], seats: [], baselines: [], uncontested: [], fallbacks_2019: [] };
  const councils27 = { councils: [{ slug: "x", nation: "E", seats_up: { value: 65, source_label: "Order" } }] };
  const log = applyCorrections({ wardsJson: { councils: [row], wards: [] }, baseJson: { wards: [] }, councils27, corrections: none });
  expect(log.council_totals).toEqual(["x"]);
  expect(row).toMatchObject({ council_seats_up: 65, council_seats_up_source: "data/identity/councils-2027.json (Order)", notes: ["Kept."] });
});

it("reads an exception worded as in the Wirral order", () => {
  const xml = `<Body>The number of councillors to be elected for each ward is 3, save for the ward of Hoylake &amp; Meols, in relation to which the number of councillors to be elected is 2.</Body>
    <Schedule><Title>Wards of Wirral</Title><ListItem>Heswall</ListItem><ListItem>Hoylake &amp; Meols</ListItem></Schedule>
    <ExplanatoryNotes>replaces them with 22 new ones for the purposes of elections on or after the ordinary day of election of councillors in England in 2027</ExplanatoryNotes>`;
  expect(readOrder(xml).redraw.wards.map((w) => w.councillors)).toEqual([3, 2]);
});
