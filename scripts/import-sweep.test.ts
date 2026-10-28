/**
 * The sweep importer (employers + employer_career_types) on a fresh PGlite with the real
 * migrations: idempotent, never downgrades or edits a member, lapsed or hidden employer, fills
 * outreach blanks without overwriting admin edits, and reports unpublished rows.
 */
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseSeedFiles } from "@/lib/data/seed-load";
import { FIXTURE_SWEEP_ROWS, fixtureCareerType, fixtureFiles, type FixtureOptions } from "@/lib/data/test-fixtures";
import { createTestDb } from "../supabase/tests/db";
import { buildSeedPlan, type SeedPlan } from "./lib/plan";
import { unpublishedReport } from "./lib/report";
import { runSeed, runSweepImport } from "./lib/run";
import { duplicates, serviceExecutor, stepOf, tableCounts, writes } from "./lib/test-db";

function planFor(opts: FixtureOptions = {}): SeedPlan {
  return buildSeedPlan(parseSeedFiles(fixtureFiles(opts)));
}

/** Industries, institutions, career types and steps only: what import:sweep expects to exist. */
function referenceOnly(plan: SeedPlan): SeedPlan {
  return { ...plan, employers: [], employerCareerTypes: [], memberProfiles: [], memberships: [], featured: [] };
}

type EmployerState = {
  slug: string;
  status: string;
  summary: string | null;
  website: string | null;
  careers_url: string | null;
  claimed_at: Date | null;
  contact_name: string | null;
  published: boolean;
};

async function employer(db: PGlite, slug: string): Promise<EmployerState | undefined> {
  const res = await db.query<EmployerState>(
    "select slug, status, summary, website, careers_url, claimed_at, contact_name, published from public.employers where slug = $1",
    [slug],
  );
  return res.rows[0];
}

async function linkSlugs(db: PGlite, employerSlug: string): Promise<string[]> {
  const res = await db.query<{ slug: string }>(
    `select c.slug from public.employer_career_types l
       join public.employers e on e.id = l.employer_id
       join public.career_types c on c.id = l.career_type_id
      where e.slug = $1 order by c.slug`,
    [employerSlug],
  );
  return res.rows.map((r) => r.slug);
}

