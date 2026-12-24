import { expect, it } from "vitest";
import { readFileSync } from "node:fs";

// In the publishing gate, so it reads the script only. A fault in the tally or
// barometer data must never fail this file and hold back the polling release.
it("rebuilds the tally and the barometer as soft steps, after the contest refresh and before the gate and build", () => {
  const src = readFileSync("scripts/publish-polling-update.mjs", "utf8");
  const at = [
    'softStep("Refresh local by-election contest files"',
    'softStep("Rebuild the council by-election tally", "node", ["scripts/nightly-byelection-tally.mjs"]',
    'softStep("Rebuild the by-election barometer", "node", ["scripts/nightly-byelection-barometer.mjs"]',
    'step("Run polling publication tests"',
    'step("Build static site"',
  ].map((call) => src.indexOf(call));
  expect(at).not.toContain(-1);
  expect(at).toEqual([...at].sort((a, b) => a - b));
});
