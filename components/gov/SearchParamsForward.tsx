"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

const KEYS = ["q", "agency", "series", "page"] as const;

/**
 * The landing is static (ISR), so it cannot read URL params on the server. A link to
 * /directory/government?q=... is forwarded to the search page, which renders the results on the server.
 * Render inside a Suspense boundary (useSearchParams on a static page).
 */
export function SearchParamsForward({ to }: { to: string }) {
  const params = useSearchParams();
  const router = useRouter();
  useEffect(() => {
    const out = new URLSearchParams();
    for (const key of KEYS) {
      const value = params.get(key);
      if (value) out.set(key, value);
    }
    if (out.size > 0) router.replace(`${to}?${out.toString()}`);
  }, [params, router, to]);
  return null;
}
