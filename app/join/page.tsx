import type { Metadata } from "next";
import { Building2, Info, Sparkles } from "lucide-react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { ClaimSearch } from "@/components/join/ClaimSearch";
import { JoinAnalytics } from "@/components/join/JoinAnalytics";
import { JoinFaq } from "@/components/join/JoinFaq";
import { StatTiles, type StatTile } from "@/components/join/StatTiles";
import { TierGrid } from "@/components/join/TierGrid";
import {
  addOnTierList,
  formatInterval,
  formatPrice,
  parseQueryParam,
  parseSlugParam,
  tierCards,
  type DisplayPrice,
} from "@/components/join/join-model";
import { requestOrigin } from "@/components/join/request-origin";
import { getFeaturedAddOnPrices, getTierPrices } from "@/lib/billing/prices";
import { getSiteCounts } from "@/lib/data/counts";
import { getEmployer, searchEmployers } from "@/lib/data/employers";
import { getQuizSessionCount } from "@/lib/data/memberships";
import type { EmployerCardData } from "@/lib/data/types";
import { formatCount } from "@/lib/format";
import { pageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Join as an employer",
  description:
    "Membership for Ventura County employers: a full directory profile, news posts and placement in career quiz results when you hire for a taker's top career types.",
  path: "/join",
});

/*
 * SPEC 6 lists /join as static. It reads ?employer= (the claim), ?q= (claim search) and
 * ?checkout= (why checkout sent the visitor back) on the server so the claim flow works without JavaScript, which makes the
 * route dynamic. Prices come from lib/billing/prices.ts, which caches the Stripe Price reads.
 */
type SearchParams = Promise<Record<string, string | string[] | undefined>>;

interface ClaimTarget {
  slug: string;
  name: string;
}

type Preselect =
  | { kind: "none" }
  | { kind: "claim"; target: ClaimTarget }
  | { kind: "member"; name: string }
  | { kind: "unknown" };

async function resolvePreselect(slug: string | null): Promise<Preselect> {
  if (!slug) return { kind: "none" };
  const employer = await getEmployer(slug);
  if (!employer) return { kind: "unknown" };
  // A member listing already has an owner; only basic (and lapsed) listings are claimed through Join.
  if (employer.status === "member") return { kind: "member", name: employer.name };
  return { kind: "claim", target: { slug: employer.slug, name: employer.name } };
}

async function claimResults(query: string): Promise<{ basic: EmployerCardData[]; memberMatches: number }> {
  if (!query) return { basic: [], memberMatches: 0 };
  const page = await searchEmployers({ q: query, perPage: 50 });
  const basic = page.items.filter((e) => e.status === "basic").slice(0, 8);
  const memberMatches = page.items.filter((e) => e.status === "member").length;
  return { basic, memberMatches };
}

function addOnPriceLine(prices: Record<string, DisplayPrice | null | undefined> | null): string {
  const parts = [prices?.monthly, prices?.yearly]
    .filter((p): p is DisplayPrice => Boolean(p))
    .map((p) => `${formatPrice(p)} ${formatInterval(p.interval)}`);
  // [CONFIRM: featured add-on price and billing cadence (SPEC 10.1, 15 item 1)]
  return parts.length > 0 ? `Price: ${parts.join(" or ")}.` : "Price coming soon.";
}

function asOfToday(): string {
  return new Date().toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Los_Angeles",
  });
}

/**
 * Why /join/checkout sent the visitor back (lib/billing/checkout.ts joinRedirect). Nothing is
 * charged in any of these cases, and each says so.
 */
const CHECKOUT_NOTICES = {
  unavailable: {
    title: "Checkout is not open yet",
    body: "Online checkout is not set up yet, so you cannot pay here today. Nothing was charged. Write to us if you would like a note when it opens.",
    action: { href: "/contact", label: "Contact us" },
  },
  invalid: {
    title: "That checkout link did not work",
    body: "Pick a tier below to start again. Nothing was charged.",
    action: null,
  },
  member: {
    title: "This listing already has a member",
    body: "Nothing was charged. If you work there, ask your team's owner to invite you from their dashboard. If you manage the listing, sign in to your dashboard to change your membership.",
    action: { href: "/sign-in", label: "Sign in" },
  },
  error: {
    title: "Checkout did not open",
    body: "Stripe did not answer just now. Nothing was charged. Try again in a minute, or write to us.",
    action: { href: "/contact", label: "Contact us" },
  },
} as const;

type CheckoutNotice = (typeof CHECKOUT_NOTICES)[keyof typeof CHECKOUT_NOTICES];

function checkoutNotice(value: string | string[] | undefined): CheckoutNotice | null {
  const key = Array.isArray(value) ? value[0] : value;
  return key && key in CHECKOUT_NOTICES ? CHECKOUT_NOTICES[key as keyof typeof CHECKOUT_NOTICES] : null;
}

