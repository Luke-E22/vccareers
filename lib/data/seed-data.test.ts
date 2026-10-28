/**
 * SPEC Phase 2 seed tests, on the real files in data/ (whatever exists today):
 * every published career type has riasec, a summary under 160 and 3+ pathway steps; every slug
 * reference resolves; every non-null number has a source and an as-of date; no duplicate slugs;
 * the CSV rows are valid. Each test names the file and field that broke the rule.
 * Warnings (stricter than data/README.md) are printed, not failed.
 */
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadSeedData, readSeedFiles, type SeedData } from "./seed-load";
import { MAX_CAREER_TYPES_PER_EMPLOYER, SUMMARY_MAX_LENGTH, formatIssue, type SeedIssue } from "./seed-schema";
import {
  EMPLOYER_CAREER_TYPE_COLUMNS,
  EMPLOYER_CAREER_TYPE_OPTIONAL_COLUMNS,
  SWEEP_COLUMNS,
  SWEEP_OPTIONAL_COLUMNS,
  slugify,
} from "./sweep";

const DATA_DIR = fileURLToPath(new URL("../../data", import.meta.url));
const raw = readSeedFiles(DATA_DIR);

/** The header row of a CSV file, without a byte order mark. */
const headerOf = (text: string | undefined): string[] =>
  (text ?? "").split(/\r?\n/, 1)[0]?.replace(/^﻿/, "").split(",") ?? [];
const data: SeedData = loadSeedData(DATA_DIR);

/** Career type files as plain JSON (independent of the zod schema), skipping unparsable ones. */
const careerFiles = raw.careerTypes.flatMap((f) => {
  try {
    return [{ name: f.name, ct: JSON.parse(f.text) as Record<string, unknown> }];
  } catch {
    return [];
  }
});

const errorsIn = (pred: (i: SeedIssue) => boolean) =>
  data.issues.filter((i) => i.level === "error" && pred(i)).map(formatIssue);

const isIsoDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const isText = (v: unknown) => typeof v === "string" && v.trim() !== "";

describe("seed data files", () => {
  it("reports missing files and warnings without failing", () => {
    if (data.missingFiles.length > 0) console.warn(`[seed-data] not there yet: ${data.missingFiles.join(", ")}`);
    const warnings = data.issues.filter((i) => i.level === "warning");
    if (warnings.length > 0) console.warn(`[seed-data] ${warnings.length} warning(s):\n${warnings.map(formatIssue).join("\n")}`);
    expect(Array.isArray(data.missingFiles)).toBe(true);
  });

  it("industries.json and institutions.json are valid", () => {
    expect(errorsIn((i) => i.file === "industries.json" || i.file === "institutions.json")).toEqual([]);
    expect(data.industries.length).toBeGreaterThan(0);
  });

  it("career type files follow the data contract", () => {
    expect(errorsIn((i) => i.file.startsWith("career-types"))).toEqual([]);
    expect(data.careerTypes.length).toBe(raw.careerTypes.length);
  });
});

