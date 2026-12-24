// Preloaded by tests/refresh-polling-year-tables.test.mjs: pins the clock and
// serves a saved page in place of Wikipedia, so the real script runs offline.
import { readFileSync } from "node:fs";

const RealDate = Date;
const NOW = RealDate.parse(process.env.UKE_TEST_NOW);
globalThis.Date = class extends RealDate {
  constructor(...args) {
    super(...(args.length ? args : [NOW]));
  }
  static now() {
    return NOW;
  }
};

const wikitext = readFileSync(process.env.UKE_TEST_WIKITEXT, "utf8");
globalThis.fetch = async (url) => (String(url).includes("wikipedia.org")
  ? { ok: true, status: 200, json: async () => ({ parse: { wikitext } }) }
  : { ok: false, status: 503, json: async () => ({}) });
