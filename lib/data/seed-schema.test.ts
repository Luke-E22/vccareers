/**
 * The seed rules reject what they should, on fictional fixture files (lib/data/test-fixtures.ts).
 */
import { describe, expect, it } from "vitest";
import { parseSeedFiles, type RawSeedFiles } from "./seed-load";
import { formatIssue } from "./seed-schema";
import { canonicalCity, emailDomainFromWebsite, parseCities, slugify, withScheme } from "./sweep";
import { FIXTURE_SWEEP_ROWS, fixtureCareerType, fixtureFiles, sweepCsv } from "./test-fixtures";

const errors = (files: RawSeedFiles) =>
  parseSeedFiles(files).issues.filter((i) => i.level === "error").map(formatIssue);

describe("fixture files", () => {
  it("are valid", () => {
    const data = parseSeedFiles(fixtureFiles());
    expect(data.issues.filter((i) => i.level === "error").map(formatIssue)).toEqual([]);
    expect(data.careerTypes.map((c) => c.slug)).toEqual(["example-assistant", "example-draft", "example-machinist"]);
    expect(data.employers).toHaveLength(6);
    expect(data.confirms).toEqual([{ file: "members.json", text: "[CONFIRM: fixture question]" }]);
  });
});

describe("career type rules", () => {
  const withCareer = (overrides: Record<string, unknown>) =>
    fixtureFiles({ careerTypes: [fixtureCareerType("example-machinist", overrides)], links: "employer_slug,career_type_slug,note,source_url" });

  it.each([
    ["a 160-character summary", { summary: "x".repeat(160) }, "summary: must be under 160 characters"],
    ["pay without a source", { median_pay_annual: 50000 }, "pay figures need pay_source"],
    ["pay without an as-of date", { entry_pay_annual: 40000, pay_source: "Test" }, "pay figures need pay_as_of"],
    ["openings without a source", { openings_annual: 12, openings_as_of: "2023-01-01" }, "openings_annual needs openings_source"],
    ["a non-ISO as-of date", { openings_annual: 12, openings_source: "Test", openings_as_of: "2023" }, "ISO date"],
    ["riasec without a source", { riasec_source: null }, "riasec needs riasec_source"],
    ["published without riasec", { riasec: null, riasec_source: null }, "a published career type needs riasec"],
    ["published with 2 steps", { pathway_steps: [{ position: 1, title: "A" }, { position: 2, title: "B" }] }, "3 or more pathway steps"],
    [
      "a gap in step positions",
      { pathway_steps: [{ position: 1, title: "A" }, { position: 2, title: "B" }, { position: 4, title: "C" }] },
      "positions must be 1 to 3",
    ],
    ["an unknown industry", { industry: "space-mining" }, 'unknown industry "space-mining"'],
    [
      "an unknown institution",
      { pathway_steps: [{ position: 1, title: "A", institution: "nowhere-college" }, { position: 2, title: "B" }, { position: 3, title: "C" }] },
      'unknown institution "nowhere-college"',
    ],
    ["an unknown related slug", { related_slugs: ["not-a-career"] }, 'unknown career type "not-a-career"'],
    ["a bad enum", { setting: "spaceship" }, "setting"],
    ["riasec over 7", { riasec: { r: 8, i: 1, a: 1, s: 1, e: 1, c: 1 } }, "riasec.r"],
    [
      "an unsourced cost",
      { pathway_steps: [{ position: 1, title: "A", cost_text: "$100" }, { position: 2, title: "B" }, { position: 3, title: "C" }] },
      "must be sourced",
    ],
    ["in_demand without a basis", { in_demand: true }, "in_demand needs in_demand_basis"],
  ])("rejects %s", (_label, overrides, message) => {
    const found = errors(withCareer(overrides));
    expect(found.some((e) => e.includes(message)), found.join("\n")).toBe(true);
  });

  it("lets an unpublished draft skip riasec and steps", () => {
    expect(errors(withCareer({ published: false, riasec: null, riasec_source: null, pathway_steps: [] }))).toEqual([]);
  });

  it("excludes a broken file and keeps the rest", () => {
    const files = fixtureFiles();
    files.careerTypes[0] = { name: files.careerTypes[0]!.name, text: "{ not json" };
    const data = parseSeedFiles(files);
    expect(data.careerTypes.map((c) => c.slug)).toEqual(["example-assistant", "example-draft"]);
    expect(data.careerTypes.length).toBe(2);
  });

  it("requires the file name to match the slug", () => {
    const files = fixtureFiles();
    files.careerTypes[0] = { ...files.careerTypes[0]!, name: "career-types/wrong-name.json" };
    expect(errors(files).some((e) => e.includes("file must be named"))).toBe(true);
  });

  it("accepts institutions added in new_institutions", () => {
    const files = fixtureFiles({
      careerTypes: [
        fixtureCareerType("example-machinist", {
          pathway_steps: [{ position: 1, title: "A", institution: "example-academy" }, { position: 2, title: "B" }, { position: 3, title: "C" }],
          new_institutions: [
            { slug: "example-academy", name: "Example Academy", type: "training_provider", city: "Oxnard", url: null, source_url: "https://academy.example.org/" },
          ],
        }),
      ],
      links: "employer_slug,career_type_slug,note,source_url",
    });
    const data = parseSeedFiles(files);
    expect(data.issues.filter((i) => i.level === "error")).toEqual([]);
    expect(data.institutions.map((i) => i.slug)).toContain("example-academy");
  });
});

