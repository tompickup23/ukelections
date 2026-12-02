// Democracy Club's candidates API has required a token since late November
// 2026: an unauthenticated request answers 401. The token comes from the
// profile page of a free account on candidates.democracyclub.org.uk.
//
// It is read from DC_API_TOKEN, or failing that from the first line of
// ~/.config/ukelections/dc-api-token, so the nightly on vps-main can pick it up
// from a file without anyone editing the crontab. It is only ever sent to the
// candidates host: several callers use one fetch helper for council websites
// and the Every Election API too, and none of those should see it.

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

export const DC_TOKEN_HOST = "candidates.democracyclub.org.uk";
export const DC_TOKEN_FILE = path.join(homedir(), ".config", "ukelections", "dc-api-token");

let cached;

export function dcApiToken({ env = process.env, tokenFile = DC_TOKEN_FILE } = {}) {
  const fromEnv = (env.DC_API_TOKEN || "").trim();
  if (fromEnv) return fromEnv;
  try {
    if (tokenFile && existsSync(tokenFile)) {
      return readFileSync(tokenFile, "utf8").split(/\r?\n/)[0].trim();
    }
  } catch {
    // An unreadable file is the same as no token: the caller gets a 401 and
    // reports it, which says more than a crash here would.
  }
  return "";
}

// Headers to merge into a request for `url`. Empty for any other host, for a
// URL that will not parse, and when no token is configured.
export function dcAuthHeaders(url, options) {
  let host;
  try {
    host = new URL(url).hostname;
  } catch {
    return {};
  }
  if (host !== DC_TOKEN_HOST) return {};
  const token = options ? dcApiToken(options) : (cached ??= dcApiToken());
  return token ? { Authorization: `Token ${token}` } : {};
}
