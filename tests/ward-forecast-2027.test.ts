import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { normaliseAreaName } from "../src/lib/wardBoundaryJoin";
import { isClose, lockedForecast, matchWardForecast, modelRecord, orderedShares, previewForecast, summariseCouncil } from "../src/lib/wardForecast2027";

// Made-up shares for a made-up council: no figure here comes from the model.
const ward = (id: string, shares: Record<string, number> | null, extra = {}) => ({
  id: `testshire/${id}`, council_slug: "testshire", ward_name: id, gss_code: null, boundaries: "current", seats_up: 2,
  forecast: shares && { shares, leader: Object.entries(shares).sort((a, b) => b[1] - a[1])[0][0] }, ...extra,
});
const doc = (over = {}) => ({
  status: "LOCKED FORECAST", model: "mixN", model_version: "test", run_date: "2027-01-30", polling_day: "2027-05-06",
  inputs: { polls: { last_poll: "2027-01-28" } },
  wards: [
    ward("B", { Labour: 0.5, Conservative: 0.3, "Green Party": 0.2, Others: 0 }),
    ward("A", { "Liberal Democrats": 0.6, "Reform UK": 0.4 }, { redrawn_from: "inferred from documents" }),
    ward("C", null),
  ],
  ...over,
});
const FILE = "data/forecasts/may-2027/wards-2027-01-30-mixn.json";
let root: string;

function put(d: object, { vintage = 1, hash }: { vintage?: number; hash?: string } = {}) {
  const text = JSON.stringify(d);
  mkdirSync(path.join(root, path.dirname(FILE)), { recursive: true });
  mkdirSync(path.join(root, "data/transparency"), { recursive: true });
  writeFileSync(path.join(root, FILE), text);
  writeFileSync(path.join(root, `data/transparency/preregistration-2027-v${vintage}.json`), JSON.stringify({
    vintage: `2027-v${vintage}`, published: [{ path: FILE, sha256: hash ?? createHash("sha256").update(text).digest("hex") }], sealed: [{ label: "C2" }],
  }));
}

beforeEach(() => { root = mkdtempSync(path.join(tmpdir(), "uke-2027-")); });
afterEach(() => { rmSync(root, { recursive: true, force: true }); vi.unstubAllEnvs(); });

describe("the 2027 forecast is shown only when locked", () => {
  it("shows nothing without a manifest, even if the file is there", () => {
    put(doc());
    rmSync(path.join(root, "data/transparency/preregistration-2027-v1.json"));
    expect(lockedForecast(root)).toBeNull();
  });
  it("reads a file whose hash matches its manifest", () => {
    put(doc());
    expect(lockedForecast(root)).toMatchObject({ vintage: "2027-v1", rehearsal: false, run_date: "2027-01-30", last_poll: "2027-01-28" });
  });
  it("stops the build if the file was changed after the lock", () => {
    put(doc(), { hash: "0".repeat(64) });
    expect(() => lockedForecast(root)).toThrow(/not the file locked/);
  });
  it("refuses a rehearsal, or the sealed model, under a manifest", () => {
    put(doc({ status: "REHEARSAL, NOT A FORECAST" }));
    expect(() => lockedForecast(root)).toThrow(/Unexpected status/);
    put(doc({ model: "C2" }));
    expect(() => lockedForecast(root)).toThrow(/Only the named model/);
  });
  it("keeps a preview out of the repository and off the server", () => {
    const f = path.join(root, "rehearsal.json");
    writeFileSync(f, JSON.stringify(doc({ status: "REHEARSAL, NOT A FORECAST" })));
    expect(previewForecast(f)).toMatchObject({ rehearsal: true, vintage: null });
    expect(() => previewForecast(f, root)).toThrow(/outside this repository/);
    vi.stubEnv("UKE_ON_VPS_MAIN", "1");
    expect(() => previewForecast(f)).toThrow(/publishing server/);
  });
  it("has no rehearsal file in the repository", () => {
    const tracked = execFileSync("git", ["ls-files", "data/forecasts"], { encoding: "utf8" }).split("\n").filter((f) => f.endsWith(".json"));
    for (const f of tracked) if (existsSync(f)) expect([f, readFileSync(f, "utf8").includes("REHEARSAL")]).toEqual([f, false]);
  });
});