describe("sweep CSV rules", () => {
  it("derives slug, email domain, canonical cities and region, and the publish rule", () => {
    const data = parseSeedFiles(fixtureFiles());
    const derived = data.employers.find((e) => e.name === "Example Derived Slug, Inc.");
    expect(derived).toMatchObject({
      slug: "example-derived-slug-inc",
      website: "https://example.net",
      email_domain: "example.net",
      cities: ["Moorpark", "Newbury Park"],
      region: ["east"],
      published: true,
    });
    const machining = data.employers.find((e) => e.slug === "example-machining");
    expect(machining?.email_domain).toBe("example.com");
    const noWebsite = data.employers.find((e) => e.slug === "example-no-website");
    expect(noWebsite).toMatchObject({ published: false, missing: ["website"] });
  });

  it.each([
    ["no source_url", (row: string) => row.replace(",https://example.com/source,", ",,"), "source_url"],
    ["a bad size", (row: string) => row.replace(",250-999,", ",huge,"), "size"],
    ["a bad sector", (row: string) => row.replace(",private,", ",secret,"), "sector"],
    ["an unknown industry", (row: string) => row.replace(",manufacturing,", ",space-mining,"), "unknown industry"],
    ["a priority of 4", (row: string) => row.replace(",1,,,,,", ",4,,,,,"), "priority"],
    ["a 160-character summary", (row: string) => row.replace("Test fixture: makes test parts in Oxnard.", "x".repeat(160)), "under 160"],
  ])("rejects a row with %s and keeps the others", (_label, edit, message) => {
    const sweep = { ...FIXTURE_SWEEP_ROWS, "example-machining": edit(FIXTURE_SWEEP_ROWS["example-machining"]!) };
    const data = parseSeedFiles(fixtureFiles({ sweep }));
    expect(data.employers.map((e) => e.slug)).not.toContain("example-machining");
    expect(data.employers.length).toBe(5);
    expect(data.rejectedSweepRows.map((r) => r.slug)).toEqual(["example-machining"]);
    expect(data.issues.some((i) => i.level === "error" && i.file === "employers-sweep.csv" && `${i.path} ${i.message}`.includes(message))).toBe(true);
  });

  it("rejects a duplicate slug", () => {
    const sweep = { ...FIXTURE_SWEEP_ROWS, again: FIXTURE_SWEEP_ROWS["example-machining"]! };
    expect(errors(fixtureFiles({ sweep })).some((e) => e.includes('duplicate slug "example-machining"'))).toBe(true);
  });

  it("warns, without rejecting, on a city outside lib/geo.ts", () => {
    const sweep = { ...FIXTURE_SWEEP_ROWS, "example-simi-shop": FIXTURE_SWEEP_ROWS["example-simi-shop"]!.replace(",Simi Valley,Test", ",Simi Valley;Los Angeles,Test") };
    const data = parseSeedFiles(fixtureFiles({ sweep }));
    expect(data.employers.find((e) => e.slug === "example-simi-shop")?.region).toEqual(["east"]);
    expect(data.issues.some((i) => i.level === "warning" && i.message.includes("Los Angeles"))).toBe(true);
  });

  it("accepts the optional provenance columns, collects their [CONFIRM] items and never imports them", () => {
    const files = fixtureFiles();
    const [head = "", ...rows] = sweepCsv().trimEnd().split("\n");
    files.sweep = {
      name: "employers-sweep.csv",
      text: [
        `${head},summary_sources,confirm`,
        ...rows.map((r, i) => (i === 0 ? `${r},https://example.com/a;https://example.com/b,[CONFIRM: fixture sweep question]` : `${r},,`)),
      ].join("\n"),
    };
    files.employerCareerTypes = {
      name: "employer-career-types.csv",
      text: [
        "employer_slug,career_type_slug,note,source_url,evidence,confirm",
        "example-machining,example-machinist,Test note,https://example.com/source,Test posting seen 2026-10-27,[CONFIRM: fixture link question]",
        "sample-clinic,example-assistant,,https://example.com/source,,",
      ].join("\n"),
    };
    const data = parseSeedFiles(files);
    expect(data.issues.filter((i) => i.level === "error").map(formatIssue)).toEqual([]);
    expect(data.issues.some((i) => i.message.includes("unknown columns"))).toBe(false);
    expect(data.confirms.map((c) => c.text)).toEqual(
      expect.arrayContaining(["[CONFIRM: fixture sweep question]", "[CONFIRM: fixture link question]"]),
    );
    expect(data.employers[0]).not.toHaveProperty("summary_sources");
    expect(data.employerCareerTypes[0]).not.toHaveProperty("evidence");
    expect(data.employerCareerTypes[0]?.note).toBe("Test note");
    const warnings = data.issues.filter((i) => i.level === "warning").map(formatIssue);
    expect(warnings).toEqual(["warning employer-career-types.csv line 3: no evidence: name the posting or job class seen at source_url and the date"]);
  });

  it("warns about other unknown columns and malformed provenance cells", () => {
    const files = fixtureFiles();
    const [head = "", first = ""] = sweepCsv().trimEnd().split("\n");
    files.sweep = { name: "employers-sweep.csv", text: `${head},summary_sources,confirm,mystery\n${first},not-a-url,a question,x\n` };
    const warnings = parseSeedFiles(files).issues.filter((i) => i.level === "warning").map((i) => i.message);
    expect(warnings).toEqual(
      expect.arrayContaining([
        "unknown columns mystery (ignored)",
        '"not-a-url" is not an http(s) URL',
        'should hold only "[CONFIRM: question]" items',
      ]),
    );
  });

  it("rejects a file with a missing header column", () => {
    const files = fixtureFiles();
    files.sweep = { name: "employers-sweep.csv", text: "slug,name\nx,Y\n" };
    const data = parseSeedFiles(files);
    expect(data.employers).toEqual([]);
    expect(errors(files).some((e) => e.includes("header is missing"))).toBe(true);
  });
});

