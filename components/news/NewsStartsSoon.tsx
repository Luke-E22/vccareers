import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { NewsletterForm } from "@/components/forms/NewsletterForm";
import { Button } from "@/components/ui/Button";
import { GOV_BASE_PATH } from "@/lib/data/gov-types";

/** The contact form with the employers topic preselected (ContactForm reads `?topic=`). */
export const EMPLOYER_NEWS_CONTACT_HREF = "/contact?topic=employers";

const LINK_CLASS = "vcc-link type-body inline-flex min-h-11 items-center gap-2 rounded-md";

/** Where a reader can go while the feed is empty, after the primary quiz Button. */
const NEXT_LINKS = [
  { href: GOV_BASE_PATH, label: "See City and County jobs and pay" },
  { href: "/directory", label: "Browse local employers" },
] as const;

/**
 * /news before the first post (audit Q14/G9): no filters, one card that says the feed is coming and
 * what to do until then. The quiz first (primary, not accent: the header keeps the page's accent
 * `Take the quiz`), then City and County jobs and the directory, the newsletter, and a line for
 * employers that goes to the contact form, not to the closed Join checkout.
 */
export function NewsStartsSoon() {
  return (
    <section
      aria-labelledby="news-starts-soon-title"
      className="flex max-w-measure flex-col gap-6 rounded-lg border-thin border-line bg-surface-raised p-6 md:p-8"
      data-testid="news-starts-soon"
    >
      <div className="flex flex-col gap-3">
        <h2 id="news-starts-soon-title" className="type-h3 text-ink">
          Employer news starts soon
        </h2>
        <p className="type-body text-ink-muted">
          Local employers will post their openings, events and updates here, in their own words. Until then:
        </p>
      </div>
      <div className="flex flex-col items-start gap-2">
        <Button href="/quiz" variant="primary">
          Take the career quiz
        </Button>
        <ul className="flex flex-col">
          {NEXT_LINKS.map((link) => (
            <li key={link.href}>
              <Link href={link.href} className={LINK_CLASS}>
                {link.label}
                <ArrowRight size={20} aria-hidden="true" className="shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <NewsletterForm source="news" className="border-t border-line pt-6" />
      <p className="type-body border-t border-line pt-6 text-ink">
        Employers: membership opens soon.{" "}
        <Link href={EMPLOYER_NEWS_CONTACT_HREF} className="vcc-link">
          Tell us you want to post.
        </Link>
      </p>
    </section>
  );
}