describe("what a council page says", () => {
  it("counts wards named first, and lists blanks and new boundaries", () => {
    const c = summariseCouncil("testshire", doc().wards as any)!;
    expect(c.wards.map((w) => w.ward_name)).toEqual(["A", "B", "C"]);
    expect(c).toMatchObject({ forecast: 2, redrawn: 1, inferred: 1, first: [{ party: "Labour", wards: 1 }, { party: "Liberal Democrats", wards: 1 }] });
    expect(c.blank.map((w) => w.ward_name)).toEqual(["C"]);
    expect(orderedShares(c.wards[1])).toEqual([["Labour", 0.5], ["Conservative", 0.3], ["Green Party", 0.2]]);
    expect(summariseCouncil("elsewhere", doc().wards as any)).toBeNull();
  });
  it("names the locked file's leader first where two shares are equal", () => {
    const tied = ward("T", { "Reform UK": 0.253, Conservative: 0.2162, Others: 0.253 }, {}) as any;
    tied.forecast.leader = "Others";
    expect(orderedShares(tied).map(([p]) => p)).toEqual(["Others", "Reform UK", "Conservative"]);
    tied.forecast.leader = "Reform UK";
    expect(orderedShares(tied)[0][0]).toBe("Reform UK");
  });
  it("counts exactly 5 points apart as not under 5", () => {
    expect(isClose(ward("A", { Labour: 0.2658, Conservative: 0.2158 }) as any)).toBe(false);
    expect(isClose(ward("A", { Labour: 0.2657, Conservative: 0.2158 }) as any)).toBe(true);
    expect(isClose(ward("A", null) as any)).toBe(false);
  });
  it("shows the locked file's own leader first in every ward", () => {
    const f = lockedForecast()!;
    const wrong = f.wards.filter((w) => w.forecast && orderedShares(w)[0][0] !== w.forecast.leader).map((w) => w.id);
    expect(wrong).toEqual([]);
    for (const w of f.wards) if (w.forecast) expect(Object.values(w.forecast.shares).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 3);
  });
  it("gives the record in every past May, the worst included", () => {
    const r = modelRecord("2027-01-30");
    expect(r.map((x) => x.year)).toEqual(["2019", "2021", "2022", "2023", "2024", "2025", "2026"]);
    expect(r.find((x) => x.year === "2025")).toMatchObject({ called: 572, wards: 1399, pct: 40.9 });
    expect(r.find((x) => x.year === "2026")).toMatchObject({ called: 2076, wards: 2945, pct: 70.5 });
    // A lock made late in the year before still uses the January record, not the kinder April one.
    expect(modelRecord("2026-12-28")).toEqual(r);
    expect(modelRecord("2027-04-28").find((x) => x.year === "2025")).toMatchObject({ called: 668 });
    expect(r.find((x) => x.year === "2025")!.error).toBe(9.17);
    expect(r.find((x) => x.year === "2026")!.error).toBe(5.28);
    for (const x of [...r, ...modelRecord("2027-04-28")]) expect(x.pct).toBeCloseTo((100 * x.called) / x.wards, 1);
  });
  it("gives no chance, seat total or control in the display", () => {
    const text = readFileSync("src/components/WardForecast2027.astro", "utf8");
    expect(text).toContain("not seats");
    expect(text).toContain("No chances of winning are given");
    expect(text).not.toMatch(/seat range of|expected seats|% chance|likely to win/i);
  });
});

describe("which forecast a ward page shows", () => {
  const all = [
    ward("Cudworth", { Labour: 0.6, Conservative: 0.4 }, { gss_code: "E05000001" }),
    ward("Moor & Vale", { Labour: 0.6, Conservative: 0.4 }, { gss_code: "E05000002" }),
    ward("Redrawn", { Labour: 0.6, Conservative: 0.4 }, { boundaries: "new" }),
    ward("Empty", null, { gss_code: "E05000003" }),
  ] as any[];
  const page = (ward_name: string, gss_code: string | null, council_slug = "testshire") => ({ ward_name, gss_code, council_slug });
  it("uses the ONS code, whatever the page's spelling", () => {
    expect(matchWardForecast(page("Moor and Vale Ward", "E05000002"), all)?.ward_name).toBe("Moor & Vale");
    expect(matchWardForecast(page("Empty", "E05000003"), all)).toBeNull();
  });
  it("never falls back to a name when the page has a code: the old ward may have different boundaries", () => {
    expect(matchWardForecast(page("Cudworth", "E05999999"), all)).toBeNull();
  });
  it("matches by name inside the council only where the page has no code", () => {
    expect(matchWardForecast(page("Moor and Vale", "TST:moor-and-vale"), all)?.gss_code).toBe("E05000002");
    expect(matchWardForecast(page("Cudworth", null, "elsewhere"), all)).toBeNull();
    expect(matchWardForecast(page("Redrawn", null), all)).toBeNull();
    expect(matchWardForecast(page("Cudworth", null), [...all, all[0]])).toBeNull();
  });
  it("agrees with the ONS May 2026 ward layer wherever a real page is matched by name", () => {
    const layer = JSON.parse(readFileSync("data/geography/wd26-bgc.geojson", "utf8")).features;
    const names = new Map(layer.map((f: any) => [f.properties.WD26CD, normaliseAreaName(f.properties.WD26NM)]));
    const pages = JSON.parse(readFileSync("data/identity/wards-may-2026.json", "utf8")).wards
      .filter((w: any) => w.tier === "local" && !/^[EW]\d{8}$/.test(w.gss_code ?? ""));
    const { wards } = lockedForecast()!;
    const matched = pages.map((p: any) => [p, matchWardForecast(p, wards)] as const).filter(([, w]: any) => w);
    // Barnsley, Bradford and the other councils redrawn for May 2026: these pages showed no forecast at all.
    expect(matched.length).toBeGreaterThan(300);
    for (const [p, w] of matched) expect([p.ward_slug, names.get(w.gss_code)]).toEqual([p.ward_slug, normaliseAreaName(p.ward_name)]);
  });
});