export default async function JoinPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const query = parseQueryParam(params.q);
  const notice = checkoutNotice(params.checkout);

  const [preselect, results, counts, quizSessions, tierPrices, addOnPrices, origin] = await Promise.all([
    resolvePreselect(parseSlugParam(params.employer) ?? parseSlugParam(params.claim)),
    claimResults(query),
    getSiteCounts(),
    getQuizSessionCount(),
    getTierPrices(),
    getFeaturedAddOnPrices(),
    requestOrigin(),
  ]);

  const claimSlug = preselect.kind === "claim" ? preselect.target.slug : null;
  const tiers = tierCards({ prices: tierPrices, origin, employerSlug: claimSlug });

  // Live counts only; a tile whose count is null is left out, never shown as a made-up number.
  const tiles: StatTile[] = [
    { value: formatCount(quizSessions), label: "Quizzes taken" },
    { value: formatCount(counts.employersListed), label: "Employers listed" },
    { value: formatCount(counts.careerTypes), label: "Career types in the quiz" },
  ].filter((t): t is StatTile => t.value !== null);

  return (
    <>
      <JoinAnalytics />

      <Band tone="surface" aria-labelledby="join-title">
        <div className="flex flex-col gap-10">
          {notice ? (
            <Callout
              variant="brand"
              icon={Info}
              role="status"
              title={notice.title}
              body={notice.body}
              actions={
                notice.action ? (
                  <Button href={notice.action.href} variant="secondary" size="sm">
                    {notice.action.label}
                  </Button>
                ) : undefined
              }
            />
          ) : null}
          <SectionHeader
            as="h1"
            id="join-title"
            eyebrow="For employers"
            title={
              <>
                Hire local. Get in front of <span className="vcc-highlight">the next class</span>.
              </>
            }
            intro="Students and early-career people across Ventura County take our free career quiz. When you hire for their top career types, you show up in their results. Members also get a full directory profile and post news."
            flush
          />
          <StatTiles tiles={tiles} caption={`Live counts from the VC Careers directory and quiz, as of ${asOfToday()}.`} />
        </div>
      </Band>

      <Band tone="warm" id="tiers" aria-labelledby="tiers-title">
        <SectionHeader
          id="tiers-title"
          eyebrow="Membership"
          title="Pick how often you post"
          intro="Every tier includes the full directory listing and placement in quiz results when you fit. Tiers differ only by how often you post news, and every tier is billed yearly."
        />
        {preselect.kind === "claim" ? (
          <div
            role="status"
            className="mb-8 flex flex-col gap-3 rounded-lg border-bold border-line-strong bg-surface-raised p-5 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="type-body text-ink">
              <span className="type-label block text-ink-muted">Claiming</span>
              <span className="type-h4">{preselect.target.name}</span>
              <span className="block">Pick a tier. Checkout carries your claim along.</span>
            </p>
            <Button href="/join#claim" variant="ghost" size="sm" className="shrink-0">
              Not your listing?
            </Button>
          </div>
        ) : null}
        <TierGrid tiers={tiers} />
        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Callout
            variant="highlight"
            icon={Sparkles}
            title="Featured placement add-on"
            body={`For ${addOnTierList()} members. Your card shows first in quiz results, labeled Featured employer, only when you hire for one of the taker's top career types. ${addOnPriceLine(addOnPrices)}`}
            actions={
              <Button href="/about/featured" variant="secondary" size="sm">
                How featured results work
              </Button>
            }
          />
          {/* [CONFIRM: public agencies and schools list free at the Annual level (SPEC 10.1, 15 item 1)] */}
          <Callout
            variant="brand"
            icon={Building2}
            title="Public agencies and schools"
            body="Cities, the County, school districts and colleges get a free listing at the Annual level. Write to us and we will set it up."
            actions={
              <Button href="/contact" variant="secondary" size="sm">
                Ask for a free listing
              </Button>
            }
          />
        </div>
      </Band>

      <Band tone="surface" id="claim" aria-labelledby="claim-title">
        <SectionHeader
          id="claim-title"
          eyebrow="Claim"
          title="Already listed? Claim your listing"
          intro="We list employers across the county from public sources. Find yours, choose Claim and join, and pick a tier. Your membership attaches to the listing you claim."
        />
        {preselect.kind === "member" ? (
          <p role="status" className="type-body mb-6 max-w-measure text-ink">
            {preselect.name} is already claimed by a member. If you work there, ask your team&apos;s owner to invite you
            from their dashboard.
          </p>
        ) : null}
        {preselect.kind === "unknown" ? (
          <p role="status" className="type-body mb-6 max-w-measure text-ink">
            We could not find that listing. Search for it by name below.
          </p>
        ) : null}
        <ClaimSearch query={query} results={results.basic} memberMatches={results.memberMatches} selectedSlug={claimSlug} />
      </Band>

      <Band tone="warm" aria-labelledby="faq-title">
        <SectionHeader id="faq-title" eyebrow="Questions" title="What employers ask us" />
        <JoinFaq />
      </Band>
    </>
  );
}
