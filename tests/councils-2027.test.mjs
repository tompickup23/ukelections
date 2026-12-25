import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { controlFromCounts, normName, parseOcdHtml, yearReadAt, CONFLICT_SLUGS } from "../scripts/build-councils-2027.mjs";

const data = JSON.parse(readFileSync("data/identity/councils-2027.json", "utf8"));
const calendar = JSON.parse(readFileSync("data/identity/council-next-elections.json", "utf8")).councils;
const provenance = JSON.parse(readFileSync("data/identity/council-next-elections-provenance.json", "utf8"));

describe("councils voting on 6 May 2027", () => {
  // Both directions: the hub once lagged the calendar by 17 councils because
  // only "listed means verified" was tested. If this fails, rebuild the list
  // (see scripts/build-councils-2027.mjs).
  it("lists exactly the councils whose 2027 election is verified", () => {
    const verified = Object.keys(calendar).filter((s) => calendar[s].status === "verified" && calendar[s].next_year === 2027);
    expect(data.councils.map((c) => c.slug).sort()).toEqual(verified.sort());
    expect(data.totals.councils_verified).toBe(data.councils.length);
    for (const n of ["E", "S", "W"]) expect(data.totals.by_nation[n]).toBe(data.councils.filter((c) => c.nation === n).length);
  });

  it("names exactly the English councils the calendar leaves unverified", () => {
    const unverified = Object.keys(calendar).filter((s) => calendar[s].nation === "E" && calendar[s].status === "unverified");
    expect(data.not_verified.map((c) => c.slug).sort()).toEqual(unverified.sort());
    expect(data.totals.english_councils_not_verified).toBe(data.not_verified.length);
  });

  it("carries the calendar's source and the day each source was read", () => {
    for (const c of data.councils) {
      const cal = calendar[c.slug];
      expect(c.year_source, c.slug).toEqual({ label: cal.source_label, url: cal.source_url, quote: cal.quote, read_at: yearReadAt(c.slug, cal, provenance) });
      expect(c.year_source.read_at, c.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(c.checked_at, c.slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    const dates = data.councils.flatMap((c) => [c.year_source.read_at, c.checked_at]).sort();
    expect([data.checked_from, data.checked_at]).toEqual([dates[0], dates.at(-1)]);
  });

  it("reads Open Council Data's table, which closes rows it never opens", () => {
    const row = (name, model) => `<td class="a"><a href="council.php?c=1">${name}</a></td><td>${model}</td><td>Thirds</td><td>13</td><td>39</td><td>LAB</td><td>A note.<br>More.</td>`;
    const html = `<table><thead><tr><th>Council</th></tr></thead><tbody><tr>${row("Westmorland &amp; Furness", "Unitary")}</tr>${row("Belfast", "Northern Ireland")}</tr></tbody></table>`;
    expect(parseOcdHtml(html)).toEqual([
      { council: "Westmorland & Furness", model: "Unitary", cycle: "Thirds", seats_ending_2027: "13", total_seats: "39" },
      { council: "Belfast", model: "Northern Ireland", cycle: "Thirds", seats_ending_2027: "13", total_seats: "39" },
    ]);
  });

  it("gives every published value a source, and a note for every blank", () => {
    for (const c of data.councils) {
      for (const [field, v] of [["seats_up", c.seats_up], ["total_seats", c.total_seats]]) {
        if (v.value != null) expect(v.source_url, `${c.slug} ${field}`).toMatch(/^https?:\/\//);
        else expect(v.note, `${c.slug} ${field}`).toBeTruthy();
      }
      if (c.control.value != null) expect(c.control.source_url, `${c.slug} control`).toMatch(/^https?:\/\//);
      if (c.last_election.date) expect(c.last_election.source_url, `${c.slug} last election`).toMatch(/^https?:\/\//);
    }
  });

  it("never states seats up for a thirds council without a source that says so", () => {
    for (const c of data.councils.filter((x) => x.cycle === "Thirds" && x.seats_up.value != null)) {
      expect(c.seats_up.quote, c.slug).toBeTruthy();
    }
  });

  it("keeps the four disputed councils out of the list, with both sides recorded", () => {
    const listed = new Set(data.councils.map((c) => c.slug));
    for (const slug of CONFLICT_SLUGS) {
      expect(listed.has(slug)).toBe(false);
      const nv = data.not_verified.find((c) => c.slug === slug);
      expect(nv?.conflict?.council_page?.source_url, slug).toMatch(/^https:\/\//);
    }
  });

  it("works out control from counts only on a strict majority", () => {
    expect(controlFromCounts({ A: 21, B: 20 }, 41)).toBe("A");
    expect(controlFromCounts({ A: 20, B: 20, C: 1 }, 41)).toBe("No overall control");
    expect(controlFromCounts({ A: 21 }, 42)).toBe("No overall control");
    expect(normName("City of Lincoln")).toBe(normName("Lincoln"));
  });

  it("keeps dashes out of the published data", () => {
    for (const f of ["data/identity/councils-2027.json", "data/identity/council-2027-sources.json"]) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/[–—]| - /);
    }
  });
});
