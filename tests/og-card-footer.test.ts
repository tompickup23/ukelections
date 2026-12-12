import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { renderOgCard } from "../src/lib/ogRenderer";

/**
 * Every share card ends with a footer: a rule in the brand colour, the site address and
 * a tagline.
 *
 * Written on 12 December 2026. Satori 0.63 sizes boxes content-box by default, so the
 * card's padding was added to its canvas size, the layout grew to 1340 by 750 and the
 * footer was placed below the visible edge. Any card rendered after the 3 November 2026
 * dependency update lost its footer, and nothing failed because no test looked at the
 * picture. This renders one card and looks for the rule: a row in the lower 30% of the
 * card where the brand colour runs most of the width.
 */
const BRAND = [0xe3, 0xd9, 0xc3];
const TOLERANCE = 10;

describe("share card footer", () => {
  it("draws the footer rule inside a 1200 by 630 card", async () => {
    const png = await renderOgCard({
      eyebrow: "UK ELECTIONS",
      headline: "Every constituency, every forecast",
      subline: "A card rendered by the test",
    });
    const { data, info } = await sharp(Buffer.from(png)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    expect(info.width).toBe(1200);
    expect(info.height).toBe(630);
    let widest = 0;
    for (let y = Math.floor(info.height * 0.7); y < info.height; y += 1) {
      let count = 0;
      for (let x = 0; x < info.width; x += 1) {
        const i = (y * info.width + x) * info.channels;
        if (BRAND.every((channel, c) => Math.abs(data[i + c] - channel) <= TOLERANCE)) count += 1;
      }
      widest = Math.max(widest, count);
    }
    expect(widest, "no brand-colour rule across the lower part of the card, so the footer is not drawn").toBeGreaterThan(720);
  });
});
