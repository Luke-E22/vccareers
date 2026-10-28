/**
 * Phase 5 news on the real migrations (PGlite):
 * - the report threshold: applyReport's compare-and-set write, run as the service role the way
 *   serviceReportStore runs it through supabase-js; the third report hides the post and anon no
 *   longer sees it;
 * - only the service role can count reports or hide a post (news_posts_guard, column grants);
 * - the seed-mode feed rules in lib/data/news.ts (isPubliclyVisible, selectFeed) match what RLS
 *   shows anon on the same rows.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PGlite } from "@electric-sql/pglite";

vi.mock("server-only", () => ({}));

import {
  REPORT_HIDE_THRESHOLD,
  applyReport,
  isPubliclyVisible,
  selectFeed,
  type FeedCandidate,
  type ReportStore,
} from "@/lib/data/news";
import { startOfCountyDay } from "@/lib/data/shared";
import { asAnon, asService, asUser, createTestDb, rowsAs } from "./db";
import { ids, loadFixtures } from "./fixtures";

const { employer: emp, user: u } = ids;

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await loadFixtures(db);
}, 60_000);

afterAll(async () => {
  await db.close();
});

const iso = (v: unknown): string | null => (v === null || v === undefined ? null : new Date(v as string | Date).toISOString());

/** The same reads and compare-and-set writes as serviceReportStore, in SQL, as the service role. */
function pgliteReportStore(database: PGlite): ReportStore {
  return {
    read: (postId) =>
      asService(database, async (tx) => {
        const { rows } = await tx.query<{
          id: string;
          slug: string;
          title: string;
          status: "draft" | "published" | "hidden";
          published_at: Date | null;
          reported_count: number;
          employer_slug: string;
          employer_name: string;
        }>(
          `select np.id, np.slug, np.title, np.status, np.published_at, np.reported_count,
                  e.slug as employer_slug, e.name as employer_name
             from public.news_posts as np
             join public.employers as e on e.id = np.employer_id
            where np.id = $1`,
          [postId],
        );
        const r = rows[0];
        if (!r) return null;
        return {
          id: r.id,
          slug: r.slug,
          title: r.title,
          status: r.status,
          published_at: iso(r.published_at),
          reported_count: r.reported_count,
          employer: { slug: r.employer_slug, name: r.employer_name },
        };
      }),
    write: (postId, expected, next) =>
      asService(database, async (tx) => {
        const { rows } = await tx.query(
          `update public.news_posts set reported_count = $1, status = $2
            where id = $3 and reported_count = $4
            returning id`,
          [next.reported_count, next.status, postId, expected],
        );
        return rows.length === 1;
      }),
  };
}

async function postId(slug: string): Promise<string> {
  const [row] = await rowsAs<{ id: string }>(db, { role: "service_role" }, "select id from public.news_posts where slug = $1", [slug]);
  if (!row) throw new Error(`no fixture post ${slug}`);
  return row.id;
}

async function anonSees(slug: string): Promise<boolean> {
  const rows = await rowsAs<{ slug: string }>(db, { role: "anon" }, "select slug from public.news_posts where slug = $1", [slug]);
  return rows.length === 1;
}

