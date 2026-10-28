import { describe, expect, it } from "vitest";
import { GOV_COPY, type GovClassFlags, type GovClassSummary, type GovPay, type GovRatesOnFile } from "@/lib/data/gov-types";
import {
  agencyInSentence,
  agencyPayDateText,
  classIntro,
  edgeBasisLabel,
  effectiveText,
  employmentTypeLabel,
  formatLongDate,
  formatRate,
  isCardPay,
  lowestPaid,
  officialLinksIntro,
  parseSearchParams,
  payDisplay,
  payText,
  publishedRange,
  rowPayText,
  rowStatusText,
  searchCountLine,
  searchHref,
  shortAgencyName,
  statusText,
  unavailableReason,
} from "./format";
import { jobLinePay, seriesPayText } from "./AgencyJobs";
import { jobRowMeta } from "./GovJobList";
import { listWords, starterPayStat } from "./StarterSeriesGrid";

function pay(over: Partial<GovPay> = {}): GovPay {
  return {
    min: 32.708684,
    max: 45.729493,
    unit: "hourly",
    hoursPerYear: 2080,
    annualMin: 68034.06,
    annualMax: 95117.35,
    annualBasis: "published",
    steps: null,
    effectiveFrom: "2026-09-13",
    fullTimeEquivalent: false,
    ...over,
  };
}

const NO_FLAGS: GovClassFlags = { belowStateMinimumWage: false, annualIsFullTimeEquivalent: false, singleIncumbent: false, courtPosition: false };

/** A class summary with the County's defaults; override what a test needs. */
type JobOver = Partial<Omit<GovClassSummary, "flags">> & { flags?: Partial<GovClassFlags> };

function job(over: JobOver = {}): GovClassSummary {
  const { flags, ...rest } = over;
  return {
    agencySlug: "county-of-ventura",
    agencyName: "County of Ventura",
    key: "00404",
    slug: "00404",
    href: "/directory/government/county-of-ventura/00404",
    title: "Accounting Assistant II",
    classCode: "00404",
    employmentType: "full_time",
    confidential: false,
    pay: pay(),
    payWithheld: false,
    payWithheldNote: null,
    payStatus: "hr_report",
    payStatusNote: GOV_COPY.hrReportCounty,
    agencyKind: "county",
    payAsOf: "2026-09-13",
    payAsOfKind: "effective",
    ratesOnFile: null,
    sourceUrl: "https://example.gov/classsalary.pdf",
    caveats: [],
    flags: { ...NO_FLAGS, ...flags },
    seriesSlug: null,
    seriesName: null,
    level: null,
    ...rest,
  };
}

const FUTURE: GovRatesOnFile = { count: 1, earliestFrom: "2027-01-02", futureOnly: true };

