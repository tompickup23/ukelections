import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { councilNextElection, type CouncilNextRecord } from "../src/lib/nextElections";

const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
const calendar = read("data/identity/council-next-elections.json");
const records = calendar.councils as Record<string, CouncilNextRecord>;
const provenance = read("data/identity/council-next-elections-provenance.json");
const audit = read("docs/research/next-elections-2026-12-03.json");
// Councils verified after the 3 December audit, each with its own evidence.
const later = read("docs/research/next-elections-2026-12-26.json");
const digest = (url: string, quote: string) => createHash("sha256").update(`${url}\n${quote}`).digest("hex");
const printable = (r: CouncilNextRecord) => r.status === "verified"
  && Number.isInteger(r.next_year) && r.quote?.includes(String(r.next_year))
  && ["whole", "halves", "thirds"].includes(r.pattern);

describe("council source provenance", () => {
  it("requires a quoted URL and a valid recorded read date for every verified record", () => {
    expect(Object.keys(provenance.records).sort()).toEqual(Object.keys(records).sort());
    for (const [slug, row] of Object.entries(records)) {
      const p = provenance.records[slug];
      if (row.status !== "verified") continue;
      expect(row.quote?.trim().length, slug).toBeGreaterThan(10);
      expect(row.source_url, slug).toMatch(/^https:\/\//);
      expect(p.source_read_at, slug).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Date(`${p.source_read_at}T00:00:00Z`).toISOString().slice(0, 10), slug).toBe(p.source_read_at);
      expect(p.source_read_at <= calendar.checked_at, slug).toBe(true);
      expect(p.source_sha256, slug).toBe(digest(row.source_url!, row.quote!));
    }
  });

  it("never assigns a year without a source, including outside verified records", () => {
    for (const [slug, row] of Object.entries(records)) {
      if (row.status === "unverified") expect(row.pattern, slug).toBe("unknown");
      if (row.next_year === null) continue;
      expect(Number.isInteger(row.next_year), slug).toBe(true);
      expect(row.status, slug).toBe("verified");
      expect(row.source_label?.trim().length, slug).toBeGreaterThan(0);
      expect(row.source_url, slug).toMatch(/^https:\/\//);
      expect(row.quote?.trim().length, slug).toBeGreaterThan(10);
      expect(provenance.records[slug].source_read_at, slug).toBeTruthy();
    }
  });

  it("keeps retained source dates visible instead of stamping the whole file as newly read", () => {
    expect(councilNextElection("aberdeen-city").checked_at).toBe("Saturday 24 October 2026");
    expect(councilNextElection("blackpool").checked_at).toBe("Thursday 3 December 2026");
    expect(councilNextElection("mid-devon").date_iso).toBe("2027-05-06");
    expect(councilNextElection("mid-devon").checked_at).toBe("Saturday 26 December 2026");
    expect(councilNextElection("bury").date_iso).toBeNull();
    expect(councilNextElection("bury").checked_at).toBe("Thursday 3 December 2026");
  });

  it("covers the fixed billing denominator and recomputes the downstream selection without sibling paths", () => {
    expect(audit.profiles).toHaveLength(296);
    expect(new Set(audit.profiles.map((p: { gss: string }) => p.gss)).size).toBe(296);
    const gaps = audit.profiles.filter((p: { before: { admitted: boolean } }) => !p.before.admitted);
    expect(gaps).toHaveLength(122);
    expect(Object.keys(audit.reviewed_gaps).sort()).toEqual(gaps.map((p: { gss: string }) => p.gss).sort());
    const counts = { verified: 0, unverified: 0, abolished: 0, admitted: 0 };
    for (const p of audit.profiles) {
      const r = records[p.slug];
      expect(r, p.gss).toBeDefined();
      const predecessor: Record<string, string> = { E08000038: "E08000016", E08000039: "E08000019" };
      expect(r.lad24cd, p.gss).toBe(predecessor[p.gss] ?? p.gss);
      counts[p.after.status as keyof typeof counts]++;
      if (p.after.admitted) counts.admitted++;
      const review = later.councils[p.slug];
      if (review) {
        // The audit stays as it was written; the later review carries the change.
        const { admitted, ...after } = p.after;
        expect(review.before, p.gss).toEqual(after);
        expect(review.after, p.gss).toEqual({ status: r.status, next_year: r.next_year, pattern: r.pattern });
        continue;
      }
      expect(p.after, p.gss).toEqual({ status: r.status, next_year: r.next_year, pattern: r.pattern, admitted: !!printable(r) });
    }
    expect(counts).toEqual(audit.counts.billing_profiles.after);
  });

  it("requires a literal-year passage and dated pattern evidence for new verification", () => {
    for (const p of audit.profiles) {
      const r = records[p.slug];
      const proof = provenance.records[p.slug];
      if (r.status !== "verified" || proof.date_basis !== "source_read_this_review" || later.councils[p.slug]) continue;
      const evidence = audit.reviewed_gaps[p.gss].evidence;
      expect(evidence.some((s: { role: string; url: string; quote: string; read_at: string }) =>
        s.role === "year" && s.url === r.source_url && s.quote === r.quote
        && s.read_at === proof.source_read_at && s.quote.includes(String(r.next_year))), p.gss).toBe(true);
      if (p.before.status !== "verified") {
        expect(evidence.some((s: { role: string; quote: string; read_at: string }) =>
          s.role === "pattern" && s.quote.length > 10 && s.read_at === audit.reviewed_at), p.gss).toBe(true);
      }
      for (const s of evidence) {
        if (!s.url.includes("legislation.gov.uk/uksi/") || s.role === "retained_pattern") continue;
        expect(s.si, p.gss).toMatch(/^\d{4}\/\d+$/);
        expect(s.article, p.gss).toBeTruthy();
      }
    }
  });

  it("gives every council verified on 26 December its own year and pattern evidence", () => {
    expect(Object.keys(later.councils)).toHaveLength(19);
    for (const [slug, review] of Object.entries<any>(later.councils)) {
      const r = records[slug];
      expect(r.lad24cd, slug).toBe(review.gss);
      expect(provenance.records[slug].source_read_at, slug).toBe(later.reviewed_at);
      const year = review.evidence.find((s: { role: string }) => s.role === "year");
      expect([year.url, year.quote], slug).toEqual([r.source_url, r.quote]);
      // Erewash says "May next year" in an entry dated 30 October 2026.
      expect(year.quote, slug).toMatch(slug === "erewash" ? /May next year/ : /2027/);
      expect(review.evidence.some((s: { role: string; quote: string }) => s.role === "pattern" && s.quote.length > 10), slug).toBe(true);
      // A councillor's term of office is not an election notice.
      for (const s of review.evidence) expect(s.quote, slug).not.toMatch(/term of office expires/i);
    }
    // The one source that is not the council's own site says so in its label.
    expect(records.thanet.source_label).toMatch(/^Local Government Boundary Commission for England/);
  });

  it("keeps both sides of settled conflicts on record and separates Surrey county from Surrey Heath", () => {
    for (const gss of ["E07000042", "E07000083"]) {
      const review = audit.reviewed_gaps[gss];
      expect(records[review.slug].status).toBe("verified");
      expect(later.councils[review.slug].before.status).toBe("unverified");
      expect(later.councils[review.slug].evidence.length).toBeGreaterThanOrEqual(3);
      expect(new Set(review.evidence.map((s: { url: string }) => s.url)).size).toBeGreaterThanOrEqual(2);
    }
    expect(records.surrey.lad24cd).toBe("E10000030");
    expect(records["surrey-heath"].lad24cd).toBe("E07000214");
    expect(records["surrey-heath"].status).toBe("abolished");
    const codes = Object.values(records).map(r => r.lad24cd).filter(Boolean);
    expect(new Set(codes).size).toBe(codes.length);
  });
});
