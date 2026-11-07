import Link from "next/link";
import Image from "next/image";
import { site } from "@/lib/site";
import { buttonClasses } from "@/components/ui/Button";
import { DashboardLink } from "@/components/auth/DashboardLink";
import { Container } from "./Container";
import { MobileDrawer } from "./MobileDrawer";
import { NavLinks } from "./NavLinks";
import { HeaderQuizCta } from "./HeaderQuizCta";

export type HeaderProps = {
  /**
   * A signed-in employer also gets a ghost `Dashboard` Button (SPEC section 6). Phase 5 passes
   * this from the auth session.
   */
  signedIn?: boolean;
};

/**
 * The site header on `surface`: the logo (the mark alone at 28px under 480px, the no-tagline
 * lockup at 36px above, SPEC section 4), the five-section primary nav with the current section
 * marked, and the accent `Take the quiz` Button on the right. Under 768px the nav moves into
 * MobileDrawer behind a `Menu` button and the quiz Button stays in the bar, compact, beside it
 * (audit Q5: the quiz is the main action and most students are on phones). The Button is left out
 * on home, the quiz and results (HeaderQuizCta).
 */
export function Header({ signedIn = false }: HeaderProps) {
  return (
    // border-b alone (1px, the border-thin weight): the border-thin utility would set all four sides.
    <header className="border-b border-line bg-surface">
      <Container className="flex min-h-[72px] items-center gap-4 lg:gap-6">
        <Link href="/" className="flex min-h-11 shrink-0 items-center rounded-md" aria-label={`${site.name} home`}>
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

        <nav aria-label="Primary" className="hidden flex-1 md:block">
          <NavLinks />
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-2">
          {signedIn ? (
            <Link
              href="/dashboard"
              className={buttonClasses({ variant: "ghost", size: "sm", className: "hidden min-h-11 md:inline-flex" })}
            >
              Dashboard
            </Link>
          ) : <DashboardLink />}
          {/* At every width, beside Menu on phones; it steps aside where Dashboard would overflow the row. */}
          <HeaderQuizCta signedIn={signedIn} />
          <MobileDrawer signedIn={signedIn} />
        </div>
      </Container>
    </header>
  );
}
