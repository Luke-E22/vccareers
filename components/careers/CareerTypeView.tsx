"use client";

import { useEffect } from "react";
import { track } from "@/lib/analytics";

/** Sends career_type_view once per page view (SPEC 13.4). Only the slug; no PII. Renders nothing. */
export function CareerTypeView({ slug }: { slug: string }) {
  useEffect(() => {
    track("career_type_view", { slug });
  }, [slug]);
  return null;
}
