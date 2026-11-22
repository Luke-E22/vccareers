import Link from "next/link";
import Image from "next/image";
import { footerLinks, primaryNav, site } from "@/lib/site";
import { Container } from "./Container";

const linkClass =
  "type-body-sm -mx-2 inline-flex min-h-11 min-w-11 items-center rounded-md px-2 text-ink-on-dark underline-offset-4 hover:underline";

/**
 * Links inside the site credit line: same text as the line, underlined so they read as links, and
 * kept whole so a narrow screen wraps between the names, never inside one.
 */
const creditLinkClass = "whitespace-nowrap rounded-sm underline underline-offset-4 hover:text-ink-on-dark";

type FooterColumnProps = {
  title: string;
  links: ReadonlyArray<{ href: string; label: string }>;
};

function FooterColumn({ title, links }: FooterColumnProps) {
  const headingId = `footer-${title.toLowerCase().replace(/[^a-z]+/g, "-")}`;
  return (
    <div className="flex flex-col gap-2">
      <h2 id={headingId} className="type-eyebrow text-ink-muted-on-dark">
        {title}
      </h2>
      <ul aria-labelledby={headingId} className="flex flex-col">
        {links.map((item) => (
          <li key={item.href}>
            <Link href={item.href} className={linkClass}>
              {item.label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The site footer on `surface-ink` (brand patterns.md, Home 7): the reverse lockup, the line
 * `Keeping Ventura County talent in Ventura County.`, the five sections,
 * and Contact, Privacy, Terms, Employer terms and How featured results work, then the site credit
 * (Luke Erickson via The Website Grant). Text is `ink-on-dark`
 * and `ink-muted-on-dark`; `vcc-on-ink` switches focus rings to `focus-on-dark`.
 */
export function Footer() {
  return (
    <footer className="vcc-on-ink bg-surface-ink text-ink-on-dark">
      <Container className="grid gap-12 py-12 md:grid-cols-[minmax(0,1fr)_auto] md:gap-16 md:py-20">
        <div className="flex max-w-measure flex-col gap-4">
          <Image src="/brand/vc-careers-logo-horizontal-reverse.svg" alt={site.name} width={192} height={48} />
          <p className="type-body-lg text-ink-on-dark">{site.footerLine}</p>
        </div>

        <nav aria-label="Footer" className="grid grid-cols-2 gap-x-8 gap-y-8 sm:gap-x-16">
          <FooterColumn title="Sections" links={primaryNav} />
          <FooterColumn title="Contact and policies" links={footerLinks} />
        </nav>

        <p className="type-body-sm text-ink-muted-on-dark md:col-span-2">
          Website by{" "}
          <a href="https://lukeerickson.com" className={creditLinkClass}>
            Luke Erickson
          </a>{" "}
          via{" "}
          <a href="https://thewebsitegrant.com" className={creditLinkClass}>
            The Website Grant
          </a>
        </p>
      </Container>
    </footer>
  );
}
