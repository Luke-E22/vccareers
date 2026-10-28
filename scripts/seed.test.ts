/**
 * The seed plan through the SQL executor on a fresh PGlite with the real migrations
 * (supabase/tests/db.ts), as the service role: it applies, it is idempotent, it updates what
 * changed, and it never overwrites member edits, webhook-owned rows or admin decisions.
 */
import { fileURLToPath } from "node:url";
import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { loadSeedData, parseSeedFiles } from "@/lib/data/seed-load";
import { fixtureCareerType, fixtureFiles } from "@/lib/data/test-fixtures";
import { asService, createTestDb } from "../supabase/tests/db";
import { buildSeedPlan, planCounts, type SeedPlan } from "./lib/plan";
import { runSeed, type SeedReport } from "./lib/run";
import { duplicates, serviceExecutor, stepOf, tableCounts, writes } from "./lib/test-db";

describe("seed on fixtures", () => {
  let db: PGlite;
  let plan: SeedPlan;
  let first: SeedReport;

  beforeAll(async () => {
    db = await createTestDb();
    plan = buildSeedPlan(parseSeedFiles(fixtureFiles()));
    first = await runSeed(plan, serviceExecutor(db));
  }, 60_000);

  afterAll(async () => {
    await db.close();
  });

  it("writes every planned row in foreign-key order", async () => {
    expect(first.steps.map((s) => s.step)).toEqual([...planCounts(plan).map((p) => p.step)]);
    expect(await tableCounts(db)).toEqual({
      industries: 2,
      institutions: 1,
      career_types: 3,
      pathway_steps: 8,
      employers: 6,
      employer_career_types: 6,
      memberships: 2,
      featured_placements: 1,
    });
    expect(stepOf(first, "member_profiles").updated).toBe(1);
  });

  it("stores employers like the importer derives them", async () => {
    const rows = (
      await db.query<{ slug: string; status: string; region: string[]; email_domain: string | null; published: boolean; description: string | null; careers_url: string | null; contact_name: string | null }>(
        "select slug, status, region::text[] as region, email_domain, published, description, careers_url, contact_name from public.employers order by slug",
      )
    ).rows;
    const by = Object.fromEntries(rows.map((r) => [r.slug, r]));
    expect(by["sample-clinic"]).toMatchObject({
      status: "member",
      region: ["west"],
      email_domain: "sample-clinic.example.org",
      description: "Test member description.",
      careers_url: "https://sample-clinic.example.org/careers",
      contact_name: "Test Contact",
    });
    expect(by["sample-lapsed-co"]?.status).toBe("lapsed");
    expect(by["example-derived-slug-inc"]).toMatchObject({ status: "basic", region: ["east"], email_domain: "example.net" });
    expect(by["example-no-website"]).toMatchObject({ published: false });
    const membership = (await db.query<{ tier: string; status: string; stripe_subscription_id: string | null }>("select m.tier, m.status, m.stripe_subscription_id from public.memberships m join public.employers e on e.id = m.employer_id where e.slug = 'sample-clinic'")).rows;
    expect(membership).toEqual([{ tier: "monthly", status: "active", stripe_subscription_id: null }]);
  });

  it("is idempotent: a second run writes nothing and leaves identical counts and no duplicates", async () => {
    const before = await tableCounts(db);
    const second = await runSeed(plan, serviceExecutor(db));
    expect(await tableCounts(db)).toEqual(before);
    expect(await duplicates(db)).toEqual([]);
    expect(writes(second)).toBe(0);
    expect(stepOf(second, "employers")).toMatchObject({ unchanged: 4, skipped: 2 });
    expect(stepOf(second, "memberships").skipped).toBe(2);
    expect(stepOf(second, "featured_placements").skipped).toBe(1);
  });

  it("updates a changed career type summary and drops pathway steps past the new count", async () => {
    const changed = buildSeedPlan(
      parseSeedFiles(
        fixtureFiles({
          careerTypes: [
            fixtureCareerType("example-machinist", { summary: "A new test summary.", related_slugs: ["example-assistant"] }),
            fixtureCareerType("example-assistant", { industry: "healthcare", setting: "clinic_classroom", schedule: "shifts" }),
            fixtureCareerType("example-draft", {
              published: false,
              riasec: null,
              riasec_source: null,
              pathway_steps: [{ position: 1, title: "Take only one draft step" }],
            }),
          ],
        }),
      ),
    );
    const report = await runSeed(changed, serviceExecutor(db));
    expect(stepOf(report, "career_types")).toMatchObject({ updated: 1, unchanged: 2, inserted: 0 });
    expect(stepOf(report, "pathway_steps")).toMatchObject({ updated: 1, deleted: 1, inserted: 0 });
    const summary = await db.query<{ summary: string }>("select summary from public.career_types where slug = 'example-machinist'");
    expect(summary.rows[0]?.summary).toBe("A new test summary.");
    const steps = await db.query<{ position: number; title: string }>(
      "select s.position, s.title from public.pathway_steps s join public.career_types c on c.id = s.career_type_id where c.slug = 'example-draft' order by s.position",
    );
    expect(steps.rows).toEqual([{ position: 1, title: "Take only one draft step" }]);
    expect(writes(await runSeed(changed, serviceExecutor(db)))).toBe(0);
  });

  it("never overwrites member edits, webhook-owned memberships or an admin pause", async () => {
    await db.exec(`
      update public.employers set summary = 'Written by the member.', description = 'Member description.', claimed_at = now()
        where slug = 'sample-clinic';
      update public.memberships set status = 'past_due' where employer_id = (select id from public.employers where slug = 'sample-clinic');
      update public.featured_placements set status = 'paused', weight = 5;
    `);
    const report = await runSeed(plan, serviceExecutor(db));
    const employerSteps = ["employers", "employer_career_types", "member_profiles", "memberships", "featured_placements"];
    expect(writes(report, employerSteps)).toBe(0);
    expect(stepOf(report, "employers").skipped).toBe(2);
    const clinic = await db.query<{ summary: string; description: string; status: string }>(
      "select summary, description, status from public.employers where slug = 'sample-clinic'",
    );
    expect(clinic.rows[0]).toEqual({ summary: "Written by the member.", description: "Member description.", status: "member" });
    expect((await db.query<{ status: string }>("select m.status from public.memberships m join public.employers e on e.id = m.employer_id where e.slug = 'sample-clinic'")).rows[0]?.status).toBe("past_due");
    expect((await db.query<{ status: string; weight: number }>("select status, weight from public.featured_placements")).rows[0]).toEqual({ status: "paused", weight: 5 });
  });
});

