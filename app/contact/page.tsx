import type { Metadata } from "next";
import { ContactForm } from "@/components/contact/ContactForm";
import { ContactWays } from "@/components/contact/ContactWays";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { pageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Contact us",
  description:
    "Write to VC Careers with a question, a listing to correct, a privacy request, or a problem with the site. We reply by email.",
  path: "/contact",
});

/**
 * /contact (SPEC 6: static plus a Server Action). The form stores the message in contact_messages
 * and emails the admin (app/contact/actions.ts); privacy requests under the CCPA come in here with
 * the privacy topic (SPEC 13.6). `?topic=` preselects a topic in the browser, so the page stays
 * static.
 */
export default function ContactPage() {
  return (
    <>
      <Band tone="warm" aria-labelledby="contact-title">
        <SectionHeader
          as="h1"
          id="contact-title"
          eyebrow="Contact"
          title={
            <>
              Contact us. <span className="vcc-highlight">We reply by email.</span>
            </>
          }
          intro="Ask a question, fix a listing, or make a privacy request. Fill in the form and we will write back to the email you give us."
          flush
        />
      </Band>

      <Band tone="surface" as="div">
        <div className="grid gap-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-16">
          <section aria-labelledby="contact-form-title" className="flex max-w-measure flex-col gap-6">
            <h2 id="contact-form-title" className="type-h2 text-ink">
              Send us a message
            </h2>
            <ContactForm labelledBy="contact-form-title" />
          </section>
          <ContactWays />
        </div>
      </Band>
    </>
  );
}
