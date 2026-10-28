/**
 * The public bodies /about/schools names (SPEC 12). Bodies only, never people:
 * [CONFIRM: who to name publicly on /about/schools, if anyone (SPEC 12, 15 item 9)].
 *
 * Each name and URL was read on the body's own site on 2026-10-28 (`checked`):
 * - venturacounty.gov/board-of-supervisors/: page title "Board of Supervisors", canonical
 *   https://venturacounty.gov/board-of-supervisors/, footer "© 2026 - County of Ventura".
 *   [CONFIRM: print "County of Ventura Board of Supervisors" or the common "Ventura County Board of Supervisors"?]
 * - vcoe.org: footer "© 2026 Ventura County Office of Education"; the site uses "VCOE".
 * - workforce.venturacounty.gov: page title and canonical "Workforce Development Board of Ventura
 *   County"; the site uses "WDBVC". The page also says its domain changed to this one.
 *
 * `ask` is what we would ask each body for, in our words (SPEC 12 "what we ask"); it says nothing
 * about what the body does. [CONFIRM: which ask goes to which body]
 */
export interface PublicBody {
  /** The name as the body prints it. */
  name: string;
  /** The short form the body itself uses, when it has one. */
  short: string | null;
  /** The body's own page. */
  url: string;
  /** What we ask this body for. */
  ask: string;
  /** The day the name and URL were read on that page. */
  checked: string;
}

export const COUNTY_BODIES: readonly PublicBody[] = [
  {
    name: "County of Ventura Board of Supervisors",
    short: null,
    url: "https://venturacounty.gov/board-of-supervisors/",
    ask: "A letter of support for one career quiz in every county school.",
    checked: "2026-10-28",
  },
  {
    name: "Ventura County Office of Education",
    short: "VCOE",
    url: "https://www.vcoe.org/",
    ask: "A spring pilot with 5 campuses, then adoption as a VCOE-recommended tool.",
    checked: "2026-10-28",
  },
  {
    name: "Workforce Development Board of Ventura County",
    short: "WDBVC",
    url: "https://workforce.venturacounty.gov/",
    ask: "A letter of support for one career quiz in every county school.",
    checked: "2026-10-28",
  },
] as const;
