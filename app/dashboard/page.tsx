import type { Metadata } from "next";
import { PenLine } from "lucide-react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { BillingPanel } from "@/components/dashboard/BillingPanel";
import { InviteForm } from "@/components/dashboard/InviteForm";
import { ListingStatus } from "@/components/dashboard/ListingStatus";
import { Notice } from "@/components/dashboard/Notice";
import { PostList } from "@/components/dashboard/PostList";
import { QuotaCallout } from "@/components/dashboard/QuotaCallout";
import { SectionNav } from "@/components/dashboard/SectionNav";
import { StatGrid } from "@/components/dashboard/StatGrid";
import { TeamList } from "@/components/dashboard/TeamList";
import { requireEmployer } from "@/lib/auth/session";
import { getFeaturedAddOnPrices } from "@/lib/billing/prices";
import { tierInfo } from "@/lib/billing/tiers";
import { getDashboardFeatured, getDashboardPosts, getDashboardStats, getTeam } from "@/lib/data/dashboard";
import { pageMetadata } from "@/lib/seo/metadata";
import { membershipForQuota, type DashboardContext } from "./_lib/context";
import { billingNote, savedNote } from "./_lib/form-state";
import { composerQuota, takenPeriodKeys } from "./_lib/post-rules";
import { inviteEditor } from "./team/actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Employer dashboard",
  description: "Manage your VC Careers listing, news posts, membership, stats and team.",
  path: "/dashboard",
  noindex: true,
});

/**
 * The employer dashboard (SPEC 10.4): listing status and the public profile link, Edit listing,
 * Posts with the quota for this period, Billing, Stats for the last 30 days and, for the owner,
 * Team. Dynamic and signed in (requireEmployer); in demo mode it shows Curri read-only.
 */
export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx: DashboardContext = await requireEmployer();
  const params = await searchParams;
  const now = new Date();
  const { employer, membership, role, demo } = ctx;

  const [posts, stats, featured, team, featuredPrices] = await Promise.all([
    getDashboardPosts(employer.id),
    getDashboardStats(employer.id, demo),
    getDashboardFeatured(employer.id),
    role === "owner" ? getTeam(employer.id, demo, ctx.user) : Promise.resolve([]),
    // Prices come from the Stripe Price objects only; null when Stripe or the Price id is missing.
    getFeaturedAddOnPrices(),
  ]);

  const quota = composerQuota({ membership: membershipForQuota(membership), takenPeriodKeys: takenPeriodKeys(posts), now });
  const saved = savedNote(params.saved);
  const billing = billingNote(params.billing);
  const publicProfile = employer.published && employer.status !== "hidden";
  const showFeaturedStats = Boolean(featured?.active) || stats.featuredAppearances > 0 || Boolean(membership && tierInfo(membership.tier).featuredAddOn);

  const sections = [
    { href: "#posts", label: "Posts" },
    { href: "#stats", label: "Stats" },
    { href: "#billing", label: "Billing" },
    ...(role === "owner" ? [{ href: "#team", label: "Team" }] : []),
  ];

  return (
    <>
      <Band tone="surface" aria-labelledby="dashboard-title" containerClassName="flex flex-col gap-8">
        <SectionHeader
          as="h1"
          id="dashboard-title"
          eyebrow="Employer dashboard"
          title={employer.name}
          flush
          action={
            <>
              {publicProfile ? (
                <Button href={`/directory/${employer.slug}`} variant="secondary">
                  View public profile
                </Button>
              ) : null}
              <Button href="/dashboard/listing" variant="primary">
                Edit listing
              </Button>
            </>
          }
        />
        <ListingStatus employer={employer} role={role} />
        {saved ? <Notice tone="success">{saved}</Notice> : null}
        {demo ? (
          <Callout
            variant="accent"
            title="Demo mode"
            body={`No account system is connected, so this is ${employer.name}'s listing from the seed data and nothing you change is saved.`}
            headingLevel={2}
          />
        ) : null}
        <SectionNav items={sections} />
      </Band>

      <Band tone="warm" id="posts" aria-labelledby="posts-title" containerClassName="flex flex-col gap-6">
        <SectionHeader
          id="posts-title"
          eyebrow="News"
          title="Posts"
          intro="Openings, updates and events show in the news feed and on your profile."
          flush
          action={
            <Button href="/dashboard/posts/new" variant="primary" icon={PenLine}>
              New post
            </Button>
          }
        />
        <QuotaCallout title={quota.title} body={quota.body} headingLevel={3} />
        <PostList posts={posts} headingLevel={3} />
      </Band>

      <Band tone="surface" id="stats" aria-labelledby="stats-title" containerClassName="flex flex-col gap-6">
        <SectionHeader
          id="stats-title"
          eyebrow="Last 30 days"
          title="Stats"
          intro="How often people saw and clicked your listing, counted by VC Careers."
          flush
        />
        <StatGrid stats={stats} showFeatured={showFeaturedStats} />
        {demo ? (
          <p className="type-body-sm m-0 text-ink-muted">Demo numbers: every count is zero because no account system is connected.</p>
        ) : null}
      </Band>

      <Band tone="warm" id="billing" aria-labelledby="billing-title" containerClassName="flex flex-col gap-6">
        <SectionHeader id="billing-title" eyebrow="Membership" title="Billing" flush />
        {billing ? <Notice tone={billing.tone}>{billing.text}</Notice> : null}
        <BillingPanel
          membership={membership}
          employerSlug={employer.slug}
          role={role}
          featured={featured}
          featuredPrices={featuredPrices}
          claimPending={employer.claimPending}
          demo={demo}
          now={now}
        />
      </Band>

      {role === "owner" ? (
        <Band tone="surface" id="team" aria-labelledby="team-title" containerClassName="flex flex-col gap-6">
          <SectionHeader id="team-title" eyebrow="People" title="Team" intro="Invite an editor to help keep your listing and posts current." flush />
          <TeamList members={team} self={ctx.user} />
          {employer.claimPending ? (
            <p className="type-body m-0 max-w-measure text-ink-muted">You can invite editors once we confirm your listing claim.</p>
          ) : (
            <InviteForm action={inviteEditor} />
          )}
        </Band>
      ) : null}
    </>
  );
}