describe("links, members, featured and profiles", () => {
  it("caps an employer at 10 career types and reports the rest", () => {
    const slugs = Array.from({ length: 12 }, (_, i) => `example-type-${i + 1}`);
    const files = fixtureFiles({
      careerTypes: slugs.map((s) => fixtureCareerType(s)),
      links: ["employer_slug,career_type_slug,note,source_url", ...slugs.map((s) => `example-machining,${s},,https://example.com/source`)].join("\n"),
    });
    const data = parseSeedFiles(files);
    expect(data.employerCareerTypes).toHaveLength(10);
    expect(errors(files).filter((e) => e.includes("SPEC 7 maximum"))).toHaveLength(2);
  });

  it("rejects links, members and featured rows that name unknown slugs", () => {
    const files = fixtureFiles({
      links: "employer_slug,career_type_slug,note,source_url\nnobody,example-machinist,,\nexample-machining,not-a-type,,",
      members: [{ employer_slug: "nobody", tier: "monthly", status: "active" }],
      featured: [{ employer_slug: "nobody", status: "active", weight: 1, notes: null }],
      profiles: {},
    });
    const found = errors(files);
    expect(found.some((e) => e.includes('unknown employer "nobody"'))).toBe(true);
    expect(found.some((e) => e.includes('unknown career type "not-a-type"'))).toBe(true);
    expect(found.some((e) => e.startsWith("ERROR members.json"))).toBe(true);
    expect(found.some((e) => e.startsWith("ERROR featured.json"))).toBe(true);
  });

  it("needs sources for member profile facts, and a membership", () => {
    const found = errors(
      fixtureFiles({
        profiles: {
          "sample-clinic": { description: "Unsourced.", careers_url: null, logo_url: null, sources: [] },
          "example-machining": { description: "Not a member.", sources: ["https://example.com/"] },
        },
      }),
    );
    expect(found.some((e) => e.includes("sample-clinic") && e.includes("at least one source"))).toBe(true);
    expect(found.some((e) => e.includes("profiles are for members only"))).toBe(true);
  });

  it("lists missing files instead of failing on them", () => {
    const files = fixtureFiles();
    files.sweep = null;
    files.memberProfiles = null;
    const data = parseSeedFiles(files);
    expect(data.missingFiles).toEqual(["employers-sweep.csv", "member-profiles.json"]);
    // Links and members are not checked against a sweep that does not exist yet.
    expect(data.issues.filter((i) => i.level === "error")).toEqual([]);
  });
});

describe("sweep helpers", () => {
  it("slugify", () => {
    expect(slugify("Haas Automation, Inc.")).toBe("haas-automation-inc");
    expect(slugify("Dignity Health St. John's")).toBe("dignity-health-st-johns");
    expect(slugify("Procter & Gamble")).toBe("procter-and-gamble");
    expect(slugify("Café Ojai")).toBe("cafe-ojai");
  });

  it("emailDomainFromWebsite strips www. and paths", () => {
    expect(emailDomainFromWebsite("https://www.haascnc.com")).toBe("haascnc.com");
    expect(emailDomainFromWebsite("https://www.dignityhealth.org/central-coast/x")).toBe("dignityhealth.org");
    expect(emailDomainFromWebsite("toaks.gov")).toBe("toaks.gov");
    expect(emailDomainFromWebsite(null)).toBeNull();
  });

  it("canonical cities", () => {
    expect(canonicalCity("  port   hueneme ")).toBe("Port Hueneme");
    expect(canonicalCity("San Buenaventura")).toBe("Ventura");
    expect(canonicalCity("newbury park")).toBe("Newbury Park");
    expect(canonicalCity("Los Angeles")).toBe("Los Angeles");
    expect(parseCities("Oxnard; oxnard;Ventura;;")).toEqual(["Oxnard", "Ventura"]);
    expect(withScheme("example.com")).toBe("https://example.com");
  });
});
