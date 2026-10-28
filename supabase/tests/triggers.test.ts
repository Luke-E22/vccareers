import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asService, asUser, createTestDb } from "./db";
import { ids, loadFixtures } from "./fixtures";

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await loadFixtures(db);
}, 60_000);

afterAll(async () => {
  await db.close();
});

async function one<T>(sql: string, params: unknown[] = []): Promise<T> {
  const { rows } = await db.query<T>(sql, params);
  if (rows.length !== 1 || !rows[0]) throw new Error(`expected one row from: ${sql}`);
  return rows[0];
}

describe("employer_career_types: max 10 per employer", () => {
  it("lets admin writes (service role or plain SQL) exceed 10, as for the founding partner in SPEC 9.3", async () => {
    const employer = await one<{ id: string }>(
      "insert into employers (slug, name) values ('example-many-types', 'Example Many Types') returning id",
    );
    const { rows: types } = await db.query<{ id: string }>(`
      insert into career_types (slug, title)
      select 'limit-type-' || n, 'Limit type ' || n from generate_series(1, 12) as n
      returning id`);
    expect(types).toHaveLength(12);
    for (const t of types.slice(0, 11)) {
      await db.query("insert into employer_career_types (employer_id, career_type_id) values ($1, $2)", [
        employer.id,
        t.id,
      ]);
    }
    await asService(db, (tx) =>
      tx.query("insert into employer_career_types (employer_id, career_type_id) values ($1, $2)", [
        employer.id,
        types[11]?.id,
      ]),
    );
    const { rows } = await db.query<{ n: number }>(
      "select count(*)::int as n from employer_career_types where employer_id = $1",
      [employer.id],
    );
    expect(rows[0]?.n).toBe(12);
  });

  it("caps employer users at 10 in the dashboard", async () => {
    const { rows: types } = await db.query<{ id: string }>(`
      insert into career_types (slug, title)
      select 'clinic-type-' || n, 'Clinic type ' || n from generate_series(1, 10) as n
      returning id`);
    // Example Clinic already lists one type; nine more reach the limit.
    for (const t of types.slice(0, 9)) {
      await asUser(db, ids.user.clinicOwner, (tx) =>
        tx.query("insert into employer_career_types (employer_id, career_type_id) values ($1, $2)", [
          ids.employer.exampleClinic,
          t.id,
        ]),
      );
    }
    await expect(
      asUser(db, ids.user.clinicOwner, (tx) =>
        tx.query("insert into employer_career_types (employer_id, career_type_id) values ($1, $2)", [
          ids.employer.exampleClinic,
          types[9]?.id,
        ]),
      ),
    ).rejects.toThrow(/at most 10 career types/);
  });

  it("rejects a duplicate pair", async () => {
    await expect(
      db.query("insert into employer_career_types (employer_id, career_type_id) values ($1, $2)", [
        ids.employer.haas,
        ids.careerType.cncMachinist,
      ]),
    ).rejects.toThrow(/duplicate key/);
  });
});

describe("employers.region is derived from cities", () => {
  it("maps known places, ignores unknown ones and overwrites a written region", async () => {
    const row = await one<{ region: string }>(`
      insert into employers (slug, name, cities, region)
      values ('example-regions', 'Example Regions', array['  oxnard', 'Simi Valley', 'Los Angeles', 'OJAI'], '{east}')
      returning region::text as region`);
    expect(row.region).toBe("{west,east,santa_clara_valley}");
    const updated = await one<{ region: string }>(
      "update employers set cities = array['Moorpark'] where slug = 'example-regions' returning region::text as region",
    );
    expect(updated.region).toBe("{east}");
    const cleared = await one<{ region: string }>(
      "update employers set cities = '{}' where slug = 'example-regions' returning region::text as region",
    );
    expect(cleared.region).toBe("{}");
  });
});

describe("memberships.grace_until", () => {
  it("defaults to current_period_end + 14 days and follows period changes", async () => {
    const m = await one<{ id: string; ok: boolean }>(`
      insert into memberships (employer_id, tier, status, current_period_end)
      values ('${ids.employer.haas}', 'annual', 'active', '2026-12-01T00:00:00Z')
      returning id, grace_until = timestamptz '2026-12-15T00:00:00Z' as ok`);
    expect(m.ok).toBe(true);
    const moved = await one<{ ok: boolean }>(
      "update memberships set current_period_end = '2027-12-01T00:00:00Z' where id = $1 returning grace_until = timestamptz '2027-12-15T00:00:00Z' as ok",
      [m.id],
    );
    expect(moved.ok).toBe(true);
    const overridden = await one<{ ok: boolean }>(
      "update memberships set current_period_end = '2028-12-01T00:00:00Z', grace_until = '2028-12-03T00:00:00Z' where id = $1 returning grace_until = timestamptz '2028-12-03T00:00:00Z' as ok",
      [m.id],
    );
    expect(overridden.ok).toBe(true);
  });

  it("keeps stripe_subscription_id unique", async () => {
    await expect(
      db.query(
        "insert into memberships (employer_id, tier, status, stripe_subscription_id) values ($1, 'monthly', 'active', 'sub_test_clinic')",
        [ids.employer.haas],
      ),
    ).rejects.toThrow(/duplicate key/);
  });
});

describe("updated_at", () => {
  it("moves forward on update", async () => {
    await db.query("update industries set updated_at = '2000-01-01' where slug = 'healthcare'");
    // The trigger overwrites even an explicit value.
    const row = await one<{ fresh: boolean }>(
      "select updated_at > '2001-01-01' as fresh from industries where slug = 'healthcare'",
    );
    expect(row.fresh).toBe(true);
  });
});

