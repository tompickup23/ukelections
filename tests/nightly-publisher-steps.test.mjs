import { afterEach, describe, expect, it } from "vitest";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hostPlatform, installPackages } from "../scripts/lib/publisher-packages.mjs";

// In the publishing gate, so it reads the script and works in throwaway folders,
// never on the repository's data or packages. A fault in the tally or barometer
// data must never fail this file and hold back the polling release.
it("installs packages first, then rebuilds the tally and the barometer as soft steps before the gate and build", () => {
  const src = readFileSync("scripts/publish-polling-update.mjs", "utf8");
  const at = [
    "installPackages({ root: ROOT })",
    'await import("./lib/discovery-manifest.mjs")',
    'step("Refresh source-linked Westminster polling and GE outputs"',
    'softStep("Refresh local by-election contest files"',
    'softStep("Rebuild the council by-election tally", "node", ["scripts/nightly-byelection-tally.mjs"]',
    'softStep("Rebuild the by-election barometer", "node", ["scripts/nightly-byelection-barometer.mjs"]',
    'step("Run polling publication tests"',
    'step("Build static site"',
  ].map((call) => src.indexOf(call));
  expect(at).not.toContain(-1);
  expect(at).toEqual([...at].sort((a, b) => a - b));
  // A static import of these would load the old parse5 before the install step ran.
  expect(src).not.toMatch(/^import .*(discovery-manifest|indexnow-submit)/m);
});

describe("the package install step", () => {
  const host = hostPlatform();
  const made = [];
  afterEach(() => made.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

  const addPackage = (modules, name, version) => {
    mkdirSync(join(modules, name), { recursive: true });
    writeFileSync(join(modules, name, "package.json"), JSON.stringify({ name, version }));
  };
  const versionIn = (modules) => JSON.parse(readFileSync(join(modules, "thing", "package.json"), "utf8")).version;

  // A lockfile with one plain package, one native binary for this machine and one for another.
  const writeLock = (root, version) => {
    writeFileSync(join(root, "package.json"), JSON.stringify({ name: "fixture", version: "1.0.0" }));
    const packages = {
      "": {},
      "node_modules/thing": { version },
      "node_modules/thing-native": { version, optional: true, os: [host.os], cpu: [host.cpu] },
      "node_modules/thing-elsewhere": { version, optional: true, os: ["aix"] },
    };
    writeFileSync(join(root, "package-lock.json"), JSON.stringify({ lockfileVersion: 3, packages }));
  };

  /** A checkout with 0.9.0 installed and a lockfile asking for `version`. */
  const checkout = (version) => {
    const root = mkdtempSync(join(tmpdir(), "uke-packages-"));
    made.push(root);
    writeLock(root, version);
    addPackage(join(root, "node_modules"), "thing", "0.9.0");
    return root;
  };

  /** Stands in for npm: fills cwd/node_modules from the lockfile there. */
  const fakeNpm = ({ status = 0, leaveOut = [] } = {}) => {
    const calls = [];
    const run = (command, args, { cwd }) => {
      calls.push({ command, args, cwd });
      const { packages } = JSON.parse(readFileSync(join(cwd, "package-lock.json"), "utf8"));
      for (const [path, entry] of Object.entries(packages)) {
        const name = path.replace("node_modules/", "");
        if (name && name !== "thing-elsewhere" && !leaveOut.includes(name)) addPackage(join(cwd, "node_modules"), name, entry.version);
      }
      return { status };
    };
    return { run, calls };
  };

  const install = (root, npm, lines = []) => installPackages({ root, run: npm.run, log: (line) => lines.push(line) });

  it("changed lockfile: installs beside the live folder, swaps it in and keeps the old one", () => {
    const root = checkout("1.0.0");
    const npm = fakeNpm();
    expect(install(root, npm)).toBe("installed");
    expect(npm.calls).toHaveLength(1);
    expect(npm.calls[0].args.slice(0, 2)).toEqual(["ci", "--include=dev"]);
    expect(npm.calls[0].cwd).toBe(join(root, ".cache", "deps", "next"));
    expect(versionIn(join(root, "node_modules"))).toBe("1.0.0");
    expect(versionIn(join(root, ".cache", "deps", "previous", "node_modules"))).toBe("0.9.0");
    expect(existsSync(join(root, ".cache", "deps", "next"))).toBe(false);

    writeLock(root, "2.0.0");
    expect(install(root, npm)).toBe("installed");
    expect(versionIn(join(root, "node_modules"))).toBe("2.0.0");
    expect(versionIn(join(root, ".cache", "deps", "previous", "node_modules"))).toBe("1.0.0");
  });

  it("unchanged lockfile: does not run npm", () => {
    const root = checkout("1.0.0");
    const npm = fakeNpm();
    install(root, npm);
    const lines = [];
    expect(install(root, npm, lines)).toBe("unchanged");
    expect(npm.calls).toHaveLength(1);
    expect(lines).toEqual(["Packages: package-lock.json unchanged, nothing to install."]);
  });

  it("failed install: keeps the previous packages, warns and tries again next run", () => {
    const root = checkout("1.0.0");
    const lines = [];
    expect(install(root, fakeNpm({ status: 1 }), lines)).toBe("failed");
    expect(versionIn(join(root, "node_modules"))).toBe("0.9.0");
    expect(lines.at(-1)).toBe("! Packages: install failed: npm ci failed (exit 1). Publishing with the previous packages.");
    expect(existsSync(join(root, ".cache", "deps", "next"))).toBe(false);
    expect(install(root, fakeNpm())).toBe("installed");
  });

  it("does not use an install that npm calls a success but that lacks a native binary", () => {
    const root = checkout("1.0.0");
    const lines = [];
    expect(install(root, fakeNpm({ leaveOut: ["thing-native"] }), lines)).toBe("failed");
    expect(versionIn(join(root, "node_modules"))).toBe("0.9.0");
    expect(lines.at(-1)).toContain("left out 1 package(s), such as node_modules/thing-native");
  });

  it("replaces a linked node_modules with its own folder and leaves the linked one alone", () => {
    const root = checkout("1.0.0");
    const shared = mkdtempSync(join(tmpdir(), "uke-packages-shared-"));
    made.push(shared);
    addPackage(shared, "thing", "0.9.0");
    rmSync(join(root, "node_modules"), { recursive: true });
    symlinkSync(shared, join(root, "node_modules"), "dir");
    install(root, fakeNpm());
    writeLock(root, "2.0.0");
    install(root, fakeNpm());
    expect(lstatSync(join(root, "node_modules")).isSymbolicLink()).toBe(false);
    expect(versionIn(join(root, "node_modules"))).toBe("2.0.0");
    expect(versionIn(shared)).toBe("0.9.0");
  });
});
