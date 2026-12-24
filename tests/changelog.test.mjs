import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { BANNED_DASHES, CATEGORIES, DEPENDENCY_REASON, buildEntries, copyProblem, keepPublished, loadCopy, londonDate } from "../scripts/build-changelog.mjs";
import { checkCopy } from "../scripts/check-changelog-copy.mjs";

const root = process.cwd();
const changelog = JSON.parse(readFileSync(path.join(root, "data/transparency/changelog.json"), "utf8"));
const { byNumber, byBranch, errors } = loadCopy(root);
const legacy = JSON.parse(readFileSync(path.join(root, "data/transparency/changelog-copy.json"), "utf8")).entries;
const entries = changelog.entries;

describe("public changelog data", () => {
  it("has entries, all dated from the backfill start", () => {
    expect(entries.length).toBeGreaterThan(50);
    for (const e of entries) {
      expect(e.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(e.date >= changelog.since).toBe(true);
      expect(Number.isNaN(Date.parse(e.merged_at))).toBe(false);
    }
  });

  it("is sorted newest first", () => {
    for (let i = 1; i < entries.length; i++) {
      expect(entries[i - 1].merged_at >= entries[i].merged_at).toBe(true);
    }
    expect(changelog.updated_at).toBe(entries[0].merged_at);
  });

  it("never dates an entry later than its merge", () => {
    for (const e of entries) {
      // The date is the UK calendar day of the merge itself, so it can be
      // neither before nor after the moment the change reached main.
      expect(e.date).toBe(londonDate(e.merged_at));
      expect(e.date <= londonDate(changelog.updated_at)).toBe(true);
    }
  });

  it("uses only the published categories and links each entry to its pull request", () => {
    const seen = new Set();
    for (const e of entries) {
      expect(CATEGORIES).toContain(e.category);
      expect(e.url).toBe(`https://github.com/tompickup23/ukelections/pull/${e.pr}`);
      expect(seen.has(e.pr)).toBe(false);
      seen.add(e.pr);
    }
  });

  it("has no banned dashes anywhere in the published text", () => {
    for (const e of entries) expect(BANNED_DASHES.test(e.summary), `#${e.pr}`).toBe(false);
  });

  it("has only usable copy, one source per pull request", () => {
    expect(errors).toEqual([]);
    for (const [name, c] of [...Object.entries(byNumber), ...Object.entries(byBranch)]) {
      expect(copyProblem(c), name).toBe(null);
    }
  });

  it("rebuilds every entry from the old copy file byte for byte", () => {
    // Entries written from one-per-PR files are named by branch, which the
    // published file does not record, so only the old file can be replayed.
    const published = entries.filter((e) => legacy[String(e.pr)]);
    const prs = published.map((e) => ({ number: e.pr, mergedAt: e.merged_at }));
    expect(published.length).toBeGreaterThan(150);
    expect(JSON.stringify(buildEntries(prs, byNumber, byBranch).entries)).toBe(JSON.stringify(published));
  });
});

describe("buildEntries", () => {
  const prs = [
    { number: 3, title: "feat: x", mergedAt: "2026-09-01T23:30:00Z" },
    { number: 2, title: "chore(deps): y", mergedAt: "2026-09-01T10:00:00Z" },
  ];

  it("dates by the UK calendar day and leaves out omitted chores", () => {
    const { entries: out, missing, problems } = buildEntries(prs, {
      3: { category: "pages", summary: "A page." },
      2: { omit: true, reason: "dependency update" },
    });
    expect(missing).toEqual([]);
    expect(problems).toEqual([]);
    expect(out).toHaveLength(1);
    // 23:30 UTC on 1 September is 00:30 on 2 September in British Summer Time.
    expect(out[0].date).toBe("2026-09-02");
  });

  it("refuses a merged pull request with no reader copy", () => {
    const { missing } = buildEntries(prs, { 3: { category: "pages", summary: "A page." } });
    expect(missing).toEqual(["#2 chore(deps): y"]);
  });

  it("refuses a dash, an unknown category or an omission without a reason", () => {
    const three = [...prs, { number: 1, title: "z", mergedAt: "2026-09-01T09:00:00Z" }];
    const { entries: out, problems } = buildEntries(three, {
      3: { category: "news", summary: "A page." },
      2: { omit: true },
      1: { category: "pages", summary: "A page — with a dash." },
    });
    expect(problems).toHaveLength(3);
    expect(out).toEqual([]);
  });
});

const pr = (number, headRefName, mergedAt, login = "someone") => ({
  number, title: `t${number}`, headRefName, mergedAt, author: { login },
});
const line = (summary) => ({ category: "pages", summary });

describe("one copy file per pull request", () => {
  it("joins a branch-named file to its PR, and a reused branch to the first without numbered copy", () => {
    const prs = [
      pr(1, "fix/a", "2026-09-01T10:00:00Z"),
      pr(2, "fix/a", "2026-09-02T10:00:00Z"),
      pr(3, "fix/a", "2026-09-03T10:00:00Z"),
    ];
    const { entries: out, missing } = buildEntries(prs, { 1: line("Old.") }, { "fix--a": line("New.") });
    expect(out.map((e) => [e.pr, e.summary])).toEqual([[2, "New."], [1, "Old."]]);
    expect(missing).toEqual(["#3 t3"]);
  });

  it("leaves a dependency bot PR out without copy, unless copy is written for it", () => {
    const prs = [pr(4, "dependabot/x", "2026-09-01T10:00:00Z", "app/dependabot")];
    const auto = buildEntries(prs, {});
    expect(auto.missing).toEqual([]);
    expect(auto.entries).toEqual([]);
    expect([...auto.omitted]).toEqual([4]);
    expect(buildEntries(prs, { 4: line("Faster pages.") }).entries).toHaveLength(1);
    expect(DEPENDENCY_REASON).toBe("dependency update, no change readers see");
  });

  it("never shortens the published list, and says when GitHub's answer is incomplete", () => {
    const prs = [pr(1, "a", "2026-09-01T10:00:00Z"), pr(2, "b", "2026-09-02T10:00:00Z")];
    const previous = buildEntries(prs, { 1: line("One."), 2: line("Two.") }).entries;

    const lostCopy = keepPublished(previous, buildEntries(prs, { 2: line("Two.") }), prs);
    expect(lostCopy.entries).toEqual(previous);
    expect(lostCopy.kept).toEqual([1]);

    const omit = buildEntries(prs, { 1: { omit: true, reason: "chore" }, 2: line("Two.") });
    expect(keepPublished(previous, omit, prs).entries.map((e) => e.pr)).toEqual([2]);

    const short = prs.slice(1);
    expect(keepPublished(previous, buildEntries(short, { 2: line("Two.") }), short).unlisted).toEqual([1]);
  });
});

describe("pull request copy check", () => {
  const base = { number: "300", headRef: "claude/x", author: "someone", added: [], byNumber: {}, byBranch: {} };
  const file = "data/transparency/changelog-copy/claude--x.json";

  it("says exactly which file to add", () => {
    expect(checkCopy(base).join()).toContain(`Add the file ${file}`);
  });

  it("passes a new branch file, a numbered entry or a dependency bot", () => {
    expect(checkCopy({ ...base, added: [file], byBranch: { "claude--x": line("A page.") } })).toEqual([]);
    expect(checkCopy({ ...base, byNumber: { 300: line("A page.") } })).toEqual([]);
    expect(checkCopy({ ...base, author: "dependabot[bot]" })).toEqual([]);
  });

  it("asks for a numbered file when the branch file was already on main", () => {
    const out = checkCopy({ ...base, byBranch: { "claude--x": line("Earlier.") } });
    expect(out.join()).toContain("changelog-copy/300.json");
  });

  it("fails unusable copy", () => {
    expect(checkCopy({ ...base, byNumber: { 300: { category: "news", summary: "x" } } })).toHaveLength(1);
  });
});
