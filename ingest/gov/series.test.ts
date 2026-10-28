import { describe, expect, it } from "vitest";
import { agencyRecord, getAgency } from "./agencies";
import { matchCareerTypes } from "./career-type-map";
import { buildPay, type ClassesFile, type EmploymentType, type GovClass, type PayVariant } from "./contract";
import { normalizeTitle, slugify } from "./normalize";
import {
  SERIES_DERIVED_BY,
  SeriesFileSchema,
  buildAgencySeries,
  comparablePay,
  levelOrderConflict,
  parseClassTitle,
  paysMore,
  seriesName,
  type SeriesFile,
} from "./series";

// ---------------------------------------------------------------------------
// Synthetic classes
// ---------------------------------------------------------------------------

interface ClassOpts {
  key?: string;
  employment?: EmploymentType;
  confidential?: boolean;
  unit?: string | null;
  /** null: no current pay. */
  pay?: [number, number] | null;
  variants?: PayVariant[];
}

function cls(title: string, pay: [number, number] | null, opts: ClassOpts = {}): GovClass {
  const p = opts.pay !== undefined ? opts.pay : pay;
  return {
    key: opts.key ?? slugify(normalizeTitle(title)),
    title,
    title_normalized: title.toLowerCase(),
    confidential: opts.confidential ?? false,
    class_code: null,
    range_code: null,
    bargaining_unit: opts.unit ?? null,
    union_code: null,
    flsa_status: null,
    at_will: null,
    employment_type: opts.employment ?? "unknown",
    pay: p ? buildPay({ min: p[0], max: p[1], unit: "annual" }) : null,
    pay_variants: opts.variants ?? [],
    source_document_id: "doc",
    raw_row: title,
    caveats: [],
    class_spec_url: null,
    openings_url: null,
  };
}

function futureVariant(min: number, max: number, from: string): PayVariant {
  return {
    ...buildPay({ min, max, unit: "annual", effective_from: from }),
    bargaining_unit: "Management",
    label: `Management, from ${from}`,
    source_document_id: "doc",
    raw_row: "row",
  };
}

function file(classes: GovClass[]): ClassesFile {
  return {
    agency: agencyRecord(getAgency("city-of-ojai")),
    source_documents: [
      {
        id: "doc",
        kind: "pay_schedule",
        url: "https://example.org/schedule.pdf",
        access_method: "auto",
        retrieved_at: "2026-10-28T00:00:00.000Z",
        sha256: "0".repeat(64),
        bytes: 1,
        effective_date: null,
        adopted_date: null,
        adoption_ref: null,
        adoption_url: null,
        status: "adopted",
        notes: "",
      },
    ],
    classes,
    generated_at: "2026-10-28T00:00:00.000Z",
    parser: { name: "test", version: "1.0.0" },
    counts: { classes: classes.length, with_pay: classes.filter((c) => c.pay).length, skipped: 0 },
    confirm: [],
  };
}

function build(classes: GovClass[]): SeriesFile {
  const out = buildAgencySeries(file(classes), { classesFile: "data/public/test/classes.json", matchCareerTypes });
  SeriesFileSchema.parse(out);
  return out;
}

function edgePairs(out: SeriesFile): string[] {
  return out.edges.map((e) => `${e.from_key} -> ${e.to_key}`);
}

function seriesOf(out: SeriesFile, key: string) {
  return out.series.find((s) => s.class_keys.includes(key));
}

// ---------------------------------------------------------------------------
// Title parsing
// ---------------------------------------------------------------------------

