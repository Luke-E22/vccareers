/**
 * The AUTH contract types (Phase 5). The dashboard, composer, billing and admin code import these
 * from lib/auth/session.ts; this file has no runtime code so client components can import the
 * types too. Dates are ISO strings (as the database returns them), so a context can be passed to
 * a client component as is.
 */
import type { MembershipStatus } from "@/lib/billing/quotas";
import type { Tier } from "@/lib/billing/tiers";
import type { EmployerStatus, SizeBand } from "@/lib/data/types";

/** A Supabase Auth user. `email` is lowercased; it is the address the magic link was sent to. */
export interface SessionUser {
  id: string;
  email: string;
}

export type EmployerRole = "owner" | "editor";

/** The signed-in user's employer row: the public profile columns plus the claim fields admin set. */
export interface EmployerSummary {
  id: string;
  slug: string;
  name: string;
  status: EmployerStatus;
  published: boolean;
  /** A claim whose email domain did not match waits for admin approval (SPEC 10.2 step 3). */
  claimPending: boolean;
  summary: string | null;
  /** Markdown, as stored (not masked by status: the employer edits it). */
  description: string | null;
  logoUrl: string | null;
  website: string | null;
  careersUrl: string | null;
  cities: string[];
  hqCity: string | null;
  /** Industry slug. */
  industrySlug: string | null;
  size: SizeBand | null;
  /** The domain a claim is verified against (from the website). Never shown publicly. */
  emailDomain: string | null;
}

/** The employer's current membership, as the Stripe webhook last wrote it. */
export interface MembershipSummary {
  tier: Tier;
  status: MembershipStatus;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  graceUntil: string | null;
  cancelAt: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}

export interface EmployerContext {
  user: SessionUser;
  employer: EmployerSummary;
  role: EmployerRole;
  membership: MembershipSummary | null;
  /** True for the read-only demo context (no Supabase, not production). Writes must refuse. */
  demo: boolean;
}
