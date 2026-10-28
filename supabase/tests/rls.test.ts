import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PGlite, Transaction } from "@electric-sql/pglite";
import { asAnon, asService, asUser, createTestDb, rowsAs } from "./db";
import { ids, loadFixtures } from "./fixtures";

const { employer: emp, user: u, careerType: ct } = ids;

/** Columns that must never reach anon or employer users (SPEC 7 RLS plus the claim additions). */
const PRIVATE_EMPLOYER_COLUMNS = [
  "outreach_status",
  "contact_name",
  "contact_title",
  "contact_email",
  "contact_phone",
  "last_contacted_at",
  "next_followup_at",
  "outreach_notes",
  "priority",
  "email_domain",
  "claim_pending",
  "claim_requested_email",
];

const PERMISSION = /permission denied/;
const RLS_VIOLATION = /row-level security/;

let db: PGlite;

beforeAll(async () => {
  db = await createTestDb();
  await loadFixtures(db);
}, 60_000);

afterAll(async () => {
  await db.close();
});

/** Runs fn as the migration owner inside a transaction that is always rolled back. */
async function withRollback(fn: (tx: Transaction) => Promise<void>): Promise<void> {
  await db.transaction(async (tx) => {
    await fn(tx);
    await tx.rollback();
  });
}

const anon = { role: "anon" } as const;
const user = (userId: string) => ({ role: "authenticated", userId }) as const;
const slugs = (rows: { slug: string }[]) => rows.map((r) => r.slug).sort();

describe("anon reads only published, public rows", () => {
  it("industries and institutions", async () => {
    expect(await rowsAs(db, anon, "select slug from industries")).toHaveLength(4);
    expect(await rowsAs(db, anon, "select slug from institutions")).toHaveLength(1);
  });

  it("career_types: published only", async () => {
    const rows = await rowsAs<{ slug: string }>(db, anon, "select slug from career_types");
    expect(slugs(rows)).toEqual(["cnc-machinist", "delivery-driver", "medical-assistant"]);
  });

  it("pathway_steps: only steps of published career types", async () => {
    const rows = await rowsAs<{ career_type_id: string }>(db, anon, "select career_type_id from pathway_steps");
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.career_type_id === ct.cncMachinist)).toBe(true);
  });

  it("employers_public: published, non-hidden employers", async () => {
    const rows = await rowsAs<{ slug: string }>(db, anon, "select slug from employers_public");
    expect(slugs(rows)).toEqual(["example-clinic", "haas-automation", "sample-bakery", "sample-logistics"]);
  });

  it("employers table: the same rows through RLS", async () => {
    const rows = await rowsAs<{ slug: string }>(db, anon, "select slug from employers");
    expect(slugs(rows)).toEqual(["example-clinic", "haas-automation", "sample-bakery", "sample-logistics"]);
  });

  it("employer_career_types: only for published, non-hidden employers", async () => {
    const rows = await rowsAs<{ employer_id: string }>(db, anon, "select employer_id from employer_career_types");
    expect(rows.map((r) => r.employer_id).sort()).toEqual(
      [emp.haas, emp.exampleClinic, emp.sampleLogistics].sort(),
    );
  });

  it("derives region from cities on the public row", async () => {
    const [haas] = await rowsAs<{ region: string }>(
      db,
      anon,
      "select region::text as region from employers_public where slug = 'haas-automation'",
    );
    expect(haas?.region).toBe("{west}");
  });
});

