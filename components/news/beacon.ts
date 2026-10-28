/**
 * Sends one employer event to /api/events (app/api/events/route.ts) without waiting for it:
 * navigator.sendBeacon, or a keepalive fetch where sendBeacon is missing. No PII: an employer slug,
 * an event kind and a post id. Never throws. Client only.
 */
export type PostEventKind = "post_view" | "post_click";

export interface PostEvent {
  employer: string;
  kind: PostEventKind;
  /** news_posts.id */
  post: string;
}

export function sendPostEvent(event: PostEvent): void {
  try {
    const body = JSON.stringify(event);
    if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function" && navigator.sendBeacon("/api/events", body)) {
      return;
    }
    void fetch("/api/events", { method: "POST", body, keepalive: true, headers: { "content-type": "application/json" } }).catch(
      () => undefined,
    );
  } catch {
    // Stats must never break the page.
  }
}