describe("pay display", () => {
  it("leads with the annual range and shows the published unit under it", () => {
    const d = payDisplay(job());
    expect(d.kind).toBe("shown");
    expect(d.headline).toBe("$68,034 to $95,117");
    expect(d.headlineUnit).toBe("a year");
    expect(d.lines).toContain("Published as $32.71 to $45.73 an hour.");
  });

  it("names the hours a year only for hourly rates printed with other than 2,080 (finding 3)", () => {
    expect(payDisplay(job()).lines.join(" ")).not.toMatch(/hours a year/);
    const fire = payDisplay(job({ pay: pay({ hoursPerYear: 2912 }) }));
    expect(fire.lines).toContain("Based on 2,912 hours a year, as the schedule prints it.");
    // Port Hueneme PHPOA: monthly pay, 2,184 hours implied (not printed): no hours line.
    const police = payDisplay(job({ pay: pay({ unit: "monthly", min: 8000, max: 10000, hoursPerYear: 2184, annualMin: 96000, annualMax: 120000 }) }));
    expect(police.lines.join(" ")).not.toMatch(/hours a year/);
    // Fillmore Deputy City Clerk: annual pay with 1,885 hours: no hours line.
    const annual = payDisplay(job({ pay: pay({ unit: "annual", min: 62701.19, max: 84025.59, hoursPerYear: 1885, annualMin: 62701.19, annualMax: 84025.59 }) }));
    expect(annual.lines.join(" ")).not.toMatch(/hours a year/);
  });

  it("leads with the hourly rate for a full-time equivalent and labels the annual figure", () => {
    const d = payDisplay(job({ pay: pay({ min: 20.87, max: 25.44, annualMin: 43409.6, annualMax: 52915.2, fullTimeEquivalent: true }) }));
    expect(d.headline).toBe("$20.87 to $25.44");
    expect(d.headlineUnit).toBe("an hour");
    expect(d.lines[0]).toContain(`a year as a ${GOV_COPY.fullTimeEquivalent}`);
  });

  it("shows a volunteer rate only, never a yearly figure (finding 10)", () => {
    const d = payDisplay(job({ employmentType: "volunteer", pay: pay({ min: 45.75, max: 45.75, annualMin: 95160, annualMax: 95160, fullTimeEquivalent: true }) }));
    expect(d).toEqual({ kind: "shown", headline: "$45.75", headlineUnit: "an hour", lines: [] });
  });

  it("never shows an amount for a withheld class", () => {
    const d = payDisplay(job({ pay: null, payWithheld: true }));
    expect(d).toEqual({ kind: "withheld", headline: null, headlineUnit: null, lines: [GOV_COPY.payWithheld] });
    expect(rowPayText(job({ pay: null, payWithheld: true }))).toBe("Pay set separately");
  });

  it("says when a rate that is not in effect yet starts (finding 12)", () => {
    expect(payDisplay(job({ pay: null, ratesOnFile: FUTURE })).lines).toEqual([
      "No rate in effect yet. The schedule's rate for this job starts January 2, 2027.",
    ]);
    expect(payDisplay(job({ pay: null, ratesOnFile: { count: 2, earliestFrom: "2024-07-01", futureOnly: false } })).lines[0]).toMatch(
      /lists this job 2 times/,
    );
  });

  it("says so when no pay could be read", () => {
    expect(payDisplay(job({ pay: null })).kind).toBe("none");
    expect(rowPayText(job({ pay: null }))).toBe("Pay not published");
  });

  it("formats rates in their own unit", () => {
    expect(formatRate(4371.20296, "biweekly")).toBe("$4,371.20");
    expect(formatRate(113651.28, "annual")).toBe("$113,651");
    expect(formatRate(null, "hourly")).toBeNull();
    expect(publishedRange({ min: 5276.27, max: 5276.27, unit: "monthly" })).toBe("$5,276.27 a month");
  });
});

describe("row pay text", () => {
  it("shows the annual range for a salaried class", () => {
    expect(rowPayText(job())).toBe("$68,034 to $95,117 a year");
  });
  it("leads with the hourly rate for a full-time equivalent (finding 10)", () => {
    expect(rowPayText(job({ pay: pay({ fullTimeEquivalent: true }) }))).toBe(
      "$32.71 to $45.73 an hour ($68,034 to $95,117 a year full-time equivalent)",
    );
  });
  it("shows a volunteer's rate only", () => {
    expect(rowPayText(job({ employmentType: "volunteer", pay: pay({ min: 60, max: 60, fullTimeEquivalent: true }) }))).toBe(
      "$60.00 an hour (volunteer)",
    );
  });
  it("says a court position is set separately and never shows an amount (finding 2)", () => {
    expect(rowPayText(job({ pay: null, payWithheld: true, flags: { courtPosition: true } }))).toBe(
      "Superior Court position, pay set separately",
    );
  });
  it("says when a future-dated rate starts (finding 12)", () => {
    expect(rowPayText(job({ pay: null, ratesOnFile: FUTURE }))).toBe("Rate starts January 2, 2027");
    expect(rowPayText(job({ pay: null, ratesOnFile: { count: 2, earliestFrom: null, futureOnly: false } }))).toBe("More than one rate listed");
  });
  it("shows the published unit next to the yearly range for a variant", () => {
    expect(payText(pay(), "full_time", { withPublished: true })).toBe("$68,034 to $95,117 a year ($32.71 to $45.73 an hour)");
    expect(payText(pay({ unit: "annual", min: 50000, max: 60000, annualMin: 50000, annualMax: 60000 }), "full_time", { withPublished: true })).toBe(
      "$50,000 to $60,000 a year",
    );
  });
});

