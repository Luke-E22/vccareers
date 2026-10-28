import { describe, expect, it } from "vitest";
import { findBlocked } from "./blocked-report";

describe("findBlocked", () => {
  it("lists cached entries from blocked hosts, by URL or by final URL", () => {
    const cache = {
      refs: [],
      results: {
        "https://www.governmentjobs.com/careers/ventura/classspecs/1154190": { code: 200, file: ".cache/audit/pages/aaa" },
        "https://www.oxnard.gov/": { code: 403, file: ".cache/audit/pages/bbb" },
        "https://toaks.gov/": { code: 200, file: ".cache/audit/pages/ccc" },
        "https://toaks.gov/corecode/storage/x.pdf": { code: 200, file: ".cache/audit/pages/ddd" },
        "https://short.example/link": { code: 200, effective: "https://www.calopps.org/simi-valley", file: ".cache/audit/pages/eee" },
        "https://www.moorparkca.gov/144/Human-Resources": { code: 200, file: ".cache/audit/pages/fff" },
      },
    };
    expect(findBlocked(cache).map((b) => b.file)).toEqual([".cache/audit/pages/eee", ".cache/audit/pages/ddd", ".cache/audit/pages/aaa", ".cache/audit/pages/bbb"]);
  });

  it("accepts a plain URL list and ignores junk", () => {
    expect(findBlocked(["https://www.schooljobs.com/careers/x", "not a url", 7]).map((b) => b.url)).toEqual(["https://www.schooljobs.com/careers/x"]);
    expect(findBlocked(null)).toEqual([]);
  });
});
