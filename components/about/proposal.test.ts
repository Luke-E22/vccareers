import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { COUNTY_PROPOSAL_PATH, hasCountyProposal } from "./proposal";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "vcc-proposal-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("hasCountyProposal", () => {
  it("is the public/county-proposal.pdf path the Button links to", () => {
    expect(COUNTY_PROPOSAL_PATH).toBe("/county-proposal.pdf");
  });

  it("is false when the file is missing", () => {
    expect(hasCountyProposal(dir)).toBe(false);
  });

  it("is true when a non-empty PDF is there", () => {
    writeFileSync(path.join(dir, "county-proposal.pdf"), "%PDF-1.7\n");
    expect(hasCountyProposal(dir)).toBe(true);
  });

  it("is false for an empty file, so a placeholder never gets a Button", () => {
    writeFileSync(path.join(dir, "county-proposal.pdf"), "");
    expect(hasCountyProposal(dir)).toBe(false);
  });

  it("is false when the path is a folder", () => {
    mkdirSync(path.join(dir, "county-proposal.pdf"));
    expect(hasCountyProposal(dir)).toBe(false);
  });

  it("is false when the public folder itself is missing", () => {
    expect(hasCountyProposal(path.join(dir, "nope"))).toBe(false);
  });

  it("matches the repo today: public/county-proposal.pdf is not written yet", async () => {
    const { existsSync } = await import("node:fs");
    const real = path.join(process.cwd(), "public", "county-proposal.pdf");
    expect(hasCountyProposal()).toBe(existsSync(real));
  });
});