describe("row status and date (finding 7)", () => {
  it("adds the schedule's status and date to every row with pay", () => {
    expect(jobRowMeta(job())).toBe("County of Ventura · $68,034 to $95,117 a year · County payroll listing as of Sep 2026");
    expect(jobRowMeta(job(), { showAgency: false })).toBe("$68,034 to $95,117 a year · County payroll listing as of Sep 2026");
  });
  it("names an adoption date as one (Moorpark) and says when no date is printed (Santa Paula)", () => {
    expect(rowStatusText(job({ payStatus: "adopted", agencyKind: "city", payAsOf: "2026-07-01", payAsOfKind: "adopted" }))).toBe("Adopted Jul 2026");
    expect(rowStatusText(job({ payStatus: "proposed", agencyKind: "city", payAsOf: null, payAsOfKind: null }))).toBe(
      "Proposed schedule, no date printed",
    );
    expect(rowStatusText(job({ payStatus: "hr_report", agencyKind: "city", payAsOf: "2024-07-01" }))).toBe("City HR salary table as of Jul 2024");
  });
  it("leaves the status off rows with no amount", () => {
    expect(jobRowMeta(job({ pay: null, payWithheld: true }))).toBe("County of Ventura · Pay set separately");
    expect(jobRowMeta(job({ agencyName: "City of Port Hueneme", pay: null, ratesOnFile: FUTURE }))).toBe("Port Hueneme · Rate starts January 2, 2027");
  });
  it("adds the date to agency page lines when the agency's dates vary (finding 4)", () => {
    expect(jobLinePay(job({ payAsOf: "2024-07-01" }), true)).toBe("$68,034 to $95,117 a year · as of Jul 2024");
    expect(jobLinePay(job(), false)).toBe("$68,034 to $95,117 a year");
  });
});

describe("dates", () => {
  const none = { payAsOf: null, payAsOfKind: null, payDatesVary: false, payDatesFrom: null, payDatesTo: null } as const;
  it("states one effective date, an adoption date, dates by section or none", () => {
    expect(agencyPayDateText({ ...none, payAsOf: "2026-09-13", payAsOfKind: "effective" }, "long")).toBe("Pay as of September 13, 2026.");
    expect(agencyPayDateText({ ...none, payAsOf: "2026-07-01", payAsOfKind: "adopted" }, "short")).toBe("Adopted July 1, 2026");
    expect(agencyPayDateText({ ...none, payAsOf: "2026-07-01", payAsOfKind: "adopted" }, "long")).toMatch(/^Adopted July 1, 2026\. /);
    expect(agencyPayDateText({ ...none, payDatesVary: true, payDatesFrom: "2024-07-01", payDatesTo: "2026-10-12" }, "long")).toBe(
      "Pay dates vary by section of the schedule, from July 1, 2024 to October 12, 2026. Each job page shows its date.",
    );
    expect(agencyPayDateText({ ...none, payDatesVary: true, payDatesFrom: "2024-07-01", payDatesTo: "2026-10-12" }, "short")).toBe(
      "Pay dates vary by section",
    );
    expect(agencyPayDateText(none, "long")).toBe("The schedule does not print an effective date.");
    expect(agencyPayDateText(none, "short")).toBe("Pay schedule date not printed");
  });
  it("gives the pay block's Effective line (findings 4, 9)", () => {
    expect(effectiveText(job(), { effectiveDate: null, adoptedDate: null })).toBe("September 13, 2026");
    expect(effectiveText(job({ pay: pay({ effectiveFrom: null }) }), { effectiveDate: null, adoptedDate: "2026-07-01" })).toBe(
      "No single effective date printed; see the adoption date below.",
    );
    expect(effectiveText(job({ pay: null, ratesOnFile: FUTURE }), { effectiveDate: null, adoptedDate: null })).toBe(
      "January 2, 2027, for the rate on file below",
    );
    expect(effectiveText(job({ pay: pay({ effectiveFrom: null }) }), { effectiveDate: null, adoptedDate: null })).toBe(
      "The schedule does not print an effective date.",
    );
  });
  it("formats dates in full", () => {
    expect(formatLongDate("2026-09-13")).toBe("September 13, 2026");
    expect(formatLongDate(null)).toBeNull();
  });
});