describe("check constraints from SPEC section 7", () => {
  const long = (n: number) => "x".repeat(n);

  it("career_types.summary is under 160 characters", async () => {
    await db.query("insert into career_types (slug, title, summary) values ('summary-ok', 'Ok', $1)", [long(159)]);
    await expect(
      db.query("insert into career_types (slug, title, summary) values ('summary-long', 'Long', $1)", [long(160)]),
    ).rejects.toThrow(/check constraint/);
  });

  it("employers.summary is under 160 characters", async () => {
    await expect(
      db.query("insert into employers (slug, name, summary) values ('example-long', 'Long', $1)", [long(160)]),
    ).rejects.toThrow(/check constraint/);
  });

  it("news_posts.title is under 80 and excerpt under 160", async () => {
    const insert = (slug: string, title: string, excerpt: string) =>
      db.query("insert into news_posts (employer_id, slug, type, title, excerpt) values ($1, $2, 'update', $3, $4)", [
        ids.employer.exampleClinic,
        slug,
        title,
        excerpt,
      ]);
    await insert("title-ok", long(79), long(159));
    await expect(insert("title-long", long(80), "ok")).rejects.toThrow(/check constraint/);
    await expect(insert("excerpt-long", "ok", long(160))).rejects.toThrow(/check constraint/);
  });

  it("a published career type needs a valid riasec and a summary", async () => {
    await expect(
      db.query("insert into career_types (slug, title, summary, published) values ('no-riasec', 'X', 'S', true)"),
    ).rejects.toThrow(/career_types_published_complete/);
    for (const bad of ['{"r":8,"i":1,"a":1,"s":1,"e":1,"c":1}', '{"r":1,"i":1,"a":1,"s":1,"e":1}', '[1,2,3]']) {
      await expect(
        db.query("insert into career_types (slug, title, riasec) values ('bad-riasec', 'X', $1::jsonb)", [bad]),
        bad,
      ).rejects.toThrow(/check constraint/);
    }
  });

  it("pay and openings carry a source and an as-of date", async () => {
    await expect(
      db.query("insert into career_types (slug, title, median_pay_annual) values ('unsourced-pay', 'X', 50000)"),
    ).rejects.toThrow(/career_types_pay_sourced/);
    await expect(
      db.query(
        "insert into career_types (slug, title, openings_annual, openings_source) values ('undated-openings', 'X', 10, 'test source')",
      ),
    ).rejects.toThrow(/career_types_openings_sourced/);
  });

  it("slugs are unique lowercase kebab", async () => {
    await expect(db.query("insert into industries (slug, name) values ('Bad Slug', 'X')")).rejects.toThrow(
      /check constraint/,
    );
    await expect(db.query("insert into industries (slug, name) values ('healthcare', 'Again')")).rejects.toThrow(
      /duplicate key/,
    );
  });

  it("pathway_steps has one step per position", async () => {
    await expect(
      db.query("insert into pathway_steps (career_type_id, position, title) values ($1, 1, 'Again')", [
        ids.careerType.cncMachinist,
      ]),
    ).rejects.toThrow(/duplicate key/);
  });
});

describe("service-role utilities", () => {
  it("rollup_employer_stats counts events per county day and is safe to re-run", async () => {
    await db.query(
      `insert into employer_events (employer_id, kind, created_at) values
         ($1, 'profile_view', '2026-10-20T18:00:00Z'),
         ($1, 'profile_view', '2026-10-20T19:00:00Z'),
         ($1, 'featured_click', '2026-10-20T20:00:00Z'),
         -- 03:00 UTC on the 21st is still the 20th in Ventura County (UTC-7 in October)
         ($1, 'outbound_click', '2026-10-21T03:00:00Z'),
         ($1, 'post_view', '2026-10-21T18:00:00Z')`,
      [ids.employer.haas],
    );
    const first = await asService(db, (tx) =>
      tx.query<{ n: number }>("select rollup_employer_stats('2026-10-20', '2026-10-21') as n"),
    );
    expect(first.rows[0]?.n).toBe(2);
    await asService(db, (tx) => tx.query("select rollup_employer_stats('2026-10-20', '2026-10-21')"));
    const { rows } = await db.query<{
      date: string;
      profile_views: number;
      featured_clicks: number;
      outbound_clicks: number;
      post_views: number;
    }>(
      "select date::text as date, profile_views, featured_clicks, outbound_clicks, post_views from employer_stats_daily where employer_id = $1 order by date",
      [ids.employer.haas],
    );
    expect(rows).toEqual([
      { date: "2026-10-20", profile_views: 2, featured_clicks: 1, outbound_clicks: 1, post_views: 0 },
      { date: "2026-10-21", profile_views: 0, featured_clicks: 0, outbound_clicks: 0, post_views: 1 },
    ]);
  });

  it("rate_limit_hit allows up to the limit in a window", async () => {
    const hits: boolean[] = [];
    for (let i = 0; i < 3; i++) {
      const r = await asService(db, (tx) =>
        tx.query<{ ok: boolean }>("select rate_limit_hit('contact:test-hash', 3600, 2) as ok"),
      );
      hits.push(r.rows[0]?.ok ?? false);
    }
    expect(hits).toEqual([true, true, false]);
  });

  it("stripe_events records an event id once", async () => {
    const insert = () =>
      asService(db, (tx) =>
        tx.query(
          "insert into stripe_events (id, type) values ('evt_test_1', 'checkout.session.completed') on conflict (id) do nothing",
        ),
      );
    expect((await insert()).affectedRows).toBe(1);
    expect((await insert()).affectedRows).toBe(0);
  });
});
