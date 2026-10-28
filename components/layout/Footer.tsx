import Link from "next/link";
import Image from "next/image";
import { footerLinks, primaryNav, site } from "@/lib/site";
import { Container } from "./Container";

export function Footer() {
  return (
    <footer className="vcc-on-ink bg-surface-ink text-ink-on-dark">
      <Container className="grid gap-10 py-12 md:grid-cols-[1fr_auto] md:py-20">
        <div className="flex flex-col gap-4">
          <Image src="/brand/vc-careers-logo-horizontal-reverse.svg" alt={site.name} width={192} height={48} />
          <p className="type-body text-ink-muted-on-dark">{site.footerLine}</p>
          <p className="type-caption text-ink-muted-on-dark">
            Founding partner:{" "}
            <Link href={site.foundingPartner.href} className="text-ink-on-dark underline underline-offset-2">
              {site.foundingPartner.name}
            </Link>
          </p>
        </div>
        <div className="grid grid-cols-2 gap-x-12 gap-y-2">
          <ul className="flex flex-col gap-1" aria-label="Sections">
            {primaryNav.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="type-body-sm inline-flex min-h-11 items-center rounded-md text-ink-on-dark hover:underline">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
          <ul className="flex flex-col gap-1" aria-label="More">
            {footerLinks.map((item) => (
              <li key={item.href}>
                <Link href={item.href} className="type-body-sm inline-flex min-h-11 items-center rounded-md text-ink-on-dark hover:underline">
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </Container>
    </footer>
  );
}