describe("outreach and private employer fields never reach anon or employer users", () => {
  it("employers_public has exactly the public columns", async () => {
    const { rows } = await db.query<{ column_name: string }>(
      "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'employers_public'",
    );
    const cols = rows.map((r) => r.column_name);
    for (const col of PRIVATE_EMPLOYER_COLUMNS) expect(cols).not.toContain(col);
    expect(cols).not.toContain("search_text");
    expect(cols).toContain("slug");
    expect(cols).toContain("summary");
  });

  it("anon cannot select contact_email from employers or employers_public", async () => {
    await expect(rowsAs(db, anon, "select contact_email from employers")).rejects.toThrow(PERMISSION);
    await expect(rowsAs(db, anon, "select contact_email from employers_public")).rejects.toThrow(/does not exist/);
  });

  it("anon cannot select any private column from employers, or select *", async () => {
    for (const col of PRIVATE_EMPLOYER_COLUMNS) {
      await expect(rowsAs(db, anon, `select ${col} from employers`), col).rejects.toThrow(PERMISSION);
    }
    await expect(rowsAs(db, anon, "select * from employers")).rejects.toThrow(PERMISSION);
  });

  it("a signed-in employer user cannot read outreach fields, even on their own row", async () => {
    await expect(
      rowsAs(db, user(u.clinicOwner), "select contact_email from employers where id = $1", [emp.exampleClinic]),
    ).rejects.toThrow(PERMISSION);
    await expect(rowsAs(db, user(u.noEmployer), "select outreach_notes from employers")).rejects.toThrow(PERMISSION);
  });

  it("the service role can read outreach fields", async () => {
    const rows = await rowsAs<{ contact_email: string }>(
      db,
      { role: "service_role" },
      "select contact_email from employers where id = $1",
      [emp.haas],
    );
    expect(rows[0]?.contact_email).toBe("outreach-test@example.com");
  });

  it("anon cannot write employers or truncate any table", async () => {
    await expect(rowsAs(db, anon, "update employers set summary = 'x'")).rejects.toThrow(PERMISSION);
    await expect(rowsAs(db, anon, "insert into employers (slug, name) values ('x', 'X')")).rejects.toThrow(PERMISSION);
    await expect(rowsAs(db, anon, "truncate employers")).rejects.toThrow(PERMISSION);
    await expect(rowsAs(db, user(u.clinicOwner), "truncate news_posts")).rejects.toThrow(PERMISSION);
  });
});

describe("news_posts visibility follows the membership", () => {
  it("anon sees published posts of active and in-grace memberships only", async () => {
    const rows = await rowsAs<{ slug: string }>(db, anon, "select slug from news_posts");
    // clinic: active. bakery: canceled 2 days ago, grace_until 12 days out.
    // Not shown: drafts, future published_at, hidden posts, lapsed logistics, hidden employer.
    expect(slugs(rows)).toEqual(["bakery-event", "clinic-opening"]);
  });

  it("grace_until was filled from current_period_end + 14 days", async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      "select grace_until = current_period_end + interval '14 days' as ok from memberships where employer_id = $1",
      [emp.sampleBakery],
    );
    expect(rows[0]?.ok).toBe(true);
  });

  it("posts hide once grace has passed", async () => {
    await withRollback(async (tx) => {
      await tx.query("update memberships set grace_until = now() - interval '1 day' where employer_id = $1", [
        emp.sampleBakery,
      ]);
      await tx.exec("set local role anon");
      const { rows } = await tx.query<{ slug: string }>("select slug from news_posts");
      expect(slugs(rows)).toEqual(["clinic-opening"]);
    });
  });

  it("a lapsed membership hides posts even inside its old grace window", async () => {
    await withRollback(async (tx) => {
      await tx.query(
        "update memberships set status = 'lapsed', grace_until = now() + interval '5 days' where employer_id = $1",
        [emp.exampleClinic],
      );
      await tx.exec("set local role anon");
      const { rows } = await tx.query<{ slug: string }>("select slug from news_posts");
      expect(slugs(rows)).toEqual(["bakery-event"]);
    });
  });

  it("trialing memberships show posts", async () => {
    await withRollback(async (tx) => {
      await tx.query("update memberships set status = 'trialing', grace_until = null where employer_id = $1", [
        emp.sampleLogistics,
      ]);
      await tx.exec("set local role anon");
      const { rows } = await tx.query<{ slug: string }>("select slug from news_posts");
      expect(slugs(rows)).toContain("logistics-opening");
    });
  });

  it("an employer user sees all of their own posts, including drafts and hidden ones", async () => {
    const rows = await rowsAs<{ slug: string }>(
      db,
      user(u.clinicOwner),
      "select slug from news_posts where employer_id = $1",
      [emp.exampleClinic],
    );
    expect(slugs(rows)).toEqual(["clinic-draft", "clinic-future", "clinic-hidden", "clinic-opening"]);
  });
});