describe("seed on the real data/ files", () => {
  let db: PGlite;
  const data = loadSeedData(fileURLToPath(new URL("../data", import.meta.url)));
  const plan = buildSeedPlan(data);

  beforeAll(async () => {
    db = await createTestDb();
  }, 60_000);

  afterAll(async () => {
    await db.close();
  });

  it("applies on fresh migrations and is idempotent", async () => {
    await runSeed(plan, serviceExecutor(db));
    const once = await tableCounts(db);
    const again = await runSeed(plan, serviceExecutor(db));
    expect(await tableCounts(db)).toEqual(once);
    expect(writes(again)).toBe(0);
    expect(await duplicates(db)).toEqual([]);

    const planned = Object.fromEntries(planCounts(plan).map((p) => [p.step, p.rows]));
    expect(once.industries).toBe(planned.industries);
    expect(once.institutions).toBe(planned.institutions);
    expect(once.career_types).toBe(planned.career_types);
    expect(once.pathway_steps).toBe(planned.pathway_steps);
    expect(once.employers).toBe(planned.employers);
    expect(once.employer_career_types).toBe(planned.employer_career_types);
    expect(once.memberships).toBe(planned.memberships);
    expect(once.featured_placements).toBe(planned.featured_placements);
  }, 60_000);

  it("shows the public what seed mode shows: published employers and career types", async () => {
    const counts = await asService(db, async (tx) => ({
      employers: (await tx.query<{ n: number }>("select count(*)::int as n from public.employers_public")).rows[0]!.n,
      careers: (await tx.query<{ n: number }>("select count(*)::int as n from public.career_types where published")).rows[0]!.n,
    }));
    expect(counts.employers).toBe(data.employers.filter((e) => e.published).length);
    expect(counts.careers).toBe(data.careerTypes.filter((c) => c.published).length);
  });

  it.skipIf(!data.members.some((m) => m.employer_slug === "curri") || !data.employers.some((e) => e.slug === "curri"))(
    "seeds Curri as a member with its membership and featured placement",
    async () => {
      const curri = await db.query<{ status: string; memberships: number; featured: number; notes: string | null }>(`
        select e.status,
          (select count(*)::int from public.memberships m where m.employer_id = e.id) as memberships,
          (select count(*)::int from public.featured_placements f where f.employer_id = e.id) as featured,
          (select f.notes from public.featured_placements f where f.employer_id = e.id limit 1) as notes
        from public.employers e where e.slug = 'curri'`);
      expect(curri.rows[0]).toMatchObject({ status: "member", memberships: 1, featured: data.featured.some((f) => f.employer_slug === "curri") ? 1 : 0 });
    },
  );
});
