/**
 * School codes in seed mode. Every school here is fictional test data written to a temp folder;
 * the real data/ has no school-codes.json, so no code resolves until an admin adds schools.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/env")>()), hasSupabase: false }));

import { normalizeSchoolCode } from "@/lib/quiz/school-code";
import { SEED_SCHOOL_CODES_FILE, findActiveSchool, getActiveSchool, readSeedSchoolCodes } from "./schools";

const tempDirs: string[] = [];
function dataDir(contents?: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vcc-schools-"));
  tempDirs.push(dir);
  if (contents !== undefined) fs.writeFileSync(path.join(dir, SEED_SCHOOL_CODES_FILE), contents);
  return dir;
}
afterAll(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
});

const FIXTURE = JSON.stringify([
  { code: "example-high", school_name: "Example High School", district: "Example Unified", active: true },
  { code: "sample-middle", school_name: "Sample Middle School", district: null, active: false },
  { code: "Bad Code", school_name: "Not A Slug", active: true },
  { code: "no-name", school_name: "", active: true },
]);

describe("normalizeSchoolCode", () => {
  it("accepts slugs, trimming and lowercasing", () => {
    expect(normalizeSchoolCode("example-high")).toBe("example-high");
    expect(normalizeSchoolCode("  Example-High ")).toBe("example-high");
  });

  it("rejects anything that cannot be a code", () => {
    for (const raw of ["", " ", "a b", "../etc", "-x", "x-", "x--y", "x_y", "é", "a".repeat(65), null, undefined, 3]) {
      expect(normalizeSchoolCode(raw), String(raw)).toBeNull();
    }
  });
});

describe("seed school codes", () => {
  it("a missing file means no codes", () => {
    expect(readSeedSchoolCodes(dataDir())).toEqual([]);
  });

  it("invalid JSON or a non-array means no codes", () => {
    expect(readSeedSchoolCodes(dataDir("{not json"))).toEqual([]);
    expect(readSeedSchoolCodes(dataDir('{"code":"x"}'))).toEqual([]);
  });

  it("keeps valid rows and leaves out rows with a bad code or no name", () => {
    const rows = readSeedSchoolCodes(dataDir(FIXTURE));
    expect(rows.map((r) => r.code)).toEqual(["example-high", "sample-middle"]);
  });

  it("only active codes resolve, with the public fields", () => {
    const rows = readSeedSchoolCodes(dataDir(FIXTURE));
    expect(findActiveSchool(rows, "example-high")).toEqual({
      code: "example-high",
      schoolName: "Example High School",
      district: "Example Unified",
    });
    expect(findActiveSchool(rows, "sample-middle")).toBeNull();
    expect(findActiveSchool(rows, "unknown-code")).toBeNull();
  });
});

describe("getActiveSchool in seed mode", () => {
  it("returns null for malformed codes", async () => {
    for (const raw of ["", "Bad Code", "../x", null, undefined]) expect(await getActiveSchool(raw)).toBeNull();
  });

  const realFile = path.join(process.cwd(), "data", SEED_SCHOOL_CODES_FILE);
  it.skipIf(fs.existsSync(realFile))("returns null for every code while data/ has no school-codes.json", async () => {
    expect(await getActiveSchool("oxnard-high")).toBeNull();
    expect(await getActiveSchool("unknown-code")).toBeNull();
  });
});