describe("status", () => {
  it("calls the County's hr_report its payroll salary listing", () => {
    expect(statusText("hr_report", "county", null, null)).toBe(GOV_COPY.hrReportCounty);
    expect(GOV_COPY.hrReportCounty).toMatch(/payroll salary listing/);
  });
  it("says only what a city HR table is, never that it is not adopted (finding 8)", () => {
    expect(statusText("hr_report", "city", null, null)).toBe(GOV_COPY.hrReportCity);
    expect(GOV_COPY.hrReportCity).not.toMatch(/not an adopted/);
  });
  it("says a proposed schedule is not adopted yet", () => {
    expect(statusText("proposed", "city", null, null)).toMatch(/not adopted yet/);
  });
  it("names the adoption date and resolution when printed", () => {
    expect(statusText("adopted", "city", "June 23, 2026", "Reso 2026-26")).toBe(
      "Adopted pay schedule. Adopted on June 23, 2026 by Reso 2026-26.",
    );
    expect(statusText("adopted", "city", null, null)).toBe("Adopted pay schedule.");
  });
  it("gives the plain reason an agency is not here yet, with no promise of a date (finding 14)", () => {
    expect(unavailableReason("manual_download")).not.toMatch(/soon/i);
    expect(unavailableReason("records_request")).toBe("Waiting on a public records request");
  });
});

describe("class page sentences", () => {
  const where = "the County of Ventura";
  it("does not present a court position as a County job (finding 2)", () => {
    expect(classIntro(job({ title: "Superior Court Judge", payWithheld: true, flags: { courtPosition: true } }), where)).toBe(
      "Superior Court Judge is a Superior Court (state) position. The County's salary listing includes it, but the court is part of the state.",
    );
  });
  it("calls a single-incumbent class an office, not a job to apply for (finding 11)", () => {
    expect(classIntro(job({ title: "Assessor", payWithheld: true, flags: { singleIncumbent: true } }), where)).toMatch(
      /^Assessor is an elected office or the top job at the County of Ventura\./,
    );
    expect(classIntro(job(), where)).toMatch(/is a job at the County of Ventura\. Here is what it pays/);
    expect(classIntro(job({ pay: null, ratesOnFile: FUTURE }), where)).toMatch(/Here is what its pay schedule says/);
  });
  it("names only the links the agency has", () => {
    expect(officialLinksIntro("the City of Fillmore", { classSpecUrl: null, openingsUrl: "https://x.gov/jobs" })).toBe(
      "The City of Fillmore posts its openings on its own job site.",
    );
    expect(officialLinksIntro(where, { classSpecUrl: "https://x", openingsUrl: null })).toMatch(/job descriptions on its own job site\.$/);
    expect(officialLinksIntro(where, { classSpecUrl: null, openingsUrl: null })).toBeUndefined();
  });
});

describe("ladder labels", () => {
  it("uses the data module's label and never calls an unapproved edge official (finding 17)", () => {
    expect(edgeBasisLabel({ basisLabel: GOV_COPY.ladderInferred, official: false })).toBe(GOV_COPY.ladderInferred);
    expect(edgeBasisLabel({ basisLabel: GOV_COPY.ladderPendingReview, official: false })).toBe(GOV_COPY.ladderPendingReview);
    expect(edgeBasisLabel({ basisLabel: GOV_COPY.ladderOfficial, official: true })).toBe(GOV_COPY.ladderOfficial);
    expect(edgeBasisLabel({ basisLabel: GOV_COPY.ladderOfficial, official: false })).toBe(GOV_COPY.ladderPendingReview);
  });
});

describe("words", () => {
  it("names agencies in running text", () => {
    expect(agencyInSentence("County of Ventura")).toBe("the County of Ventura");
    expect(shortAgencyName("City of Port Hueneme")).toBe("Port Hueneme");
    expect(listWords(["A", "B", "C"])).toBe("A, B and C");
  });
  it("never guesses an employment type", () => {
    expect(employmentTypeLabel("unknown")).toBeNull();
    expect(employmentTypeLabel("part_time")).toBe("Part time");
  });
});