describe("employer users manage their own listing", () => {
  it("can update their own summary", async () => {
    const result = await asUser(db, u.clinicOwner, (tx) =>
      tx.query("update employers set summary = 'Updated by owner' where id = $1", [emp.exampleClinic]),
    );
    expect(result.affectedRows).toBe(1);
    const { rows } = await db.query<{ summary: string }>("select summary from employers where id = $1", [
      emp.exampleClinic,
    ]);
    expect(rows[0]?.summary).toBe("Updated by owner");
  });

  it("can update cities, and region is re-derived", async () => {
    await asUser(db, u.clinicOwner, (tx) =>
      tx.query("update employers set cities = array['Ventura', 'Thousand Oaks'] where id = $1", [emp.exampleClinic]),
    );
    const { rows } = await db.query<{ region: string }>("select region::text as region from employers where id = $1", [
      emp.exampleClinic,
    ]);
    expect(rows[0]?.region).toBe("{west,east}");
  });

  it("cannot update another employer's row", async () => {
    const result = await asUser(db, u.clinicOwner, (tx) =>
      tx.query("update employers set summary = 'Hijacked' where id = $1", [emp.sampleLogistics]),
    );
    expect(result.affectedRows).toBe(0);
    const { rows } = await db.query<{ summary: string | null }>("select summary from employers where id = $1", [
      emp.sampleLogistics,
    ]);
    expect(rows[0]?.summary).toBeNull();
  });

  it("an invitation that is not accepted grants nothing", async () => {
    const result = await asUser(db, u.clinicInvitee, (tx) =>
      tx.query("update employers set summary = 'Not yet' where id = $1", [emp.exampleClinic]),
    );
    expect(result.affectedRows).toBe(0);
    const rows = await rowsAs(db, user(u.clinicInvitee), "select id from memberships");
    expect(rows).toHaveLength(0);
  });

  it("cannot update status, published, slug, region, outreach or claim fields", async () => {
    const forbidden = [
      "status = 'member'",
      "published = false",
      "slug = 'renamed'",
      "name = 'Renamed'",
      "region = '{east}'",
      "outreach_status = 'declined'",
      "outreach_notes = 'x'",
      "contact_email = 'x@example.com'",
      "priority = 1",
      "email_domain = 'example.net'",
      "claim_pending = true",
      "claimed_at = now()",
    ];
    for (const set of forbidden) {
      await expect(
        asUser(db, u.clinicOwner, (tx) => tx.query(`update employers set ${set} where id = $1`, [emp.exampleClinic])),
        set,
      ).rejects.toThrow(PERMISSION);
    }
  });

  it("can add, edit and remove their own career types, not another employer's", async () => {
    await asUser(db, u.clinicOwner, (tx) =>
      tx.query("insert into employer_career_types (employer_id, career_type_id, note) values ($1, $2, 'test')", [
        emp.exampleClinic,
        ct.deliveryDriver,
      ]),
    );
    const updated = await asUser(db, u.clinicOwner, (tx) =>
      tx.query("update employer_career_types set note = 'edited' where employer_id = $1 and career_type_id = $2", [
        emp.exampleClinic,
        ct.deliveryDriver,
      ]),
    );
    expect(updated.affectedRows).toBe(1);
    const deleted = await asUser(db, u.clinicOwner, (tx) =>
      tx.query("delete from employer_career_types where employer_id = $1 and career_type_id = $2", [
        emp.exampleClinic,
        ct.deliveryDriver,
      ]),
    );
    expect(deleted.affectedRows).toBe(1);

    await expect(
      asUser(db, u.clinicOwner, (tx) =>
        tx.query("insert into employer_career_types (employer_id, career_type_id) values ($1, $2)", [
          emp.sampleLogistics,
          ct.cncMachinist,
        ]),
      ),
    ).rejects.toThrow(RLS_VIOLATION);
    const otherDelete = await asUser(db, u.clinicOwner, (tx) =>
      tx.query("delete from employer_career_types where employer_id = $1", [emp.haas]),
    );
    expect(otherDelete.affectedRows).toBe(0);
    await expect(
      asUser(db, u.clinicOwner, (tx) =>
        tx.query("update employer_career_types set source_url = 'https://example.com' where employer_id = $1", [
          emp.exampleClinic,
        ]),
      ),
    ).rejects.toThrow(PERMISSION);
  });
});