describe("reader reports on the real schema", () => {
  it("the third report hides the post, and anon no longer sees it", async () => {
    const store = pgliteReportStore(db);
    const id = await postId("clinic-opening");
    expect(await anonSees("clinic-opening")).toBe(true);

    const first = await applyReport(store, id);
    expect(first).toMatchObject({ ok: true, reportedCount: 1, hidden: false, newlyHidden: false });
    expect(await anonSees("clinic-opening")).toBe(true);

    const second = await applyReport(store, id);
    expect(second).toMatchObject({ ok: true, reportedCount: 2, hidden: false, newlyHidden: false });
    expect(await anonSees("clinic-opening")).toBe(true);

    const third = await applyReport(store, id);
    expect(REPORT_HIDE_THRESHOLD).toBe(3);
    expect(third).toMatchObject({
      ok: true,
      reportedCount: 3,
      hidden: true,
      newlyHidden: true,
      post: { slug: "clinic-opening", title: "Clinic opening", employer: { slug: "example-clinic", name: "Example Clinic" } },
    });

    const [row] = await rowsAs<{ status: string; reported_count: number }>(
      db,
      { role: "service_role" },
      "select status, reported_count from public.news_posts where id = $1",
      [id],
    );
    expect(row).toEqual({ status: "hidden", reported_count: 3 });

    // Gone for the public, anon and any signed-in reader alike.
    expect(await anonSees("clinic-opening")).toBe(false);
    const asOtherUser = await rowsAs<{ slug: string }>(
      db,
      { role: "authenticated", userId: u.noEmployer },
      "select slug from public.news_posts where slug = 'clinic-opening'",
    );
    expect(asOtherUser).toEqual([]);
    // The employer still sees it in the dashboard, as hidden, and cannot unhide or delete it.
    const asOwner = await rowsAs<{ status: string }>(
      db,
      { role: "authenticated", userId: u.clinicOwner },
      "select status from public.news_posts where slug = 'clinic-opening'",
    );
    expect(asOwner).toEqual([{ status: "hidden" }]);
    await expect(
      asUser(db, u.clinicOwner, (tx) => tx.query("update public.news_posts set status = 'published' where slug = 'clinic-opening'")),
    ).rejects.toThrow(/Only an admin can hide or unhide a post/);

    // A hidden post takes no further reports.
    expect(await applyReport(store, id)).toEqual({ ok: false, reason: "not_found" });
    const [after] = await rowsAs<{ reported_count: number }>(
      db,
      { role: "service_role" },
      "select reported_count from public.news_posts where id = $1",
      [id],
    );
    expect(after?.reported_count).toBe(3);
  });

  it("a stale compare-and-set write changes nothing", async () => {
    const store = pgliteReportStore(db);
    const id = await postId("bakery-event");
    expect(await store.write(id, 7, { reported_count: 8, status: "published" })).toBe(false);
    const [row] = await rowsAs<{ reported_count: number; status: string }>(
      db,
      { role: "service_role" },
      "select reported_count, status from public.news_posts where id = $1",
      [id],
    );
    expect(row).toEqual({ reported_count: 0, status: "published" });
  });

  it("drafts and future posts cannot be reported", async () => {
    const store = pgliteReportStore(db);
    expect(await applyReport(store, await postId("clinic-draft"))).toEqual({ ok: false, reason: "not_found" });
    expect(await applyReport(store, await postId("clinic-future"))).toEqual({ ok: false, reason: "not_found" });
    expect(await applyReport(store, "00000000-0000-4000-8000-00000000abcd")).toEqual({ ok: false, reason: "not_found" });
  });

  it("only the service role can count reports or hide a post", async () => {
    const id = await postId("bakery-event");
    await expect(
      asAnon(db, (tx) => tx.query("update public.news_posts set reported_count = 1 where id = $1", [id])),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(db, u.noEmployer, (tx) => tx.query("update public.news_posts set reported_count = 1 where id = $1", [id])),
    ).rejects.toThrow(/permission denied/);
    // The Sample Bakery has no employer user in the fixtures; the clinic owner cannot touch it.
    const result = await asUser(db, u.clinicOwner, (tx) =>
      tx.query("update public.news_posts set title = 'Changed' where id = $1", [id]),
    );
    expect(result.affectedRows ?? 0).toBe(0);
  });
});

// ---------------------------------------------------------------------------------------------
// Seed-mode rules versus RLS
// ---------------------------------------------------------------------------------------------

async function candidatesFromDb(database: PGlite): Promise<FeedCandidate[]> {
  return asService(database, async (tx) => {
    const { rows: posts } = await tx.query<{
      id: string;
      slug: string;
      type: "opening" | "update" | "event";
      title: string;
      excerpt: string | null;
      body: string;
      link_url: string | null;
      link_label: string | null;
      event_starts_at: Date | null;
      event_location: string | null;
      status: "draft" | "published" | "hidden";
      published_at: Date | null;
      employer_id: string;
      employer_slug: string;
      employer_name: string;
      logo_url: string | null;
      industry_slug: string | null;
      employer_published: boolean;
      employer_status: "basic" | "member" | "lapsed" | "hidden";
      employer_claim_pending: boolean;
    }>(
      `select np.id, np.slug, np.type, np.title, np.excerpt, np.body, np.link_url, np.link_label,
              np.event_starts_at, np.event_location, np.status, np.published_at, np.employer_id,
              e.slug as employer_slug, e.name as employer_name, e.logo_url, i.slug as industry_slug,
              e.published as employer_published, e.status as employer_status, e.claim_pending as employer_claim_pending
         from public.news_posts as np
         join public.employers as e on e.id = np.employer_id
         left join public.industries as i on i.id = e.industry_id`,
    );
    const { rows: memberships } = await tx.query<{ employer_id: string; status: FeedCandidate["memberships"][number]["status"]; grace_until: Date | null }>(
      "select employer_id, status, grace_until from public.memberships",
    );
    return posts.map((p) => ({
      post: {
        id: p.id,
        slug: p.slug,
        type: p.type,
        title: p.title,
        excerpt: p.excerpt,
        body: p.body,
        link_url: p.link_url,
        link_label: p.link_label,
        event_starts_at: iso(p.event_starts_at),
        event_location: p.event_location,
        status: p.status,
        published_at: iso(p.published_at),
      },
      employer: {
        slug: p.employer_slug,
        name: p.employer_name,
        logo_url: p.logo_url,
        industry: p.industry_slug,
        published: p.employer_published,
        status: p.employer_status,
        claimPending: p.employer_claim_pending,
      },
      memberships: memberships
        .filter((m) => m.employer_id === p.employer_id)
        .map((m) => ({ status: m.status, grace_until: iso(m.grace_until) })),
    }));
  });
}

