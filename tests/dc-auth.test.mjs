import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { dcApiToken, dcAuthHeaders } from "../scripts/lib/dc-auth.mjs";

const DC = "https://candidates.democracyclub.org.uk/api/next/ballots/";
const none = path.join(tmpdir(), "uke-no-such-token-file");

describe("Democracy Club API token", () => {
  it("sends the token to the candidates host", () => {
    const headers = dcAuthHeaders(DC, { env: { DC_API_TOKEN: " abc123 " }, tokenFile: none });
    expect(headers).toEqual({ Authorization: "Token abc123" });
  });

  it("never sends it anywhere else", () => {
    const options = { env: { DC_API_TOKEN: "abc123" }, tokenFile: none };
    for (const url of [
      "https://elections.democracyclub.org.uk/api/elections/",
      "https://democracy.solihull.gov.uk/mgElectionResults.aspx",
      "https://candidates.democracyclub.org.uk.example.com/api/",
      "not a url",
    ]) {
      expect(dcAuthHeaders(url, options)).toEqual({});
    }
  });

  it("sends nothing when no token is configured", () => {
    expect(dcAuthHeaders(DC, { env: {}, tokenFile: none })).toEqual({});
  });

  it("falls back to the first line of the token file", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "uke-dc-token-"));
    const file = path.join(dir, "dc-api-token");
    writeFileSync(file, "fromfile\nignored\n");
    expect(dcApiToken({ env: {}, tokenFile: file })).toBe("fromfile");
    expect(dcApiToken({ env: { DC_API_TOKEN: "fromenv" }, tokenFile: file })).toBe("fromenv");
  });
});
