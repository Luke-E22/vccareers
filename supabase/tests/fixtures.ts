/**
 * Test fixtures for the RLS and search tests. Inserted as the migration owner (bypasses RLS).
 *
 * Haas Automation (Oxnard, manufacturing) is the one real employer, because SPEC Phase 4 names it
 * as the search acceptance case; only its name, city and industry are used. Every other employer
 * is clearly fictional (Example Clinic, Sample Logistics...). No real people: contacts and users
 * are placeholders at example.com. RIASEC values are synthetic test numbers, not O*NET data.
 */
import type { PGlite } from "@electric-sql/pglite";

const id = (prefix: number, n: number) =>
  `${String(prefix).padStart(8, "0")}-0000-4000-8000-${String(n).padStart(12, "0")}`;

export const ids = {
  industry: {
    manufacturing: id(10, 1),
    healthcare: id(10, 2),
    logistics: id(10, 3),
    agriculture: id(10, 4),
  },
  careerType: {
    cncMachinist: id(20, 1),
    medicalAssistant: id(20, 2),
    deliveryDriver: id(20, 3),
    unpublished: id(20, 4),
  },
  institution: { exampleCollege: id(30, 1) },
  employer: {
    haas: id(40, 1),
    exampleClinic: id(40, 2),
    sampleLogistics: id(40, 3),
    sampleBakery: id(40, 4),
    exampleHidden: id(40, 5),
    exampleDraft: id(40, 6),
  },
  user: {
    clinicOwner: id(50, 1),
    logisticsOwner: id(50, 2),
    clinicInvitee: id(50, 3),
    noEmployer: id(50, 4),
  },
  quizSession: id(60, 1),
} as const;

const SYNTHETIC_RIASEC = `'{"r":4,"i":4,"a":4,"s":4,"e":4,"c":4}'::jsonb`;

