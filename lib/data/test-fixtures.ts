/**
 * In-memory seed files for tests of the seed loader, the seed store and the seed scripts.
 * Everything here is fictional test data (Example and Sample names at example.com/.org): no real
 * employer, program or person, and no statistics (pay and openings are null; riasec values are
 * synthetic numbers that only exercise the rules). Real data is tested in seed-data.test.ts.
 */
import type { RawFile, RawSeedFiles } from "./seed-load";

const SYNTHETIC_RIASEC = { r: 6, i: 3, a: 1.5, s: 2, e: 2.5, c: 4 };

function step(position: number, title: string, institution: string | null = null) {
  return { position, title, body: "Test step.", duration_text: null, cost_text: null, institution, url: null, source_url: null };
}

export function fixtureCareerType(slug: string, overrides: Record<string, unknown> = {}) {
  return {
    slug,
    title: slug.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase()),
    industry: "manufacturing",
    summary: `Test summary for ${slug}.`,
    description: "Test description.",
    day_in_life: ["Test line one", "Test line two", "Test line three"],
    skills: ["Test skill one", "Test skill two", "Test skill three"],
    onet_codes: [],
    riasec: SYNTHETIC_RIASEC,
    riasec_source: "Synthetic test values",
    education_level: "certificate",
    training_years_min: null,
    training_years_max: null,
    paid_training: false,
    setting: "workshop_lab",
    schedule: "regular",
    median_pay_annual: null,
    entry_pay_annual: null,
    pay_source: null,
    pay_as_of: null,
    openings_annual: null,
    openings_source: null,
    openings_as_of: null,
    in_demand: false,
    in_demand_basis: null,
    related_slugs: [],
    published: true,
    pathway_steps: [step(1, "Take a test class", "example-college"), step(2, "Pass a test exam"), step(3, "Get a test job")],
    new_institutions: [],
    sources: [],
    confirm: [],
    ...overrides,
  };
}

const SWEEP_HEADER =
  "slug,name,website,careers_url,industry,sector,size,hq_city,cities,summary,source,source_url,priority,contact_name,contact_title,contact_email,contact_phone,outreach_notes";

/** Sweep rows keyed by slug so tests can change one and re-import. */
export const FIXTURE_SWEEP_ROWS: Record<string, string> = {
  "example-machining": `example-machining,Example Machining,https://www.example.com,https://www.example.com/jobs,manufacturing,private,250-999,Oxnard,Oxnard,Test fixture: makes test parts in Oxnard.,Fixture list,https://example.com/source,1,,,,,`,
  "sample-clinic": `sample-clinic,Sample Clinic,https://sample-clinic.example.org,,healthcare,nonprofit,50-249,Ventura,Ventura;Oxnard,Test fixture: a clinic in Ventura and Oxnard.,Fixture list,https://example.com/source,2,Test Contact,Test Title,test-contact@example.com,555-0100,fixture note`,
  "sample-lapsed-co": `sample-lapsed-co,Sample Lapsed Co,https://lapsed.example.org,,manufacturing,private,1-49,Camarillo,Camarillo,Test fixture: a lapsed member in Camarillo.,Fixture list,https://example.com/source,3,,,,,`,
  "example-simi-shop": `example-simi-shop,Example Simi Shop,https://simi.example.org,,manufacturing,private,1-49,Simi Valley,Simi Valley,Test fixture: a shop in Simi Valley.,Fixture list,https://example.com/source,3,,,,,`,
  "example-no-website": `example-no-website,Example No Website,,,healthcare,private,,Ojai,Ojai,Test fixture: no website yet.,Fixture list,https://example.com/source,3,,,,,`,
  derived: `,"Example Derived Slug, Inc.",example.net,,manufacturing,private,,Moorpark,moorpark;Newbury Park,Test fixture: no slug in the CSV.,Fixture list,https://example.com/source,,,,,,`,
};

export function sweepCsv(rows: Record<string, string> = FIXTURE_SWEEP_ROWS): string {
  return [SWEEP_HEADER, ...Object.values(rows)].join("\n") + "\n";
}

export const FIXTURE_LINKS = [
  "employer_slug,career_type_slug,note,source_url",
  "example-machining,example-machinist,Test note,https://example.com/source",
  "example-machining,example-assistant,,https://example.com/source",
  "sample-clinic,example-assistant,,https://example.com/source",
  "sample-lapsed-co,example-machinist,,https://example.com/source",
  "example-simi-shop,example-machinist,,https://example.com/source",
  "example-no-website,example-assistant,,https://example.com/source",
].join("\n");

function json(name: string, value: unknown): RawFile {
  return { name, text: JSON.stringify(value, null, 2) };
}

export interface FixtureOptions {
  careerTypes?: Record<string, unknown>[];
  sweep?: Record<string, string>;
  links?: string;
  members?: unknown[];
  featured?: unknown[];
  profiles?: Record<string, unknown>;
}

export function fixtureFiles(opts: FixtureOptions = {}): RawSeedFiles {
  const careerTypes = opts.careerTypes ?? [
    fixtureCareerType("example-machinist", { related_slugs: ["example-assistant"] }),
    fixtureCareerType("example-assistant", { industry: "healthcare", setting: "clinic_classroom", schedule: "shifts" }),
    fixtureCareerType("example-draft", {
      published: false,
      riasec: null,
      riasec_source: null,
      pathway_steps: [step(1, "Take a first draft step"), step(2, "Take a second draft step")],
    }),
  ];
  return {
    industries: json("industries.json", [
      { slug: "manufacturing", name: "Manufacturing", description: "Test.", icon: "factory", sort_order: 1 },
      { slug: "healthcare", name: "Healthcare", description: "Test.", icon: "heart-pulse", sort_order: 2 },
    ]),
    institutions: json("institutions.json", [
      {
        slug: "example-college",
        name: "Example Community College",
        type: "community_college",
        city: "Ventura",
        url: "https://college.example.edu/",
        source_url: "https://college.example.edu/",
      },
    ]),
    plan: json("career-types.plan.json", {
      career_types: careerTypes.map((ct) => ({ slug: ct.slug, title: ct.title, industry: ct.industry, soc_hint: [], curri: false })),
    }),
    careerTypes: careerTypes.map((ct) => json(`career-types/${String(ct.slug)}.json`, ct)),
    sweep: { name: "employers-sweep.csv", text: sweepCsv(opts.sweep) },
    employerCareerTypes: { name: "employer-career-types.csv", text: opts.links ?? FIXTURE_LINKS },
    members: json(
      "members.json",
      opts.members ?? [
        { employer_slug: "sample-clinic", tier: "monthly", status: "active", confirm: ["[CONFIRM: fixture question]"] },
        { employer_slug: "sample-lapsed-co", tier: "annual", status: "lapsed", confirm: [] },
      ],
    ),
    featured: json(
      "featured.json",
      opts.featured ?? [{ employer_slug: "sample-clinic", status: "active", weight: 2, notes: "Test placement" }],
    ),
    memberProfiles: json(
      "member-profiles.json",
      opts.profiles ?? {
        "sample-clinic": {
          description: "Test member description.",
          careers_url: "https://sample-clinic.example.org/careers",
          logo_url: null,
          sources: [{ label: "Test source", url: "https://example.com/source", accessed: "2026-10-27" }],
        },
      },
    ),
  };
}
