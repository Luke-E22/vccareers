/**
 * Builds an EmployerContext for a verified user from a ContextSource. Pure apart from the source,
 * so the selection rules are unit-tested with fakes (lib/auth/context.test.ts); the Supabase
 * source is in lib/auth/supabase-source.ts.
 */
import { isTier } from "@/lib/billing/tiers";
import type { MembershipStatus } from "@/lib/billing/quotas";
import type { EmployerStatus, SizeBand } from "@/lib/data/types";
import type { EmployerContext, EmployerRole, MembershipSummary, SessionUser } from "./types";

export interface EmployerLinkRow {
  employer_id: string;
  role: EmployerRole;
  accepted_at: string | null;
  created_at: string;
}

/** The employer columns an employer user may read (column grants in 20261027000400_rls.sql). */
export interface EmployerSelfRow {
  id: string;
  slug: string;
  name: string;
  status: EmployerStatus;
  published: boolean;
  summary: string | null;
  description: string | null;
  logo_url: string | null;
  website: string | null;
  careers_url: string | null;
  cities: string[];
  hq_city: string | null;
  size: SizeBand | null;
  industry_slug: string | null;
}

export interface MembershipRow {
  tier: string;
  status: MembershipStatus;
  current_period_start: string | null;
  current_period_end: string | null;
  grace_until: string | null;
  cancel_at: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  created_at: string;
}

/** Admin-only employer columns (no grant to authenticated), read for a verified user's own employer. */
export interface EmployerPrivateRow {
  claim_pending: boolean;
  email_domain: string | null;
}

export interface ContextSource {
  /** The user's employer_users rows (RLS: their own). */
  employerLinks(userId: string): Promise<EmployerLinkRow[]>;
  employer(employerId: string): Promise<EmployerSelfRow | null>;
  memberships(employerId: string): Promise<MembershipRow[]>;
  /** null when the service role is not configured. */
  privateFields(employerId: string): Promise<EmployerPrivateRow | null>;
}

/**
 * The listing a user manages: accepted rows only (RLS treats unaccepted invites as no access),
 * owner before editor, then the oldest. A user on two teams sees the one they own.
 * [CONFIRM: no team switcher in v1; a user who manages two listings sees one]
 */
export function pickEmployerLink(rows: readonly EmployerLinkRow[]): EmployerLinkRow | null {
  const accepted = rows.filter((r) => r.accepted_at);
  accepted.sort((a, b) => {
    if (a.role !== b.role) return a.role === "owner" ? -1 : 1;
    return a.created_at.localeCompare(b.created_at) || a.employer_id.localeCompare(b.employer_id);
  });
  return accepted[0] ?? null;
}

/** Statuses that still describe a running subscription, best first. */
const STATUS_RANK: Record<MembershipStatus, number> = {
  active: 0,
  trialing: 1,
  past_due: 2,
  canceled: 3,
  lapsed: 4,
};

/**
 * The membership that describes the employer now: a running one before an ended one, then the
 * latest period end, then the newest row. Rows with an unknown tier are ignored.
 */
export function pickMembership(rows: readonly MembershipRow[]): MembershipSummary | null {
  const valid = rows.filter((r) => isTier(r.tier));
  valid.sort((a, b) => {
    const rank = STATUS_RANK[a.status] - STATUS_RANK[b.status];
    if (rank !== 0) return rank;
    const end = (b.current_period_end ?? "").localeCompare(a.current_period_end ?? "");
    if (end !== 0) return end;
    return b.created_at.localeCompare(a.created_at);
  });
  const row = valid[0];
  if (!row || !isTier(row.tier)) return null;
  return {
    tier: row.tier,
    status: row.status,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    graceUntil: row.grace_until,
    cancelAt: row.cancel_at,
    stripeCustomerId: row.stripe_customer_id,
    stripeSubscriptionId: row.stripe_subscription_id,
  };
}

/** The context for a verified user, or null when they manage no listing. */
export async function buildEmployerContext(user: SessionUser, source: ContextSource): Promise<EmployerContext | null> {
  const link = pickEmployerLink(await source.employerLinks(user.id));
  if (!link) return null;
  const [employer, memberships, privateFields] = await Promise.all([
    source.employer(link.employer_id),
    source.memberships(link.employer_id),
    source.privateFields(link.employer_id),
  ]);
  if (!employer) return null;
  return {
    user,
    employer: {
      id: employer.id,
      slug: employer.slug,
      name: employer.name,
      status: employer.status,
      published: employer.published,
      claimPending: privateFields?.claim_pending ?? false,
      summary: employer.summary,
      description: employer.description,
      logoUrl: employer.logo_url,
      website: employer.website,
      careersUrl: employer.careers_url,
      cities: employer.cities,
      hqCity: employer.hq_city,
      industrySlug: employer.industry_slug,
      size: employer.size,
      emailDomain: privateFields?.email_domain ?? null,
    },
    role: link.role,
    membership: pickMembership(memberships),
    demo: false,
  };
}
