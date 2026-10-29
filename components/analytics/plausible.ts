/**
 * The Plausible side of lib/analytics.ts: the global `plausible()` function and its documented
 * queue. Calls made before the script has loaded wait in `plausible.q`; the script runs them when
 * it loads (plausible.io/docs/custom-event-goals). Cookieless: Plausible stores no cookie and no
 * persistent identifier in the browser.
 */

export type PlausibleProps = Record<string, string | number | boolean>;

export interface PlausibleOptions {
  /** The page URL to record, already scrubbed (components/analytics/scrub.ts). */
  url: string;
  props?: PlausibleProps;
}

/**
 * What window.plausible receives. The scrubbed URL goes in twice: `u` is the name the manual
 * script (script.manual.js) reads, `url` the one Plausible's newer script takes, so neither can
 * fall back to the raw location.href.
 */
export interface PlausibleCallOptions {
  u: string;
  url: string;
  props?: PlausibleProps;
}

export type PlausibleFn = ((event: string, options?: PlausibleCallOptions) => void) & { q?: unknown[][] };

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

/** Sends one page view ("pageview") or custom event to Plausible, with the scrubbed URL as u and url. */
export function sendToPlausible(win: Window, event: string, options: PlausibleOptions): void {
  const props = options.props && Object.keys(options.props).length > 0 ? options.props : undefined;
  const call: PlausibleCallOptions = { u: options.url, url: options.url };
  plausibleFunction(win)(event, props ? { ...call, props } : call);
}
