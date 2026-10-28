import Link from "next/link";
import { Sparkles } from "lucide-react";
import { Button, buttonClasses } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Tag } from "@/components/ui/Tag";
import { FEATURED_EMPLOYER_LABEL } from "@/components/ui/EmployerCard";
import { formatInterval, formatPrice, type DisplayPrice } from "@/components/join/join-model";
import { tierInfo } from "@/lib/billing/tiers";
import { renewPath } from "@/lib/billing/webhooks";
import type { FeaturedView } from "@/lib/data/dashboard";
import type { DashboardMembership } from "@/app/dashboard/_lib/context";
import { formatDay, toDate } from "@/app/dashboard/_lib/dates";

const STATUS_LABEL: Record<DashboardMembership["status"], string> = {
  trialing: "Trial",
  active: "Active",
  past_due: "Payment past due",
  canceled: "Canceled",
  lapsed: "Lapsed",
};

/** The featured add-on Prices read from Stripe (lib/billing/prices getFeaturedAddOnPrices); null when not set up. */
export interface FeaturedAddOnPrices {
  monthly: DisplayPrice | null;
  yearly: DisplayPrice | null;
}

export interface BillingPanelProps {
  membership: DashboardMembership | null;
  employerSlug: string;
  role: "owner" | "editor";
  featured: FeaturedView | null;
  featuredPrices: FeaturedAddOnPrices;
  /** A listing claim waits for admin review. */
  claimPending: boolean;
  demo: boolean;
  now: Date;
}

/** What the membership's dates mean for the employer, in one sentence. */
export function renewalLine(m: DashboardMembership, now: Date): string {
  const end = formatDay(m.currentPeriodEnd);
  const grace = formatDay(m.graceUntil);
  const cancelAt = formatDay(m.cancelAt);
  switch (m.status) {
    case "active":
    case "trialing":
      if (cancelAt) return `Canceled. Your membership ends on ${cancelAt}.`;
      return end ? `Renews on ${end}.` : "No renewal date on file.";
    case "past_due": {
      const g = toDate(m.graceUntil);
      if (g && g.getTime() >= now.getTime()) return `Your last payment did not go through. Update your card by ${grace} to keep your listing and posts.`;
      return "Your last payment did not go through. Update your card to bring back your listing and posts.";
    }
    case "canceled":
      return grace ? `Canceled. Your listing and posts stay up until ${grace}.` : "Canceled.";
    case "lapsed":
      return "Your membership has lapsed. Your listing shows as a basic listing and your posts are hidden.";
  }
}

/**
 * Billing (SPEC 10.4): tier, renewal date, Manage billing (Stripe Customer Portal, owner only) and
 * Add featured placement for tiers that offer it (lib/billing/tiers featuredAddOn). The add-on is
 * added to the member's existing subscription (POST /dashboard/billing/featured), never a second
 * Checkout, and its price comes from the Stripe Price object or the button is not offered.
 */
