/** Display formatting shared by pages. Numbers are never invented here: null renders as null. */
const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
const int = new Intl.NumberFormat("en-US");

export function formatUsd(n: number | null | undefined): string | null {
  return n === null || n === undefined ? null : usd.format(n);
}

/** "$84k" style for card stats a 17-year-old can scan (brand CareerCard README). */
export function formatUsdShort(n: number | null | undefined): string | null {
  if (n === null || n === undefined) return null;
  return n >= 1000 ? `$${Math.round(n / 1000)}k` : usd.format(n);
}

export function formatCount(n: number | null | undefined): string | null {
  return n === null || n === undefined ? null : int.format(n);
}

/** "2 yrs", "1 to 2 yrs", "Under 1 yr" from training years. */
export function formatTrainingYears(min: number | null, max: number | null): string | null {
  if (min === null && max === null) return null;
  const lo = min ?? max!;
  const hi = max ?? min!;
  const unit = (n: number) => (n === 1 ? "yr" : "yrs");
  if (hi < 1) return "Under 1 yr";
  if (lo === hi) return `${lo} ${unit(lo)}`;
  return `${lo} to ${hi} ${unit(hi)}`;
}

export const EDUCATION_LABEL: Record<string, string> = {
  high_school: "High school diploma",
  certificate: "Certificate",
  associate: "Two-year degree",
  bachelor: "Four-year degree",
  graduate: "Graduate degree",
};

/** "Mar 2025" from an ISO date, for source captions. */
export function formatMonthYear(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  return d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}
