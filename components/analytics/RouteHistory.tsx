"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { recordPathname } from "./route-history";

/** Records each pathname the App Router shows (see route-history.ts). Renders nothing. */
export function RouteHistory() {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname) recordPathname(pathname);
  }, [pathname]);
  return null;
}