describe("employer users manage their own news posts", () => {
  const insertPost = (employerId: string, slug: string, status = "draft") =>
    `insert into news_posts (employer_id, slug, type, title, excerpt, status, published_at)
     values ('${employerId}', '${slug}', 'update', 'Test post', 'Test.', '${status}', ${status === "published" ? "now()" : "null"})`;

  it("can create, publish and delete their own posts", async () => {
    // Phase 5 news_posts_quota_guard gives a publish the current period's key, which the fixture
    // clinic-opening ('2026-10') holds during October 2026. Move it aside for this test.
    await asService(db, (tx) => tx.query("update news_posts set period_key = '2000-01' where slug = 'clinic-opening'"));
    try {
      await asUser(db, u.clinicOwner, (tx) => tx.exec(insertPost(emp.exampleClinic, "owner-draft")));
      const published = await asUser(db, u.clinicOwner, (tx) =>
        tx.query("update news_posts set status = 'published', published_at = now() where slug = 'owner-draft'"),
      );
      expect(published.affectedRows).toBe(1);
      const deleted = await asUser(db, u.clinicOwner, (tx) => tx.query("delete from news_posts where slug = 'owner-draft'"));
      expect(deleted.affectedRows).toBe(1);
    } finally {
      await asService(db, (tx) => tx.query("update news_posts set period_key = '2026-10' where slug = 'clinic-opening'"));
    }
  });

  it("cannot post as another employer", async () => {
    await expect(
      asUser(db, u.clinicOwner, (tx) => tx.exec(insertPost(emp.sampleLogistics, "not-mine"))),
    ).rejects.toThrow(RLS_VIOLATION);
    const result = await asUser(db, u.clinicOwner, (tx) =>
      tx.query("update news_posts set title = 'Hijacked' where slug = 'logistics-opening'"),
    );
    expect(result.affectedRows).toBe(0);
  });

  it("cannot hide a post, unhide one, or delete a hidden one", async () => {
    await expect(
      asUser(db, u.clinicOwner, (tx) => tx.exec(insertPost(emp.exampleClinic, "hide-me", "hidden"))),
    ).rejects.toThrow(/Only an admin can hide/);
    await expect(
      asUser(db, u.clinicOwner, (tx) => tx.query("update news_posts set status = 'hidden' where slug = 'clinic-opening'")),
    ).rejects.toThrow(/Only an admin can hide/);
    await expect(
      asUser(db, u.clinicOwner, (tx) => tx.query("update news_posts set status = 'published' where slug = 'clinic-hidden'")),
    ).rejects.toThrow(/Only an admin can hide/);
    const deleted = await asUser(db, u.clinicOwner, (tx) => tx.query("delete from news_posts where slug = 'clinic-hidden'"));
    expect(deleted.affectedRows).toBe(0);
  });

  it("cannot set reported_count or move a post to another employer", async () => {
    await expect(
      asUser(db, u.clinicOwner, (tx) => tx.query("update news_posts set reported_count = 0 where slug = 'clinic-opening'")),
    ).rejects.toThrow(PERMISSION);
    await expect(
      asUser(db, u.clinicOwner, (tx) =>
        tx.query("update news_posts set employer_id = $1 where slug = 'clinic-opening'", [emp.sampleLogistics]),
      ),
    ).rejects.toThrow(PERMISSION);
    await expect(
      asUser(db, u.clinicOwner, (tx) =>
        tx.exec(`insert into news_posts (employer_id, slug, type, title, reported_count)
                 values ('${emp.exampleClinic}', 'counted', 'update', 'Test', 5)`),
      ),
    ).rejects.toThrow(PERMISSION);
  });

  it("the service role can hide a post", async () => {
    await withRollback(async (tx) => {
      await tx.exec("set local role service_role");
      const result = await tx.query("update news_posts set status = 'hidden' where slug = 'clinic-opening'");
      expect(result.affectedRows).toBe(1);
    });
  });

  it("allows one post per employer per period_key", async () => {
    await expect(
      asService(db, (tx) =>
        tx.exec(`insert into news_posts (employer_id, slug, type, title, status, published_at, period_key)
                 values ('${emp.exampleClinic}', 'second-in-period', 'update', 'Test', 'published', now(), '2026-10')`),
      ),
    ).rejects.toThrow(/duplicate key/);
  });
});

