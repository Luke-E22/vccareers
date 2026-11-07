import { describe, expect, it } from "vitest";
import { claimApprovedEmail, claimRejectedEmail } from "./emails";
import { isStripeTestKey, stripeCustomerUrl, stripeSubscriptionUrl } from "./stripe-links";

describe("Stripe dashboard links", () => {
  it("uses the test-mode path for test keys", () => {
    expect(isStripeTestKey("sk_test_123")).toBe(true);
    expect(isStripeTestKey("rk_test_123")).toBe(true);
    expect(isStripeTestKey("sk_live_123")).toBe(false);
    expect(isStripeTestKey(undefined)).toBe(false);
    expect(stripeCustomerUrl("cus_ABC123", true)).toBe("https://dashboard.stripe.com/test/customers/cus_ABC123");
    expect(stripeCustomerUrl("cus_ABC123", false)).toBe("https://dashboard.stripe.com/customers/cus_ABC123");
    expect(stripeSubscriptionUrl("sub_9", true)).toBe("https://dashboard.stripe.com/test/subscriptions/sub_9");
  });

  it("refuses ids that are not Stripe ids", () => {
    expect(stripeCustomerUrl(null, true)).toBeNull();
    expect(stripeCustomerUrl("cus_../../x", true)).toBeNull();
    expect(stripeCustomerUrl("sub_123", true)).toBeNull();
    expect(stripeSubscriptionUrl("cus_123", true)).toBeNull();
  });
});

describe("claim emails", () => {
  it("tells the owner the claim is approved and where to sign in", () => {
    const m = claimApprovedEmail({ to: "pat@example.com", employerName: "Example Co", signInUrl: "https://venturacountycareers.com/sign-in" });
    expect(m.to).toBe("pat@example.com");
    expect(m.subject).toBe("Your Example Co listing is ready to edit");
    expect(m.text).toContain("https://venturacountycareers.com/sign-in");
    expect(m.text).not.toMatch(/!/);
  });

  it("tells the requester the claim was not confirmed, without promising a refund", () => {
    const ended = claimRejectedEmail({ to: "pat@example.com", employerName: "Example Co", membershipEnded: true, replyTo: "hello@example.com" });
    expect(ended.text).toContain("We ended the membership you bought for it.");
    expect(ended.text).not.toMatch(/refund/i);
    expect(ended.replyTo).toBe("hello@example.com");
    const kept = claimRejectedEmail({ to: "pat@example.com", employerName: "Example Co", membershipEnded: false });
    expect(kept.text).not.toContain("membership");
    expect(kept.replyTo).toBeUndefined();
    expect(kept.text).not.toMatch(/!/);
  });
});
