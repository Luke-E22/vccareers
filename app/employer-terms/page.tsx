import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";
import { EMPLOYER_TERMS_PATH, employerTermsSections } from "@/components/legal/employer-terms-content";
import { EMPLOYER_TERMS_LAST_UPDATED } from "@/components/legal/entity";
import { env } from "@/lib/env";
import { pageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Employer terms",
  description:
    "Rules for employers on VC Careers: listings and claims, posts per tier, what you can post, featured placement, Stripe billing, and what happens on lapse.",
  path: EMPLOYER_TERMS_PATH,
});

/**
 * /employer-terms (SPEC 6 static, 10.3, 13.6: who can post what, refunds, lapse rules). The text
 * is in components/legal/employer-terms-content.tsx.
 *
 * [CONFIRM: attorney review before launch (SPEC 13.6, 15 item 3)]
 */
export default function EmployerTermsPage() {
  return (
    <LegalPage
      title={
        <>
          Employer terms, <span className="vcc-highlight">in plain words</span>
        </>
      }
      intro="How listings, claims, posts, featured placement and billing work for employers on VC Careers."
      lastUpdated={EMPLOYER_TERMS_LAST_UPDATED}
      sections={employerTermsSections({ featuredInSchoolSessions: env.FEATURED_IN_SCHOOL_SESSIONS })}
    />
  );
}