describe("billing and stats are private to the employer", () => {
  it("an employer user reads only their own memberships", async () => {
    const clinic = await rowsAs<{ employer_id: string }>(db, user(u.clinicOwner), "select employer_id from memberships");
    expect(clinic.map((r) => r.employer_id)).toEqual([emp.exampleClinic]);
    const logistics = await rowsAs<{ employer_id: string }>(
      db,
      user(u.logisticsOwner),
      "select employer_id from memberships",
    );
    expect(logistics.map((r) => r.employer_id)).toEqual([emp.sampleLogistics]);
    const other = await rowsAs(db, user(u.clinicOwner), "select id from memberships where employer_id = $1", [
      emp.sampleLogistics,
    ]);
    expect(other).toHaveLength(0);
    expect(await rowsAs(db, user(u.noEmployer), "select id from memberships")).toHaveLength(0);
  });

  it("featured_placements and employer_stats_daily follow the same rule", async () => {
    for (const table of ["featured_placements", "employer_stats_daily"]) {
      const rows = await rowsAs<{ employer_id: string }>(db, user(u.clinicOwner), `select employer_id from ${table}`);
      expect(rows.map((r) => r.employer_id), table).toEqual([emp.exampleClinic]);
    }
  });

  it("anon cannot read memberships, featured_placements, stats or employer_users", async () => {
    for (const table of ["memberships", "featured_placements", "employer_stats_daily", "employer_users"]) {
      await expect(rowsAs(db, anon, `select id from ${table}`), table).rejects.toThrow(PERMISSION);
    }
  });

  it("an employer user sees their own team, not other teams", async () => {
    const rows = await rowsAs<{ user_id: string }>(db, user(u.clinicOwner), "select user_id from employer_users");
    expect(rows.map((r) => r.user_id).sort()).toEqual([u.clinicOwner, u.clinicInvitee].sort());
    const invitee = await rowsAs<{ user_id: string }>(db, user(u.clinicInvitee), "select user_id from employer_users");
    expect(invitee.map((r) => r.user_id)).toEqual([u.clinicInvitee]);
  });

  it("employer users cannot write billing tables", async () => {
    await expect(
      asUser(db, u.clinicOwner, (tx) =>
        tx.query("update memberships set status = 'active' where employer_id = $1", [emp.exampleClinic]),
      ),
    ).rejects.toThrow(PERMISSION);
    await expect(
      asUser(db, u.clinicOwner, (tx) =>
        tx.query("insert into featured_placements (employer_id) values ($1)", [emp.exampleClinic]),
      ),
    ).rejects.toThrow(PERMISSION);
  });
});

describe("quiz_sessions: select by id only", () => {
  it("anon and authenticated cannot select, insert or update the table", async () => {
    await expect(rowsAs(db, anon, "select id from quiz_sessions")).rejects.toThrow(PERMISSION);
    await expect(rowsAs(db, user(u.noEmployer), "select id from quiz_sessions")).rejects.toThrow(PERMISSION);
    await expect(
      rowsAs(db, anon, "insert into quiz_sessions (quiz_version, answers, scores) values (1, '{}', '{}')"),
    ).rejects.toThrow(PERMISSION);
  });

  it("get_quiz_session returns the one row for a known id", async () => {
    const rows = await rowsAs<{ id: string; quiz_version: number; result_slugs: string[] }>(
      db,
      anon,
      "select * from get_quiz_session($1)",
      [ids.quizSession],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.quiz_version).toBe(1);
    expect(rows[0]?.result_slugs).toEqual(["cnc-machinist"]);
    const none = await rowsAs(db, anon, "select * from get_quiz_session($1)", [
      "00000000-0000-4000-8000-000000000000",
    ]);
    expect(none).toHaveLength(0);
  });

  it("the service role inserts sessions", async () => {
    const rows = await asService(db, (tx) =>
      tx.query<{ id: string }>(
        "insert into quiz_sessions (quiz_version, answers, scores, school_code) values (1, '{}', '{}', 'unknown-code') returning id",
      ),
    );
    expect(rows.rows).toHaveLength(1);
  });
});

describe("school_codes: active codes, public columns only", () => {
  it("anon lists active codes", async () => {
    const rows = await rowsAs<{ code: string }>(db, anon, "select code, school_name, district, active from school_codes");
    expect(rows.map((r) => r.code)).toEqual(["example-high"]);
  });

  it("anon cannot read contact columns", async () => {
    await expect(rowsAs(db, anon, "select contact_email from school_codes")).rejects.toThrow(PERMISSION);
    await expect(rowsAs(db, anon, "select contact_name from school_codes")).rejects.toThrow(PERMISSION);
  });
});

