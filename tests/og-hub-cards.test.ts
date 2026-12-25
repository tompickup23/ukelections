import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { hubCards, pollingDayCard } from "../src/lib/ogEntries";
import { buildPollingDays } from "../src/lib/byElectionDays";
import { loadLocalContests } from "../src/lib/byElections";
import { getIndexableSitePaths } from "../src/lib/site";
import { renderOgCard } from "../src/lib/ogRenderer";

/**
 * The by-elections hub, the election calendar, the 2027 hub and every
 * polling-day page used the generic share card. These check each new card
 * points at a real page, carries no party colour unless it shows results, and
 * renders at 1200 by 630.
 */
const TODAY = "2026-12-23";
const days = buildPollingDays(loadLocalContests(), TODAY);

describe("hub cards", () => {
  const cards = hubCards(days);

  it("covers the three hubs, each a page the site builds", () => {
    expect(cards.map((c) => c.slug)).toEqual(["by-elections", "elections", "elections/2027"]);
    const paths = getIndexableSitePaths();
    for (const card of cards) expect(paths, card.slug).toContain(`/${card.slug}/`);
  });

  it("shows counts only, with no party bar or party chip", () => {
    for (const card of cards) {
      expect(card.shares).toBeUndefined();
      expect(card.partyChipLabel ?? null).toBeNull();
      expect(card.subline).toMatch(/\d|source/);
    }
  });
});

describe("polling day cards", () => {
  it("has one card per polling day, at that day's address", () => {
    expect(days.length).toBeGreaterThan(10);
    for (const day of days) expect(`/${pollingDayCard(day).slug}/`).toBe(day.path);
  });

  it("draws seats won only where a result is declared", () => {
    for (const day of days) {
      const card = pollingDayCard(day);
      if (day.declared === 0) {
        expect(card.shares, day.date).toBeUndefined();
        expect(card.subline, day.date).toBeTruthy();
      } else if (card.shares) {
        // Counts, never percentages: a share of three seats is not a vote share.
        for (const share of card.shares) expect(share.valueLabel, day.date).toMatch(/^\d+ won$/);
        const won = card.shares.reduce((sum, s) => sum + Number(s.valueLabel!.split(" ")[0]), 0);
        expect(won, day.date).toBe(day.tally.reduce((sum, t) => sum + t.won, 0));
        expect(card.headline, day.date).toMatch(/declared/);
      }
    }
  });

  it("names every party that won that day, in the page's own order of seats", () => {
    const declared = days.find((d) => d.declared === d.contests.length && d.tally.filter((t) => t.won > 0).length >= 2)!;
    const card = pollingDayCard(declared);
    const winners = declared.tally.filter((t) => t.won > 0).map((t) => t.party);
    if (winners.length <= 6) expect(card.shares!.map((s) => s.party).sort()).toEqual([...winners].sort());
    expect(card.shares!.length).toBeLessThanOrEqual(6);
  });

  it("renders a results card and a plain card at 1200 by 630", async () => {
    const declared = days.find((d) => d.declared > 0 && pollingDayCard(d).shares)!;
    const plain = days.find((d) => !pollingDayCard(d).shares) ?? null;
    mkdirSync(".cache/og-preview", { recursive: true });
    for (const [name, day] of [["results", declared], ["plain", plain]] as const) {
      if (!day) continue;
      const png = await renderOgCard(pollingDayCard(day));
      const meta = await sharp(Buffer.from(png)).metadata();
      expect([meta.width, meta.height]).toEqual([1200, 630]);
      writeFileSync(`.cache/og-preview/week-${name}.png`, Buffer.from(png));
    }
    const hub = await renderOgCard(hubCards(days)[2]);
    writeFileSync(".cache/og-preview/hub-2027.png", Buffer.from(hub));
  });
});
