/**
 * Keeps the publisher's node_modules at the versions in package-lock.json.
 *
 * The nightly resets its checkout to origin/main, which changes the lockfile and
 * never what is installed. On 25 December 2026 vps-main was still on satori
 * 0.26.0 with 0.63.2 on main, and merged security updates were not in use.
 *
 * `npm ci` deletes node_modules before it downloads anything, so it runs in
 * .cache/deps/next and the result is swapped in only once it is complete. Any
 * failure leaves the previous packages where they were and the run carries on.
 *
 * Node built-ins only: this has to run when node_modules is stale or missing.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Inside node_modules, so it describes that folder and goes when the folder does.
const STAMP = ".publisher-lockfile-sha256";
const TIMEOUT_MS = 10 * 60_000;

export function hostPlatform() {
  const libc = process.platform === "linux" ? (process.report.getReport().header.glibcVersionRuntime ? "glibc" : "musl") : undefined;
  return { os: process.platform, cpu: process.arch, libc };
}

/** npm's own rule for the os, cpu and libc lists in a lockfile entry. */
function allows(list, value) {
  if (!list || !value) return true;
  if (list.includes(`!${value}`)) return false;
  return list.includes(value) || list.includes("any") || list.every((item) => item.startsWith("!"));
}

/**
 * Lockfile packages this machine should have and the folder does not.
 *
 * `npm ci` exits 0 when an optional package fails to download, and the native
 * binaries behind the build and the share cards are all optional packages.
 */
export function missingPackages(lock, modules, host = hostPlatform()) {
  return Object.entries(lock.packages)
    .filter(([path, entry]) => {
      if (!path.startsWith("node_modules/") || entry.link) return false;
      // An optional package with no platform limit may rightly be left out.
      if (entry.optional && !entry.os && !entry.cpu && !entry.libc) return false;
      if (!allows(entry.os, host.os) || !allows(entry.cpu, host.cpu) || !allows(entry.libc, host.libc)) return false;
      const manifest = join(modules, path.slice("node_modules/".length), "package.json");
      return !existsSync(manifest) || JSON.parse(readFileSync(manifest, "utf8")).version !== entry.version;
    })
    .map(([path]) => path);
}

function installedHash(modules) {
  try {
    return readFileSync(join(modules, STAMP), "utf8").trim();
  } catch {
    return null;
  }
}

/** Moves the new folder into place, keeping the old one in .cache/deps/previous. */
function swap(root, next) {
  const live = join(root, "node_modules");
  const previous = join(root, ".cache", "deps", "previous");
  rmSync(previous, { recursive: true, force: true });
  mkdirSync(previous, { recursive: true });
  const kept = join(previous, "node_modules");
  // lstat, because on vps-main node_modules began as a link into another
  // checkout. The link is what moves; the folder it points to is left alone.
  const had = lstatSync(live, { throwIfNoEntry: false }) !== undefined;
  if (had) renameSync(live, kept);
  try {
    renameSync(join(next, "node_modules"), live);
  } catch (error) {
    if (had) renameSync(kept, live);
    throw error;
  }
}

/**
 * Installs only when the lockfile differs from what is installed. Never throws:
 * returns "unchanged", "installed" or "failed", and logs a line saying which.
 */
export function installPackages({ root, run = spawnSync, host = hostPlatform(), log = console.log }) {
  const next = join(root, ".cache", "deps", "next");
  try {
    const lockText = readFileSync(join(root, "package-lock.json"), "utf8");
    const hash = createHash("sha256").update(lockText).digest("hex");
    if (installedHash(join(root, "node_modules")) === hash) {
      log("Packages: package-lock.json unchanged, nothing to install.");
      return "unchanged";
    }
    log("Packages: package-lock.json differs from what is installed, installing.");
    const started = Date.now();
    rmSync(next, { recursive: true, force: true });
    mkdirSync(next, { recursive: true });
    for (const file of ["package.json", "package-lock.json", ".npmrc"]) {
      if (existsSync(join(root, file))) copyFileSync(join(root, file), join(next, file));
    }
    // --include=dev: the build and the tests are devDependencies, so a
    // NODE_ENV=production in the environment must not leave them out.
    const result = run("npm", ["ci", "--include=dev", "--no-audit", "--no-fund", "--prefer-offline"], {
      cwd: next,
      stdio: "inherit",
      timeout: TIMEOUT_MS,
    });
    if (result.status !== 0) {
      throw new Error(`npm ci failed (${result.error?.code ?? result.signal ?? `exit ${result.status}`})`);
    }
    const missing = missingPackages(JSON.parse(lockText), join(next, "node_modules"), host);
    if (missing.length) {
      throw new Error(`npm ci left out ${missing.length} package(s), such as ${missing.slice(0, 3).join(", ")}`);
    }
    writeFileSync(join(next, "node_modules", STAMP), `${hash}\n`);
    swap(root, next);
    log(`Packages: installed from package-lock.json in ${Math.round((Date.now() - started) / 1000)}s.`);
    return "installed";
  } catch (error) {
    log(`! Packages: install failed: ${error.message}. Publishing with the previous packages.`);
    return "failed";
  } finally {
    try {
      rmSync(next, { recursive: true, force: true });
    } catch (error) {
      log(`! Packages: could not remove ${next}: ${error.message}`);
    }
  }
}