describe("service-role-only tables", () => {
  const tables = [
    "subscribers",
    "school_inquiries",
    "contact_messages",
    "employer_inquiries",
    "employer_events",
    "stripe_events",
    "rate_limits",
  ];

  it("deny anon and authenticated entirely", async () => {
    for (const table of tables) {
      await expect(rowsAs(db, anon, `select * from ${table}`), table).rejects.toThrow(PERMISSION);
      await expect(rowsAs(db, user(u.clinicOwner), `select * from ${table}`), table).rejects.toThrow(PERMISSION);
    }
    await expect(
      rowsAs(db, anon, "insert into contact_messages (name, email, message) values ('a', 'b@example.com', 'c')"),
    ).rejects.toThrow(PERMISSION);
  });

  it("service-role utilities are not executable by anon", async () => {
    await expect(rowsAs(db, anon, "select rollup_employer_stats(current_date)")).rejects.toThrow(PERMISSION);
    await expect(rowsAs(db, anon, "select rate_limit_hit('k', 60, 5)")).rejects.toThrow(PERMISSION);
  });

  it("subscribers stores emails lowercased", async () => {
    const { rows } = await db.query<{ email: string }>("select email from subscribers");
    expect(rows.map((r) => r.email)).toEqual(["reader@example.com"]);
  });
});

describe("storage: employer-logos", () => {
  const insertObject = (name: string) =>
    `insert into storage.objects (bucket_id, name) values ('employer-logos', '${name}')`;

  it("creates a public bucket limited to PNG and SVG", async () => {
    const { rows } = await db.query<{ public: boolean; allowed_mime_types: string[] }>(
      "select public, allowed_mime_types from storage.buckets where id = 'employer-logos'",
    );
    expect(rows[0]?.public).toBe(true);
    expect(rows[0]?.allowed_mime_types).toEqual(["image/png", "image/svg+xml"]);
  });

  // Phase 5 (20261028000500_logo_uploads.sql): employer users no longer write objects directly;
  // the listing Server Actions upload checked files with the service role. Reads of their own
  // folder stay.
  it("an employer user cannot write objects, even in their own folder; the service role can", async () => {
    await expect(asUser(db, u.clinicOwner, (tx) => tx.exec(insertObject(`${emp.exampleClinic}/direct.svg`)))).rejects.toThrow(RLS_VIOLATION);
    await db.exec(insertObject(`${emp.exampleClinic}/logo.png`));
    const own = await asUser(db, u.clinicOwner, (tx) => tx.query("select name from storage.objects where name = $1", [`${emp.exampleClinic}/logo.png`]));
    expect(own.rows).toHaveLength(1);
    for (const name of [`${emp.sampleLogistics}/logo.png`, "not-a-uuid/logo.png", "logo.png"]) {
      await expect(asUser(db, u.clinicOwner, (tx) => tx.exec(insertObject(name))), name).rejects.toThrow(RLS_VIOLATION);
    }
    await expect(asAnon(db, (tx) => tx.exec(insertObject(`${emp.exampleClinic}/anon.png`)))).rejects.toThrow(
      RLS_VIOLATION,
    );
    await expect(
      asUser(db, u.clinicInvitee, (tx) => tx.exec(insertObject(`${emp.exampleClinic}/invitee.png`))),
    ).rejects.toThrow(RLS_VIOLATION);
  });

  it("an employer user cannot replace or delete another employer's logo", async () => {
    await db.exec(insertObject(`${emp.sampleLogistics}/logo.png`));
    const updated = await asUser(db, u.clinicOwner, (tx) =>
      tx.query("update storage.objects set name = name where name = $1", [`${emp.sampleLogistics}/logo.png`]),
    );
    expect(updated.affectedRows).toBe(0);
    const deleted = await asUser(db, u.clinicOwner, (tx) =>
      tx.query("delete from storage.objects where name = $1", [`${emp.sampleLogistics}/logo.png`]),
    );
    expect(deleted.affectedRows).toBe(0);
    // Their own logo too: replacing a logo means a new checked upload through the app.
    const own = await asUser(db, u.logisticsOwner, (tx) =>
      tx.query("delete from storage.objects where name = $1", [`${emp.sampleLogistics}/logo.png`]),
    );
    expect(own.affectedRows).toBe(0);
  });
});
