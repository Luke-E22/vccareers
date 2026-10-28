import type { Metadata } from "next";
import { LegalPage } from "@/components/legal/LegalPage";
import { TERMS_LAST_UPDATED } from "@/components/legal/entity";
import { TERMS_PATH, termsSections } from "@/components/legal/terms-content";
import { pageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Terms of use",
  description:
    "The rules for using VC Careers: the quiz is guidance, not advice, numbers come from public sources and can change, and paid placement is always labeled.",
  path: TERMS_PATH,
});

/**
 * /terms (SPEC 6 static, 13.6). The text is in components/legal/terms-content.tsx.
 *
 * [CONFIRM: attorney review before launch (SPEC 13.6, 15 item 3)]
 */
export default function TermsPage() {
  return (
    <LegalPage
      title={
        <>
          Terms of use, <span className="vcc-highlight">in plain words</span>
        </>
      }
      intro="What you can expect from VC Careers, and what we ask of you when you use it."
      lastUpdated={TERMS_LAST_UPDATED}
      sections={termsSections()}
    />
  );
}
