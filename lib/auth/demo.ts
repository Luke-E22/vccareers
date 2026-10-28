import "server-only";

import members from "@/data/members.json";
import { isTier } from "@/lib/billing/tiers";
import type { MembershipStatus } from "@/lib/billing/quotas";
import { getSeedStore } from "@/lib/data/seed-store";
import { emailDomainFromWebsite } from "@/lib/data/sweep";
import type { EmployerContext } from "./types";

/** The seeded member the demo dashboard shows (data/members.json). */
export const DEMO_EMPLOYER_SLUG = "curri";

/** A placeholder user: example.com is reserved, so the address can never reach a real inbox. */
export const DEMO_USER = { id: "00000000-0000-4000-8000-000000000001", email: "demo@example.com" } as const;

const MEMBERSHIP_STATUSES: readonly MembershipStatus[] = ["trialing", "active", "past_due", "canceled", "lapsed"];

function isMembershipStatus(value: unknown): value is MembershipStatus {
  return typeof value === "string" && (MEMBERSHIP_STATUSES as readonly string[]).includes(value);
}

/**
 * The read-only demo context: Curri's seeded listing and its data/members.json membership (no
 * Stripe ids, no period dates: the seed has none). Null when the seed has no published Curri row.
 * Callers decide when demo mode applies (lib/auth/session.ts).
 */
export function demoEmployerContext(): EmployerContext | null {
  const employer = getSeedStore().employerBySlug.get(DEMO_EMPLOYER_SLUG);
  if (!employer || !employer.published) return null;
  const seeded = (members as ReadonlyArray<{ employer_slug: string; tier: string; status: string }>).find(
    (m) => m.employer_slug === DEMO_EMPLOYER_SLUG,
  );
  const membership =
    seeded && isTier(seeded.tier) && isMembershipStatus(seeded.status)
      ? {
          tier: seeded.tier,
          status: seeded.status,
          currentPeriodStart: null,
          currentPeriodEnd: null,
          graceUntil: null,
          cancelAt: null,
          stripeCustomerId: null,
          stripeSubscriptionId: null,
        }
      : null;
  return {
    user: { ...DEMO_USER },
    employer: {
      id: employer.id,
      slug: employer.slug,
      name: employer.name,
      status: employer.status,
      published: employer.published,
      claimPending: false,
      summary: employer.summary,
      description: employer.description,
      logoUrl: employer.logo_url,
      website: employer.website,
      careersUrl: employer.careers_url,
      cities: [...employer.cities],
      hqCity: employer.hq_city,
      industrySlug: employer.industry,
      size: employer.size,
      emailDomain: emailDomainFromWebsite(employer.website),
    },
    role: "owner",
    membership,
    demo: true,
  };
}
