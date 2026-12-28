import { expect, it } from "vitest";
import { indexHistory } from "../scripts/lib/ward-history-2027.mjs";
import { buildWardData } from "../src/lib/adaptDcToWardData.js";

const ward = { id: "example/old-and-new", council_slug: "example", ward_slug: "old-and-new", gss_code: "E05012345", boundaries: "current", tier: "local" };
const row = {
  ballot_paper_id: "local.example.old-new.2023-05-04", election_date: "2023-05-04", year: 2023,
  tier: "local", is_by_election: false, council_slug: "example", ward_slug: "old-new",
  candidates: [{ votes: 33, party_name: "Green Party", elected: true }, { votes: 17, party_name: "Independent", elected: false }],
};
const baseline = { ...ward, method: "same_ward", baseline: {
  ballot_paper_id: row.ballot_paper_id, date: row.election_date, rows: 2, elected: 1, total_votes: 50,
  pooled: { "Green Party": 0.66, Others: 0.34, Labour: 0, Conservative: 0, "Reform UK": 0, "Liberal Democrats": 0 },
} };
const editions = new Map([[2023, () => ward.gss_code]]);

it("joins by edition and code even when DC drops a word, never by recycled name", () => {
  const bundle = indexHistory([row], [ward], [baseline], editions);
  expect(buildWardData(ward, bundle).history[0].candidates[0].pct).toBe(0.66);
  for (const w of [{ ...ward, gss_code: "E05012346" }, { ...ward, boundaries: "altered_2027" }, { ...ward, gss_code: null }]) {
    expect(buildWardData(w, indexHistory([row], [w], [baseline], editions)).history).toEqual([]);
  }
});

it("holds disputed or incomplete counts, repeat ballots and the target election out", () => {
  const changed = { ...row, candidates: row.candidates.map(c => ({ ...c, votes: 50 - c.votes })) };
  expect(indexHistory([changed], [ward], [baseline], editions).held).toHaveProperty([row.ballot_paper_id]);
  expect(() => indexHistory([row, row], [ward], [], editions)).toThrow(/Repeated/);
  for (const r of [{ ...row, candidates: [...row.candidates, { votes: null }] }, { ...row, election_date: "2027-05-06" }]) {
    expect(indexHistory([r], [ward], [], editions).by_ballot).toEqual({});
  }
});

it("honours both hand-verified tiers without mutating the source", () => {
  const bye = { ...row, is_by_election: true, ballot_paper_id: "local.example.old-new.by.2023-06-01", election_date: "2023-06-01" };
  for (const review_status of ["hand_verified_two_sources", "hand_verified_declaration", "provisional_single_source"]) {
    const sidecar = { ...bye, review_status, source: "declaration" };
    const result = indexHistory([bye], [ward], [], editions, [sidecar]);
    expect(result.by_ballot[bye.ballot_paper_id]).toEqual(review_status.startsWith("hand_") ? sidecar : bye);
    expect(bye.source).toBeUndefined();
  }
});

import { readOrder } from "../scripts/lib/wards-2027-orders.mjs";
import { readFileSync } from "node:fs";
import { wardEditions } from "../scripts/lib/ward-history-2027.mjs";

it("uses May 2026 codes even where the nomination file had a provisional key", () => {
  const years = wardEditions(process.cwd());
  expect(years.get(2026)("barnsley", "penistone-east")).toBe("E05016581");
  expect(years.get(2023)("stockton-on-tees", "stainsby-hill")).toBe("E05014881");
  expect(years.get(2025)("lancashire", "burnley-central")).toBeNull();
});

it("keeps the exception in article 3 of the Wirral order", () => {
  const xml = `<Body>The number of councillors to be elected for each ward is 3, save for the ward of Hoylake &amp; Meols, in relation to which the number of councillors to be elected is 2.</Body>
    <Schedule><Title>Wards of Wirral</Title><ListItem>Heswall</ListItem><ListItem>Hoylake &amp; Meols</ListItem></Schedule>
    <ExplanatoryNotes>replaces them with 22 new ones for the purposes of elections on or after the ordinary day of election of councillors in England in 2027</ExplanatoryNotes>`;
  expect(readOrder(xml).redraw.wards.map(w => w.councillors)).toEqual([3, 2]);
  const wards = JSON.parse(readFileSync("data/identity/wards-2027.json")).wards.filter(w => w.council_slug === "wirral");
  expect(wards.find(w => w.id === "wirral/hoylake-and-meols").seats_up).toBe(2);
  expect(wards.reduce((s,w) => s + w.seats_up, 0)).toBe(65);
});
