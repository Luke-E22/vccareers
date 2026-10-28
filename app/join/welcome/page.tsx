import type { Metadata } from "next";
import { Clock, Mail, RefreshCw, Users } from "lucide-react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { CheckoutCompleteEvent } from "@/components/join/CheckoutCompleteEvent";
import { ListingForm } from "@/components/join/ListingForm";
import { getCheckoutGreeting } from "@/components/join/checkout-greeting";
import { signInPath } from "@/lib/auth/config";
import { getEmployerContext, getSessionUser, type EmployerContext } from "@/lib/auth/session";
import { tierInfo } from "@/lib/billing/tiers";
import { getCareerTypes } from "@/lib/data/careers";
import { getEmployerHiringFor } from "@/lib/data/dashboard";
import { getEmployer } from "@/lib/data/employers";
import { COUNTY_CITIES } from "@/lib/geo";
import { pageMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Welcome: set up your listing",
  description: "Set up your VC Careers employer listing after joining: logo, summary, the career types you hire for and your cities.",
  path: "/join/welcome",
  noindex: true,
});

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const SIGN_IN_HREF = signInPath("/join/welcome");

async function OwnerOnboarding({ ctx }: { ctx: EmployerContext }) {
  const [careerTypes, hiringFor] = await Promise.all([getCareerTypes(), getEmployerHiringFor(ctx.employer, ctx.demo)]);
  const { employer } = ctx;
  return (
    <Band tone="warm" aria-labelledby="listing-title">
      <SectionHeader
        id="listing-title"
        eyebrow="Your listing"
        title="Set up your listing"
        intro={
          employer.published
            ? "Changes you save show on your public profile right away."
            : "Your listing stays private until you publish it. Save as you go."
        }
      />
      {employer.claimPending ? (
        <p
          role="status"
          className="type-body mb-8 flex max-w-measure items-start gap-3 rounded-lg border-thin border-line bg-surface-raised p-5 text-ink"
        >
          <Clock aria-hidden="true" size={24} className="mt-0.5 shrink-0" />
          <span>
            <strong className="type-label block">Your claim is waiting for review</strong>
            The email you paid with does not match {employer.name}&apos;s website, so we check the claim by hand within one
            business day and email you when it is done. Until then the listing stays as it is and this form is read only.
            You can draft news from your dashboard now; it shows once we confirm.
          </span>
        </p>
      ) : null}
      <ListingForm
        employerId={employer.id}
        employerName={employer.name}
        employerSlug={employer.slug}
        published={employer.published}
        logoUrl={employer.logoUrl}
        initial={{
          summary: employer.summary ?? "",
          description: employer.description ?? "",
          careerTypes: hiringFor.map((h) => h.slug),
          cities: employer.cities.filter((c) => (COUNTY_CITIES as readonly string[]).includes(c)),
          website: employer.website ?? "",
          careersUrl: employer.careersUrl ?? "",
        }}
        careerTypeOptions={careerTypes.map((ct) => ({ slug: ct.slug, title: ct.title }))}
        cityOptions={COUNTY_CITIES}
        demo={ctx.demo}
        locked={employer.claimPending}
      />
    </Band>
  );
}

export default async function WelcomePage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const sessionId = typeof params.session_id === "string" ? params.session_id : undefined;
  const [greeting, ctx] = await Promise.all([getCheckoutGreeting(sessionId), getEmployerContext()]);
  // Signed in, but no listing yet: the webhook may still be attaching the membership.
  const signedInWithoutListing = !ctx && (await getSessionUser()) !== null;
  const claimed = !ctx && greeting?.employerSlug ? await getEmployer(greeting.employerSlug) : null;
  const name = ctx?.employer.name ?? greeting?.organization ?? claimed?.name ?? null;
  const tierName = greeting?.tier ? tierInfo(greeting.tier).name : null;
  const unfinished = greeting !== null && !greeting.complete;

  let intro: string;
  if (unfinished) intro = "Your checkout is not finished, so nothing was charged. Pick a tier on Join to try again.";
  else if (!ctx) {
    const next = signedInWithoutListing ? "We are still linking your account to your listing." : "Sign in to set up your listing.";
    intro = tierName ? `Thanks for joining at the ${tierName} level. ${next}` : next;
  } else {
    const next = ctx.employer.claimPending
      ? "We are confirming your claim. You can set up the listing once we do."
      : ctx.employer.published
        ? "Your listing is already live. Fill in anything missing below."
        : "Fill in your listing below, then publish it.";
    intro = tierName ? `Thanks for joining at the ${tierName} level. ${next}` : next;
  }

  return (
    <>
      {greeting?.complete && greeting.tier ? <CheckoutCompleteEvent tier={greeting.tier} sessionId={greeting.sessionId} claimed={greeting.employerSlug !== null} /> : null}

      <Band tone="surface" aria-labelledby="welcome-title">
        <SectionHeader
          as="h1"
          id="welcome-title"
          eyebrow="Membership"
          title={name ? `Welcome, ${name}` : "Welcome to VC Careers"}
          intro={intro}
          action={
            unfinished ? (
              <Button href="/join#tiers" variant="primary">
                Back to Join
              </Button>
            ) : ctx && !ctx.demo ? (
              <Button href="/dashboard" variant="secondary">
                Go to your dashboard
              </Button>
            ) : null
          }
          flush
        />
      </Band>

      {unfinished ? null : signedInWithoutListing ? (
        <Band tone="warm" aria-label="Your account">
          <Callout
            variant="brand"
            icon={RefreshCw}
            headingLevel={2}
            title="Your listing is not linked yet"
            body="Right after checkout this can take a minute. Reload this page shortly. If it still shows this message, write to us and we will link it."
            actions={
              <>
                <Button href="/join/welcome" variant="primary">
                  Reload
                </Button>
                <Button href="/contact" variant="secondary">
                  Contact us
                </Button>
              </>
            }
            className="max-w-measure"
          />
        </Band>
      ) : !ctx ? (
        <Band tone="warm" aria-label="Sign in">
          <Callout
            variant="brand"
            icon={Mail}
            headingLevel={2}
            title="Sign in to set up your listing"
            body={
              greeting?.complete
                ? "We email a sign-in link to the address you used at checkout. Open it on this device to come back here. If it has not arrived in a few minutes, sign in below."
                : "Use the email you paid with. We email you a sign-in link, so there is no password to remember."
            }
            actions={
              <Button href={SIGN_IN_HREF} variant="primary">
                Sign in
              </Button>
            }
            className="max-w-measure"
          />
        </Band>
      ) : ctx.role !== "owner" ? (
        <Band tone="warm" aria-label="Your role">
          <Callout
            variant="brand"
            icon={Users}
            headingLevel={2}
            title="The owner sets up the listing"
            body={`You are an editor for ${ctx.employer.name}. The account owner fills in and publishes the listing. You can post news from your dashboard.`}
            actions={
              <Button href="/dashboard" variant="primary">
                Go to your dashboard
              </Button>
            }
            className="max-w-measure"
          />
        </Band>
      ) : (
        <OwnerOnboarding ctx={ctx} />
      )}
    </>
  );
}
