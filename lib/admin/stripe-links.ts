/**
 * Links into the Stripe dashboard for the admin Memberships and Claims pages. Test-mode objects
 * live under /test/ in the dashboard; the mode follows the secret key (sk_test_ or rk_test_).
 * Pure. The URL builders take a test-mode boolean, never the key itself, so the secret key is not
 * passed into components (server code computes isStripeTestKey(env.STRIPE_SECRET_KEY)).
 */
const DASHBOARD = "https://dashboard.stripe.com";

export function isStripeTestKey(secretKey: string | null | undefined): boolean {
  return Boolean(secretKey && /^(sk|rk)_test_/.test(secretKey));
}

function dashboardBase(testMode: boolean): string {
  return testMode ? `${DASHBOARD}/test` : DASHBOARD;
}

/** https://dashboard.stripe.com[/test]/customers/cus_..., or null for a missing or malformed id. */
export function stripeCustomerUrl(customerId: string | null | undefined, testMode: boolean): string | null {
  if (!customerId || !/^cus_[A-Za-z0-9]+$/.test(customerId)) return null;
  return `${dashboardBase(testMode)}/customers/${customerId}`;
}

/** https://dashboard.stripe.com[/test]/subscriptions/sub_..., or null. */
export function stripeSubscriptionUrl(subscriptionId: string | null | undefined, testMode: boolean): string | null {
  if (!subscriptionId || !/^sub_[A-Za-z0-9]+$/.test(subscriptionId)) return null;
  return `${dashboardBase(testMode)}/subscriptions/${subscriptionId}`;
}