describe("import:sweep", () => {
  let db: PGlite;
  const plan = planFor();

  beforeAll(async () => {
    db = await createTestDb();
    await runSeed(referenceOnly(plan), serviceExecutor(db));
  }, 60_000);

  afterAll(async () => {
    await db.close();
  });

  it("refuses to run before industries and career types are seeded", async () => {
    const empty = await createTestDb();
    try {
      await expect(runSweepImport(plan, serviceExecutor(empty))).rejects.toThrow(/Run npm run seed/);
    } finally {
      await empty.close();
    }
  }, 60_000);

  it("imports the fixture CSV twice with identical results", async () => {
    const first = await runSweepImport(plan, serviceExecutor(db));
    expect(stepOf(first, "employers")).toMatchObject({ inserted: 6, updated: 0 });
    expect(stepOf(first, "employer_career_types").inserted).toBe(6);
    const once = await tableCounts(db);

    const second = await runSweepImport(plan, serviceExecutor(db));
    expect(await tableCounts(db)).toEqual(once);
    expect(await duplicates(db)).toEqual([]);
    expect(writes(second)).toBe(0);
    // members.json made Sample Clinic a member and Sample Lapsed Co lapsed on the first import.
    expect(stepOf(second, "employers")).toMatchObject({ unchanged: 4, skipped: 2 });
  });

  it("derives slug, email domain, region and published as data/README.md says", async () => {
    const rows = await db.query<{ slug: string; email_domain: string | null; region: string[]; published: boolean; status: string }>(
      "select slug, email_domain, region::text[] as region, published, status from public.employers where slug in ('example-derived-slug-inc', 'example-machining', 'example-no-website') order by slug",
    );
    expect(rows.rows).toEqual([
      { slug: "example-derived-slug-inc", email_domain: "example.net", region: ["east"], published: true, status: "basic" },
      { slug: "example-machining", email_domain: "example.com", region: ["west"], published: true, status: "basic" },
      { slug: "example-no-website", email_domain: null, region: ["santa_clara_valley"], published: false, status: "basic" },
    ]);
  });

  it("never downgrades or edits a member, lapsed or hidden employer; refreshes basic rows; admin outreach edits win", async () => {
    // A member claims Example Machining and edits the listing; admin hides Example Simi Shop and
    // edits an outreach contact on Example Derived Slug.
    await db.exec(`
      update public.employers
         set status = 'member', claimed_at = '2026-10-01T00:00:00Z', summary = 'Edited by the member.',
             careers_url = 'https://www.example.com/member-careers'
       where slug = 'example-machining';
      delete from public.employer_career_types
       where employer_id = (select id from public.employers where slug = 'example-machining')
         and career_type_id = (select id from public.career_types where slug = 'example-assistant');
      update public.employers set status = 'hidden' where slug = 'example-simi-shop';
      update public.employers set contact_name = 'Admin Contact' where slug = 'example-derived-slug-inc';
    `);

    // The next sweep changes those rows, fills a blank contact and adds a new employer.
    const sweep = {
      ...FIXTURE_SWEEP_ROWS,
      "example-machining": FIXTURE_SWEEP_ROWS["example-machining"]!.replace("Test fixture: makes test parts in Oxnard.", "Sweep summary that must not land."),
      "example-simi-shop": FIXTURE_SWEEP_ROWS["example-simi-shop"]!.replace("https://simi.example.org", "https://changed.example.org"),
      "sample-lapsed-co": FIXTURE_SWEEP_ROWS["sample-lapsed-co"]!.replace("Test fixture: a lapsed member in Camarillo.", "Sweep summary for a lapsed member."),
      derived: `,"Example Derived Slug, Inc.",example.net,,manufacturing,private,,Moorpark,moorpark;Newbury Park,Test fixture: a refreshed summary.,Fixture list,https://example.com/source,2,Sweep Contact,,,,`,
      "example-no-website": `example-no-website,Example No Website,,,healthcare,private,,Ojai,Ojai,Test fixture: no website yet.,Fixture list,https://example.com/source,3,Sweep Contact Two,,,,`,
      "example-new-row": `example-new-row,Example New Row,https://new.example.org,,healthcare,public,1-49,Fillmore,Fillmore,Test fixture: a new row.,Fixture list,https://example.com/source,3,,,,,`,
    };
    const next = planFor({ sweep });
    const report = await runSweepImport(next, serviceExecutor(db));
    expect(stepOf(report, "employers")).toMatchObject({ inserted: 1, updated: 1, skipped: 4 });

    expect(await employer(db, "example-machining")).toMatchObject({
      status: "member",
      claimed_at: new Date("2026-10-01T00:00:00Z"),
      summary: "Edited by the member.",
      careers_url: "https://www.example.com/member-careers",
    });
    expect(await linkSlugs(db, "example-machining")).toEqual(["example-machinist"]);
    expect(await employer(db, "example-simi-shop")).toMatchObject({ status: "hidden", website: "https://simi.example.org" });
    expect(await employer(db, "sample-lapsed-co")).toMatchObject({ status: "lapsed", summary: "Test fixture: a lapsed member in Camarillo." });
    expect(await employer(db, "sample-clinic")).toMatchObject({ status: "member" });
    expect(await employer(db, "example-derived-slug-inc")).toMatchObject({
      status: "basic",
      summary: "Test fixture: a refreshed summary.",
      contact_name: "Admin Contact",
    });
    expect(await employer(db, "example-no-website")).toMatchObject({ contact_name: "Sweep Contact Two", published: false });
    expect(await employer(db, "example-new-row")).toMatchObject({ status: "basic", published: true });

    // And once more: nothing left to write.
    expect(writes(await runSweepImport(next, serviceExecutor(db)))).toBe(0);
  });

  it("leaves alone a listing that became a member between the importer's read and its write", async () => {
    const sweep = {
      ...FIXTURE_SWEEP_ROWS,
      derived: `,"Example Derived Slug, Inc.",example.net,,manufacturing,private,,Moorpark,moorpark;Newbury Park,Test fixture: a racing sweep summary.,Fixture list,https://example.com/source,2,Sweep Contact,,,,`,
    };
    const base = serviceExecutor(db);
    let employerReads = 0;
    // The first read of employers is the importer's check; a Stripe webhook lands right after it.
    const racing = {
      ...base,
      name: base.name,
      select: async (...args: Parameters<typeof base.select>) => {
        const rows = await base.select(...args);
        if (args[0] === "employers" && ++employerReads === 1) {
          await db.exec("update public.employers set status = 'member', claimed_at = now() where slug = 'example-derived-slug-inc'");
        }
        return rows;
      },
    };
    const report = await runSweepImport(planFor({ sweep }), racing);
    expect(stepOf(report, "employers").updated).toBe(0);
    expect(await employer(db, "example-derived-slug-inc")).toMatchObject({ status: "member", summary: "Test fixture: a refreshed summary." });
    expect(stepOf(report, "employers").notes.join(" ")).toContain("example-derived-slug-inc");
  });

  it("re-imports an employer with 10 career types without tripping the max-10 trigger", async () => {
    const slugs = Array.from({ length: 10 }, (_, i) => `example-type-${i + 1}`);
    const opts: FixtureOptions = {
      careerTypes: slugs.map((s) => fixtureCareerType(s)),
      links: ["employer_slug,career_type_slug,note,source_url", ...slugs.map((s) => `example-simi-shop,${s},,https://example.com/source`)].join("\n"),
      members: [],
      featured: [],
      profiles: {},
    };
    const fresh = await createTestDb();
    try {
      const tenPlan = planFor(opts);
      await runSeed(tenPlan, serviceExecutor(fresh));
      expect(await linkSlugs(fresh, "example-simi-shop")).toHaveLength(10);
      expect(writes(await runSweepImport(tenPlan, serviceExecutor(fresh)))).toBe(0);
      const noted = planFor({ ...opts, links: opts.links!.replace("example-type-3,,", "example-type-3,Hires new grads (test),") });
      const report = await runSweepImport(noted, serviceExecutor(fresh));
      expect(stepOf(report, "employer_career_types")).toMatchObject({ updated: 1, inserted: 0 });
    } finally {
      await fresh.close();
    }
  }, 60_000);

  it("prints a report of unpublished and rejected rows for PROGRESS.md", () => {
    const sweep = { ...FIXTURE_SWEEP_ROWS, bad: `bad-row,Bad Row,https://bad.example.org,,manufacturing,private,,Oxnard,Oxnard,Test.,Fixture list,,3,,,,,` };
    const report = unpublishedReport(parseSeedFiles(fixtureFiles({ sweep })));
    expect(report).toContain("- `example-no-website` (Example No Website, line 6): missing website");
    expect(report).toContain("`bad-row` (Bad Row): source_url: source_url is required on every row");
  });
});
