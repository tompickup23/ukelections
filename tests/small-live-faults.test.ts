import { globSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { splitLocalBallots } from "../src/lib/coverageTiers";
import { loadLocalContests, localMetadata } from "../src/lib/byElections";

const read = (p: string) => readFileSync(p, "utf8");

describe("May 2026 polling day on the Makerfield page", () => {
  it.each([
    "src/pages/by-elections/makerfield/index.astro",
    "data/predictions/by-elections/makerfield-2026-06-18.json",
    "scripts/forecast-makerfield-byelection.mjs",
    "scripts/analyse-makerfield-byelection.mjs"
  ])("%s says 7 May, not 1 May", (file) => {
    // 1 May 2025 and 1 May 2024 are other elections and are left alone.
    expect(read(file)).not.toMatch(/(?<!\d)1 May (2026|ward)/);
  });
});

describe("English and Welsh council ballots on /coverage/", () => {
  const { wards } = JSON.parse(read("data/identity/wards-may-2026.json"));
  const { english, welsh } = splitLocalBallots<any>(wards);

  it("puts the two Welsh by-elections of 7 May in their own group", () => {
    expect(welsh.map((w) => w.ballot_paper_id).sort()).toEqual([
      "local.newport.rogerstone-north.by.2026-05-07",
      "local.powys.llandrindod-south.by.2026-05-07"
    ]);
    expect(english.some((w) => w.gss_code?.startsWith("W05"))).toBe(false);
    expect(english.length + welsh.length).toBe(wards.filter((w: any) => w.tier === "local").length);
  });

  it("is what the page counts from", () => {
    const page = read("src/pages/coverage/index.astro");
    expect(page).toContain("splitLocalBallots(identity.wards)");
    expect(page).not.toContain("byTier.local");
  });
});

describe("canonical links", () => {
  it("are dropped by the 404 page and no other", () => {
    const pages = globSync("src/pages/**/*.astro").filter((p) => read(p).includes("hasCanonical={false}"));
    expect(pages).toEqual(["src/pages/404.astro"]);
    expect(read("src/layouts/BaseLayout.astro")).toContain("hasCanonical = true");
  });
});

describe("council by-election titles", () => {
  it("stay within 65 characters and keep the council", () => {
    for (const d of loadLocalContests()) {
      const { title } = localMetadata(d);
      expect(title.length, title).toBeLessThanOrEqual(65);
      expect(title, title).toContain(d.contest.council_name.replace(/^(?:London Borough of|Royal Borough of) /, ""));
    }
  });
});
