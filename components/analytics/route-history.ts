/**
 * The in-app referrer. document.referrer only changes on a full page load, so after a client-side
 * navigation (next/link) it still names the page the visitor first arrived from. RouteHistory
 * records each pathname the App Router shows; previousInAppPath answers "which page of ours led
 * here" for analytics (employer_view's `from`). Pathnames only: never a query or a hash.
 *
 * Module state, shared by every client component in the tab; a full page load starts it over, and
 * then document.referrer is accurate again.
 */
let current: string | null = null;
let previous: string | null = null;

/** Called by RouteHistory on every pathname change. */
export function recordPathname(pathname: string): void {
  if (pathname === current) return;
  previous = current;
  current = pathname;
}

/**
 * The pathname of the page shown before `pathname` in this tab, or null after a full page load.
 * Safe to call before or after RouteHistory has recorded `pathname` (effects run children first).
 */
export function previousInAppPath(pathname: string): string | null {
  if (current === null) return null;
  return current === pathname ? previous : current;
}

/** previousInAppPath as an absolute same-origin URL, the shape document.referrer has; null when none. */
export function inAppReferrer(pathname: string, origin: string): string | null {
  const path = previousInAppPath(pathname);
  return path ? `${origin}${path}` : null;
}

/** Test hook: forget the recorded history. */
export function resetRouteHistory(): void {
  current = null;
  previous = null;
}