describe("seed-mode feed rules match RLS", () => {
  it("isPubliclyVisible picks exactly the posts anon can read", async () => {
    // Fresh database: the report test above hid clinic-opening in the shared one.
    const fresh = await createTestDb();
    try {
      await loadFixtures(fresh);
      const now = new Date();
      const expected = (await candidatesFromDb(fresh)).filter((c) => isPubliclyVisible(c, now)).map((c) => c.post.slug).sort();
      const viaRls = (await rowsAs<{ slug: string }>(fresh, { role: "anon" }, "select slug from public.news_posts")).map((r) => r.slug).sort();
      expect(expected).toEqual(viaRls);
      // The fixtures cover the cases: active member shown; lapsed member, hidden employer, draft,
      // hidden post and future post left out; a canceled membership inside grace still shown.
      expect(viaRls).toEqual(["bakery-event", "clinic-opening"]);
    } finally {
      await fresh.close();
    }
  });

  it("a membership past grace_until, or marked lapsed, hides the employer's posts in both", async () => {
    const fresh = await createTestDb();
    try {
      await loadFixtures(fresh);
      await fresh.query("update public.memberships set grace_until = now() - interval '1 minute' where employer_id = $1", [emp.sampleBakery]);
      await fresh.query("update public.memberships set status = 'lapsed' where employer_id = $1", [emp.exampleClinic]);
      const now = new Date();
      const expected = (await candidatesFromDb(fresh)).filter((c) => isPubliclyVisible(c, now)).map((c) => c.post.slug);
      const viaRls = await rowsAs<{ slug: string }>(fresh, { role: "anon" }, "select slug from public.news_posts");
      expect(expected).toEqual([]);
      expect(viaRls).toEqual([]);
    } finally {
      await fresh.close();
    }
  });

  it("a claim waiting for admin review hides the employer's posts in both", async () => {
    const fresh = await createTestDb();
    try {
      await loadFixtures(fresh);
      await fresh.query("update public.employers set claim_pending = true, claim_requested_email = 'someone@gmail.example' where id = $1", [emp.exampleClinic]);
      const now = new Date();
      const expected = (await candidatesFromDb(fresh)).filter((c) => isPubliclyVisible(c, now)).map((c) => c.post.slug).sort();
      const viaRls = (await rowsAs<{ slug: string }>(fresh, { role: "anon" }, "select slug from public.news_posts")).map((r) => r.slug).sort();
      expect(expected).toEqual(viaRls);
      expect(viaRls).toEqual(["bakery-event"]);
    } finally {
      await fresh.close();
    }
  });

  it("selectFeed equals the Supabase feed query: RLS plus events not passed, newest first", async () => {
    const fresh = await createTestDb();
    try {
      await loadFixtures(fresh);
      // A passed event and an upcoming one for the Example Clinic (active member).
      await fresh.query(
        `insert into public.news_posts (employer_id, slug, type, title, status, published_at, event_starts_at) values
           ($1, 'clinic-past-event', 'event', 'Past event', 'published', now() - interval '9 days', now() - interval '3 days'),
           ($1, 'clinic-next-event', 'event', 'Next event', 'published', now() - interval '1 day', now() + interval '3 days')`,
        [emp.exampleClinic],
      );
      const now = new Date();
      const fromRules = selectFeed(await candidatesFromDb(fresh), {}, now).map((p) => p.slug);
      const viaRls = (
        await rowsAs<{ slug: string }>(
          fresh,
          { role: "anon" },
          `select slug from public.news_posts
            where status = 'published'
              and (type <> 'event' or event_starts_at is null or event_starts_at >= $1::timestamptz)
            order by published_at desc, id asc`,
          [startOfCountyDay(now)],
        )
      ).map((r) => r.slug);
      expect(fromRules).toEqual(viaRls);
      expect(fromRules).toContain("clinic-next-event");
      expect(fromRules).not.toContain("clinic-past-event");
    } finally {
      await fresh.close();
    }
  });
});