describe("parseClassTitle: grouping key and level", () => {
  const p = (title: string, opts: ClassOpts = {}) => parseClassTitle(cls(title, [1, 1], opts));

  it("strips I to V and groups the numbered classes", () => {
    for (const [title, n] of [["Maintenance Worker I", 1], ["Maintenance Worker II", 2], ["Maintenance Worker III", 3], ["Maintenance Worker IV", 4]] as const) {
      expect(p(title).key).toBe("maintenance worker");
      expect(p(title).level.numeric).toBe(n);
    }
    // A numeral before a unit suffix and a numeral glued to the word.
    expect(p("Technical Specialist II-MB").key).toBe("technical specialist mb");
    expect(p("Technical Specialist II-MB").level.numeric).toBe(2);
    expect(p("Behavioral Health ClinicianIII").key).toBe(p("Behavioral Health Clinician IV").key);
    expect(p("Behavioral Health ClinicianIII").level.numeric).toBe(3);
  });

  it("treats Trainee as the level below I", () => {
    expect(p("Appraiser Trainee").key).toBe("appraiser");
    expect(p("Appraiser Trainee").level.numeric).toBe(0);
    expect(p("Heavy Equip Service Wkr Trne").key).toBe(p("Heavy Equip Service Wkr").key);
  });

  it("strips Assistant/Associate/Senior/Principal when they are levels", () => {
    for (const [title, rank] of [["Assistant Planner", "assistant"], ["Associate Planner", "associate"], ["Senior Planner", "senior"], ["Principal Planner", "principal"]] as const) {
      expect(p(title).key).toBe("planner");
      expect(p(title).level.rank).toBe(rank);
    }
    expect(p("Supervising Appraiser").key).toBe("appraiser");
    expect(p("Chief Appraiser").level.rank).toBe("chief");
    expect(p("Lead Maintenance Worker").key).toBe("maintenance worker");
  });

  it("reads inverted rank words after ' - ' or ','", () => {
    expect(p("Planner - Assistant").key).toBe("planner");
    expect(p("Planner - Assistant").level.rank).toBe("assistant");
    expect(p("Engineer - Principal").level.rank).toBe("principal");
    expect(p("Planner, Associate").level.rank).toBe("associate");
    expect(p("Mechanic Senior").level.rank).toBe("senior");
  });

  it("reads a trailing Lead, including Santa Paula's Leadworker", () => {
    expect(p("Water Utility Operator Lead").key).toBe("water utility operator");
    expect(p("Water Utility Operator Lead").level.rank).toBe("lead");
    expect(p("Street Maint Leadworker").key).toBe("street maintenance worker");
    expect(p("Street Maint Leadworker").level.rank).toBe("lead");
  });

  it("keeps words that are part of the job", () => {
    expect(p("Administrative Assistant").key).toBe("administrative assistant");
    expect(p("Administrative Assistant II").key).toBe("administrative assistant");
    expect(p("Medical Assistant I").key).toBe("medical assistant");
    expect(p("Administrative Assistant").key).not.toBe(p("Medical Assistant").key);
    expect(p("Recreation Assistant").level.rank).toBeNull();
    // Senior citizens, not a level.
    expect(p("Senior Nutrition Aide").key).toBe("senior nutrition aide");
    expect(p("Senior Center Nutrition").level.rank).toBeNull();
  });

  it("does not make Assistant or Chief a level of an executive title", () => {
    expect(p("Assistant City Manager").key).toBe("assistant city manager");
    expect(p("Assistant City Manager").level.rank).toBeNull();
    expect(p("Assistant Fire Chief").key).not.toBe(p("Fire Chief").key);
    expect(p("Assistant Director Public Hlth").level.rank).toBeNull();
    expect(p("Assistant to the City Manager").level.rank).toBeNull();
    expect(p("Assist Chief Info Officer").level.rank).toBeNull();
    expect(p("Chief Operations Officer-Hospl").level.rank).toBeNull();
    expect(p("City Manager").level.role).toBeNull();
    expect(p("Program Manager").level.role).toBeNull();
    // Senior is a level even in front of a manager title.
    expect(p("Senior Engineering Manager").level.rank).toBe("senior");
  });

  it("reads Supervisor, Superintendent and Manager as levels only without a numeral", () => {
    expect(p("Maintenance Supervisor").level.role).toBe("supervisor");
    expect(p("Maintenance Supervisor").key).toBe("maintenance");
    expect(p("Supervisor-Public Works Maint").level.role).toBe("supervisor");
    expect(p("Supervisor-Public Works Maint").key).toBe("public work maintenance");
    expect(p("Water/Wastewater Svcs Sprndnt").level.role).toBe("superintendent");
    expect(p("Clerical Supervisor II").level.role).toBeNull();
    expect(p("Clerical Supervisor II").key).toBe("clerical supervisor");
  });

  it("expands County and Santa Paula abbreviations so levels group", () => {
    expect(p("HS Child Welfare Soc Wrkr I").key).toBe(p("HS Child Welfare Soc Wrkr IV").key);
    expect(p("Fac Maint Wrk I").key).toBe("facility maintenance worker");
    expect(p("Maintanence Wrk II").key).toBe(p("Maintenance Worker I").key);
    expect(p("Engineering Tech. Sr.").key).toBe(p("Engineering Tech I").key);
    expect(p("Operating Room Tech I-PDP").key).toBe(p("Operating Room Technician I").key);
    expect(p("Sr Registered Nurse-PublicHlth").key).toBe(p("Registered Nurse-Public Health").key);
  });

  it("reads the employment track from the schedule first, then the title", () => {
    expect(p("Custodian P/T").track).toBe("part_time");
    expect(p("Custodian P/T").key).toBe("custodian");
    expect(p("Per Diem Registered Nurse II").track).toBe("per_diem");
    expect(p("Medical Assistant I-PDP").track).toBe("per_diem");
    expect(p("Intern (Temporary)").track).toBe("temporary");
    expect(p("Custodian").track).toBe("regular");
    expect(p("Lifeguard", { employment: "seasonal" }).track).toBe("seasonal");
    expect(p("Lifeguard", { employment: "seasonal" }).track_explicit).toBe(true);
    expect(p("Custodian P/T").track_explicit).toBe(false);
  });

  it("marks confidential and FLSA duplicates", () => {
    const c = p("Office Assistant-C", { unit: "MGMT Confidential Clerical" });
    expect([c.key, c.confidential, c.variant]).toEqual(["office assistant", true, "confidential"]);
    const cc = p("Senior Accounting TechnicianCC", { unit: "MGMT Confidential Clerical" });
    expect([cc.key, cc.level.rank]).toEqual(["accounting technician", "senior"]);
    const flagged = p("Accounting Technician (C)", { confidential: true });
    expect([flagged.key, flagged.variant]).toEqual(["accounting technician", "confidential"]);
    // Without a confidential unit, "-C" is part of the title.
    expect(p("Technical Specialist I-C").confidential).toBe(false);
    const ne = p("Program Administrator I-NE");
    expect([ne.key, ne.level.numeric, ne.variant]).toEqual(["program administrator", 1, "flsa"]);
  });

  it("puts sworn ranks in explicit rank families", () => {
    expect(p("Police Officer - Senior").family).toBe("police-officer");
    expect(p("Police Senior").level.sworn).toBe(2);
    expect(p("Police Recruit").level.sworn).toBe(0);
    expect(p("Sheriff's Sergeant").family).toBe("deputy-sheriff");
    expect(p("Fire Engineer").family).toBe("firefighter");
    expect(p("Fire Engineer").level.sworn).toBe(2);
    expect(p("Assistant Police Chief").family).toBeNull();
    expect(p("Civilian Police Officer").family).toBeNull();
  });
});

