"use client";

import { Button } from "@/components/ui/Button";
import { outboundLinkHost } from "@/components/analytics/OutboundClicks";
import { track } from "@/lib/analytics";
import { sendPostEvent } from "./beacon";

export type PostLinkButtonProps = {
  /** The post's http(s) link. */
  href: string;
  /** The employer's label (`Apply`, `Register`, `Read more` or their own). */
  label: string;
  postId: string;
  postSlug: string;
  employerSlug: string;
};

/**
 * The post's one Button, out to the employer's link. A click sends the post_click employer event
 * and analytics event, plus outbound_click when the link leaves the site. The link is the
 * employer's, so it carries nofollow and ugc.
 */
export function PostLinkButton({ href, label, postId, postSlug, employerSlug }: PostLinkButtonProps) {
  return (
    <Button
      href={href}
      variant="primary"
      external
      externalIcon
      rel="nofollow ugc"
      onClick={() => {
        sendPostEvent({ employer: employerSlug, kind: "post_click", post: postId });
        track("post_click", { slug: postSlug });
        // The post links out to the employer (Apply, Register): it is also a click out (SPEC 1 metric).
        const host = outboundLinkHost(href, window.location.origin);
        if (host) track("outbound_click", { host, employer: employerSlug });
      }}
    >
      {label}
    </Button>
  );
}