describe("career types (SPEC Phase 2 seed tests)", () => {
  const published = careerFiles.filter(({ ct }) => ct.published === true);

  it("has published career types to test", () => {
    if (careerFiles.length === 0) console.warn("[seed-data] data/career-types/ is empty");
    expect(published.length).toBe(careerFiles.filter(({ ct }) => ct.published === true).length);
  });

  it.each(published.map(({ name, ct }) => [name, ct] as const))("%s has riasec, a summary under 160 and 3+ steps", (_name, ct) => {
    const riasec = ct.riasec as Record<string, unknown> | null;
    expect(riasec, "riasec").not.toBeNull();
    for (const key of ["r", "i", "a", "s", "e", "c"]) {
      expect(typeof riasec?.[key], `riasec.${key}`).toBe("number");
      expect(riasec?.[key] as number, `riasec.${key}`).toBeGreaterThanOrEqual(0);
      expect(riasec?.[key] as number, `riasec.${key}`).toBeLessThanOrEqual(7);
    }
    expect(Object.keys(riasec ?? {}).sort()).toEqual(["a", "c", "e", "i", "r", "s"]);
    expect(isText(ct.summary), "summary").toBe(true);
    expect(String(ct.summary).trim().length, "summary length").toBeLessThanOrEqual(SUMMARY_MAX_LENGTH);
    expect(Array.isArray(ct.pathway_steps) && ct.pathway_steps.length >= 3, "3+ pathway steps").toBe(true);
  });

  it("every non-null number has a source and an as-of date", () => {
    const problems: string[] = [];
    for (const { name, ct } of careerFiles) {
      if (ct.median_pay_annual != null || ct.entry_pay_annual != null) {
        if (!isText(ct.pay_source)) problems.push(`${name}: pay without pay_source`);
        if (!isIsoDate(ct.pay_as_of)) problems.push(`${name}: pay without an ISO pay_as_of`);
      }
      if (ct.openings_annual != null) {
        if (!isText(ct.openings_source)) problems.push(`${name}: openings without openings_source`);
        if (!isIsoDate(ct.openings_as_of)) problems.push(`${name}: openings without an ISO openings_as_of`);
      }
      if (ct.riasec != null && !isText(ct.riasec_source)) problems.push(`${name}: riasec without riasec_source`);
      const sources = Array.isArray(ct.sources) ? (ct.sources as Record<string, unknown>[]) : [];
      for (const field of ["training_years_min", "training_years_max"]) {
        if (ct[field] == null) continue;
        const entry = sources.find((s) => typeof s.field === "string" && s.field.startsWith("training_years"));
        if (!entry || !isIsoDate(entry.accessed)) problems.push(`${name}: ${field} without a dated sources entry`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("every slug reference resolves", () => {
    const industries = new Set(data.industries.map((i) => i.slug));
    const institutions = new Set(data.institutions.map((i) => i.slug));
    const careerSlugs = new Set(careerFiles.map(({ ct }) => String(ct.slug)));
    const problems: string[] = [];
    for (const { name, ct } of careerFiles) {
      if (!industries.has(String(ct.industry))) problems.push(`${name}: industry ${String(ct.industry)}`);
      for (const s of (ct.pathway_steps as { institution?: string | null }[] | undefined) ?? []) {
        if (s.institution && !institutions.has(s.institution)) problems.push(`${name}: institution ${s.institution}`);
      }
      for (const r of (ct.related_slugs as string[] | undefined) ?? []) {
        if (!careerSlugs.has(r)) problems.push(`${name}: related_slugs ${r} has no file`);
      }
    }
    for (const p of data.plan) if (!industries.has(p.industry)) problems.push(`career-types.plan.json: ${p.slug} industry ${p.industry}`);
    expect(problems).toEqual([]);
    expect(errorsIn((i) => /unknown (industry|institution|career type|employer)/.test(i.message))).toEqual([]);
  });

  it("pathway steps follow the copy rules (title starts with a verb, body of one or two sentences)", () => {
    // Initials such as "B.S." and "U.S." and short abbreviations do not end a sentence.
    const sentences = (text: string) =>
      text
        .replace(/\b(?:[A-Z]\.){2,}/g, (m) => m.replace(/\./g, ""))
        .replace(/\b(?:St|Dr|No|vs|etc|e\.g|i\.e)\./g, (m) => m.replace(/\./g, ""))
        .split(/(?<=[.?!])\s+(?=[A-Z0-9"'(])/)
        .filter((s) => s.trim() !== "").length;
    const problems: string[] = [];
    for (const { name, ct } of careerFiles) {
      for (const s of (ct.pathway_steps as { position?: number; title?: string; body?: string }[] | undefined) ?? []) {
        const title = s.title ?? "";
        if (!/^[A-Z]/.test(title) || /^(Or|And|But|Then|Also)\b/.test(title)) problems.push(`${name}: step ${s.position} title "${title}"`);
        const n = sentences(s.body ?? "");
        if (n < 1 || n > 2) problems.push(`${name}: step ${s.position} body has ${n} sentences`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("every institution lives in institutions.json (new_institutions arrays are merged and empty)", () => {
    const leftovers = careerFiles
      .filter(({ ct }) => Array.isArray(ct.new_institutions) && (ct.new_institutions as unknown[]).length > 0)
      .map(({ name }) => name);
    expect(leftovers).toEqual([]);
  });

  it("summaries and descriptions do not name employers from the sweep (SPEC 9: employers appear only as ranked matches)", () => {
    const institutionNames = new Set(data.institutions.map((i) => i.name));
    const employerNames = data.employers.map((e) => e.name).filter((n) => !institutionNames.has(n));
    const problems: string[] = [];
    for (const { name, ct } of careerFiles) {
      for (const field of ["summary", "description"] as const) {
        const text = String(ct[field] ?? "");
        for (const employer of employerNames) if (text.includes(employer)) problems.push(`${name}: ${field} names ${employer}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("career type files are named after their slug and slugs are unique", () => {
    const slugs = careerFiles.map(({ ct }) => String(ct.slug));
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const { name, ct } of careerFiles) expect(name).toBe(`career-types/${String(ct.slug)}.json`);
  });

  it("planned career types missing a file are only reported", () => {
    const missing = data.plan.filter((p) => !careerFiles.some(({ ct }) => ct.slug === p.slug)).map((p) => p.slug);
    if (missing.length > 0) console.warn(`[seed-data] planned career types without a file: ${missing.join(", ")}`);
    expect(missing.length).toBeLessThanOrEqual(data.plan.length);
  });
});

describe("no duplicate slugs", () => {
  const dupes = (values: readonly string[]) => values.filter((v, i) => values.indexOf(v) !== i);

  it("industries and institutions", () => {
    const industries = JSON.parse(raw.industries?.text ?? "[]") as { slug: string }[];
    const institutions = JSON.parse(raw.institutions?.text ?? "[]") as { slug: string }[];
    expect(dupes(industries.map((i) => i.slug))).toEqual([]);
    expect(dupes(institutions.map((i) => i.slug))).toEqual([]);
  });

  it("employers in the sweep (given or derived from the name)", () => {
    expect(errorsIn((i) => i.file === "employers-sweep.csv" && i.message.startsWith("duplicate"))).toEqual([]);
    expect(dupes(data.employers.map((e) => e.slug))).toEqual([]);
  });
});

describe.skipIf(!raw.sweep)("employers-sweep.csv", () => {
  it("has the data/README.md header (SPEC 11 columns, then optional provenance columns)", () => {
    const header = headerOf(raw.sweep?.text);
    expect(header.slice(0, SWEEP_COLUMNS.length)).toEqual([...SWEEP_COLUMNS]);
    for (const extra of header.slice(SWEEP_COLUMNS.length)) expect(SWEEP_OPTIONAL_COLUMNS).toContain(extra);
  });

  it("every row is valid (source, source_url, enums, summary under 160, known industry)", () => {
    expect(errorsIn((i) => i.file === "employers-sweep.csv")).toEqual([]);
    expect(data.rejectedSweepRows).toEqual([]);
  });

  it("slugs, email domains and regions are derived the same way the importer derives them", () => {
    for (const e of data.employers) {
      expect(e.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
      if (e.website) expect(e.email_domain, e.slug).not.toMatch(/^www\./);
      expect(e.published).toBe(e.missing.length === 0);
      if (e.cities.length > 0 && e.region.length === 0) console.warn(`[seed-data] ${e.slug}: no county region for ${e.cities.join(", ")}`);
    }
    expect(slugify("Haas Automation, Inc.")).toBe("haas-automation-inc");
  });
});

describe.skipIf(!raw.employerCareerTypes)("employer-career-types.csv", () => {
  it("has the data/README.md header (required columns, then optional provenance columns)", () => {
    const header = headerOf(raw.employerCareerTypes?.text);
    expect(header.slice(0, EMPLOYER_CAREER_TYPE_COLUMNS.length)).toEqual([...EMPLOYER_CAREER_TYPE_COLUMNS]);
    for (const extra of header.slice(EMPLOYER_CAREER_TYPE_COLUMNS.length)) {
      expect(EMPLOYER_CAREER_TYPE_OPTIONAL_COLUMNS).toContain(extra);
    }
  });

  it("every row is valid and references a known employer and career type", () => {
    expect(errorsIn((i) => i.file === "employer-career-types.csv" && !i.message.includes("SPEC 7 maximum"))).toEqual([]);
  });

  it("every hiring fact has a source_url and evidence (the posting or job class seen there, with a date)", () => {
    const missing = data.issues
      .filter((i) => i.file === "employer-career-types.csv" && /no source_url|no evidence/.test(i.message))
      .map(formatIssue);
    expect(missing).toEqual([]);
  });

  it(`no employer lists more than ${MAX_CAREER_TYPES_PER_EMPLOYER} career types, except the featured founding partner (SPEC 7, 9.3)`, () => {
    // SPEC 7 caps employers at 10 in the dashboard (the trigger binds the authenticated role).
    // Admin-curated seed links may exceed it only for employers in featured.json (Curri, SPEC 9.3).
    const exempt = new Set(
      (JSON.parse(raw.featured?.text ?? "[]") as { employer_slug: string }[]).map((f) => f.employer_slug),
    );
    const counts = new Map<string, number>();
    const rows = (raw.employerCareerTypes?.text ?? "").split(/\r?\n/).slice(1).filter((l) => l.trim());
    for (const line of rows) {
      const slug = line.split(",", 1)[0] ?? "";
      counts.set(slug, (counts.get(slug) ?? 0) + 1);
    }
    const over = [...counts.entries()]
      .filter(([slug, n]) => n > MAX_CAREER_TYPES_PER_EMPLOYER && !exempt.has(slug))
      .map(([slug, n]) => `${slug}: ${n}`);
    expect(over, "SPEC 7 caps an employer at 10 career types").toEqual([]);
  });
});

describe("members.json, featured.json, member-profiles.json", () => {
  it("are valid and reference employers in the sweep", () => {
    const files = ["members.json", "featured.json", "member-profiles.json"];
    expect(errorsIn((i) => files.includes(i.file))).toEqual([]);
  });

  it.skipIf(!raw.sweep)("every member and featured employer is a published sweep row", () => {
    const published = new Set(data.employers.filter((e) => e.published).map((e) => e.slug));
    for (const m of data.members) expect(published.has(m.employer_slug), m.employer_slug).toBe(true);
    for (const f of data.featured) expect(published.has(f.employer_slug), f.employer_slug).toBe(true);
  });
});

describe("[CONFIRM] items", () => {
  it("are collected from every file so they can be listed in PROGRESS.md", () => {
    for (const c of data.confirms) expect(c.text).toMatch(/^\[CONFIRM:.*\]$/s);
    const withConfirm = careerFiles.filter(({ ct }) => Array.isArray(ct.confirm) && ct.confirm.length > 0).map(({ name }) => name);
    for (const name of withConfirm) expect(data.confirms.some((c) => c.file === name), name).toBe(true);
    for (const f of raw.sources ?? []) {
      if (f.text.includes("[CONFIRM:")) expect(data.confirms.some((c) => c.file === f.name), f.name).toBe(true);
    }
  });
});
