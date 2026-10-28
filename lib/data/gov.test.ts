/**
 * lib/data/gov.ts in seed mode (no Supabase env vars), on the real catalog in data/public/.
 * Covers the data contract the City and County pages code against, and the rules in
 * docs/public-careers/README.md: pay with its source and status, withheld pay for single
 * incumbents and court positions, full-time-equivalent and minimum-wage flags, inferred ladders,
 * and edges held for review never shown.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/env")>()), hasSupabase: false }));

import type { ClassesFile } from "@/ingest/gov/contract";
import { slugify } from "@/ingest/gov/normalize";
import type { SeriesFile } from "@/ingest/gov/series";
import { AGENCIES } from "@/ingest/gov/agencies";
import {
  GOV_COPY,
  getGovAgencies,
  getGovAgency,
  getGovClasses,
  getGovSeries,
  getJobClass,
  getPublicJobsForCareerTypes,
  getStarterSeries,
  searchJobClasses,
} from "./gov";
import { loadGovRecords } from "./gov-load";
import { getEmployer } from "./employers";

const DATA = fileURLToPath(new URL("../../data", import.meta.url));
const COUNTY = "county-of-ventura";
const ALL = 100;

function classesFile(agency: string): ClassesFile {
  return JSON.parse(readFileSync(path.join(DATA, "public", agency, "classes.json"), "utf8")) as ClassesFile;
}
function seriesFile(agency: string): SeriesFile {
  return JSON.parse(readFileSync(path.join(DATA, "public", agency, "series.json"), "utf8")) as SeriesFile;
}

const records = loadGovRecords(DATA);
const availableSlugs = records.agencies.filter((a) => a.available).map((a) => a.slug);
const allFileClasses = availableSlugs.flatMap((a) => classesFile(a).classes.map((c) => ({ agency: a, cls: c })));

async function searchAll(params: Parameters<typeof searchJobClasses>[0]) {
  const first = await searchJobClasses({ ...params, perPage: ALL, page: 1 });
  const items = [...first.items];
  for (let page = 2; items.length < first.total; page++) items.push(...(await searchJobClasses({ ...params, perPage: ALL, page })).items);
  return { items, total: first.total };
}

describe("the catalog files", () => {
  it("load with no validation issues", () => {
    expect(records.issues).toEqual([]);
  });

  it("give every class a slug that is slugify(key) and unique per agency", () => {
    for (const agency of availableSlugs) {
      const mine = records.classes.filter((c) => c.agencySlug === agency);
      expect(new Set(mine.map((c) => c.slug)).size, agency).toBe(mine.length);
      for (const c of mine) expect(c.slug, `${agency}/${c.key}`).toBe(slugify(c.key));
    }
  });
});

describe("getGovAgencies", () => {
  it("lists all eleven registry agencies, County first, with the County's 1,134 classes", async () => {
    const agencies = await getGovAgencies();
    expect(agencies.map((a) => a.slug)).toEqual(AGENCIES.map((a) => a.slug));
    const county = agencies[0]!;
    expect(county).toMatchObject({ slug: COUNTY, kind: "county", available: true, classCount: 1134, withPayCount: 1132, payStatus: "hr_report", payAsOf: "2026-09-13", note: null });
    expect(county.sourceUrl).toBe("http://vcportal.venturacounty.gov/CEO/HR/docs/classsalary.pdf");
    expect(county.payStatusNote).toBe(GOV_COPY.hrReportCounty);
    expect(county.jobsUrl).toMatch(/^https:\/\//);
  });

  it("marks agencies without a classes.json unavailable, with a plain note and no counts", async () => {
    const agencies = await getGovAgencies();
    const unavailable = agencies.filter((a) => !a.available);
    expect(unavailable.map((a) => a.slug).sort()).toEqual(
      ["city-of-camarillo", "city-of-oxnard", "city-of-simi-valley", "city-of-thousand-oaks", "city-of-ventura"],
    );
    for (const a of unavailable) {
      expect(a.note, a.slug).toBe(a.access === "records_request" ? GOV_COPY.unavailableRecords : GOV_COPY.unavailableManual);
      expect(a).toMatchObject({ classCount: 0, withPayCount: 0, payStatus: null, sourceUrl: null, sourceDocuments: [] });
      expect(await getGovSeries(a.slug)).toEqual([]);
    }
  });

  it("says when an agency's pay dates vary by section, or when only an adoption date is printed (review findings 4, 9)", async () => {
    expect(await getGovAgency("city-of-port-hueneme")).toMatchObject({
      payAsOf: null,
      payAsOfKind: null,
      payDatesVary: true,
      payDatesFrom: "2024-07-01",
      payDatesTo: "2026-10-12",
    });
    expect(await getGovAgency("city-of-moorpark")).toMatchObject({ payAsOf: "2026-07-01", payAsOfKind: "adopted", payDatesVary: false });
    expect(await getGovAgency(COUNTY)).toMatchObject({ payAsOf: "2026-09-13", payAsOfKind: "effective", payDatesVary: false });
    expect(await getGovAgency("city-of-santa-paula")).toMatchObject({ payAsOf: null, payAsOfKind: null, payDatesVary: false });
  });

  it("labels Santa Paula's pay proposed and links an employer only when its profile is public", async () => {
    const sp = await getGovAgency("city-of-santa-paula");
    expect(sp).toMatchObject({ payStatus: "proposed", payStatusNote: GOV_COPY.proposedNote });
    for (const a of await getGovAgencies()) {
      if (a.employerSlug) expect(await getEmployer(a.employerSlug), a.slug).not.toBeNull();
    }
    expect(await getGovAgency("nowhere")).toBeNull();
  });
});

describe("searchJobClasses", () => {
  it('finds the County accounting assistant classes for "accounting assistant", in any case', async () => {
    for (const q of ["accounting assistant", "ACCOUNTING Assistant"]) {
      const { items } = await searchAll({ q });
      const county = items.filter((i) => i.agencySlug === COUNTY).map((i) => i.title);
      expect(county, q).toEqual(expect.arrayContaining(["Accounting Assistant I", "Accounting Assistant II", "Senior Accounting Assistant"]));
      for (const i of items) expect(i.title.toLowerCase(), q).toMatch(/accounting/);
    }
  });

  it("matches the normalized title too (abbreviations and numerals)", async () => {
    const sr = await searchAll({ q: "sr accounting assistant", agency: COUNTY });
    expect(sr.items.map((i) => i.key)).toContain("00405");
    const two = await searchAll({ q: "accountant 2", agency: COUNTY });
    expect(two.items.map((i) => i.key)).toContain("00811");
  });

  it("searches every available agency and pages with a stable total", async () => {
    const { items, total } = await searchAll({});
    expect(total).toBe(records.classes.length);
    expect(new Set(items.map((i) => i.agencySlug))).toEqual(new Set(availableSlugs));
    const page2 = await searchJobClasses({ page: 2, perPage: 10 });
    expect(page2).toMatchObject({ page: 2, perPage: 10, total });
    expect(page2.items.map((i) => i.href)).toEqual(items.slice(10, 20).map((i) => i.href));
  });

  it("filters by agency, minimum pay and series", async () => {
    const county = await searchAll({ agency: COUNTY });
    expect(county.total).toBe(1134);
    expect(county.items.every((i) => i.agencySlug === COUNTY)).toBe(true);

    const rich = await searchAll({ minPay: 150_000 });
    expect(rich.total).toBeGreaterThan(0);
    for (const i of rich.items) {
      expect(i.payWithheld).toBe(false);
      expect(i.pay!.annualMax).toBeGreaterThanOrEqual(150_000);
    }

    const accountant = await searchAll({ series: "accountant" });
    expect(accountant.items.map((i) => `${i.agencySlug}/${i.key}`)).toEqual(expect.arrayContaining([`${COUNTY}/00810`, `${COUNTY}/00811`]));
    expect(new Set(accountant.items.map((i) => i.agencySlug)).size).toBeGreaterThanOrEqual(3);

    expect((await searchJobClasses({ agency: "nowhere" })).total).toBe(0);
  });

  it("lists one agency's own job family lowest pay first, like the agency page (review finding 19)", async () => {
    for (const slug of ["accountant", "accounting-assistant"]) {
      const file = seriesFile(COUNTY).series.find((s) => s.slug === slug)!;
      const { items } = await searchAll({ agency: COUNTY, family: slug });
      expect(items.map((i) => i.key), slug).toEqual(file.class_keys);
    }
    // accounting-assistant is also a starter series: as `series` it matches the starter's wider set.
    expect((await searchAll({ agency: COUNTY, series: "accounting-assistant" })).total).toBeGreaterThan(
      seriesFile(COUNTY).series.find((s) => s.slug === "accounting-assistant")!.class_keys.length,
    );
    expect((await searchJobClasses({ family: "accountant" })).total).toBe(records.classes.length);
  });
});

describe("getGovClasses", () => {
  it("returns every class at an agency in one call, A to Z like search, and nothing for an unavailable agency", async () => {
    const county = await getGovClasses(COUNTY);
    expect(county).toHaveLength(1134);
    expect(county.map((c) => c.href)).toEqual((await searchAll({ agency: COUNTY })).items.map((c) => c.href));
    expect(await getGovClasses("city-of-oxnard")).toEqual([]);
    expect(await getGovClasses("nowhere")).toEqual([]);
  });
});

describe("getJobClass", () => {
  it("returns pay with its source document, effective date and status", async () => {
    const c = await getJobClass(COUNTY, "00811");
    expect(c).not.toBeNull();
    expect(c!).toMatchObject({ title: "Accountant II", payStatus: "hr_report", payAsOf: "2026-09-13", payWithheld: false });
    expect(c!.pay).toMatchObject({ unit: "hourly", annualBasis: "published", fullTimeEquivalent: false });
    expect(c!.source).toMatchObject({ id: "classsalary", status: "hr_report", effectiveDate: "2026-09-13" });
    expect(c!.source.url).toBe(c!.sourceUrl);
    expect(c!.classSpecUrl).toMatch(/^https:\/\/www\.governmentjobs\.com\/careers\/ventura\/classspecs\?keywords=/);
    expect(c!.notes).toContain(GOV_COPY.hrReportCounty);
    expect(await getJobClass(COUNTY, "no-such-class")).toBeNull();
  });

  it("builds a ladder for a class with edges, each step labeled as inferred", async () => {
    const c = (await getJobClass(COUNTY, "00811"))!;
    expect(c.ladder.below.map((s) => s.class.key)).toEqual(["00810"]);
    expect(c.ladder.above[0]?.class.key).toBe("00812");
    expect(c.ladder.above.map((s) => s.depth)).toEqual([...c.ladder.above.map((s) => s.depth)].sort((a, b) => a - b));
    expect(c.ladder.hasInferred).toBe(true);
    for (const s of [...c.ladder.below, ...c.ladder.above]) {
      expect(s.edge).toMatchObject({ basis: "inferred", basisLabel: GOV_COPY.ladderInferred, official: false, reviewStatus: "proposed" });
      expect(s.edge.confidence).toBeGreaterThan(0);
    }
    const first = c.ladder.below[0]!;
    expect(first.edge).toMatchObject({ fromSlug: "00810", toSlug: "00811" });
  });

  it("never shows an edge listed in review.edges_to_review, on class pages or in series", async () => {
    let checked = 0;
    for (const agency of availableSlugs) {
      const held = seriesFile(agency).review.edges_to_review;
      const series = await getGovSeries(agency);
      const seriesEdges = new Set(series.flatMap((s) => s.edges.map((e) => `${e.fromSlug}>${e.toSlug}`)));
      for (const h of held) {
        const from = records.classes.find((c) => c.agencySlug === agency && c.key === h.from_key)!;
        const to = records.classes.find((c) => c.agencySlug === agency && c.key === h.to_key)!;
        const pair = `${from.slug}>${to.slug}`;
        expect(seriesEdges.has(pair), `${agency} ${pair}`).toBe(false);
        for (const slug of [from.slug, to.slug]) {
          const page = (await getJobClass(agency, slug))!;
          const shown = [...page.ladder.below, ...page.ladder.above].map((s) => `${s.edge.fromSlug}>${s.edge.toSlug}`);
          expect(shown, `${agency}/${slug}`).not.toContain(pair);
        }
        checked++;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(6);
  });

  it("withholds the amount for single_incumbent and court_position classes everywhere", async () => {
    const withheld = allFileClasses.filter(({ cls }) => cls.caveats.includes("single_incumbent") || cls.caveats.includes("court_position"));
    // 17 elected offices and agency heads (Public Defender included) plus 3 court positions.
    expect(withheld.length).toBe(20);
    for (const { agency, cls } of withheld) {
      const page = (await getJobClass(agency, slugify(cls.key)))!;
      expect(page, cls.key).toMatchObject({ pay: null, payWithheld: true, payWithheldNote: GOV_COPY.payWithheld, payVariants: [] });
      expect(page.notes[0]).toBe(GOV_COPY.payWithheld);
      expect(page.flags.singleIncumbent || page.flags.courtPosition).toBe(true);
      expect(page.sourceUrl).toMatch(/^https?:\/\//);
      const { items } = await searchAll({ agency, q: cls.title });
      const json = JSON.stringify([page, items]);
      if (cls.pay) {
        for (const n of [cls.pay.min, cls.pay.max, cls.pay.annual_min, cls.pay.annual_max]) expect(json, `${cls.key} leaks ${n}`).not.toContain(String(n));
      }
      expect(json).not.toContain(cls.raw_row);
    }
    const court = withheld.find(({ cls }) => cls.caveats.includes("court_position"))!;
    expect((await getJobClass(court.agency, slugify(court.cls.key)))!.notes).toContain(GOV_COPY.courtPosition);
  });

  it("withholds the County Public Defender, a flat-rate department head the ingest missed (review finding 1)", async () => {
    const file = classesFile(COUNTY).classes.find((c) => c.key === "01427")!;
    expect(file.title_normalized).toBe("public defender");
    const page = (await getJobClass(COUNTY, "01427"))!;
    expect(page).toMatchObject({ pay: null, payWithheld: true, payVariants: [], flags: { singleIncumbent: true } });
    expect(page.notes[0]).toBe(GOV_COPY.payWithheld);
    const { items } = await searchAll({ agency: COUNTY, q: "public defender" });
    const json = JSON.stringify([page, items]);
    for (const n of [file.pay!.min, file.pay!.max, file.pay!.annual_min, file.pay!.annual_max]) {
      expect(json).not.toContain(String(n));
      expect(json).not.toContain(String(Math.round(n)));
    }
    expect(json).not.toContain(file.raw_row);
    expect(records.classes.filter((c) => c.payWithheld)).toHaveLength(20);
  });

  it("says when a class whose only rate is future-dated gets that rate (review finding 12)", async () => {
    const page = (await getJobClass("city-of-port-hueneme", "accounting-manager"))!;
    expect(page.pay).toBeNull();
    expect(page.ratesOnFile).toEqual({ count: 1, earliestFrom: "2027-01-02", futureOnly: true });
    expect(page.payVariants[0]!.pay.effectiveFrom).toBe("2027-01-02");
    const listedTwice = (await getJobClass("city-of-port-hueneme", "parking-enforcement-officer-p-t"))!;
    expect(listedTwice.ratesOnFile).toMatchObject({ count: 2, futureOnly: false });
    expect((await getJobClass("county-of-ventura", "00811"))!.ratesOnFile).toBeNull();
  });

  it("passes every caveat through as caveats, flags and notes", async () => {
    const fte = allFileClasses.find(({ cls }) => cls.caveats.includes("annual_is_full_time_equivalent") && cls.pay)!;
    const fteClass = (await getJobClass(fte.agency, slugify(fte.cls.key)))!;
    expect(fteClass.flags.annualIsFullTimeEquivalent).toBe(true);
    expect(fteClass.pay!.fullTimeEquivalent).toBe(true);
    expect(fteClass.notes).toContain(GOV_COPY.fullTimeEquivalentNote);

    const low = allFileClasses.find(({ cls }) => cls.caveats.includes("below_state_minimum_wage"))!;
    const lowClass = (await getJobClass(low.agency, slugify(low.cls.key)))!;
    expect(lowClass.flags.belowStateMinimumWage).toBe(true);
    expect(lowClass.caveats).toContain("below_state_minimum_wage");
    expect(lowClass.notes).toContain(GOV_COPY.belowMinimumWage);

    for (const { agency, cls } of allFileClasses.filter((x) => x.cls.caveats.length > 0).slice(0, 40)) {
      const page = (await getJobClass(agency, slugify(cls.key)))!;
      expect(page.caveats, cls.key).toEqual(cls.caveats);
    }
  });

  it("shows Santa Paula's proposed pay with its label and the prior-year schedule as a variant", async () => {
    const sp = classesFile("city-of-santa-paula").classes.find((c) => c.pay && c.pay_variants.length > 0 && c.caveats.length === 0)!;
    const page = (await getJobClass("city-of-santa-paula", slugify(sp.key)))!;
    expect(page).toMatchObject({ payStatus: "proposed", payStatusNote: GOV_COPY.proposedNote });
    expect(page.notes).toContain(GOV_COPY.proposedNote);
    expect(page.payVariants[0]).toMatchObject({ label: "FY 25/26 (prior year)", source: { status: "hr_report" } });
  });
});

describe("getGovSeries and getStarterSeries", () => {
  it("lists each agency's series with classes lowest pay first and only visible edges", async () => {
    const county = await getGovSeries(COUNTY);
    expect(county.length).toBe(seriesFile(COUNTY).series.length);
    const accountant = county.find((s) => s.slug === "accountant")!;
    expect(accountant.classes.slice(0, 3).map((c) => c.key)).toEqual(["00810", "00811", "00812"]);
    expect(accountant.edges.every((e) => e.basisLabel === GOV_COPY.ladderInferred && !e.official)).toBe(true);
    const shown = county.reduce((n, s) => n + s.edges.length, 0);
    const held = seriesFile(COUNTY).review.edges_to_review.filter((e) => e.action === "kept_lower_confidence").length;
    expect(shown).toBe(seriesFile(COUNTY).edges.length - held);
  });

  it("returns the 15 starter series with each agency's classes and pay range", async () => {
    const starter = await getStarterSeries();
    expect(starter.length).toBe(15);
    expect(starter[0]!.slug).toBe("maintenance-worker");
    for (const s of starter) {
      expect(s.agencies.length, s.slug).toBeGreaterThanOrEqual(3);
      for (const a of s.agencies) {
        expect(a.classes.length, `${s.slug} ${a.agencySlug}`).toBeGreaterThan(0);
        const paid = a.classes.filter((c) => c.pay);
        if (paid.length === 0) expect(a.payRange).toBeNull();
        else expect(a.payRange).toMatchObject({ annualMin: Math.min(...paid.map((c) => c.pay!.annualMin)), annualMax: Math.max(...paid.map((c) => c.pay!.annualMax)) });
      }
    }
  });
});

describe("getPublicJobsForCareerTypes", () => {
  it('returns County and city accountant classes, one per agency first, entry points first', async () => {
    const jobs = await getPublicJobsForCareerTypes(["accountant"]);
    const agencies = jobs.map((j) => j.agencySlug);
    expect(agencies).toContain(COUNTY);
    expect(agencies.some((a) => a.startsWith("city-of-"))).toBe(true);
    const firstRound = agencies.slice(0, new Set(agencies).size);
    expect(new Set(firstRound).size).toBe(firstRound.length);
    expect(jobs.find((j) => j.agencySlug === COUNTY)).toMatchObject({ classKey: "00810", title: "Accountant I", href: `/directory/government/${COUNTY}/00810` });
    for (const j of jobs) {
      expect(j.careerTypeSlug).toBe("accountant");
      expect(j.href).toMatch(/^\/directory\/government\/[a-z0-9-]+\/[a-z0-9-]+$/);
      expect(await getJobClass(j.agencySlug, j.href.split("/").pop()!)).not.toBeNull();
    }
  });

  it("never returns single_incumbent, court_position, full-time-equivalent or proposed-schedule classes", async () => {
    const careerTypes = [...new Set(records.links.map((l) => l.careerTypeSlug))];
    const jobs = await getPublicJobsForCareerTypes(careerTypes, { limit: 50 });
    expect(jobs.length).toBeGreaterThan(5);
    const proposedAgencies = new Set(records.documents.filter((d) => d.status === "proposed").map((d) => d.agencySlug));
    for (const j of jobs) {
      const cls = records.classes.find((c) => c.agencySlug === j.agencySlug && c.key === j.classKey)!;
      expect(cls.caveats, j.classKey).not.toContain("single_incumbent");
      expect(cls.caveats).not.toContain("court_position");
      expect(cls.caveats).not.toContain("annual_is_full_time_equivalent");
      expect(proposedAgencies.has(j.agencySlug) && cls.sourceDocumentId === "salary-fy26-27").toBe(false);
      if (j.annualMin !== null) expect(j.payAsOf).not.toBeNull();
    }
  });

  it("never returns a class with no current pay (review finding 12)", async () => {
    const careerTypes = [...new Set(records.links.map((l) => l.careerTypeSlug))];
    for (const j of await getPublicJobsForCareerTypes(careerTypes, { limit: 50 })) {
      expect(j.annualMin, `${j.agencySlug}/${j.classKey}`).not.toBeNull();
      expect(j.payAsOf).not.toBeNull();
    }
  });

  it("gives each career type a turn, so the first one does not take every row (review finding 13)", async () => {
    const jobs = await getPublicJobsForCareerTypes(["accountant", "registered-nurse", "customer-support-specialist"], { limit: 6 });
    expect(jobs.map((j) => j.careerTypeSlug)).toEqual([
      "accountant",
      "registered-nurse",
      "customer-support-specialist",
      "accountant",
      "registered-nurse",
      "customer-support-specialist",
    ]);
  });

  it("honours the limit, de-duplicates and returns nothing for no or unknown career types", async () => {
    expect(await getPublicJobsForCareerTypes(["accountant"], { limit: 2 })).toHaveLength(2);
    const both = await getPublicJobsForCareerTypes(["accountant", "accountant"], { limit: 50 });
    expect(new Set(both.map((j) => `${j.agencySlug}/${j.classKey}`)).size).toBe(both.length);
    expect(await getPublicJobsForCareerTypes([])).toEqual([]);
    expect(await getPublicJobsForCareerTypes(["no-such-career"])).toEqual([]);
  });
});
