import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { getAgency } from "./agencies";
import { ClassesFileSchema, buildPay } from "./contract";
import { MissingInputError, classKey, makeClass, sourceDocument, type GovParser } from "./parser";
import { classesFilePath, runAgency } from "./runner";

let tmp: string;
let outRoot: string;
let inboxRoot: string;
const quiet = () => {};
const now = new Date("2026-10-27T20:00:00.000Z");

beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), "vccareer-run-"));
  outRoot = path.join(tmp, "public");
  inboxRoot = path.join(tmp, "inbox");
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

/** A fake Oxnard parser that reads its inbox like a real manual-download parser would. */
const oxnardFake: GovParser = {
  agency: "city-of-oxnard",
  name: "fake-oxnard",
  version: "0.1.0",
  async parse(ctx) {
    const files = await ctx.inbox();
    const file = files.find((f) => f.name.endsWith(".pdf"));
    if (!file) throw new MissingInputError(ctx.agency.slug, "drop the salary listing into data/public/inbox/city-of-oxnard/");
    const doc = sourceDocument(ctx.agency, "salary-listing-fy26-27", file, {
      effective_date: "2026-07-04",
      adopted_date: "2026-06-16",
      adoption_ref: "Resolution No. 16,067",
      adoption_url: "https://www.oxnard.gov/wp-content/uploads/pdfs/departments/city-clerk/resolutions/resolution-16067-06162026.pdf",
      status: "adopted",
      notes: "",
    });
    const classes = [
      makeClass(ctx.agency, {
        title: "ADMIN SERVICES TECHNICIAN SR",
        class_code: "4020",
        range_code: "S05",
        pay: buildPay({ min: 23.9044, max: 35.6815, unit: "hourly" }),
        source_document_id: doc.id,
        raw_row: "ADMIN SERVICES TECHNICIAN SR 4020 S05\n23.9044   35.6815",
      }),
      makeClass(ctx.agency, {
        title: "ADMIN SERVICES ANALYST (C)",
        class_code: "3525",
        pay: null,
        source_document_id: doc.id,
        raw_row: "ADMIN SERVICES ANALYST (C) 3525 ?",
      }),
    ];
    return { source_documents: [doc], classes, skipped: 1, confirm: ["3525: pay unreadable", "3525: pay unreadable"] };
  },
};

async function dropOxnardFile(): Promise<void> {
  const dir = path.join(inboxRoot, "city-of-oxnard");
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, "new-classification-and-salary-listing-fy-26-27-final-5.29.26.pdf"), "%PDF fake");
}

