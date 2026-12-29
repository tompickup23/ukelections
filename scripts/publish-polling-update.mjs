#!/usr/bin/env node
/**
 * Publish the dynamic Westminster polling update without running unrelated
 * static-source jobs. The full nightly refresh still exists for scheduled
 * model/data maintenance; this path is intentionally narrow so a missing
 * Census cache cannot block fresh, validated national polling from reaching
 * the live site.
 *
 * Usage:
 *   node scripts/publish-polling-update.mjs
 *   node scripts/publish-polling-update.mjs --no-deploy
 */

import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
// Node built-ins only above the install step: anything that loads a package is
// imported inside main(), once the packages are the ones on main.
import { installPackages } from "./lib/publisher-packages.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const noDeploy = process.argv.includes("--no-deploy");

function step(label, command, args, options = {}) {
  process.stdout.write(`\n=== [${new Date().toISOString()}] ${label} ===\n`);
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, ...options.env },
  });
  if (result.status !== 0) {
    throw new Error(`${label} failed (exit ${result.status ?? "unknown"})`);
  }
}

/**
 * A step whose failure must not strand the publication.
 *
 * The by-election contest refresh reaches two Democracy Club APIs. An outage
 * there is not a reason to withhold validated national polling from the live
 * site, which is the whole premise of this narrow publisher. So a failure here
 * warns and the run continues on whatever contest data is already committed,
 * and the freshness assertion in the gate below decides whether that data is
 * still fit to publish. Transient outage: publish anyway. Genuinely stale:
 * block. The distinction is the point; a hard step here could not make it.
 */
function softStep(label, command, args, options = {}) {
  process.stdout.write(`\n=== [${new Date().toISOString()}] ${label} ===\n`);
  const result = spawnSync(command, args, {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...process.env, ...options.env },
  });
  if (result.status !== 0) {
    process.stdout.write(
      `\n! ${label} failed (exit ${result.status ?? "unknown"}). ` +
        (options.onFail ??
          `Continuing on the contest data already committed; the freshness gate below will stop the run if it is too old.`) +
        `\n`,
    );
  }
}

function onVpsMain() {
  if (process.env.UKE_ON_VPS_MAIN === "1") return true;
  const result = spawnSync("hostname", [], { encoding: "utf8" });
  return /vps-main|hostinger|srv\d+/i.test(result.stdout || "");
}

function deploy() {
  const deploymentId = `uke-polling-${Date.now()}`;
  if (onVpsMain()) {
    const snapshot = join("/tmp", deploymentId);
    mkdirSync(snapshot, { recursive: true });
    try {
      cpSync(join(ROOT, "dist"), join(snapshot, "dist"), { recursive: true });
      step("Deploy immutable build snapshot to Cloudflare Pages", "bash", [
        "-lc",
        `set -a; . /opt/dashboard/.env; set +a; wrangler pages deploy ${join(snapshot, "dist")} --project-name ukelections --branch main --commit-dirty=true`,
      ]);
    } finally {
      // Pages holds the upload once wrangler returns. Each run left about
      // 300 MB here, and /tmp's own cleaner never caught them.
      rmSync(snapshot, { recursive: true, force: true });
    }
    return;
  }

  const remoteSnapshot = `/tmp/${deploymentId}`;
  try {
    step("Copy immutable build snapshot to vps-main", "rsync", [
      "-az",
      "dist/",
      `vps-main:${remoteSnapshot}/`,
    ]);
    step("Deploy immutable build snapshot to Cloudflare Pages", "ssh", [
      "vps-main",
      `set -a; . /opt/dashboard/.env; set +a; wrangler pages deploy ${remoteSnapshot} --project-name ukelections --branch main --commit-dirty=true`,
    ]);
  } finally {
    // A failed cleanup only leaves the snapshot behind; it must not mask the deploy result.
    const cleanup = spawnSync("ssh", ["vps-main", `rm -rf ${remoteSnapshot}`], { stdio: "inherit" });
    if (cleanup.status !== 0) {
      process.stdout.write(`\n! Could not remove ${remoteSnapshot} on vps-main (exit ${cleanup.status ?? "unknown"}).\n`);
    }
  }
}

