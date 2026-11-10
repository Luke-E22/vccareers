import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CAREER_TYPE_RULES, NOT_DISPATCHER, matchCareerTypes } from "./career-type-map";
import type { GovClass } from "./contract";
import { parseClassTitle } from "./series";

const plan = JSON.parse(readFileSync(path.join(process.cwd(), "data", "career-types.plan.json"), "utf8")) as { career_types: { slug: string }[] };
const PLAN_SLUGS = new Set(plan.career_types.map((c) => c.slug));

function types(title: string): string[] {
  const c = { title, confidential: false, bargaining_unit: null, employment_type: "unknown" } as unknown as GovClass;
  return matchCareerTypes(c, parseClassTitle(c)).map((m) => m.career_type);
}

describe("CAREER_TYPE_RULES", () => {
  it("only names career types in data/career-types.plan.json, with unique rule ids", () => {
    for (const r of CAREER_TYPE_RULES) expect(PLAN_SLUGS.has(r.career_type), r.career_type).toBe(true);
    expect(new Set(CAREER_TYPE_RULES.map((r) => r.id)).size).toBe(CAREER_TYPE_RULES.length);
  });

  it("has no rule for the dispatcher career type", () => {
    expect(CAREER_TYPE_RULES.some((r) => r.career_type === "dispatcher")).toBe(false);
  });
});

describe("matchCareerTypes: supervisors and GIS", () => {
  it.each([["GIS Analyst/Programmer"], ["Supervising Public Hlth Nurse"], ["Warehouse Supervisor"], ["Warehouse Manager"], ["Nurse Manager"], ["Supervising Accountant"]])(
    "does not map %s",
    (title) => {
      expect(types(title)).toEqual([]);
    },
  );
  it("still maps senior and per diem RNs and warehouse staff", () => {
    expect(types("Sr Registered Nurse-PublicHlth")).toEqual(["registered-nurse"]);
    expect(types("Warehouse Coordinator")).toEqual(["warehouse-operations"]);
  });
});

describe("matchCareerTypes", () => {
  it.each([
    ["Accountant I", "accountant"],
    ["Senior Accountant-MB", "accountant"],
    ["Accountant P/T", "accountant"],
    ["Maintenance Electrician", "electrician"],
    ["Registered Nurse II", "registered-nurse"],
    ["Sr Registered Nurse-PublicHlth", "registered-nurse"],
    ["Per Diem Clinic Reg Nurse I", "registered-nurse"],
    ["Per Diem Pub Hlth Nurse II", "registered-nurse"],
    ["Medical Assistant I-PDP", "medical-assistant"],
    ["Programmer II", "software-developer"],
    ["Info Systems Prog Analyst", "software-developer"],
    ["Data Analyst", "data-analyst"],
    ["Warehouse Coordinator", "warehouse-operations"],
    ["Storekeeper", "warehouse-operations"],
    ["Heavy Truck Driver", "truck-driver-cdl"],
    ["Courier II", "delivery-driver"],
    ["CSS Customer Service Rep I", "customer-support-specialist"],
    ["Cust Services Rep", "customer-support-specialist"],
    ["Elementary Teacher", "elementary-teacher"],
    ["Police Officer Trainee", "police-officer"],
    ["Police Recruit", "police-officer"],
    ["Deputy Sheriff Trainee", "police-officer"],
    ["Firefighter", "firefighter"],
    ["Sr Fire Control Worker", "firefighter"],
    ["Licensed Vocational Nurse", "licensed-vocational-nurse"],
    ["Nursing Assistant II", "nursing-assistant"],
    ["Finish Carpenter", "carpenter"],
    ["Maintenance Plumber", "plumber-pipefitter"],
    ["Air Conditioning/Heating Mechanic", "hvac-technician"],
    ["Auto Mechanic I", "auto-technician"],
    ["Automotive Systems Technician II", "auto-technician"],
    ["Case Aide I", "social-services-assistant"],
    ["Community Services Worker", "social-services-assistant"],
    ["Peer Specialist II", "social-services-assistant"],
    ["Graphic Designer", "graphic-designer"],
    ["Administrative Assistant I", "administrative-assistant"],
    ["Office Assistant III", "administrative-assistant"],
    ["Medical Office Assistant II", "administrative-assistant"],
    ["Secretary II", "administrative-assistant"],
    ["Desktop Support Analyst I", "it-support-specialist"],
    ["Information Technology Technician", "it-support-specialist"],
    ["Environmental Health Specialist II", "environmental-scientist"],
  ])("maps %s to %s", (title, slug) => {
    expect(types(title)).toEqual([slug]);
  });

  it.each([
    "Accounting Technician",
    "Accounting Assistant II",
    "Accounting Manager",
    "Electrical/Instrumentation Technician I",
    "Nurse Practitioner",
    "Per Diem Non-Registered Nurse",
    "Per Diem Nurse Extern",
    "Hospital Nurse Manager I",
    "Director Public Health Nursing",
    "Physician Assistant",
    "Civilian Police Officer",
    "Police Sergeant",
    "Fire Engineer",
    "Mechanic I",
    "Heavy Equipment Mechanic I",
    "Body/Paint Mechanic",
    "Dental Assistant",
    "Cook",
    "Administrative Specialist I",
    "Executive Secretary",
    "Supervisors Admin Assistant I",
    "Graphics Technician I",
    "Senior Computer Operator",
    "Data Systems Analyst",
    "Crime Analyst I",
    "Warehouse Manager",
    "Equipment Operator II",
    "Supervising CSS Cust Serv Rep",
    "Preschool Teacher",
    "Teacher Aide",
    "Public Safety Dispatcher II",
    "911 Dispatcher",
  ])("does not map %s", (title) => {
    expect(types(title)).toEqual([]);
  });

  it("never sends police, fire or 911 dispatch to the dispatcher career type", () => {
    for (const title of ["Public Safety Dispatcher I", "Supervisor-Public Safety Disp", "Police Dispatcher", "Fire Dispatcher"]) {
      expect(types(title)).not.toContain("dispatcher");
    }
    expect(NOT_DISPATCHER.test("public safety dispatcher 1")).toBe(true);
  });
});
