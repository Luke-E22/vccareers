import Link from "next/link";
import Image from "next/image";
import { primaryNav, site } from "@/lib/site";
import { Container } from "./Container";

export function Header() {
  return (
    <header className="border-b border-thin border-line bg-surface">
      <Container className="flex min-h-[72px] items-center gap-6">
        <Link href="/" className="flex shrink-0 items-center rounded-md" aria-label={`${site.name} home`}>
          {/* Mark alone at 28px under 480px; the no-tagline lockup at 36px above (SPEC section 4). */}
          <Image src="/brand/vc-careers-mark.svg" alt="" width={28} height={28} className="xs:hidden" priority />
          <Image
            src="/brand/vc-careers-logo-horizontal-no-tagline.svg"
            alt=""
            width={144}
            height={36}
            className="hidden xs:block"
            priority
          />
        </Link>
        <nav aria-label="Primary" className="flex-1">
          <ul className="flex flex-wrap items-center gap-x-1 gap-y-2">
            {primaryNav.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="type-label inline-flex min-h-11 items-center rounded-md px-3 text-ink hover:bg-brand-tint"
                >
                  {item.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <Link href="/quiz" className="vcc-btn vcc-btn--accent vcc-btn--sm hidden md:inline-flex">
          Take the quiz
        </Link>
      </Container>
    </header>
  );
}