describe("seriesName", () => {
  it("title-cases the base and restores possessives from member titles", () => {
    expect(seriesName("sheriffs records technician", ["Sheriff's Records Technician I"])).toBe("Sheriff's Records Technician");
    expect(seriesName("post graduate year")).toBe("Post Graduate Year");
    expect(seriesName("apcd aq engineer")).toBe("APCD AQ Engineer");
  });
});

// ---------------------------------------------------------------------------
// Pay comparison
// ---------------------------------------------------------------------------

describe("comparablePay and paysMore", () => {
  it("uses current pay, or a single future-dated schedule row when pay is null", () => {
    expect(comparablePay(cls("A", [50000, 60000]))?.basis).toBe("current");
    const future = comparablePay(cls("B", null, { variants: [futureVariant(70000, 90000, "2027-01-02")] }));
    expect(future).toEqual({ annual_min: 70000, annual_max: 90000, basis: "future_variant", effective_from: "2027-01-02" });
    const twoRows = cls("C", null, { variants: [futureVariant(70000, 90000, "2027-01-02"), futureVariant(71000, 91000, "2027-01-02")] });
    expect(comparablePay(twoRows)).toBeNull();
    expect(comparablePay(cls("D", null))).toBeNull();
  });

  it("compares annual_max, then annual_min", () => {
    expect(paysMore({ annual_min: 1, annual_max: 101 }, { annual_min: 50, annual_max: 100 })).toBe(true);
    expect(paysMore({ annual_min: 51, annual_max: 100 }, { annual_min: 50, annual_max: 100 })).toBe(true);
    expect(paysMore({ annual_min: 50, annual_max: 100 }, { annual_min: 50, annual_max: 100 })).toBe(false);
    expect(paysMore({ annual_min: 90, annual_max: 99 }, { annual_min: 50, annual_max: 100 })).toBe(false);
  });

  it("detects levels that contradict pay order", () => {
    const lvl = (title: string) => parseClassTitle(cls(title, [1, 1])).level;
    expect(levelOrderConflict(lvl("Worker III"), lvl("Worker II"))).toBe(true);
    expect(levelOrderConflict(lvl("Worker II"), lvl("Worker III"))).toBe(false);
    expect(levelOrderConflict(lvl("Senior Planner"), lvl("Assistant Planner"))).toBe(true);
    expect(levelOrderConflict(lvl("Worker III"), lvl("Senior Worker"))).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Series and edges
// ---------------------------------------------------------------------------

describe("buildAgencySeries", () => {
  it("orders a series by annual_max, then annual_min, and links consecutive levels", () => {
    const out = build([
      cls("Principal Planner", [90000, 110000]),
      cls("Assistant Planner", [60000, 80000]),
      cls("Senior Planner", [80000, 100000]),
      cls("Associate Planner", [70000, 90000]),
    ]);
    const s = seriesOf(out, "assistant-planner");
    expect(s?.class_keys).toEqual(["assistant-planner", "associate-planner", "senior-planner", "principal-planner"]);
    expect(s?.name).toBe("Planner");
    expect(edgePairs(out)).toEqual([
      "assistant-planner -> associate-planner",
      "associate-planner -> senior-planner",
      "senior-planner -> principal-planner",
    ]);
    for (const e of out.edges) {
      expect([e.relation, e.basis_section, e.derived_by, e.review_status]).toEqual(["qualifies_for", "title_pattern", SERIES_DERIVED_BY, "proposed"]);
      expect(e.confidence).toBeGreaterThan(0);
      expect(e.confidence).toBeLessThanOrEqual(1);
    }
  });

  it("breaks an annual_max tie on annual_min", () => {
    const out = build([cls("Data Entry Operator II", [48000, 66000]), cls("Data Entry Operator I", [47000, 66000])]);
    expect(seriesOf(out, "data-entry-operator-1")?.class_keys).toEqual(["data-entry-operator-1", "data-entry-operator-2"]);
    expect(edgePairs(out)).toEqual(["data-entry-operator-1 -> data-entry-operator-2"]);
  });

  it("gives numbered steps higher confidence than rank words and supervisory steps", () => {
    const out = build([
      cls("Maintenance Worker I", [40000, 50000]),
      cls("Maintenance Worker II", [45000, 55000]),
      cls("Senior Maintenance Worker", [50000, 60000]),
      cls("Maintenance Supervisor", [60000, 75000]),
    ]);
    const conf = Object.fromEntries(out.edges.map((e) => [`${e.from_key}>${e.to_key}`, e.confidence]));
    expect(conf["maintenance-worker-1>maintenance-worker-2"]).toBe(0.9);
    expect(conf["maintenance-worker-2>senior-maintenance-worker"]).toBe(0.7);
    expect(conf["senior-maintenance-worker>maintenance-supervisor"]).toBeLessThanOrEqual(0.55);
    expect(seriesOf(out, "maintenance-supervisor")?.slug).toBe("maintenance-worker");
  });

  it("never links a higher level that pays less, and lists it for review", () => {
    const out = build([cls("Account Executive I", [60000, 78000]), cls("Account Executive II", [71000, 90900]), cls("Account Executive III", [71000, 90100])]);
    expect(edgePairs(out)).not.toContain("account-executive-3 -> account-executive-2");
    expect(out.review.level_order_conflicts).toEqual([
      { series_slug: "account-executive", from_key: "account-executive-3", to_key: "account-executive-2", note: "pay order puts II above III" },
    ]);
  });

  it("drops a numeral gap over a level that is out of pay order, and lists it", () => {
    const out = build([cls("Account Executive I", [60000, 78000]), cls("Account Executive II", [71000, 90900]), cls("Account Executive III", [71000, 90100])]);
    expect(edgePairs(out)).not.toContain("account-executive-1 -> account-executive-3");
    expect(out.review.edges_to_review).toEqual([
      expect.objectContaining({ from_key: "account-executive-1", to_key: "account-executive-3", action: "dropped" }),
    ]);
  });

  it("lowers confidence when the skipped level exists only as variant titles", () => {
    const out = build([
      cls("Resource Mgmt Agy Tech I", [48000, 58000], { key: "00182" }),
      cls("Resource Mgmt Agy Tech III", [73000, 103000], { key: "01110" }),
      cls("Resource Mgmt Agy Tech II-EH", [57000, 80000], { key: "01103" }),
    ]);
    const e = out.edges.find((x) => x.from_key === "00182" && x.to_key === "01110");
    expect(e?.confidence).toBeCloseTo(0.8 - 0.2 - 0.1, 5); // gap 0.8, variant-only level, large pay step
    expect(e?.reason).toMatch(/variant titles \(Resource Mgmt Agy Tech II-EH\)/);
    expect(out.review.edges_to_review.map((r) => r.action)).toEqual(["kept_lower_confidence"]);
  });

  it("lowers confidence when the upper class starts below the lower class's minimum", () => {
    const out = build([cls("Attorney III", [167000, 203000]), cls("Senior Attorney", [161000, 226000])]);
    const e = out.edges.find((x) => x.to_key === "senior-attorney");
    expect(e?.confidence).toBeCloseTo(0.6, 5);
    expect(out.review.edges_to_review).toEqual([expect.objectContaining({ from_key: "attorney-3", to_key: "senior-attorney", action: "kept_lower_confidence" })]);
  });

  it("lowers confidence on a Supervisor to Manager edge that skips a Superintendent title", () => {
    const out = build([
      cls("Public Works Supervisor", [100000, 130000]),
      cls("Public Works Superintendent/Inspector", [110000, 145000]),
      cls("Public Works Manager", [130000, 175000]),
    ]);
    const e = out.edges.find((x) => x.from_key === "public-works-supervisor" && x.to_key === "public-works-manager");
    expect(e?.reason).toMatch(/skips Public Works Superintendent\/Inspector/);
    expect(out.review.edges_to_review).toEqual([expect.objectContaining({ from_key: "public-works-supervisor", action: "kept_lower_confidence" })]);
  });

  it("links Sheriff's Captain to the Sheriff's Commander and Battalion Chief to Division Chief", () => {
    const out = build([
      cls("Sheriff's Captain", [160000, 224000], { key: "01698", unit: "MGMT Sheriff Safety Mgmt" }),
      cls("Commander", [177000, 247000], { key: "00043", unit: "MGMT Sheriff Safety Mgmt" }),
      cls("Commander", [177000, 247000], { key: "x-commander", unit: "SEIU Supervisory" }),
      cls("Fire Battalion Chief", [143000, 200000], { key: "00926" }),
      cls("Fire Division Chief", [165000, 230000], { key: "00370" }),
    ]);
    expect(edgePairs(out)).toEqual(expect.arrayContaining(["01698 -> 00043", "00926 -> 00370"]));
    expect(edgePairs(out).some((p) => p.includes("x-commander"))).toBe(false);
  });

  it("never links classes that pay the same", () => {
    const out = build([cls("Student Worker I", [38000, 38000]), cls("Student Worker II", [38000, 38000]), cls("Student Worker III", [39000, 39000])]);
    expect(edgePairs(out)).toEqual(["student-worker-2 -> student-worker-3"]);
    expect(out.review.equal_pay).toEqual([{ series_slug: "student-worker", keys: ["student-worker-1", "student-worker-2"] }]);
  });

  it("never links across employment tracks", () => {
    const out = build([
      cls("Custodian P/T", [40000, 48000], { employment: "part_time" }),
      cls("Custodian", [39000, 51000]),
      cls("Senior Custodian", [45000, 56000]),
      cls("Per Diem Medical Assistant I", [70000, 70000]),
      cls("Medical Assistant I", [50000, 65000]),
      cls("Medical Assistant II", [54000, 75000]),
    ]);
    expect(seriesOf(out, "custodian-p-t")?.slug).toBe("custodian");
    expect(edgePairs(out).sort()).toEqual(["custodian -> senior-custodian", "medical-assistant-1 -> medical-assistant-2"]);
  });

  it("links part-time to full-time only when both classes state their type", () => {
    const stated = build([
      cls("Recreation Leader I", [35000, 40000], { employment: "part_time" }),
      cls("Recreation Leader II", [42000, 50000], { employment: "full_time" }),
    ]);
    expect(edgePairs(stated)).toEqual(["recreation-leader-1 -> recreation-leader-2"]);
    const unstated = build([
      cls("Recreation Leader I", [35000, 40000], { employment: "part_time" }),
      cls("Recreation Leader II", [42000, 50000]),
    ]);
    expect(unstated.edges).toEqual([]);
  });

  it("collapses a confidential duplicate into the class at the same level", () => {
    const out = build([
      cls("Office Assistant II", [50000, 70000]),
      cls("Office Assistant II (C)", [52000, 72000], { key: "office-assistant-2--c", confidential: true }),
      cls("Office Assistant III", [54000, 76000]),
    ]);
    const s = seriesOf(out, "office-assistant-2");
    expect(s?.class_keys).toEqual(["office-assistant-2", "office-assistant-2--c", "office-assistant-3"]);
    expect(s?.members.find((m) => m.key === "office-assistant-2--c")?.collapsed_into).toBe("office-assistant-2");
    expect(edgePairs(out)).toEqual(["office-assistant-2 -> office-assistant-3"]);
  });

  it("keeps confidential classes without a counterpart in their own lane", () => {
    const unit = "MGMT Confidential Clerical";
    const out = build([
      cls("Office Assistant I", [47000, 64000]),
      cls("Office Assistant II", [50000, 70000]),
      cls("Office Assistant-C", [52000, 80000], { unit }),
      cls("Senior Office Assistant-C", [57000, 86000], { unit }),
    ]);
    expect(edgePairs(out).sort()).toEqual(["office-assistant-1 -> office-assistant-2", "office-assistant-c -> senior-office-assistant-c"]);
  });

  it("collapses an FLSA duplicate (County -NE) into its class", () => {
    const out = build([cls("Program Administrator I", [74000, 104000]), cls("Program Administrator I-NE", [74000, 104000], { key: "n0622" }), cls("Program Administrator II", [83000, 116000])]);
    expect(edgePairs(out)).toEqual(["program-administrator-1 -> program-administrator-2"]);
    expect(out.review.equal_pay).toEqual([]);
  });

  it("never self-links and needs at least two classes for a series", () => {
    const out = build([cls("Accountant", [80000, 100000]), cls("City Manager", [250000, 250000]), cls("Assistant City Manager", [180000, 240000])]);
    expect(out.series).toEqual([]);
    expect(out.edges).toEqual([]);
    const two = build([cls("Accountant I", [80000, 100000]), cls("Accountant II", [90000, 110000])]);
    expect(two.edges.every((e) => e.from_key !== e.to_key)).toBe(true);
  });

  it("does not group words that are part of the job", () => {
    const out = build([
      cls("Administrative Assistant I", [50000, 60000]),
      cls("Administrative Assistant II", [55000, 66000]),
      cls("Medical Assistant I", [45000, 55000]),
      cls("Medical Assistant II", [48000, 60000]),
    ]);
    expect(out.series.map((s) => s.slug).sort()).toEqual(["administrative-assistant", "medical-assistant"]);
    expect(edgePairs(out).sort()).toEqual(["administrative-assistant-1 -> administrative-assistant-2", "medical-assistant-1 -> medical-assistant-2"]);
  });

  it("does not attach a department supervisor to one of the department's series", () => {
    const out = build([
      cls("Public Works Technician I", [58000, 79000]),
      cls("Public Works Technician II", [63000, 85000]),
      cls("Public Works Supervisor", [87000, 117000]),
      cls("Public Works Manager", [120000, 161000]),
    ]);
    expect(seriesOf(out, "public-works-supervisor")?.kind).toBe("supervisory");
    expect(seriesOf(out, "public-works-supervisor")?.class_keys).toEqual(["public-works-supervisor", "public-works-manager"]);
    expect(edgePairs(out)).not.toContain("public-works-technician-2 -> public-works-supervisor");
  });

  it("does not attach a supervisor whose pay belongs to another occupation", () => {
    const out = build([cls("Pharmacy Technician", [47000, 66000]), cls("Pharmacy Technician II", [50000, 70000]), cls("Pharmacy Supervisor", [141000, 198000])]);
    expect(seriesOf(out, "pharmacy-supervisor")).toBeUndefined();
    expect(edgePairs(out)).toEqual(["pharmacy-technician -> pharmacy-technician-2"]);
  });

  it("never makes a director the target of a supervisory title", () => {
    const out = build([cls("Public Works Supervisor", [100000, 122000]), cls("Public Works Superintendent", [121000, 148000]), cls("Public Works Director", [189000, 230000])]);
    expect(seriesOf(out, "public-works-director")).toBeUndefined();
    expect(edgePairs(out)).toEqual(["public-works-supervisor -> public-works-superintendent"]);
  });

  it("joins sworn ranks in order and lowers confidence for a future-dated pay row", () => {
    const out = build([
      cls("Police Officer Trainee", [71000, 71000]),
      cls("Police Officer", [103000, 134000]),
      cls("Police Officer - Senior", [121000, 158000], { key: "senior-police-officer" }),
      cls("Police Sergeant", [141000, 183000]),
      cls("Police Commander", null, { variants: [futureVariant(160000, 206000, "2027-01-02")] }),
    ]);
    expect(seriesOf(out, "police-officer")?.kind).toBe("rank_family");
    expect(edgePairs(out)).toEqual([
      "police-officer-trainee -> police-officer",
      "police-officer -> senior-police-officer",
      "senior-police-officer -> police-sergeant",
      "police-sergeant -> police-commander",
    ]);
    const last = out.edges[out.edges.length - 1];
    expect(last?.confidence).toBe(0.6);
    expect(last?.reason).toContain("future-dated");
    expect(last?.pay_check.to.basis).toBe("future_variant");
  });

  it("keeps classes without comparable pay in the series, last and unlinked", () => {
    const out = build([cls("Parking Enforcement Officer", [54000, 71000]), cls("Parking Enforcement Officer-Senior", [70000, 91000], { key: "parking-enforcement-officer-senior" }), cls("Parking Enforcement Officer P/T", null, { employment: "part_time" })]);
    expect(seriesOf(out, "parking-enforcement-officer")?.class_keys).toEqual(["parking-enforcement-officer", "parking-enforcement-officer-senior", "parking-enforcement-officer-p-t"]);
    expect(edgePairs(out)).toEqual(["parking-enforcement-officer -> parking-enforcement-officer-senior"]);
  });

  it("links career types per class and per series, by keyword, unreviewed", () => {
    const out = build([cls("Accountant I", [80000, 100000]), cls("Accountant II", [90000, 110000]), cls("Public Safety Dispatcher I", [70000, 100000]), cls("Public Safety Dispatcher II", [75000, 107000])]);
    expect(out.class_career_types).toEqual([
      { class_key: "accountant-1", career_type: "accountant", match_basis: "keyword", reviewed: false, rule: "accountant" },
      { class_key: "accountant-2", career_type: "accountant", match_basis: "keyword", reviewed: false, rule: "accountant" },
    ]);
    expect(seriesOf(out, "accountant-1")?.career_types).toEqual([
      { career_type: "accountant", match_basis: "keyword", reviewed: false, rule: "accountant", class_keys: ["accountant-1", "accountant-2"] },
    ]);
    expect(out.unmapped_top).toEqual([{ slug: "public-safety-dispatcher", name: "Public Safety Dispatcher", class_count: 2 }]);
  });
});
