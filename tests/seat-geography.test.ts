import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import links from "../data/geography/pcon24-links.json";
import wardLinks from "../data/geography/ward26-seats.json";
import {
  contestsForCouncils,
  contestsForSeat,
  seatsForWard,
  councilPage,
  councilsForSeat,
  neighbouringSeats,
  seatsForCouncil,
} from "../src/lib/seatGeography";

/**
 * The seat and council pages link to each other only through the generated
 * boundary lookup. These lock the lookup's shape, pin it to seats whose make-up
 * is known from the Boundary Commission, and check that no link is returned
 * for a page the site does not build.
 */
const seats = (links as any).seats as Record<string, { name: string; neighbours: string[]; councils: Array<{ lad24cd: string; name: string }> }>;
const byName = new Map(Object.values(seats).map((s) => [s.name, s]));
const hasCorpus = existsSync(path.join(process.cwd(), "data/predictions/ge-next/constituencies.json"));

describe("pcon24-links.json", () => {
  it("covers all 650 constituencies, each with at least one council", () => {
    expect(Object.keys(seats)).toHaveLength(650);
    for (const seat of Object.values(seats)) expect(seat.councils.length, seat.name).toBeGreaterThan(0);
  });

  it("has symmetric neighbours and no seat bordering itself", () => {
    for (const [code, seat] of Object.entries(seats)) {
      expect(seat.neighbours).not.toContain(code);
      for (const other of seat.neighbours) expect(seats[other].neighbours, `${seat.name} and ${seats[other].name}`).toContain(code);
    }
  });

  it("leaves only the three island seats without a land neighbour", () => {
    const alone = Object.values(seats).filter((s) => s.neighbours.length === 0).map((s) => s.name).sort();
    expect(alone).toEqual(["Na h-Eileanan an Iar", "Orkney and Shetland", "Ynys Môn"]);
  });

  it("matches seats whose make-up is known", () => {
    // Burnley is the borough plus Brierfield from Pendle; Holborn and St
    // Pancras lies wholly inside Camden; the Cities seat spans two authorities.
    expect(byName.get("Burnley")!.councils.map((c) => c.name)).toEqual(["Burnley", "Pendle"]);
    expect(byName.get("Holborn and St Pancras")!.councils.map((c) => c.name)).toEqual(["Camden"]);
    expect(byName.get("Cities of London and Westminster")!.councils.map((c) => c.name).sort()).toEqual(["City of London", "Westminster"]);
    expect(byName.get("Isle of Wight East")!.neighbours.map((c) => seats[c].name)).toEqual(["Isle of Wight West"]);
  });

  it("names its sources and method", () => {
    expect((links as any).sources.join(" ")).toMatch(/Office for National Statistics/);
    expect((links as any).method).toMatch(/land area/);
  });
});

describe.skipIf(!hasCorpus)("seat and council links", () => {
  it("gives Burnley its bordering seats and both councils", () => {
    expect(neighbouringSeats("burnley").map((s) => s.slug)).toContain("pendle-and-clitheroe");
    expect(councilsForSeat("burnley").map((c) => c.slug)).toEqual(["burnley", "pendle"]);
  });

  it("links a council back to every seat that lists it", () => {
    for (const seat of ["burnley", "holborn-and-st-pancras", "makerfield"]) {
      for (const council of councilsForSeat(seat)) {
        expect(seatsForCouncil(council.slug).map((s) => s.slug), `${council.slug} to ${seat}`).toContain(seat);
      }
    }
  });

  it("finds seats for a council whose code differs between the two council files", () => {
    // Barnsley and Sheffield: E08000038 and E08000039 in the slug file,
    // E08000016 and E08000019 in the next-election and ONS boundary files.
    expect(seatsForCouncil("barnsley").length).toBeGreaterThan(0);
    expect(seatsForCouncil("sheffield").length).toBeGreaterThan(0);
    expect(councilsForSeat("barnsley-north").map((c) => c.slug)).toContain("barnsley");
  });

  it("returns no seats for a county council and no page for an unknown slug", () => {
    expect(seatsForCouncil("essex")).toEqual([]);
    expect(councilPage("essex")).toEqual({ href: "/seats/essex/" });
    expect(councilPage("no-such-council")).toBeNull();
    expect(councilPage(null)).toBeNull();
  });

  it("only links seats and councils the site builds a page for", () => {
    const seatSlugs = new Set(
      Object.entries(JSON.parse(readFileSync(path.join(process.cwd(), "data/predictions/ge-next/constituencies.json"), "utf8")).predictions || {})
        .filter(([, r]: any) => r?.prediction)
        .map(([slug]) => slug),
    );
    for (const slug of seatSlugs) {
      for (const n of neighbouringSeats(slug)) expect(seatSlugs.has(n.slug), n.slug).toBe(true);
      for (const c of councilsForSeat(slug)) expect(councilPage(c.slug), c.slug).not.toBeNull();
    }
  });
});

