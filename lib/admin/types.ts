/**
 * Shapes the admin pages share (client-safe: types and constants only). Employer rows keep the
 * database's snake_case so the table, the edit form and the CSV export read the same fields.
 */
import type { AdminEmployerRpcRow } from "./database.types";
import type { Database } from "@/lib/data/database.types";

type Enums = Database["public"]["Enums"];

export type EmployerStatus = Enums["employer_status"];
export type OutreachStatus = Enums["outreach_status"];
export type MembershipStatus = Enums["membership_status"];
export type MembershipTier = Enums["membership_tier"];
export type FeaturedStatus = Enums["featured_status"];

/**
 * One employer in the admin table: every column, the industry and the career types it hires for.
 * created_at and updated_at are null in demo mode (the seed files have none).
 */
export type AdminEmployer = Omit<AdminEmployerRpcRow, "total_count" | "created_at" | "updated_at"> & {
  created_at: string | null;
  updated_at: string | null;
};

export interface AdminEmployerPage {
  items: AdminEmployer[];
  total: number;
  page: number;
  perPage: number;
  /** True when the rows come from the seed files (demo mode), not the database. */
  seed: boolean;
}

export interface CareerTypeOption {
  id: string;
  slug: string;
  title: string;
}

export interface AdminMembership {
  id: string;
  employerId: string;
  employerSlug: string | null;
  employerName: string | null;
  tier: MembershipTier;
  status: MembershipStatus;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  currentPeriodStart: string | null;
  currentPeriodEnd: string | null;
  cancelAt: string | null;
  graceUntil: string | null;
  createdAt: string | null;
}

export interface AdminPlacement {
  id: string;
  employerId: string;
  employerSlug: string | null;
  employerName: string | null;
  employerStatus: EmployerStatus | null;
  status: FeaturedStatus;
  weight: number;
  startsAt: string | null;
  endsAt: string | null;
  notes: string | null;
  /** Null for a placement admin made (no Stripe subscription item), like the founding partner's. */
  stripeSubscriptionItemId: string | null;
}

export type ClaimKind = "pending" | "held";

export interface ClaimRequest {
  employerId: string;
  employerSlug: string;
  employerName: string;
  employerStatus: EmployerStatus;
  published: boolean;
  website: string | null;
  emailDomain: string | null;
  claimPending: boolean;
  /** Null for a pending claim whose owner row is missing (admin can only reject it). */
  userId: string | null;
  requesterEmail: string | null;
  /** pending: domain did not match, the claimant can sign in and draft. held: hand review, signed out. */
  kind: ClaimKind;
  ownerAccepted: boolean;
  requestedAt: string | null;
  /** Accepted team members other than the requester. */
  otherTeamMembers: number;
  /** Every membership on the listing (newest first). */
  memberships: AdminMembership[];
}

export interface AdminOverview {
  employers: number;
  published: number;
  members: number;
  claimsWaiting: number;
  liveMemberships: number;
  activePlacements: number;
  seed: boolean;
}

export const EMPLOYER_STATUSES = ["basic", "member", "lapsed", "hidden"] as const satisfies readonly EmployerStatus[];
export const OUTREACH_STATUSES = ["not_contacted", "contacted", "interested", "declined", "member"] as const satisfies readonly OutreachStatus[];
export const MEMBERSHIP_STATUSES = ["active", "trialing", "past_due", "canceled", "lapsed"] as const satisfies readonly MembershipStatus[];

export const EMPLOYER_STATUS_LABELS: Record<EmployerStatus, string> = {
  basic: "Basic",
  member: "Member",
  lapsed: "Lapsed",
  hidden: "Hidden",
};

export const OUTREACH_LABELS: Record<OutreachStatus, string> = {
  not_contacted: "Not contacted",
  contacted: "Contacted",
  interested: "Interested",
  declined: "Declined",
  member: "Member",
};

export const MEMBERSHIP_STATUS_LABELS: Record<MembershipStatus, string> = {
  active: "Active",
  trialing: "Trialing",
  past_due: "Past due",
  canceled: "Canceled",
  lapsed: "Lapsed",
};

export const FEATURED_STATUS_LABELS: Record<FeaturedStatus, string> = {
  active: "Active",
  paused: "Paused",
  ended: "Ended",
};

/** lib/billing/webhooks.ts HELD_PLACEMENT_NOTE (kept here so client components need no billing import). */
export const HELD_PLACEMENT_NOTE = "Held until the listing claim is approved";
