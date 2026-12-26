import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import {
  fullSlateShares, pooledShares, notionalShares, slugify, looseSlug, canonicalParty, parseOrderCommencement, bngToWgs84, parseCsv,
} from "../scripts/lib/wards-2027-lib.mjs";

const wards = JSON.parse(readFileSync("data/identity/wards-2027.json", "utf8"));
const base = JSON.parse(readFileSync("data/identity/wards-2027-baselines.json", "utf8"));
const METHODS = new Set(["same_ward", "renamed", "notional", "none"]);

function checkShares(shares, label) {
  const vals = Object.values(shares);
  expect(vals.length, label).toBeGreaterThan(0);
  for (const v of vals) {
    expect(v, label).toBeGreaterThanOrEqual(0);
    expect(v, label).toBeLessThanOrEqual(1);
  }
  const sum = vals.reduce((a, b) => a + b, 0);
  expect(Math.abs(sum - 1), `${label} sums to ${sum}`).toBeLessThan(0.001);
}

describe("wards-2027 data files", () => {
  it("parse and declare England-only scope", () => {
    expect(wards.status).toBe("first_cut");
    expect(wards.scope).toMatch(/England only/);
    expect(wards.wards.length).toBeGreaterThan(0);
    expect(base.wards.length).toBe(wards.wards.length);
  });

  it("list no ward twice, in either file", () => {
    for (const list of [wards.wards, base.wards]) {
      const ids = list.map((w) => w.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
    const codes = wards.wards.map((w) => w.gss_code).filter(Boolean);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("give every ward exactly one baseline record with a known method", () => {
    const byId = new Map(base.wards.map((b) => [b.id, b]));
    for (const w of wards.wards) {
      const b = byId.get(w.id);
      expect(b, w.id).toBeTruthy();
      expect(METHODS.has(b.method), `${w.id} ${b.method}`).toBe(true);
      expect(w.baseline_method).toBe(b.method);
      if (b.method === "none") {
        expect(b.baseline).toBeNull();
        expect(b.note, w.id).toBeTruthy();
      } else {
        expect(b.baseline?.shares, w.id).toBeTruthy();
        expect(b.baseline.date, w.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
      if (b.method === "same_ward") expect(b.baseline.rows, w.id).toBeGreaterThan(0);
      if (b.method === "notional") expect(b.notional?.weights?.length, w.id).toBeGreaterThan(0);
    }
  });

  it("keep every share set inside 0 to 1 and summing to 1", () => {
    for (const b of base.wards) {
      if (b.baseline) {
        checkShares(b.baseline.shares, `${b.id} baseline`);
        checkShares(b.baseline.pooled, `${b.id} pooled`);
      }
      if (b.fallback_2019) checkShares(b.fallback_2019.shares, `${b.id} 2019`);
      if (b.last_by_election) checkShares(b.last_by_election.shares, `${b.id} by-election`);
      if (b.notional) {
        const w = b.notional.weights.reduce((s, x) => s + x.weight, 0);
        expect(Math.abs(w - 1), `${b.id} weights`).toBeLessThan(0.001);
      }
    }
  });

  it("never use a by-election as a baseline", () => {
    for (const b of base.wards) if (b.baseline?.ballot_paper_id) expect(b.baseline.ballot_paper_id, b.id).not.toMatch(/\.by\./);
  });

  it("keep the unverified councils in their own flagged block", () => {
    const blocks = new Set(wards.councils.map((c) => c.block));
    expect([...blocks].sort()).toEqual(["unverified", "verified"]);
    for (const w of wards.wards) expect(["verified", "unverified"]).toContain(w.block);
    const council = new Map(wards.councils.map((c) => [c.slug, c]));
    for (const w of wards.wards) expect(council.get(w.council_slug)?.block, w.id).toBe(w.block);
  });

  it("agree with their own summary", () => {
    const s = wards.summary.verified;
    expect(s.wards_listed).toBe(wards.wards.filter((w) => w.block === "verified").length);
    const m = { same_ward: 0, renamed: 0, notional: 0, none: 0 };
    for (const b of base.wards.filter((x) => x.block === "verified")) m[b.method]++;
    expect(s.wards_by_baseline_method).toEqual(m);
  });

  it("only give a ward seats where a basis is recorded, and match the council total when all wards have seats", () => {
    for (const w of wards.wards) if (w.seats_up != null) expect(w.seats_up_basis, w.id).toBeTruthy();
    for (const c of wards.councils) {
      if (c.ward_seats_check === "matches_council_total") expect(c.ward_seats_sum).toBe(c.council_seats_up);
    }
  });
});

describe("wards-2027 helpers", () => {
  it("computes full-slate shares over every vote cast", () => {
    const s = fullSlateShares([{ party: "Labour", votes: 300 }, { party: "Labour", votes: 200 }, { party: "Reform UK", votes: 500 }]);
    expect(s.shares).toEqual({ Labour: 0.5, "Reform UK": 0.5 });
    expect(pooledShares({ Labour: 0.5, Independent: 0.5 }).Others).toBe(0.5);
  });

  it("carries old results to a new ward by shared LSOAs", () => {
    const lsoaToOld = new Map([["a", "X"], ["b", "X"], ["c", "Y"], ["d", "Z"]]);
    const old = new Map([["X", { Labour: 1 }], ["Y", { Conservative: 1 }]]);
    const n = notionalShares(["a", "b", "c", "d", "e"], lsoaToOld, old);
    expect(n.shares.Labour).toBeCloseTo(2 / 3, 5);
    expect(n.lsoas_used).toBe(3);
    expect(n.lsoas_unmapped).toBe(1);
    expect(n.lsoas_old_ward_without_result).toBe(1);
  });

  it("matches Democracy Club ward slugs that drop 'and'", () => {
    expect(looseSlug(slugify("Basing & Upton Grey"))).toBe(looseSlug("basing-upton-grey"));
    expect(slugify("St. Michael's")).toBe("st-michaels");
  });

  it("maps party labels the way the May 2026 merged results do", () => {
    expect(canonicalParty("Labour and Co-operative Party")).toBe("Labour");
    expect(canonicalParty("Conservative and Unionist Party")).toBe("Conservative");
    expect(canonicalParty("C")).toBe("Conservative");
    expect(canonicalParty("RUK")).toBe("Reform UK");
    expect(canonicalParty("Some Residents")).toBe("Some Residents");
  });

  it("separates ward changes from parish-only changes in an order's commencement", () => {
    const t = "b for all other purposes, on the ordinary day of election of councillors in England in 2024. 4 Article 5 comes into force— a for the purpose of proceedings preliminary or relating to the election of parish councillors, on 15th October 2026; b for all other purposes, on the ordinary day of election of parish councillors in England in 2027.";
    const c = parseOrderCommencement(t);
    expect(c.ward_change_years).toEqual([2024]);
    expect(c.parish_change_years).toEqual([2027]);
  });

  it("converts British National Grid to WGS84 within metres of the OS worked example", () => {
    // OS worked example point (Caister Water Tower area), OSGB36 52.657570 N 1.717922 E;
    // the WGS84 position sits about 100 m away after the datum shift.
    const [lon, lat] = bngToWgs84(651409.903, 313177.27);
    expect(lat).toBeCloseTo(52.658, 2);
    expect(lon).toBeCloseTo(1.716, 2);
  });

  it("parses quoted CSV with repeated headers", () => {
    const rows = parseCsv('a,b,a\n"x,1","y ""q""",z\n');
    expect(rows[0]).toEqual({ a: "x,1", b: 'y "q"', a_2: "z" });
  });
});

describe("wards-2027 boundary orders", () => {
  it("lists the councils redrawn for May 2027 with the ward count their order's note gives", () => {
    const redrawn = wards.councils.filter((c) => c.boundaries === "new");
    expect(redrawn.map((c) => c.slug).sort()).toEqual([
      "canterbury", "cheshire-east", "cumberland", "east-riding-of-yorkshire", "middlesbrough",
      "north-yorkshire", "somerset", "stockton-on-tees", "westmorland-and-furness", "wirral",
    ]);
    for (const c of redrawn) {
      expect(c.wards_listed, c.slug).toBe(c.new_wards_in_order_note);
      expect(c.boundary_order?.[0]?.url, c.slug).toMatch(/^https:\/\/www\.legislation\.gov\.uk\/uksi\//);
      for (const w of wards.wards.filter((x) => x.council_slug === c.slug)) {
        expect(w.gss_code).toBeNull();
        expect(w.seats_up_basis).toBe("order_schedule_all_out");
      }
    }
  });

  it("never gives a redrawn ward a baseline it cannot have", () => {
    const newIds = new Set(wards.wards.filter((w) => w.boundaries === "new").map((w) => w.id));
    for (const b of base.wards) if (newIds.has(b.id)) expect(b.method).toBe("none");
  });
});

// Seats up on 6 May 2027 and their sources (R994, R995): the second pass,
// scripts/wards-2027-seats-up.mjs.
import { NULL_REASONS, VACANCY, normaliseCycle } from "../scripts/lib/wards-2027-seats.mjs";
import { parseCouncilPage } from "../scripts/wards-2027-fetch-leap2023.mjs";

const orders2023 = JSON.parse(readFileSync("data/identity/wards-2027-retirement-orders-2023.json", "utf8"));
const leap2023 = JSON.parse(readFileSync("data/identity/wards-2027-leap-2023.json", "utf8"));
const CYCLES = new Set(["all_out", "thirds", "halves"]);
const SOURCES = new Set(["dc2027", "dc", "leap2023", "leap2019", "order", "hand"]);
// Thirds councils whose seats up fall more than one short of a third of the
// council, because wards with fewer councillors have no seat due in 2027.
const THIRDS_SHORT = { worthing: { seats_up: 11, wards_not_voting: 2 } };

describe("wards-2027 seats up and sources", () => {
  const council = new Map(wards.councils.map((c) => [c.slug, c]));
  const listed = wards.councils.filter((c) => c.wards_listed > 0);

  it("give every listed council and ward a cycle, with the council's source for it", () => {
    for (const c of listed) {
      expect(CYCLES.has(c.cycle_code), c.slug).toBe(true);
      expect(c.cycle_source?.file, c.slug).toMatch(/^data\/identity\/councils-2027/);
    }
    for (const w of wards.wards) expect(w.cycle, w.id).toBe(council.get(w.council_slug).cycle_code);
  });

  it("give every ward either a source for its seats or a stated reason for the blank", () => {
    for (const w of wards.wards) {
      if (w.seats_up != null) {
        expect(SOURCES.has(w.seats_up_source?.source), w.id).toBe(true);
        expect(w.seats_up_null_reason, w.id).toBeUndefined();
        const s = w.seats_up_source;
        if (s.source === "dc2027") expect(s.ballot_paper_id, w.id).toMatch(/^local\..+\.2023-\d\d-\d\d$/);
        if (s.source === "order") expect(s.url, w.id).toMatch(/^https:\/\/www\.legislation\.gov\.uk\/uksi\/\d{4}\/\d+\/made$/);
        if (s.source === "hand") {
          expect(s.url, w.id).toMatch(/^https:\/\//);
          expect(s.quote, w.id).toBeTruthy();
        }
        if (s.source === "leap2023") expect(s.url, w.id).toMatch(/^https:\/\/www\.andrewteale\.me\.uk\/leap\/results\/2023\/\d+\/#ward\d+$/);
      } else {
        expect(Object.keys(NULL_REASONS), w.id).toContain(w.seats_up_null_reason);
        expect(w.seats_up_null_note, w.id).toBe(NULL_REASONS[w.seats_up_null_reason]);
        expect(w.seats_up_source, w.id).toBeNull();
      }
    }
  });

  it("never put more seats up than the ward filled, and at most one a ward where the council elects in parts", () => {
    for (const w of wards.wards) {
      if (w.seats_up == null) continue;
      expect(w.seats_up, w.id).toBeGreaterThanOrEqual(1);
      expect(w.seats_up, w.id).toBeLessThanOrEqual(3);
      const s = w.seats_up_source;
      if (s.elected_2023 != null && typeof s.elected_2023 === "number") expect(w.seats_up, w.id).toBeLessThanOrEqual(s.elected_2023);
      if (s.corroboration) expect(w.seats_up, w.id).toBeLessThanOrEqual(s.corroboration.seats);
      if (s.source === "leap2023") expect(w.seats_up, w.id).toBeLessThanOrEqual(s.seats);
      if (w.cycle === "thirds" || w.cycle === "halves") expect(w.seats_up, w.id).toBe(1);
    }
  });

  it("agree with LEAP wherever both sources hold the 2023 poll", () => {
    for (const w of wards.wards) {
      const s = w.seats_up_source;
      if (s?.source === "dc2027" && s.corroboration) expect(s.corroboration.seats, w.id).toBe(s.elected_2023);
    }
  });

  it("reconcile each council's ward seats with its own total", () => {
    for (const c of listed) {
      const mine = wards.wards.filter((w) => w.council_slug === c.slug);
      const known = mine.filter((w) => w.seats_up != null);
      expect(c.ward_seats_known, c.slug).toBe(known.length);
      expect(c.ward_seats_known_sum, c.slug).toBe(known.reduce((t, w) => t + w.seats_up, 0));
      expect(c.ward_seats_sum, c.slug).toBe(known.length === mine.length ? c.ward_seats_known_sum : null);
      if (c.ward_seats_check === "matches_council_total") expect(c.ward_seats_sum, c.slug).toBe(c.council_seats_up);
      expect(c.ward_seats_vs_council_size, c.slug).not.toBe("differs");
    }
  });

  it("put close to a third of a thirds council's seats up, with the exceptions listed", () => {
    for (const c of listed.filter((x) => x.cycle_code === "thirds" && x.council_total_seats != null)) {
      const third = c.council_total_seats / 3;
      const short = THIRDS_SHORT[c.slug];
      if (short) {
        expect(c.ward_seats_sum, c.slug).toBe(short.seats_up);
        expect(c.wards_not_voting_2027.length, c.slug).toBe(short.wards_not_voting);
      } else {
        expect(Math.abs(c.ward_seats_known_sum - third), `${c.slug}: ${c.ward_seats_known_sum} up of ${c.council_total_seats}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it("put one seat per ward up in the nine councils polled whole in 2023, as their orders say", () => {
    expect(orders2023.orders.length).toBe(9);
    for (const o of orders2023.orders) {
      expect(o.retirement_2027?.basis, o.council_slug).toBe("one_per_ward");
      expect(o.retirement_2027.elected_in, o.council_slug).toBe(2023);
      expect(o.retirement_2027.quote, o.council_slug).toMatch(/one is to retire[^.]*in 2027/);
      const mine = wards.wards.filter((w) => w.council_slug === o.council_slug);
      expect(mine.length, o.council_slug).toBeGreaterThan(0);
      for (const w of mine) {
        expect(w.seats_up, w.id).toBe(1);
        expect(w.seats_up_source.url, w.id).toBe(o.url);
      }
    }
  });

  it("agree with their own seats summary", () => {
    for (const b of ["verified", "unverified"]) {
      const ws = wards.wards.filter((w) => w.block === b);
      const s = wards.summary.seats_up[b];
      expect(s.wards).toBe(ws.length);
      expect(s.seats_up).toBe(ws.reduce((t, w) => t + (w.seats_up || 0), 0));
      expect(s.wards_with_null_seats_up).toBe(ws.filter((w) => w.seats_up == null).length);
      expect(Object.values(s.null_seats_up_by_reason).reduce((a, x) => a + x, 0)).toBe(s.wards_with_null_seats_up);
    }
  });

  it("read LEAP's council pages, unopposed seats and casual vacancies included", () => {
    const html = `<h4 id="ward1"><a href="/leap/ward/1/">Alpha (2) [Resignation of A Person]</a></h4>
<table><tr><th class="cand">A</th><td class="party">Lab</td><td class="votes">500</td><td class="votes">50%</td></tr>
<tr><th class="cand">B</th><td class="party">C</td><td class="votes">400</td><td class="votes">40%</td></tr></table>
<h4 id="ward2"><a href="/leap/ward/2/">Beta &amp; Gamma</a></h4>
<table><tr><th class="cand">C</th><td class="party">Ind</td><td class="unop">unop.</td><td class="votes"></td></tr></table>`;
    const [a, b] = parseCouncilPage(html);
    expect(a).toMatchObject({ name: "Alpha", seats: 2, seats_stated: true, notes: ["Resignation of A Person"], candidates: 2, unopposed: false });
    expect(b).toMatchObject({ name: "Beta & Gamma", seats: 1, candidates: 1, unopposed: true });
    expect(VACANCY.test("Resignation of Bernard Priest")).toBe(true);
    expect(VACANCY.test("Postponed poll; held 15th June 2023; death of candidate Syed Ali (C)")).toBe(false);
    expect(VACANCY.test("Ordinary election on 4th May abandoned: death of candidate Graham Galton (C) on polling day")).toBe(false);
    expect(normaliseCycle("All out")).toBe("all_out");
    expect(normaliseCycle("Thirds")).toBe("thirds");
    expect(leap2023.source.licence).toMatch(/CC BY-SA/);
  });
});

// Calendar moves and hand-sourced corrections (method document, section 12).
import { applyCorrections, CORRECTIONS_FILE } from "../scripts/lib/wards-2027-corrections.mjs";

const corrections = JSON.parse(readFileSync(CORRECTIONS_FILE, "utf8"));
const councils27 = JSON.parse(readFileSync("data/identity/councils-2027.json", "utf8"));

describe("wards-2027 corrections", () => {
  it("are already applied: a second pass changes nothing", () => {
    const w = structuredClone(wards);
    const b = structuredClone(base);
    applyCorrections({ wardsJson: w, baseJson: b, councils27, corrections });
    // If this fails after councils-2027.json changed, run
    // node scripts/wards-2027-seats-up.mjs --history=<Democracy Club results file>
    expect(w.councils.filter((c, i) => JSON.stringify(c) !== JSON.stringify(wards.councils[i])).map((c) => c.slug)).toEqual([]);
    expect(w).toEqual(wards);
    expect(b).toEqual(base);
  });

  it("verify exactly the councils the calendar or a quoted page verifies", () => {
    const want = new Set([
      ...councils27.councils.filter((c) => c.nation === "E").map((c) => c.slug),
      ...corrections.councils_verified.map((c) => c.slug),
    ]);
    expect(new Set(wards.councils.filter((c) => c.block === "verified").map((c) => c.slug))).toEqual(want);
    for (const c of corrections.councils_not_verified) expect(want.has(c.slug), c.slug).toBe(false);
  });

  it("quote a source for every council, and never rest on a term of office alone", () => {
    for (const c of corrections.councils_verified) {
      expect(c.source.url, c.slug).toMatch(/^https:\/\//);
      expect(c.source.quote, c.slug).toMatch(/2027|May next year/);
      expect(c.source.quote, c.slug).not.toMatch(/term of office/i);
    }
  });

  it("give every corrected baseline a primary source and a second one", () => {
    for (const f of corrections.baselines) {
      expect(f.source.url, f.id).toMatch(/^https:\/\//);
      expect(f.corroboration.url, f.id).toMatch(/^https:\/\//);
      expect(new URL(f.source.url).host, f.id).not.toBe(new URL(f.corroboration.url).host);
      expect(Object.values(f.votes).flat().reduce((a, v) => a + v, 0), f.id).toBe(f.total_votes);
    }
  });

  it("list no ward the corrections say has no seat due, and name it on its council", () => {
    const ids = new Set(wards.wards.map((w) => w.id));
    for (const n of corrections.wards_not_voting) {
      expect(ids.has(n.id), n.id).toBe(false);
      const c = wards.councils.find((x) => x.slug === n.id.split("/")[0]);
      expect(c.wards_not_voting_2027.some((x) => x.url === n.source.url), n.id).toBe(true);
    }
  });

  it("leave the ten redrawn councils alone", () => {
    const redrawn = new Set(wards.councils.filter((c) => c.boundaries === "new").map((c) => c.slug));
    for (const x of [...corrections.baselines, ...corrections.seats, ...corrections.wards_not_voting, ...corrections.uncontested]) {
      expect(redrawn.has(x.id.split("/")[0]), x.id).toBe(false);
    }
  });
});
