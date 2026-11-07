/**
 * "We are listing employers across the county from public sources, 20 so far, and adding more."
 * with the live count (audit A12 replaced "We list every employer we can find in the county.").
 * Without a count the number is left out, never guessed.
 */
export function employerListingLine(listed: number | null): string {
  return listed !== null && Number.isInteger(listed) && listed > 0
    ? `We are listing employers across the county from public sources, ${listed.toLocaleString("en-US")} so far, and adding more.`
    : "We are listing employers across the county from public sources, and adding more.";
}
