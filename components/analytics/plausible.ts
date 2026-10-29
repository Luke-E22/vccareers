/**
 * The Plausible side of lib/analytics.ts: the global `plausible()` function and its documented
 * queue. Calls made before the script has loaded wait in `plausible.q`; the script runs them when
 * it loads (plausible.io/docs/custom-event-goals). Cookieless: Plausible stores no cookie and no
 * persistent identifier in the browser.
 */

export type PlausibleProps = Record<string, string | number | boolean>;

export interface PlausibleOptions {
  /** The page URL to record, already scrubbed (components/analytics/scrub.ts). */
  u: string;
  props?: PlausibleProps;
}

export type PlausibleFn = ((event: string, options?: PlausibleOptions) => void) & { q?: unknown[][] };

declare global {
  interface Window {
    plausible?: PlausibleFn;
  }
}

/** window.plausible, or the queue that stands in for it until the script loads. */
export function plausibleFunction(win: Window): PlausibleFn {
  if (typeof win.plausible === "function") return win.plausible;
  const queue: PlausibleFn = (...args: unknown[]) => {
    (queue.q ??= []).push(args);
  };
  queue.q = [];
  win.plausible = queue;
  return queue;
}

/** Sends one page view ("pageview") or custom event to Plausible. */
export function sendToPlausible(win: Window, event: string, options: PlausibleOptions): void {
  const props = options.props && Object.keys(options.props).length > 0 ? options.props : undefined;
  plausibleFunction(win)(event, props ? { u: options.u, props } : { u: options.u });
}
