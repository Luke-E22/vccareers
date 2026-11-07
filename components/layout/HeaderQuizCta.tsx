"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEmployerHint } from "@/components/auth/DashboardLink";
import { buttonClasses } from "@/components/ui/Button";

/**
 * Pages with their own main action, where the header leaves its quiz Button out: home (the hero's
 * accent Button), the quiz itself and results. The brand allows one accent Button per page.
 */
export function hidesHeaderQuizCta(pathname: string): boolean {
  return pathname === "/" || pathname === "/quiz" || pathname.startsWith("/quiz/results");
}

/**
 * Where the Button shows, by who is looking (audit Q5): at every width for students, compact beside
 * `Menu` under 768px. A signed-in employer's header also carries `Dashboard`, and the row only fits
 * one of the two at some widths:
 * - signed in on the server (`signedIn`): Dashboard sits in the bar from 768px, so the quiz Button
 *   steps aside from 768px to 1023px (logo, nav, Dashboard and the Button overflow 720px there).
 * - signed in by the client hint (DashboardLink): Dashboard sits beside Menu under 768px and hides
 *   from 768px to 1023px, so the quiz Button takes the other widths.
 * Either way the MobileDrawer keeps its own `Take the quiz`.
 */
function visibility(signedIn: boolean, hinted: boolean): string {
  if (signedIn) return "inline-flex md:hidden lg:inline-flex";
  if (hinted) return "hidden md:inline-flex";
  return "inline-flex";
}

/**
 * The header's accent `Take the quiz` Button: the `sm` type, drawn 44px tall (the tap target) at
 * every width, with tighter side padding under 768px so it fits beside the mark and `Menu` at 320px.
 */
export function HeaderQuizCta({ signedIn = false }: { signedIn?: boolean }) {
  const pathname = usePathname() ?? "";
  const hinted = useEmployerHint();
  if (hidesHeaderQuizCta(pathname)) return null;
  return (
    <Link
      href="/quiz"
      data-testid="header-quiz-cta"
      className={buttonClasses({
        variant: "accent",
        size: "sm",
        className: `min-h-11 px-3 md:px-4 ${visibility(signedIn, hinted)}`,
      })}
    >
      Take the quiz
    </Link>
  );
}