describe("ward26-seats.json", () => {
  const wards = (wardLinks as any).wards as Record<string, Array<{ pcon24cd: string; share: number }>>;
  const camden = JSON.parse(readFileSync(path.join(process.cwd(), "data/geography/wd26-bgc.geojson"), "utf8")).features
    .filter((f: any) => f.properties.LAD26NM === "Camden")
    .map((f: any) => ({ code: f.properties.WD26CD, name: f.properties.WD26NM }));
  const holborn = Object.entries(seats).find(([, s]) => s.name === "Holborn and St Pancras")![0];

  it("places every ward and division in a known constituency", () => {
    expect(Object.keys(wards).length).toBeGreaterThan(9000);
    for (const rows of Object.values(wards)) {
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(seats[row.pcon24cd]).toBeDefined();
    }
  });

  it("reproduces the Boundary Commission make-up of Holborn and St Pancras", () => {
    // Ten whole Camden wards plus part of Primrose Hill. A centroid test drops
    // the part ward; the area share keeps it and shows it is a part.
    const inSeat = camden
      .map((w: any) => ({ ...w, row: (wards[w.code] || []).find((r) => r.pcon24cd === holborn) }))
      .filter((w: any) => w.row);
    expect(inSeat).toHaveLength(11);
    const part = inSeat.filter((w: any) => w.row.share < 0.9);
    expect(part.map((w: any) => w.name)).toEqual(["Primrose Hill"]);
    expect(wards[part[0].code]).toHaveLength(2);
  });
});

describe.skipIf(!hasCorpus)("contests by ward", () => {
  const camdenWard = (name: string) =>
    JSON.parse(readFileSync(path.join(process.cwd(), "data/geography/wd26-bgc.geojson"), "utf8")).features
      .find((f: any) => f.properties.LAD26NM === "Camden" && f.properties.WD26NM === name).properties.WD26CD;
  const contest = (slug: string, council: string, gss: string | null, day: string) => ({
    slug,
    contest: { council_slug: council, council_name: council, ward_name: slug, ward_gss: gss, polling_day: day },
  });

  it("returns null for a ward with no boundary on file and seats for one with", () => {
    expect(seatsForWard(null)).toBeNull();
    expect(seatsForWard("NFK:old-catton")).toBeNull();
    expect(seatsForWard(camdenWard("Bloomsbury"))!.map((s) => s.slug)).toEqual(["holborn-and-st-pancras"]);
    expect(seatsForWard(camdenWard("Primrose Hill"))!.map((s) => s.slug)).toContain("holborn-and-st-pancras");
  });

  it("lists a contest on a seat page only when its ward is in the seat", () => {
    const all = [
      contest("in-seat", "camden", camdenWard("Bloomsbury"), "2027-01-14"),
      // A Camden ward outside the seat: same council, different constituency.
      contest("other-seat", "camden", camdenWard("Hampstead Town"), "2027-01-14"),
      contest("no-boundary", "camden", null, "2027-01-21"),
      contest("elsewhere", "wigan", null, "2027-01-21"),
    ];
    const out = contestsForSeat("holborn-and-st-pancras", all, "2026-12-23");
    expect(out.map((c) => c.href)).toEqual(["/by-elections/local/in-seat/", "/by-elections/local/no-boundary/"]);
    expect(out.map((c) => c.wardMatched)).toEqual([true, false]);
  });
});

describe("contestsForCouncils", () => {
  const contest = (slug: string, council: string, day: string, declared = false) => ({
    slug,
    contest: { council_slug: council, council_name: council, ward_name: slug, polling_day: day },
    result: declared ? { declared: true } : null,
  });
  const all = [
    contest("old", "burnley", "2026-01-08", true),
    contest("recent", "burnley", "2026-11-12", true),
    contest("awaited", "burnley", "2026-12-17"),
    contest("next", "pendle", "2027-01-14"),
    contest("elsewhere", "camden", "2027-01-14"),
  ];

  it("lists upcoming contests first, then the most recent, for the given councils only", () => {
    const out = contestsForCouncils(["burnley", "pendle"], all, "2026-12-23", 2);
    expect(out.map((c) => c.href)).toEqual([
      "/by-elections/local/next/",
      "/by-elections/local/awaited/",
      "/by-elections/local/recent/",
    ]);
    expect(out[2].declared).toBe(true);
    expect(out[1].declared).toBe(false);
  });

  it("returns nothing for a council with no contest", () => {
    expect(contestsForCouncils(["wigan"], all, "2026-12-23")).toEqual([]);
  });
});
