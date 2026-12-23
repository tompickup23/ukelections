import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildSlugToLad } from "../scripts/lib/council-slug-to-lad.mjs";

const read = (p: string) => JSON.parse(readFileSync(resolve(process.cwd(), p), "utf8"));
const ALIASES: Record<string, string> = { E08000038: "E08000016", E08000039: "E08000019" };
const canonical = (code: string) => ALIASES[code] ?? code;

describe("council slug to district code lookup", () => {
  it("does not match a county council to a district that shares its first word", () => {
    const { map } = buildSlugToLad(
      { wards: [{ tier: "local", council_slug: "surrey" }] },
      { E07000214: { areaName: "Surrey Heath" } },
    );
    expect(map.surrey).toEqual({ lad24cd: null, lad_name: null, match_type: "unmatched" });
  });

  it("still matches the name variants", () => {
    const slugs = ["city-of-lincoln", "kingston-upon-hull"];
    const { map } = buildSlugToLad(
      { wards: slugs.map((council_slug) => ({ tier: "local", council_slug })) },
      { E07000138: { areaName: "Lincoln" }, E06000010: { areaName: "Kingston upon Hull, City of" } },
    );
    expect(map["city-of-lincoln"].lad24cd).toBe("E07000138");
    expect(map["kingston-upon-hull"].lad24cd).toBe("E06000010");
  });

  it("agrees with the next-elections registry wherever the committed file has a code", () => {
    const { map } = read("data/identity/council-slug-to-lad24.json");
    const next = read("data/identity/council-next-elections.json").councils;
    const disagreements = Object.entries(map as Record<string, { lad24cd: string | null }>)
      .filter(([slug, r]) => r.lad24cd && next[slug]?.lad24cd && canonical(r.lad24cd) !== canonical(next[slug].lad24cd))
      .map(([slug]) => slug);
    expect(disagreements).toEqual([]);
  });

  it("gives the Surrey County Council page no Surrey Heath link", () => {
    expect(read("data/identity/council-slug-to-lad24.json").map.surrey.lad24cd).toBeNull();
    const surrey = read("data/sister-sites/links.json").councils.surrey;
    expect(JSON.stringify(surrey)).not.toContain("surrey-heath");
    expect(surrey.gss).toBe("E10000030");
  });
});
