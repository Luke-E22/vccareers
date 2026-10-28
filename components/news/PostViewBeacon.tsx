"use client";

import { useEffect } from "react";
import { track } from "@/lib/analytics";
import { sendPostEvent } from "./beacon";

// Post ids already counted in this page session, so React Strict Mode's double effect and a
// client-side re-render of the same post count one view.
const counted = new Set<string>();

/**
 * Counts a post view from the browser (the post page is ISR, so the server render cannot): the
 * post_view employer event for the employer's stats and the post_view analytics event.
 */
export function PostViewBeacon({ postId, postSlug, employerSlug }: { postId: string; postSlug: string; employerSlug: string }) {
  useEffect(() => {
    if (counted.has(postId)) return;
    counted.add(postId);
    sendPostEvent({ employer: employerSlug, kind: "post_view", post: postId });
    track("post_view", { slug: postSlug });
  }, [postId, postSlug, employerSlug]);
  return null;
}
