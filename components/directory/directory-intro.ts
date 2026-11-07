/**
 * The /directory intro and its filter chips (audit D7 and D10). Pure: the counts come from the page,
 * which reads them live from lib/data, so no number is typed here.
 */

/**
 * The employers the intro names, by directory slug. Each must be a published listing:
 * directory-intro.test.ts checks every slug against data/employers-sweep.csv.
 */
export const DIRECTORY_INTRO_EXAMPLES = [
  { slug: "amgen", name: "Amgen" },
  { slug: "haas-automation", name: "Haas Automation" },
  { slug: "county-of-ventura", name: "the County" },
  { slug: "port-of-hueneme", name: "the Port of Hueneme" },
] as const;

/**
 * "20 Ventura County employers to start, public and private, from Amgen and Haas Automation to the
 * County and the Port of Hueneme. More are on the way." with the live count. Without a count (null
 * or 0) the line keeps the examples and drops the number.
 */
export function directoryIntro(listed: number | null): string {
  const [a, b, c, d] = DIRECTORY_INTRO_EXAMPLES.map((e) => e.name);
  const examples = `from ${a} and ${b} to ${c} and ${d}`;
  if (listed === null || !Number.isInteger(listed) || listed <= 0) {
    return `Ventura County employers, public and private, ${examples}. More are on the way.`;
  }
  const noun = listed === 1 ? "employer" : "employers";
  return `${listed.toLocaleString("en-US")} Ventura County ${noun} to start, public and private, ${examples}. More are on the way.`;
}

export interface IndustryChip {
  slug: string;
  name: string;
}

/**
 * The industry chips worth showing: those with at least one listed employer (a chip that always
 * returns the empty state advertises emptiness, audit D10), plus the one in the URL, so a shared
 * link to a hidden industry still shows its pressed chip and can be cleared.
 */
export function visibleIndustryChips(
  industries: readonly IndustryChip[],
  employersByIndustry: ReadonlyMap<string, number>,
  selected: string | null,
): IndustryChip[] {
  return industries.filter((i) => (employersByIndustry.get(i.slug) ?? 0) > 0 || i.slug === selected);
}

/**
 * The "Hiring now" chip shows once at least one employer has a current opening post, or when the
 * URL already has it on (so it can be turned off). Before the first post it would always be empty.
 */
export function showHiringNowChip(hiringNowEmployers: number, selected: boolean): boolean {
  return hiringNowEmployers > 0 || selected;
}
