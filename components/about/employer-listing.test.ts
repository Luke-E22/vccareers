import { describe, expect, it } from "vitest";
import { employerListingLine } from "./employer-listing";

describe("employerListingLine (audit A12)", () => {
  it("carries the live count and claims no more than the data", () => {
    expect(employerListingLine(20)).toBe("We are listing employers across the county from public sources, 20 so far, and adding more.");
    expect(employerListingLine(1437)).toContain("1,437 so far");
    expect(employerListingLine(20)).not.toMatch(/every employer/i);
  });

  it("leaves the number out when the count is not available", () => {
    for (const n of [null, 0, 2.5]) {
      expect(employerListingLine(n)).toBe("We are listing employers across the county from public sources, and adding more.");
    }
  });
});
