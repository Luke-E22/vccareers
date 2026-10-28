import { describe, expect, it, vi } from "vitest";
import {
  buildEmployerContext,
  pickEmployerLink,
  pickMembership,
  type ContextSource,
  type EmployerLinkRow,
  type EmployerSelfRow,
  type MembershipRow,
} from "./context";

const user = { id: "user-1", email: "pat@curri.com" };

function link(over: Partial<EmployerLinkRow>): EmployerLinkRow {
  return { employer_id: "emp-a", role: "editor", accepted_at: "2026-10-01T00:00:00Z", created_at: "2026-10-01T00:00:00Z", ...over };
}

function membership(over: Partial<MembershipRow>): MembershipRow {
  return {
    tier: "monthly",
    status: "active",
    current_period_start: "2026-10-01T00:00:00Z",
    current_period_end: "2027-10-01T00:00:00Z",
    grace_until: "2027-10-15T00:00:00Z",
    cancel_at: null,
    stripe_customer_id: "cus_test",
    stripe_subscription_id: "sub_test",
    created_at: "2026-10-01T00:00:00Z",
    ...over,
  };
}

const employerRow: EmployerSelfRow = {
  id: "emp-a",
  slug: "acme-test",
  name: "Acme Test Co",
  status: "member",
  published: true,
  summary: "Test summary.",
  description: "Test description.",
  logo_url: null,
  website: "https://acme.example",
  careers_url: null,
  cities: ["Oxnard"],
  hq_city: "Oxnard",
  size: "50-249",
  industry_slug: "manufacturing",
};

function source(over: Partial<ContextSource> = {}): ContextSource {
  return {
    employerLinks: vi.fn(async () => [link({ role: "owner" })]),
    employer: vi.fn(async () => employerRow),
    memberships: vi.fn(async () => [membership({})]),
    privateFields: vi.fn(async () => ({ claim_pending: true, email_domain: "acme.example" })),
    ...over,
  };
}

describe("pickEmployerLink", () => {
  it("ignores invitations that were never accepted", () => {
    expect(pickEmployerLink([link({ accepted_at: null })])).toBeNull();
  });

  it("prefers a listing the user owns, then the oldest", () => {
    const rows = [
      link({ employer_id: "emp-edit", role: "editor", created_at: "2026-01-01T00:00:00Z" }),
      link({ employer_id: "emp-own-new", role: "owner", created_at: "2026-09-01T00:00:00Z" }),
      link({ employer_id: "emp-own-old", role: "owner", created_at: "2026-02-01T00:00:00Z" }),
    ];
    expect(pickEmployerLink(rows)?.employer_id).toBe("emp-own-old");
    expect(pickEmployerLink(rows.slice(0, 1))?.employer_id).toBe("emp-edit");
  });
});

describe("pickMembership", () => {
  it("is null with no rows or only unknown tiers", () => {
    expect(pickMembership([])).toBeNull();
    expect(pickMembership([membership({ tier: "platinum" })])).toBeNull();
  });

  it("prefers a running membership over an ended one, then the latest period", () => {
    const picked = pickMembership([
      membership({ status: "lapsed", tier: "annual", current_period_end: "2028-01-01T00:00:00Z" }),
      membership({ status: "active", tier: "weekly", current_period_end: "2027-01-01T00:00:00Z" }),
      membership({ status: "active", tier: "monthly", current_period_end: "2027-06-01T00:00:00Z" }),
    ]);
    expect(picked).toMatchObject({ tier: "monthly", status: "active", currentPeriodEnd: "2027-06-01T00:00:00Z" });
  });

  it("maps every field to camelCase", () => {
    expect(pickMembership([membership({ status: "past_due", cancel_at: "2027-01-01T00:00:00Z" })])).toEqual({
      tier: "monthly",
      status: "past_due",
      currentPeriodStart: "2026-10-01T00:00:00Z",
      currentPeriodEnd: "2027-10-01T00:00:00Z",
      graceUntil: "2027-10-15T00:00:00Z",
      cancelAt: "2027-01-01T00:00:00Z",
      stripeCustomerId: "cus_test",
      stripeSubscriptionId: "sub_test",
    });
  });
});

describe("buildEmployerContext", () => {
  it("builds the contract shape for a verified owner", async () => {
    const src = source();
    const context = await buildEmployerContext(user, src);
    expect(src.employerLinks).toHaveBeenCalledWith("user-1");
    expect(context).toEqual({
      user,
      employer: {
        id: "emp-a",
        slug: "acme-test",
        name: "Acme Test Co",
        status: "member",
        published: true,
        claimPending: true,
        summary: "Test summary.",
        description: "Test description.",
        logoUrl: null,
        website: "https://acme.example",
        careersUrl: null,
        cities: ["Oxnard"],
        hqCity: "Oxnard",
        industrySlug: "manufacturing",
        size: "50-249",
        emailDomain: "acme.example",
      },
      role: "owner",
      membership: expect.objectContaining({ tier: "monthly", status: "active" }),
      demo: false,
    });
  });

  it("is null when the user manages no listing", async () => {
    const src = source({ employerLinks: vi.fn(async () => []) });
    expect(await buildEmployerContext(user, src)).toBeNull();
    expect(src.employer).not.toHaveBeenCalled();
  });

  it("is null when RLS hides the employer row", async () => {
    expect(await buildEmployerContext(user, source({ employer: vi.fn(async () => null) }))).toBeNull();
  });

  it("reads the claim fields as no claim pending without the service role", async () => {
    const context = await buildEmployerContext(user, source({ privateFields: vi.fn(async () => null) }));
    expect(context?.employer.claimPending).toBe(false);
    expect(context?.employer.emailDomain).toBeNull();
  });

  it("has a null membership when there is none", async () => {
    const context = await buildEmployerContext(user, source({ memberships: vi.fn(async () => []) }));
    expect(context?.membership).toBeNull();
  });
});