export function BillingPanel({ membership, employerSlug, role, featured, featuredPrices, claimPending, demo, now }: BillingPanelProps) {
  if (!membership) {
    return (
      <div className="flex flex-col gap-4">
        <p className="type-body m-0">You don&rsquo;t have a membership yet. Members keep their listing current, post news and show in quiz results when they fit.</p>
        <div>
          <Button href="/join" variant="primary">
            See membership options
          </Button>
        </div>
      </div>
    );
  }

  const info = tierInfo(membership.tier);
  const running = membership.status === "active" || membership.status === "trialing";
  const canOfferFeatured = info.featuredAddOn && running && (!featured || featured.status === "ended");
  const canManage = role === "owner" && (Boolean(membership.stripeCustomerId) || demo);
  const stripeBilled = Boolean(membership.stripeSubscriptionId);
  const addOnChoices = (["monthly", "yearly"] as const).flatMap((cadence) => {
    const price = featuredPrices[cadence];
    return price ? [{ cadence, price }] : [];
  });

  return (
    <div className="flex flex-col gap-8">
      <dl className="m-0 grid gap-4 md:grid-cols-3">
        <div className="flex flex-col gap-1">
          <dt className="type-label text-ink-muted">Membership</dt>
          <dd className="type-body m-0">
            {info.name}, {info.cadenceLine}
          </dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="type-label text-ink-muted">Status</dt>
          <dd className="type-body m-0">{STATUS_LABEL[membership.status]}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="type-label text-ink-muted">Renewal</dt>
          <dd className="type-body m-0">{renewalLine(membership, now)}</dd>
        </div>
        <div className="flex flex-col gap-1 md:col-span-3">
          <dt className="type-label text-ink-muted">Featured placement</dt>
          <dd className="type-body m-0 flex flex-wrap items-center gap-2">
            {featured?.active ? (
              <>
                <Tag variant="highlight" size="sm">
                  {FEATURED_EMPLOYER_LABEL}
                </Tag>
                <span>Active{featured.since ? ` since ${formatDay(featured.since)}` : ""}. You appear in quiz results only when you hire for the taker&rsquo;s top career types.</span>
              </>
            ) : featured?.status === "paused" ? (
              featured.heldForClaim ? "Paused until we confirm your listing claim. It starts as soon as we do." : "Paused."
            ) : info.featuredAddOn ? (
              "Not added."
            ) : (
              "Available on Quarterly memberships and up."
            )}
          </dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center gap-3">
        {canManage ? (
          <form action="/dashboard/billing/portal" method="post">
            <button type="submit" className={buttonClasses({ variant: "secondary" })}>
              Manage billing
            </button>
          </form>
        ) : null}
        {membership.status === "lapsed" ? (
          // Renews this listing: checkout attaches the new subscription to it instead of making a new one.
          <Button href={renewPath(employerSlug)} variant="primary">
            Renew your membership
          </Button>
        ) : null}
      </div>
      {role === "owner" && !canManage ? (
        <p className="type-body-sm m-0 text-ink-muted">
          This membership is not billed through Stripe. To change it, <Link href="/contact" className="text-link underline">contact us</Link>.
        </p>
      ) : null}
      {role === "editor" ? <p className="type-body-sm m-0 text-ink-muted">Your account owner manages billing.</p> : null}

      {canOfferFeatured ? (
        <Callout
          variant="highlight"
          icon={Sparkles}
          title="Add featured placement"
          headingLevel={3}
          body={
            <>
              Featured employers appear first in quiz results with the {FEATURED_EMPLOYER_LABEL} label, and only when they hire
              for the taker&rsquo;s top career types.{" "}
              <Link href="/about/featured" className="text-link underline">
                How featured results work
              </Link>
              .
            </>
          }
          actions={role === "owner" ? <FeaturedAddOnActions choices={addOnChoices} stripeBilled={stripeBilled} claimPending={claimPending} /> : undefined}
        />
      ) : null}
    </div>
  );
}

/**
 * The owner's way to add featured placement: one button per add-on Price set up in Stripe, each
 * with its price, posting to /dashboard/billing/featured. Without a Stripe-billed membership or a
 * configured Price there is nothing to add to, so the owner writes to us instead.
 */
function FeaturedAddOnActions({
  choices,
  stripeBilled,
  claimPending,
}: {
  choices: { cadence: "monthly" | "yearly"; price: DisplayPrice }[];
  stripeBilled: boolean;
  claimPending: boolean;
}) {
  if (claimPending) {
    return <p className="type-body-sm m-0">You can add featured placement once we confirm your listing claim.</p>;
  }
  if (!stripeBilled || choices.length === 0) {
    return (
      <Button href="/contact" variant="primary">
        Write to us to add featured placement
      </Button>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        {choices.map(({ cadence, price }) => (
          <form key={cadence} action="/dashboard/billing/featured" method="post">
            <input type="hidden" name="cadence" value={cadence} />
            <button type="submit" className={buttonClasses({ variant: cadence === choices[0]!.cadence ? "primary" : "secondary" })}>
              Add for {formatPrice(price)} {formatInterval(price.interval)}
            </button>
          </form>
        ))}
      </div>
      {/* [CONFIRM: charge the prorated add-on now (always_invoice), or on the next invoice] */}
      <p className="type-body-sm m-0">
        It is added to your membership. Stripe charges the card on file today for the rest of the current billing period, and
        your placement starts once the payment goes through.
      </p>
    </div>
  );
}