describe("search params", () => {
  const known = { agencies: ["county-of-ventura"], series: ["accounting-assistant"], agencySeries: { "county-of-ventura": ["accountant"] } };
  it("keeps known slugs and drops unknown ones", () => {
    expect(parseSearchParams({ q: " accounting ", agency: "county-of-ventura", series: "nope", page: "2" }, known)).toEqual({
      q: "accounting",
      agency: "county-of-ventura",
      series: null,
      family: null,
      page: 2,
    });
    expect(parseSearchParams({ page: "-4" }, known).page).toBe(1);
  });
  it("accepts an agency's own job family only with that agency (finding 19)", () => {
    expect(parseSearchParams({ agency: "county-of-ventura", family: "accountant" }, known)).toMatchObject({ family: "accountant", series: null });
    expect(parseSearchParams({ family: "accountant" }, known).family).toBeNull();
    expect(parseSearchParams({ agency: "county-of-ventura", series: "accountant" }, known).series).toBeNull();
    expect(parseSearchParams({ series: "accounting-assistant" }, known).series).toBe("accounting-assistant");
  });
  it("says how many jobs match and which ones are shown", () => {
    const r = (total: number, page: number, n: number) => ({ total, page, perPage: 25, items: Array.from({ length: n }) });
    expect(searchCountLine(r(54, 1, 25), { q: "account", agencyName: null, seriesName: null })).toBe(
      "54 jobs match “account”. Showing 1 to 25.",
    );
    expect(searchCountLine(r(54, 3, 4), { q: "", agencyName: "County of Ventura", seriesName: "IT support technician" })).toBe(
      "54 jobs at the County of Ventura in the IT support technician family. Showing 51 to 54.",
    );
    expect(searchCountLine(r(25, 2, 0), { q: "accounting", agencyName: null, seriesName: null })).toBe(
      "25 jobs match “accounting”. This page is past the last one.",
    );
    expect(searchCountLine(r(0, 1, 0), { q: "zzzz", agencyName: null, seriesName: null })).toBe("No jobs match “zzzz”.");
    expect(searchCountLine(r(3, 1, 3), { q: "", agencyName: "County of Ventura", seriesName: "Accounting Assistant" })).toBe(
      "3 jobs at the County of Ventura in the Accounting Assistant family. Showing 1 to 3.",
    );
    expect(searchCountLine(r(9, 1, 9), { q: "", agencyName: null, seriesName: "Recreation leader" })).toBe(
      "9 jobs in the recreation leader family. Showing 1 to 9.",
    );
  });
  it("builds links with only the params that are set", () => {
    expect(searchHref({ q: "accounting", page: 1 })).toBe("/directory/government/search?q=accounting");
    expect(searchHref({ series: "planner", page: 3 })).toBe("/directory/government/search?series=planner&page=3");
    expect(searchHref({ agency: "county-of-ventura", family: "accountant" })).toBe(
      "/directory/government/search?agency=county-of-ventura&family=accountant",
    );
    expect(searchHref({ family: "accountant" })).toBe("/directory/government/search");
    expect(searchHref({})).toBe("/directory/government/search");
  });
});

describe("starter series and family pay", () => {
  const cls = (annualMin: number, over: JobOver = {}) =>
    job({ pay: pay({ annualMin, annualMax: annualMin * 1.3 }), ...over });

  it("finds the entry job by its starting pay, never a withheld one", () => {
    expect(lowestPaid([cls(60000), cls(50000), job({ pay: null, payWithheld: true })])?.pay?.annualMin).toBe(50000);
  });

  it("counts only pay that needs no caveat on a card (finding 5)", () => {
    expect(isCardPay(cls(50000))).toBe(true);
    expect(isCardPay(cls(34320, { flags: { belowStateMinimumWage: true } }))).toBe(false);
    expect(isCardPay(cls(55000, { payStatus: "proposed" }))).toBe(false);
    expect(isCardPay(cls(95160, { employmentType: "volunteer" }))).toBe(false);
    expect(isCardPay(job({ pay: null, payWithheld: true }))).toBe(false);
  });

  it("shows the range of entry starting pay, leaves out caveated rows and labels full-time equivalents", () => {
    const series = {
      agencies: [
        { classes: [cls(50000), cls(70000)] },
        { classes: [cls(42000, { pay: pay({ annualMin: 42000, annualMax: 50000, fullTimeEquivalent: true }) })] },
        { classes: [cls(34320, { flags: { belowStateMinimumWage: true } }), cls(56000, { payStatus: "proposed" })] },
      ],
    } as unknown as Parameters<typeof starterPayStat>[0];
    expect(starterPayStat(series)).toEqual({ value: "$42k to $50k", label: "Starting pay a year, some full-time equivalent" });
  });

  it("labels a family range and leaves out volunteer and below-minimum-wage rates", () => {
    expect(seriesPayText([cls(50000), cls(34320, { flags: { belowStateMinimumWage: true } }), cls(95160, { employmentType: "volunteer" })])).toBe(
      "$50,000 to $65,000 a year",
    );
    expect(seriesPayText([cls(50000, { payStatus: "proposed" })])).toBe("$50,000 to $65,000 a year, proposed schedule");
    expect(seriesPayText([job({ pay: null, payWithheld: true })])).toBeNull();
  });
});
