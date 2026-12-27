#!/usr/bin/env node
/** The 1,940 wards' counted shares in six groups, from the shared yardstick, for bes_test.py. Usage: node bes_actuals.mjs */
import { readFileSync, writeFileSync } from "node:fs";
import { ACTUALS_PATH, POOLED, pooledShares, readJson } from "../../scripts/score-may-2026-like-for-like.mjs";
const KEY = { "Reform UK": "ref", Labour: "lab", Conservative: "con", "Liberal Democrats": "ld", "Green Party": "grn", Others: "oth" };
const at = (n) => new URL(`results/${n}`, import.meta.url);
const table = (n) => { const [h, ...l] = readFileSync(at(n), "utf8").trim().split("\n"); const c = h.split(","); return l.map((x) => { const v = x.split(","); return Object.fromEntries(c.map((k, i) => [k, v[i]])); }); };
const type = new Map(table("january_u1_wards.csv").map((r) => [r.ballot_paper_id, r.council_type]));
const actual = readJson(ACTUALS_PATH).by_ballot;
const out = table("january_c2_wards.csv").filter((r) => r.london === "0").map((r) => { const s = pooledShares(actual[r.ballot_paper_id].vote_shares); const t = POOLED.reduce((a, p) => a + (s[p] || 0), 0); return [r.ballot_paper_id, type.get(r.ballot_paper_id), ...POOLED.map((p) => ((s[p] || 0) / t).toFixed(6))].join(","); });
writeFileSync(at("bes_actuals.csv"), `${["id", "type", ...POOLED.map((p) => KEY[p])].join(",")}\n${out.join("\n")}\n`);
console.log(out.length);
