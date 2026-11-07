import type { Metadata } from "next";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { GOV_BASE_PATH } from "@/lib/data/gov-types";
import { site } from "@/lib/site";

/*
 * The 404 page for unknown URLs and for notFound() in routes without their own not-found file.
 * Next answers with status 404 and adds a noindex robots tag on its own; the metadata here says the
 * same thing on purpose, and gives the page its own title and description.
 */
export const metadata: Metadata = {
  // Absolute: the layout template does not reach this root-level file.
  title: { absolute: `Page not found | ${site.name}` },
  description:
    "We could not find that page on VC Careers. Take the career quiz, browse Ventura County employers or see City and County careers and pay.",
  robots: { index: false, follow: true },
};

/**
 * Where to go instead: the three things most people come for. City and County careers replaced
 * "Read the news" (audit Q23), which led to an empty feed before the first post.
 */
const NOT_FOUND_LINKS = [
  { href: "/quiz", label: "Take the quiz", variant: "primary" },
  { href: "/directory", label: "Browse the directory", variant: "secondary" },
  { href: GOV_BASE_PATH, label: "See City and County careers", variant: "secondary" },
] as const;

/**
 * Says the page is not here and what to do next (brand README "Content fundamentals": errors say
 * what to do next). No accent Button: the header keeps its own accent `Take the quiz` on this page.
 * The headline highlight sits on the promise, "Start again below." (audit Q23), not on "not here".
 */
export default function NotFound() {
  return (
    <Band tone="surface" id="not-found" aria-labelledby="not-found-title" className="md:py-24">
      <SectionHeader
        as="h1"
        id="not-found-title"
        eyebrow="Page not found"
        title={
          <>
            This page is not here. <span className="vcc-highlight">Start again below.</span>
          </>
        }
        intro="The link may be old, or the address may have a typo."
      />
      <nav aria-label="Try one of these">
        <ul className="flex flex-wrap gap-3">
          {NOT_FOUND_LINKS.map((link) => (
            <li key={link.href}>
              <Button href={link.href} variant={link.variant}>
                {link.label}
              </Button>
            </li>
          ))}
        </ul>
      </nav>
    </Band>
  );
}
