/**
 * The parts of lib/auth/session's EmployerContext the dashboard reads. Declared structurally so the
 * dashboard depends only on the fields it uses; the real EmployerContext is assignable to it.
 */
import type { MembershipStatus } from "@/lib/billing/quotas";
import type { Tier } from "@/lib/billing/tiers";

type Maybe<T> = T | null | undefined;
type When = Maybe<string | Date>;

export interface DashboardEmployer {
  id: string;
  slug: string;
  name: string;
  status: "basic" | "member" | "lapsed" | "hidden";
  published: boolean;
  claimPending: boolean;
  summary?: Maybe<string>;
  description?: Maybe<string>;
  logoUrl?: Maybe<string>;
  website?: Maybe<string>;
  careersUrl?: Maybe<string>;
  cities: readonly string[];
  hqCity?: Maybe<string>;
  industrySlug?: Maybe<string>;
  size?: Maybe<string>;
}

export interface DashboardMembership {
  tier: Tier;
  status: MembershipStatus;
  currentPeriodStart?: When;
  currentPeriodEnd?: When;
  graceUntil?: When;
  cancelAt?: When;
  stripeCustomerId?: Maybe<string>;
  stripeSubscriptionId?: Maybe<string>;
}

export interface DashboardContext {
  user: { id: string; email: string };
  employer: DashboardEmployer;
  role: "owner" | "editor";
  membership: DashboardMembership | null;
  demo: boolean;
}

/** The membership in the shape lib/billing/quotas and the composer rules take. */
export function membershipForQuota(m: DashboardMembership | null) {
  if (!m) return null;
  return { tier: m.tier, status: m.status, graceUntil: m.graceUntil ?? null };
}
