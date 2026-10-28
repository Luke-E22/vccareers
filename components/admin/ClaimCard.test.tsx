// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AdminAction } from "./AdminForm";
import { ClaimCard, domainLine, isRequestPurchase } from "./ClaimCard";
import type { AdminMembership, ClaimRequest } from "@/lib/admin/types";

afterEach(cleanup);

const REQUESTED = "2026-10-20T19:00:00.000Z";

function membership(over: Partial<AdminMembership>): AdminMembership {
  return {
    id: "00000000-0000-4000-8000-0000000000m1".replace("m", "a"),
    employerId: "00000000-0000-4000-8000-000000000001",
    employerSlug: "example-co",
    employerName: "Example Co",
    tier: "monthly",
    status: "active",
    stripeCustomerId: "cus_TEST1",
    stripeSubscriptionId: "sub_TEST1",
    currentPeriodStart: null,
    currentPeriodEnd: "2027-10-20T19:00:00.000Z",
    cancelAt: null,
    graceUntil: null,
    createdAt: REQUESTED,
    ...over,
  };
}

const PENDING: ClaimRequest = {
  employerId: "00000000-0000-4000-8000-000000000001",
  employerSlug: "example-co",
  employerName: "Example Co",
  employerStatus: "basic",
  published: true,
  website: "https://www.example-co.example",
  emailDomain: "example-co.example",
  claimPending: true,
  userId: "00000000-0000-4000-8000-000000000002",
  requesterEmail: "pat@gmail.com",
  kind: "pending",
  ownerAccepted: true,
  requestedAt: REQUESTED,
  otherTeamMembers: 0,
  memberships: [
    membership({ id: "00000000-0000-4000-8000-0000000000a1" }),
    membership({ id: "00000000-0000-4000-8000-0000000000a2", tier: "annual", status: "lapsed", createdAt: "2025-01-01T00:00:00.000Z", stripeCustomerId: null }),
  ],
};

function setup(claim: ClaimRequest, { stripeConnected = true } = {}) {
  const approve = vi.fn<AdminAction>(async () => ({ status: "error", message: "Demo mode: no account system is connected, so nothing is saved.", fieldErrors: {} }));
  const reject = vi.fn<AdminAction>(async () => ({ status: "success", message: "Rejected.", fieldErrors: {} }));
  render(<ClaimCard claim={claim} index={0} approveAction={approve} rejectAction={reject} stripeTestMode stripeConnected={stripeConnected} />);
  return { approve, reject, user: userEvent.setup() };
}

describe("ClaimCard", () => {
  it("shows the requester, the domain check and the listing's memberships with a test-mode Stripe link", () => {
    setup(PENDING);
    const card = screen.getByRole("article", { name: "Example Co" });
    expect(within(card).getByText("Claim waiting")).toBeInTheDocument();
    expect(within(card).getByText("pat@gmail.com")).toBeInTheDocument();
    expect(within(card).getByText("gmail.com is a free mail provider, so it proves nothing about the employer.")).toBeInTheDocument();
    const table = within(card).getByRole("table", { name: "Memberships on Example Co" });
    expect(within(table).getAllByRole("row")).toHaveLength(3);
    expect(within(table).getByRole("link", { name: /Open customer/ })).toHaveAttribute("href", "https://dashboard.stripe.com/test/customers/cus_TEST1");
    expect(within(table).getByText("Admin-made")).toBeInTheDocument();
  });

  it("offers to end only live memberships, checking the one bought with the request", () => {
    setup(PENDING);
    const reject = screen.getByRole("form", { name: "Reject pat@gmail.com for Example Co" });
    const boxes = within(reject).getAllByRole("checkbox");
    expect(boxes).toHaveLength(1);
    expect(boxes[0]).toBeChecked();
    expect(within(reject).getByText(/cancel them in Stripe/)).toBeInTheDocument();
    expect(within(reject).getByText(/Nothing is refunded automatically/)).toBeInTheDocument();
  });

  it("sends the ids and the chosen memberships, and shows the result", async () => {
    const { reject, user } = setup(PENDING);
    await user.click(screen.getByRole("button", { name: "Reject claim" }));
    await waitFor(() => expect(reject).toHaveBeenCalledTimes(1));
    const data = reject.mock.calls[0]![1];
    expect(data.get("employer_id")).toBe(PENDING.employerId);
    expect(data.get("user_id")).toBe(PENDING.userId);
    expect(data.getAll("end_membership")).toEqual(["00000000-0000-4000-8000-0000000000a1"]);
    expect(await screen.findByRole("status")).toHaveTextContent("Rejected.");
  });

  it("shows the demo message from an approve", async () => {
    const { approve, user } = setup(PENDING);
    await user.click(screen.getByRole("button", { name: "Approve claim" }));
    await waitFor(() => expect(approve).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("alert")).toHaveTextContent("Demo mode: no account system is connected, so nothing is saved.");
  });

  it("asks before removing a team, and explains a held purchase", () => {
    setup({ ...PENDING, kind: "held", claimPending: false, employerStatus: "member", ownerAccepted: false, otherTeamMembers: 2 });
    expect(screen.getByText("Purchase held")).toBeInTheDocument();
    expect(screen.getByText(/because the listing already has a member/)).toBeInTheDocument();
    expect(screen.getByText("2 other members can already edit this listing.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Remove everyone else/ })).not.toBeChecked();
  });

  it("can only reject a claim with no account, and says to cancel in Stripe by hand without Stripe", () => {
    setup({ ...PENDING, userId: null }, { stripeConnected: false });
    expect(screen.queryByRole("button", { name: "Approve claim" })).toBeNull();
    expect(screen.getByText("No account is attached to this claim, so it can only be rejected.")).toBeInTheDocument();
    expect(screen.getByText(/Cancel them in Stripe yourself/)).toBeInTheDocument();
  });
});

describe("helpers", () => {
  it("reads the domain check in plain words", () => {
    expect(domainLine({ ...PENDING, requesterEmail: "pat@example-co.example" })).toBe("Matches the listing's domain, example-co.example.");
    expect(domainLine({ ...PENDING, requesterEmail: "pat@other.example" })).toBe("other.example is not the listing's domain, example-co.example.");
    expect(domainLine({ ...PENDING, emailDomain: null, website: null })).toBe("The listing has no website domain to check against.");
  });

  it("treats a live membership started with or after the request as its purchase", () => {
    expect(isRequestPurchase(membership({}), PENDING)).toBe(true);
    expect(isRequestPurchase(membership({ createdAt: "2026-01-01T00:00:00.000Z" }), PENDING)).toBe(false);
    expect(isRequestPurchase(membership({ status: "canceled" }), PENDING)).toBe(false);
  });
});