export async function loadFixtures(db: PGlite): Promise<void> {
  const { industry: ind, careerType: ct, employer: emp, user: u, institution: inst } = ids;
  await db.exec(`
    insert into public.industries (id, slug, name, sort_order) values
      ('${ind.manufacturing}', 'manufacturing', 'Manufacturing', 1),
      ('${ind.healthcare}', 'healthcare', 'Healthcare', 2),
      ('${ind.logistics}', 'transportation-logistics', 'Transportation and logistics', 3),
      ('${ind.agriculture}', 'agriculture', 'Agriculture and food', 4);

    insert into public.institutions (id, slug, name, type, city) values
      ('${inst.exampleCollege}', 'example-college', 'Example Community College', 'community_college', 'Ventura');

    insert into public.career_types (id, slug, title, industry_id, summary, riasec, published) values
      ('${ct.cncMachinist}', 'cnc-machinist', 'CNC machinist', '${ind.manufacturing}', 'Test summary.', ${SYNTHETIC_RIASEC}, true),
      ('${ct.medicalAssistant}', 'medical-assistant', 'Medical assistant', '${ind.healthcare}', 'Test summary.', ${SYNTHETIC_RIASEC}, true),
      ('${ct.deliveryDriver}', 'delivery-driver', 'Delivery and courier driver', '${ind.logistics}', 'Test summary.', ${SYNTHETIC_RIASEC}, true),
      ('${ct.unpublished}', 'unpublished-type', 'Unpublished type', '${ind.logistics}', null, null, false);

    insert into public.pathway_steps (career_type_id, position, title, institution_id) values
      ('${ct.cncMachinist}', 1, 'Take a test step', '${inst.exampleCollege}'),
      ('${ct.cncMachinist}', 2, 'Take a second test step', null),
      ('${ct.unpublished}', 1, 'A step of an unpublished type', null);

    insert into public.employers
      (id, slug, name, industry_id, sector, size, hq_city, cities, status, published,
       email_domain, contact_name, contact_email, contact_phone, outreach_notes, priority,
       outreach_status, claim_pending, claim_requested_email)
    values
      ('${emp.haas}', 'haas-automation', 'Haas Automation', '${ind.manufacturing}', 'private', null,
       'Oxnard', array['Oxnard'], 'basic', true,
       'example.com', 'Test Contact', 'outreach-test@example.com', '555-0100', 'fixture note', 1,
       'contacted', true, 'claimer@example.com'),
      ('${emp.exampleClinic}', 'example-clinic', 'Example Clinic', '${ind.healthcare}', 'nonprofit', '50-249',
       'Ventura', array['Oxnard', 'Ventura'], 'member', true,
       'example.org', 'Test Contact', 'clinic-contact@example.com', null, null, 2,
       'member', false, null),
      ('${emp.sampleLogistics}', 'sample-logistics', 'Sample Logistics', '${ind.logistics}', 'private', '250-999',
       'Simi Valley', array['Simi Valley'], 'lapsed', true,
       null, null, null, null, null, 3, 'member', false, null),
      ('${emp.sampleBakery}', 'sample-bakery', 'Sample Bakery', '${ind.agriculture}', 'private', '1-49',
       'Santa Paula', array['Santa Paula'], 'member', true,
       null, null, null, null, null, 3, 'member', false, null),
      ('${emp.exampleHidden}', 'example-hidden', 'Example Hidden Co', '${ind.manufacturing}', 'private', null,
       'Oxnard', array['Oxnard'], 'hidden', true,
       null, null, null, null, null, null, 'not_contacted', false, null),
      ('${emp.exampleDraft}', 'example-draft', 'Example Draft Co', '${ind.manufacturing}', 'private', null,
       'Oxnard', array['Oxnard'], 'basic', false,
       null, null, null, null, null, null, 'not_contacted', false, null);

    insert into public.employer_career_types (employer_id, career_type_id, note) values
      ('${emp.haas}', '${ct.cncMachinist}', 'test note'),
      ('${emp.exampleClinic}', '${ct.medicalAssistant}', null),
      ('${emp.sampleLogistics}', '${ct.deliveryDriver}', null),
      ('${emp.exampleHidden}', '${ct.cncMachinist}', null),
      ('${emp.exampleDraft}', '${ct.cncMachinist}', null);

    insert into auth.users (id, email) values
      ('${u.clinicOwner}', 'clinic-owner@example.com'),
      ('${u.logisticsOwner}', 'logistics-owner@example.com'),
      ('${u.clinicInvitee}', 'clinic-invitee@example.com'),
      ('${u.noEmployer}', 'nobody@example.com');

    insert into public.employer_users (employer_id, user_id, role, accepted_at) values
      ('${emp.exampleClinic}', '${u.clinicOwner}', 'owner', now()),
      ('${emp.sampleLogistics}', '${u.logisticsOwner}', 'owner', now()),
      ('${emp.exampleClinic}', '${u.clinicInvitee}', 'editor', null);

    insert into public.memberships
      (employer_id, tier, stripe_customer_id, stripe_subscription_id, status, current_period_start, current_period_end)
    values
      ('${emp.exampleClinic}', 'monthly', 'cus_test_clinic', 'sub_test_clinic', 'active', now() - interval '10 days', now() + interval '20 days'),
      ('${emp.sampleLogistics}', 'annual', 'cus_test_logistics', 'sub_test_logistics', 'lapsed', now() - interval '400 days', now() - interval '40 days'),
      ('${emp.sampleBakery}', 'quarterly', 'cus_test_bakery', 'sub_test_bakery', 'canceled', now() - interval '90 days', now() - interval '2 days'),
      ('${emp.exampleHidden}', 'monthly', 'cus_test_hidden', 'sub_test_hidden', 'active', now() - interval '10 days', now() + interval '20 days');

    insert into public.featured_placements (employer_id, status, weight, notes) values
      ('${emp.exampleClinic}', 'active', 1, 'test placement'),
      ('${emp.sampleLogistics}', 'ended', 1, 'test placement');

    insert into public.employer_stats_daily (employer_id, date, profile_views) values
      ('${emp.exampleClinic}', current_date, 3),
      ('${emp.sampleLogistics}', current_date, 5);

    insert into public.news_posts (employer_id, slug, type, title, excerpt, status, published_at, period_key) values
      ('${emp.exampleClinic}', 'clinic-opening', 'opening', 'Clinic opening', 'Test.', 'published', now() - interval '5 days', '2026-10'),
      ('${emp.exampleClinic}', 'clinic-draft', 'update', 'Clinic draft', 'Test.', 'draft', null, null),
      ('${emp.exampleClinic}', 'clinic-future', 'update', 'Clinic future', 'Test.', 'published', now() + interval '3 days', null),
      ('${emp.exampleClinic}', 'clinic-hidden', 'update', 'Clinic hidden', 'Test.', 'hidden', now() - interval '6 days', null),
      ('${emp.sampleLogistics}', 'logistics-opening', 'opening', 'Logistics opening', 'Test.', 'published', now() - interval '5 days', '2026'),
      ('${emp.sampleBakery}', 'bakery-event', 'event', 'Bakery event', 'Test.', 'published', now() - interval '2 days', '2026-Q4'),
      ('${emp.exampleHidden}', 'hidden-employer-post', 'opening', 'Hidden employer post', 'Test.', 'published', now() - interval '2 days', '2026-10');

    insert into public.quiz_sessions (id, quiz_version, answers, scores, result_slugs) values
      ('${ids.quizSession}', 1, '{"1":5}'::jsonb, '{"r":1}'::jsonb, array['cnc-machinist']);

    insert into public.school_codes (code, school_name, district, contact_name, contact_email, active) values
      ('example-high', 'Example High School', 'Example Unified', 'Test Counselor', 'counselor@example.com', true),
      ('retired-high', 'Retired High School', 'Example Unified', 'Test Counselor', 'counselor@example.com', false);

    insert into public.subscribers (email, audience) values ('  Reader@Example.com ', 'parent_counselor');
    insert into public.contact_messages (name, email, message) values ('Test Person', 'person@example.com', 'Hello');
  `);
}
