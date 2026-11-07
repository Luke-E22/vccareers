"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/Button";
import { hasEmployerHint } from "@/lib/auth/config";

/** Re-read the cookie when the tab regains focus (signing out in another tab). */
function subscribe(onChange: () => void): () => void {
  window.addEventListener("focus", onChange);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    window.removeEventListener("focus", onChange);
    document.removeEventListener("visibilitychange", onChange);
  };
}

const readHint = () => hasEmployerHint(document.cookie);
// The server render (and the static root layout) never knows who is signed in.
const serverHint = () => false;

/** True after hydration when the `vcc_employer=1` hint cookie is set. Shared with HeaderQuizCta. */
export function useEmployerHint(): boolean {
  return useSyncExternalStore(subscribe, readHint, serverHint);
}

/**
 * The header's ghost `Dashboard` Button for signed-in employers (SPEC 6). The root layout stays
 * static, so this reads the non-HttpOnly `vcc_employer=1` hint cookie that /auth/callback sets and
 * /auth/sign-out clears, after hydration. Under 768px it sits beside `Menu` and the header's
 * `Take the quiz` steps aside for it (HeaderQuizCta: the row cannot fit both at 320px); from 1024px
 * it sits beside `Take the quiz`. From 768px to 1023px it is hidden: measured on 2026-10-28, the logo (144px),
 * the five-link nav (424px) and the quiz CTA (120px) already fill the 720px row, and the Header's
 * own `signedIn` layout (CTA from 1024px) is not available to a client-side hint.
 * [CONFIRM: header Dashboard link between 768px and 1023px]
 */
export function DashboardLink() {
  const signedIn = useEmployerHint();
  if (!signedIn) return null;
  return (
    <Link
      href="/dashboard"
      className={buttonClasses({ variant: "ghost", size: "sm", className: "min-h-11 md:hidden lg:inline-flex" })}
    >
      Dashboard
    </Link>
  );
}
