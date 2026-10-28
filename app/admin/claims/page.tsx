import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { ClaimCard } from "@/components/admin/ClaimCard";
import { Notice } from "@/components/dashboard/Notice";
import { plural } from "@/lib/admin/format";
import { isStripeTestKey } from "@/lib/admin/stripe-links";
import { isDemo, requireAdmin } from "@/lib/auth/session";
import { hasStripe } from "@/lib/billing/stripe";
import { getClaimQueue } from "@/lib/data/admin-employers";
import { env } from "@/lib/env";
import { pageMetadata } from "@/lib/seo/metadata";
import { approveClaimAction, rejectClaimAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Admin: claims",
  description: "Listing claims whose email domain did not match, and purchases held for review: approve or reject each one.",
  path: "/admin/claims",
  noindex: true,
});

/**
 * /admin/claims (SPEC 10.2 step 3, 10.5): the claim-pending queue. Each request shows the listing,
 * the requester, how their email domain compares with the listing's, the listing's memberships, and
 * Approve and Reject. [CONFIRM: refund policy for a rejected claim]
 */
export default async function AdminClaimsPage() {
  const admin = await requireAdmin();
  const queue = await getClaimQueue(admin);
  return (
    <AdminPage
      title="Claims"
      id="admin-claims-title"
      intro="When a buyer's email domain does not match the listing they claim, or the listing needs a hand review, the request waits here. We aim to decide within one business day."
    >
      <p className="type-h4 m-0" role="status">
        {queue.length === 0 ? "No claims are waiting." : `${plural(queue.length, "request")} waiting, oldest first.`}
      </p>
      {queue.length === 0 ? (
        <p className="type-body m-0 text-ink-muted">
          {isDemo() ? "Demo mode has no account system, so no claim can arrive. " : ""}New claims also arrive by email. See every listing on <Link className="vcc-link" href="/admin/employers">Employers</Link>.
        </p>
      ) : null}
      {queue.length > 0 && !hasStripe ? (
        <Notice tone="info" live={false}>
          Stripe is not connected here, so a rejection cannot cancel subscriptions. Cancel them in the Stripe dashboard.
        </Notice>
      ) : null}
      {queue.map((claim, i) => (
        <ClaimCard
          key={`${claim.employerId}:${claim.userId ?? "none"}`}
          claim={claim}
          index={i}
          approveAction={approveClaimAction}
          rejectAction={rejectClaimAction}
          stripeTestMode={isStripeTestKey(env.STRIPE_SECRET_KEY)}
          stripeConnected={hasStripe}
        />
      ))}
    </AdminPage>
  );
}
