import type { Metadata } from "next";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { ListingForm } from "@/components/dashboard/ListingForm";
import { Notice } from "@/components/dashboard/Notice";
import { requireEmployer } from "@/lib/auth/session";
import { getEmployerHiringFor, getListingOptions } from "@/lib/data/dashboard";
import { COUNTY_CITIES } from "@/lib/geo";
import { pageMetadata } from "@/lib/seo/metadata";
import type { DashboardContext } from "../_lib/context";
import { CLAIM_PENDING_WRITE_ERROR } from "@/lib/auth/config";
import { DEMO_PREVIEW_NOTE } from "../_lib/form-state";
import { saveListing } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Edit your listing",
  description: "Update your VC Careers directory listing: logo, summary, sites, links and the career types you hire for.",
  path: "/dashboard/listing",
  noindex: true,
});

/** Edit listing (SPEC 10.4): the onboarding fields, saved through RLS by the owner or an editor. */
export default async function EditListingPage() {
  const ctx: DashboardContext = await requireEmployer();
  const { employer } = ctx;
  const [options, hiringFor] = await Promise.all([getListingOptions(), getEmployerHiringFor(employer, ctx.demo)]);

  return (
    <Band tone="surface" aria-labelledby="listing-title" containerClassName="flex flex-col gap-8">
      <div>
        <Button href="/dashboard" variant="ghost" size="sm">
          Back to dashboard
        </Button>
      </div>
      <SectionHeader
        as="h1"
        id="listing-title"
        eyebrow={employer.name}
        title="Edit your listing"
        intro="This is what students and job seekers see in the directory and in quiz results. Your name and listing status stay with us; contact us to change them."
        flush
      />
      {ctx.demo ? (
        <Notice tone="info" live={false}>
          {DEMO_PREVIEW_NOTE}
        </Notice>
      ) : null}
      {employer.claimPending ? (
        <Notice tone="info" live={false}>
          {CLAIM_PENDING_WRITE_ERROR} Until then the directory shows the listing as it was. You can still draft news.
        </Notice>
      ) : null}
      <div className="max-w-measure">
        <ListingForm
          action={saveListing}
          employerName={employer.name}
          logoUrl={employer.logoUrl ?? null}
          initial={{
            summary: employer.summary ?? "",
            description: employer.description ?? "",
            website: employer.website ?? "",
            careersUrl: employer.careersUrl ?? "",
            industry: employer.industrySlug ?? "",
            size: employer.size ?? "",
            hqCity: employer.hqCity ?? "",
            cities: [...employer.cities],
            careerTypes: hiringFor.map((h) => h.slug),
          }}
          industries={options.industries}
          cities={COUNTY_CITIES}
          careerTypes={options.careerTypes}
          readOnly={employer.claimPending}
        />
      </div>
    </Band>
  );
}