async function main() {
  // First, so every later step runs on the versions in package-lock.json. A soft
  // step: if the install fails it warns and leaves the previous packages.
  process.stdout.write(`\n=== [${new Date().toISOString()}] Install packages if package-lock.json changed ===\n`);
  installPackages({ root: ROOT });
  const { planDiscovery, readDiscoveryState, finishDiscovery, stampDiscoveryDates } = await import("./lib/discovery-manifest.mjs");
  const { submitIndexNow } = await import("./indexnow-submit.mjs");
  step("Refresh source-linked Westminster polling and GE outputs", "node", ["scripts/ge-refresh.mjs"]);
  if (!existsSync(join(ROOT, "data/polling/current-polls.json"))) {
    throw new Error("Current poll-record audit was not written; refusing to publish an update without a run manifest");
  }
  const verificationArgs = ["scripts/verify-polling-sources.mjs"];
  if (process.env.UKE_REQUIRE_PRIMARY_POLLING === "1") verificationArgs.push("--require-primary");
  step(
    process.env.UKE_REQUIRE_PRIMARY_POLLING === "1"
      ? "Require primary-verified comparable Westminster polling"
      : "Build Westminster polling source-check ledger",
    "node",
    verificationArgs,
  );
  // Regenerate the local by-election contest files before the gate reads them.
  //
  // Each file carries its contest's status, and a contest that has polled but
  // still reads "upcoming" is a factual error on a public election page. The
  // generator ran only as phase 7f of scripts/refresh-pipeline.mjs, which no
  // cron invokes, so when this narrow publisher took over the 04:30 slot the
  // corpus quietly stopped being regenerated: by 10 September 2026 five
  // contests that polled on 3 September had been published as "upcoming" for a
  // week, while every scheduled run went green because no test in this path
  // looked. Regenerating here, and asserting freshness below, closes both ends.
  softStep("Refresh local by-election contest files", "node", ["scripts/build-local-byelections.mjs"]);
  // Record tonight's council by-election forecasts in the scoreboard ledger,
  // from the contest files this build is about to publish. A run before 07:00
  // on polling day is what makes an entry live. This checkout resets to
  // origin/main every night, so the log is kept in .cache (untracked and left
  // alone by the reset, like the discovery state) and folded back in first;
  // the Friday sweep commits it. Soft: a scoreboard problem never stops a
  // publication, and the logger refuses to write a ledger that fails its rules.
  softStep(
    "Log council by-election forecasts for the scoreboard",
    "node",
    ["scripts/scoreboard-log.mjs", "--state=.cache/scoreboard/site-forecasts.json"],
    { onFail: "Continuing; the scoreboard shows the committed ledger tonight." },
  );
  // Rebuild the count of council by-election wins, then the barometer, from the
  // contest files and results above. Both scripts refuse to write a record that
  // has lost anything and leave the committed files in place, so a missing or
  // old archive on this machine costs freshness and nothing else. The tally
  // goes first because its periods are an input to by-election summaries.
  softStep("Rebuild the council by-election tally", "node", ["scripts/nightly-byelection-tally.mjs"], {
    onFail: "Continuing; the tally shows the committed count tonight.",
  });
  softStep("Rebuild the by-election barometer", "node", ["scripts/nightly-byelection-barometer.mjs"], {
    onFail: "Continuing; the barometer shows the committed months tonight.",
  });
  // Last of the three: it adds a chance of winning for each contest the tally
  // has just counted, and never changes one already in the file.
  softStep("Add new contests to expected seats", "node", ["scripts/build-expected-seats.mjs"], {
    onFail: "Continuing; new contests have no expected seats tonight.",
  });
  // This is a narrowly-scoped publisher. Its gate covers the refreshed
  // aggregate and model-input contract, plus the by-election contest freshness
  // this path now owns because nothing else runs often enough to. The separate
  // broad pipeline still owns the static-data tests.
  step("Run polling publication tests", "npm", ["run", "test:polling-publish", "--silent"]);
  step("Build static site", "npm", ["run", "build"], { env: { BUILD_OG: "1" } });
  step("Run rendered-site gate", "node", ["scripts/audit-seo.mjs", "dist"]);
  const stateFile = join(ROOT, ".cache/discovery/deployed.json");
  const discovery = planDiscovery(join(ROOT, "dist"), readDiscoveryState(stateFile));
  console.log(`Discovery: ${discovery.changed.length} changed pages${discovery.baselineOnly ? "; baseline only" : ""}.`);
  // Sitemap lastmod, by-election page update dates and RSS pubDate come from the ledger, never the build
  // clock: a route is dated by the run that first deployed its current
  // content, and left undated where the ledger has no such record.
  stampDiscoveryDates(join(ROOT, "dist"), discovery);
  if (noDeploy) {
    process.stdout.write("\n(no deploy requested)\n");
  } else {
    deploy();
    try {
      const notification = await finishDiscovery({
        plan: discovery, stateFile, enabled: process.env.INDEXNOW_SUBMIT === "1",
        submit: async (urls, expectedHashes) => {
          const file = join(ROOT, ".cache/discovery/pending-urls.json");
          writeFileSync(file, JSON.stringify(urls));
          return submitIndexNow({ args: ["--file", file], expectedHashes });
        },
      });
      if (notification.reason) console.warn(`Discovery pending: ${notification.reason}`);
    } catch (error) {
      console.warn(`Deployment succeeded; discovery state could not be saved: ${error.message}`);
    }
  }
  process.stdout.write("\n✓ Polling publication path complete.\n");
}

main().catch((error) => {
  process.stderr.write(`\n✗ Polling publication path failed: ${error.message}\n`);
  process.exit(1);
});
