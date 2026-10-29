import type { Metadata } from "next";
import { analyticsConfig } from "@/components/analytics/config";
import { LegalPage } from "@/components/legal/LegalPage";
import { PRIVACY_LAST_UPDATED } from "@/components/legal/entity";
import { PRIVACY_PATH, privacySections } from "@/components/legal/privacy-content";
import { env } from "@/lib/env";
import { pageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Privacy policy",
  description:
    "How VC Careers handles information: no student accounts, nothing saved that identifies a quiz taker, no ad trackers, and how to see or delete your data.",
  path: PRIVACY_PATH,
});

/**
 * /privacy (SPEC 6 static, 13.6). Students first, then the newsletter, forms, employers,
 * analytics, cookies, sharing, retention and CCPA rights. The text is in
 * components/legal/privacy-content.tsx.
 *
 * [CONFIRM: attorney review before launch (SPEC 13.6, 15 item 3)]
 */
export default function PrivacyPage() {
  return (
    <LegalPage
      title={
        <>
          Privacy, <span className="vcc-highlight">in plain words</span>
        </>
      }
      intro="What we keep, what we never ask for, and how to ask us to see or delete your information."
      lastUpdated={PRIVACY_LAST_UPDATED}
      sections={privacySections({
        featuredInSchoolSessions: env.FEATURED_IN_SCHOOL_SESSIONS,
        analytics: analyticsConfig()?.provider ?? null,
      })}
    />
  );
}
