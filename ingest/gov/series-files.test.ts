/**
 * Checks over the real data: every data/public/<agency>/classes.json, the series.json written
 * next to it, and data/public/starter-series.json. The central rule: every edge increases pay,
 * recomputed from classes.json. When a parser rewrites a classes.json, regenerate with
 * `npx tsx ingest/gov/series-run.ts`; the freshness tests below say so.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { matchCareerTypes } from "./career-type-map";
import { ClassesFileSchema, type ClassesFile } from "./contract";
import { SeriesFileSchema, buildAgencySeries, comparablePay, comparePayAsc, parseClassTitle, paysMore, tracksMayLink, type SeriesFile } from "./series";
import { MIN_AGENCIES, STARTER_COUNT, StarterSeriesFileSchema, buildStarterSeries } from "./starter-series";

const ROOT = path.join(process.cwd(), "data", "public");
const REGENERATE = "out of date: run npx tsx ingest/gov/series-run.ts";

const AGENCIES = readdirSync(ROOT, { withFileTypes: true })
  .filter((e) => e.isDirectory() && e.name !== "inbox" && existsSync(path.join(ROOT, e.name, "classes.json")))
  .map((e) => e.name)
  .sort();

const PLAN_SLUGS = new Set(
  (JSON.parse(readFileSync(path.join(process.cwd(), "data", "career-types.plan.json"), "utf8")) as { career_types: { slug: string }[] }).career_types.map((c) => c.slug),
);

function loadClasses(agency: string): ClassesFile {
  return ClassesFileSchema.parse(JSON.parse(readFileSync(path.join(ROOT, agency, "classes.json"), "utf8")));
}

function fresh(agency: string, classes: ClassesFile): SeriesFile {
  return buildAgencySeries(classes, { classesFile: `data/public/${agency}/classes.json`, matchCareerTypes });
}

function checkSeriesFile(out: SeriesFile, classes: ClassesFile): void {
  SeriesFileSchema.parse(out);
  const byKey = new Map(classes.classes.map((c) => [c.key, c]));
  const seriesOf = new Map<string, string>();
  for (const s of out.series) {
    expect(s.class_keys.length).toBeGreaterThanOrEqual(2);
    for (const k of s.class_keys) {
      expect(byKey.has(k), `${s.slug}: unknown class ${k}`).toBe(true);
      expect(seriesOf.has(k), `${k} in two series`).toBe(false);
      seriesOf.set(k, s.slug);
    }
    // Priced members come first, in pay order (collapsed duplicates sit right after their node).
    const priced = s.members.filter((m) => m.pay && m.collapsed_into === null);
    for (let i = 1; i < priced.length; i++) {
      const a = priced[i - 1]?.pay;
      const b = priced[i]?.pay;
      if (a && b) expect(comparePayAsc(a, b), `${s.slug} order`).toBeLessThanOrEqual(0);
    }
  }
  const seen = new Set<string>();
  for (const e of out.edges) {
    const from = byKey.get(e.from_key);
    const to = byKey.get(e.to_key);
    expect(from && to, `edge ${e.from_key} -> ${e.to_key}: unknown class`).toBeTruthy();
    if (!from || !to) continue;
    expect(e.from_key).not.toBe(e.to_key);
    expect(seen.has(`${e.from_key}>${e.to_key}`), "duplicate edge").toBe(false);
    seen.add(`${e.from_key}>${e.to_key}`);
    expect(seriesOf.get(e.from_key)).toBe(e.series_slug);
    expect(seriesOf.get(e.to_key)).toBe(e.series_slug);
    // Every edge increases pay, recomputed from classes.json.
    const fromPay = comparablePay(from);
    const toPay = comparablePay(to);
    expect(fromPay && toPay, `${e.from_key} -> ${e.to_key}: no comparable pay`).toBeTruthy();
    if (!fromPay || !toPay) continue;
    expect(paysMore(toPay, fromPay), `${from.title} -> ${to.title} must pay more`).toBe(true);
    expect(e.pay_check).toEqual({ from: fromPay, to: toPay });
    // Same employment track and confidentiality (or stated part-time to full-time).
    expect(tracksMayLink(parseClassTitle(from), parseClassTitle(to), to.employment_type), `${from.title} -> ${to.title} track`).toBe(true);
    expect([e.relation, e.basis_section, e.review_status, e.derived_by]).toEqual(["qualifies_for", "title_pattern", "proposed", "title-pattern v1"]);
  }
  for (const ct of out.class_career_types) {
    expect(PLAN_SLUGS.has(ct.career_type), ct.career_type).toBe(true);
    expect([ct.match_basis, ct.reviewed]).toEqual(["keyword", false]);
    expect(ct.career_type).not.toBe("dispatcher");
  }
  expect(out.unmapped_top.length).toBeLessThanOrEqual(30);
  const unmapped = new Set(out.unmapped_top.map((u) => u.slug));
  for (const s of out.series) if (unmapped.has(s.slug)) expect(s.career_types).toEqual([]);
  expect(out.counts.classes).toBe(classes.classes.length);
}

describe.each(AGENCIES)("%s series", (agency) => {
  const classes = loadClasses(agency);
  const built = fresh(agency, classes);
  const seriesPath = path.join(ROOT, agency, "series.json");

  it("builds a valid series file where every edge increases pay", () => {
    checkSeriesFile(built, classes);
  });

  it("has a written series.json that is valid and current", () => {
    expect(existsSync(seriesPath), `${seriesPath} missing: ${REGENERATE}`).toBe(true);
    const written = SeriesFileSchema.parse(JSON.parse(readFileSync(seriesPath, "utf8")));
    checkSeriesFile(written, classes);
    expect(written, REGENERATE).toEqual(built);
  });
});

describe("real-data anchors", () => {
  it("County Planner I to IV is one ladder in order", () => {
    const county = fresh("county-of-ventura", loadClasses("county-of-ventura"));
    const planner = county.series.find((s) => s.slug === "planner");
    expect(planner?.members.map((m) => m.title)).toEqual(["Planner I", "Planner II", "Planner III", "Planner IV"]);
    expect(county.edges.filter((e) => e.series_slug === "planner").map((e) => `${e.from_key}>${e.to_key}`)).toEqual(["00803>00804", "00804>00805", "00805>01189"]);
  });

  it("collapses the County's confidential -CC duplicates and keeps APCD separate", () => {
    const county = fresh("county-of-ventura", loadClasses("county-of-ventura"));
    const tech = county.series.find((s) => s.slug === "accounting-technician");
    expect(tech?.members.find((m) => m.key === "00796")?.collapsed_into).toBe("00647");
    expect(county.series.find((s) => s.slug === "apcd-office-assistant")?.class_keys).toEqual(["09195", "01182"]);
  });

  it("never maps a public safety dispatcher title to a career type", () => {
    for (const agency of AGENCIES) {
      const classes = loadClasses(agency);
      const out = fresh(agency, classes);
      const dispatch = new Set(classes.classes.filter((c) => /dispatch/i.test(c.title)).map((c) => c.key));
      expect(out.class_career_types.filter((ct) => dispatch.has(ct.class_key))).toEqual([]);
    }
  });
});

describe("starter-series.json", () => {
  const inputs = AGENCIES.map((agency) => {
    const classes = loadClasses(agency);
    return { classes, series: fresh(agency, classes) };
  });
  const built = buildStarterSeries(inputs);
  const starterPath = path.join(ROOT, "starter-series.json");

  it("selects up to 15 series, each in at least three agencies, with real class keys", () => {
    StarterSeriesFileSchema.parse(built);
    expect(built.starter_series.length).toBeLessThanOrEqual(STARTER_COUNT);
    for (const s of built.starter_series) {
      expect(s.agencies.length).toBeGreaterThanOrEqual(MIN_AGENCIES);
      for (const a of s.agencies) {
        const keys = new Set(inputs.find((i) => i.classes.agency.slug === a.agency)?.classes.classes.map((c) => c.key));
        for (const k of a.class_keys) expect(keys.has(k), `${s.slug}/${a.agency}: ${k}`).toBe(true);
      }
    }
    for (const n of built.not_selected) expect(built.starter_series.some((s) => s.slug === n.slug)).toBe(false);
  });

  it("is written and current", () => {
    expect(existsSync(starterPath), `${starterPath} missing: ${REGENERATE}`).toBe(true);
    const written = StarterSeriesFileSchema.parse(JSON.parse(readFileSync(starterPath, "utf8")));
    expect(written, REGENERATE).toEqual(built);
  });
});
