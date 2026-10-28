"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { buttonClasses } from "@/components/ui/Button";

/**
 * The header's accent "Take the quiz" Button. Hidden on the quiz itself and on results, where the
 * page has its own main action: the brand allows one accent Button per page.
 */
export function HeaderQuizCta({ className }: { className: string }) {
  const pathname = usePathname() ?? "";
  if (pathname === "/quiz" || pathname.startsWith("/quiz/results")) return null;
  return (
    <Link href="/quiz" className={buttonClasses({ variant: "accent", size: "sm", className })}>
      Take the quiz
    </Link>
  );
}