describe("runAgency", () => {
  it("reports agencies without a parser", async () => {
    const out = await runAgency(getAgency("simi"), { parsers: [], outRoot, log: quiet });
    expect(out).toMatchObject({ agency: "city-of-simi-valley", status: "no_parser" });
  });

  it("reports an empty inbox without writing", async () => {
    const out = await runAgency(getAgency("oxnard"), { parsers: [oxnardFake], outRoot, inboxRoot, log: quiet, now });
    expect(out.status).toBe("missing_input");
    await expect(stat(classesFilePath("city-of-oxnard", outRoot))).rejects.toThrow();
  });

  it("validates, writes, and leaves an unchanged file alone", async () => {
    await dropOxnardFile();
    const opts = { parsers: [oxnardFake], outRoot, inboxRoot, log: quiet, now };
    const first = await runAgency(getAgency("oxnard"), opts);
    expect(first).toMatchObject({ status: "written", counts: { classes: 2, with_pay: 1, skipped: 1 }, confirm: 1 });

    const file = ClassesFileSchema.parse(JSON.parse(await readFile(classesFilePath("city-of-oxnard", outRoot), "utf8")));
    expect(file.agency.slug).toBe("city-of-oxnard");
    expect(file.parser).toEqual({ name: "fake-oxnard", version: "0.1.0" });
    expect(file.generated_at).toBe(now.toISOString());
    expect(file.classes.map((c) => c.key)).toEqual(["3525", "4020"]); // sorted by key
    const tech = file.classes.find((c) => c.key === "4020");
    expect(tech).toMatchObject({
      title: "Admin Services Technician Sr",
      title_normalized: "senior administrative services technician",
      confidential: false,
      raw_row: "ADMIN SERVICES TECHNICIAN SR 4020 S05\n23.9044 35.6815",
      class_spec_url: "https://www.governmentjobs.com/careers/cityofoxnard/classspecs?keywords=Admin%20Services%20Technician%20Sr",
      employment_type: "unknown",
    });
    expect(tech?.pay?.annual_min).toBe(49721.15); // the survey's Oxnard annual minimum for this class
    expect(file.classes.find((c) => c.key === "3525")).toMatchObject({ title: "Admin Services Analyst", confidential: true, pay: null });
    expect(file.source_documents[0]).toMatchObject({ id: "salary-listing-fy26-27", access_method: "manual_upload", bytes: 9 });
    // Bare lines are wrapped as [CONFIRM: ...] and de-duplicated.
    expect(file.confirm).toEqual(["[CONFIRM: 3525: pay unreadable]"]);

    const second = await runAgency(getAgency("oxnard"), { ...opts, now: new Date("2026-10-28T08:00:00.000Z") });
    expect(second.status).toBe("unchanged");
    const again = JSON.parse(await readFile(classesFilePath("city-of-oxnard", outRoot), "utf8")) as { generated_at: string };
    expect(again.generated_at).toBe(now.toISOString());
  });

  it("does not write on a dry run", async () => {
    await dropOxnardFile();
    const out = await runAgency(getAgency("oxnard"), { parsers: [oxnardFake], outRoot, inboxRoot, log: quiet, now, dryRun: true });
    expect(out.status).toBe("dry_run");
    await expect(stat(classesFilePath("city-of-oxnard", outRoot))).rejects.toThrow();
  });

  it("refuses to write an invalid file", async () => {
    await dropOxnardFile();
    const broken: GovParser = {
      ...oxnardFake,
      async parse(ctx) {
        const r = await oxnardFake.parse(ctx);
        const first = r.classes[0];
        if (!first) throw new Error("fixture");
        return { ...r, classes: [first, { ...first }] }; // duplicate key
      },
    };
    const out = await runAgency(getAgency("oxnard"), { parsers: [broken], outRoot, inboxRoot, log: quiet, now });
    expect(out.status).toBe("invalid");
    expect(out.message).toMatch(/duplicate class key "4020"/);
    await expect(stat(classesFilePath("city-of-oxnard", outRoot))).rejects.toThrow();
  });

  it("reports parser crashes", async () => {
    const crash: GovParser = { ...oxnardFake, parse: () => Promise.reject(new Error("layout changed")) };
    const out = await runAgency(getAgency("oxnard"), { parsers: [crash], outRoot, inboxRoot, log: quiet, now });
    expect(out).toMatchObject({ status: "failed" });
    expect(out.message).toMatch(/layout changed/);
  });
});

describe("classKey", () => {
  it("uses the code, else the normalized title, with variant suffixes", () => {
    expect(classKey({ class_code: "00403", title_normalized: "accounting assistant 1" })).toBe("00403");
    expect(classKey({ class_code: "Streets Maint I", title_normalized: "streets maintenance worker 1" })).toBe("streets-maint-i");
    expect(classKey({ class_code: null, title_normalized: "senior technician" })).toBe("senior-technician");
    expect(classKey({ class_code: null, title_normalized: "senior technician", confidential: true })).toBe("senior-technician--c");
    expect(classKey({ class_code: "3525", title_normalized: "analyst", confidential: true })).toBe("3525");
    expect(classKey({ class_code: "G36", title_normalized: "x", key_suffix: "Confidential Unit" })).toBe("g36--confidential-unit");
    expect(() => classKey({ class_code: null, title_normalized: "" })).toThrow();
  });
});
