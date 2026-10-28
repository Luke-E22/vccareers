import { describe, expect, it } from "vitest";
import {
  collapseWhitespace,
  displayTitle,
  employmentTypeFromTitle,
  normalizeTitle,
  parseMoney,
  parseTitle,
  slugify,
  stripConfidentialMarker,
  titleCase,
} from "./normalize";

describe("normalizeTitle", () => {
  it("lower-cases and collapses whitespace", () => {
    expect(normalizeTitle("  ACCOUNTING   Assistant II ")).toBe("accounting assistant 2");
    expect(normalizeTitle("Information Systems Technician  II")).toBe("information systems technician 2");
  });

  it("treats roman numerals I-V and digits 1-5 alike", () => {
    for (const [roman, digit] of [["I", "1"], ["II", "2"], ["III", "3"], ["IV", "4"], ["V", "5"]] as const) {
      expect(normalizeTitle(`Maintenance Worker ${roman}`)).toBe(normalizeTitle(`Maintenance Worker ${digit}`));
    }
    expect(normalizeTitle("Accountant I/II")).toBe("accountant 1/2");
    expect(normalizeTitle("Accountant I / II")).toBe("accountant 1/2");
    expect(normalizeTitle("Dual Operator IV/Lead")).toBe("dual operator 4/lead");
    expect(normalizeTitle("Office Assistant III")).toBe("office assistant 3");
  });

  it("keeps a leading word that only looks like a numeral", () => {
    expect(normalizeTitle("IV Therapy Nurse")).toBe("iv therapy nurse");
  });

  it("expands Sr, Asst and other unambiguous abbreviations", () => {
    expect(normalizeTitle("Sr. Accountant")).toBe(normalizeTitle("Senior Accountant"));
    expect(normalizeTitle("Asst City Manager")).toBe("assistant city manager");
    expect(normalizeTitle("Maint Supv")).toBe("maintenance supervisor");
    expect(normalizeTitle("Customer Svc Rep")).toBe("customer service representative");
    expect(normalizeTitle("Pub Works Dir/City Engine")).toBe("public works director/city engine");
    expect(normalizeTitle("Cust Services Rep")).toBe("customer services representative");
    expect(normalizeTitle("Fac Maint Wrk I")).toBe("facilities maintenance worker 1");
    expect(normalizeTitle("Public Safety Disp Clerk")).toBe("public safety dispatcher clerk");
  });

  it("expands Admin and Tech by position", () => {
    expect(normalizeTitle("Admin Assistant")).toBe("administrative assistant");
    expect(normalizeTitle("Admin Assistant")).toBe(normalizeTitle("Administrative Assistant"));
    expect(normalizeTitle("Network Admin")).toBe("network administrator");
    expect(normalizeTitle("Admin Services Admin/Supv")).toBe("administrative services administrator/supervisor");
    expect(normalizeTitle("Engineering Tech II")).toBe(normalizeTitle("Engineering Technician II"));
    expect(normalizeTitle("Accounting Tech")).toBe("accounting technician");
    expect(normalizeTitle("Tech Services Manager")).toBe("technical services manager");
    // A trailing rank or employment marker after Tech makes it the noun.
    expect(normalizeTitle("Engineering Tech. Sr.")).toBe("senior engineering technician");
    expect(normalizeTitle("Emergency Room Tech - PDP")).toBe("emergency room technician pdp");
  });

  it("treats & and 'and' alike", () => {
    expect(normalizeTitle("Parks & Recreation Director")).toBe(normalizeTitle("Parks and Recreation Director"));
    expect(normalizeTitle("PARKS&RECREATION DIRECTOR")).toBe("parks and recreation director");
  });

  it("strips the confidential marker", () => {
    expect(normalizeTitle("Admin Services Analyst (C)")).toBe("administrative services analyst");
    expect(normalizeTitle("Human Resources Technician (Confidential)")).toBe("human resources technician");
    expect(normalizeTitle("Confidential Secretary")).toBe("confidential secretary");
  });

  it("turns comma-inverted and trailing-rank titles around", () => {
    expect(normalizeTitle("Technician, Senior")).toBe("senior technician");
    expect(normalizeTitle("Technician Sr")).toBe("senior technician");
    expect(normalizeTitle("Technician, Senior")).toBe(normalizeTitle("Senior Technician"));
    expect(normalizeTitle("Admin Services Specialist Sr")).toBe(normalizeTitle("Administrative Services Specialist, Senior"));
    expect(normalizeTitle("Engineer, Associate Civil")).toBe("associate civil engineer");
    expect(normalizeTitle("Clerk of the Board, Chief Deputy")).toBe("chief deputy clerk of the board");
    expect(normalizeTitle("Director, Assistant")).toBe("assistant director");
  });

  it("does not invert a comma that is not a rank", () => {
    expect(normalizeTitle("Clerk, Board of Supervisors")).toBe("clerk board of supervisors");
    expect(normalizeTitle("Police Officer, Trainee")).toBe("police officer trainee");
    expect(normalizeTitle("Accountant, II")).toBe("accountant 2");
  });

  it("handles punctuation, dashes and asterisks", () => {
    expect(normalizeTitle("* Finance Director")).toBe("finance director");
    expect(normalizeTitle("Maintenance Worker - Parks")).toBe("maintenance worker parks");
    expect(normalizeTitle("Maintenance Worker – Parks")).toBe("maintenance worker parks");
    expect(normalizeTitle("Recreation Leader (Part-Time)")).toBe("recreation leader part-time");
    expect(normalizeTitle("Sheriff’s Records Technician")).toBe("sheriffs records technician");
  });

  it("is idempotent", () => {
    for (const t of ["Technician, Senior", "Admin Services Admin/Supv", "PARKS & RECREATION DIRECTOR", "Accountant I/II (C)", "Engineer, Associate Civil"]) {
      const once = normalizeTitle(t);
      expect(normalizeTitle(once)).toBe(once);
    }
  });
});

describe("stripConfidentialMarker", () => {
  it("returns the title without the marker and a flag", () => {
    expect(stripConfidentialMarker("ADMIN SERVICES ANALYST (C)")).toEqual({ title: "ADMIN SERVICES ANALYST", confidential: true });
    expect(stripConfidentialMarker("Payroll Technician (c), Senior")).toEqual({ title: "Payroll Technician, Senior", confidential: true });
    expect(stripConfidentialMarker("Payroll Technician")).toEqual({ title: "Payroll Technician", confidential: false });
  });
});

describe("titleCase and displayTitle", () => {
  it("title-cases ALL CAPS sources and keeps acronyms", () => {
    expect(titleCase("IT MANAGER")).toBe("IT Manager");
    expect(titleCase("GIS ANALYST II")).toBe("GIS Analyst II");
    expect(titleCase("HVAC TECHNICIAN")).toBe("HVAC Technician");
    expect(titleCase("FIREFIGHTER/EMT")).toBe("Firefighter/EMT");
    expect(titleCase("CAD SYSTEMS ADMINISTRATOR")).toBe("CAD Systems Administrator");
    expect(titleCase("HR TECHNICIAN")).toBe("HR Technician");
    expect(titleCase("DEPUTY DA INVESTIGATOR")).toBe("Deputy DA Investigator");
    expect(titleCase("CALWORKS SPECIALIST")).toBe("CalWORKs Specialist");
  });

  it("lower-cases small words except the first", () => {
    expect(titleCase("CLERK OF THE BOARD")).toBe("Clerk of the Board");
    expect(titleCase("PARKS & RECREATION DIRECTOR")).toBe("Parks & Recreation Director");
    expect(titleCase("FINANCE DIRECTOR/CITY TREASURER")).toBe("Finance Director/City Treasurer");
    expect(titleCase("OF COUNSEL")).toBe("Of Counsel");
  });

  it("handles hyphens, parentheses, apostrophes and abbreviations", () => {
    expect(titleCase("RECREATION LEADER (PART-TIME)")).toBe("Recreation Leader (Part-Time)");
    expect(titleCase("SHERIFF'S SERGEANT")).toBe("Sheriff's Sergeant");
    expect(titleCase("SR. ACCOUNTANT")).toBe("Sr. Accountant");
    expect(titleCase("PUB WORKS DIR/CITY ENGINE")).toBe("Pub Works Dir/City Engine");
    expect(titleCase("ADMIN SERVICES TECHNICIAN SR")).toBe("Admin Services Technician Sr");
    expect(titleCase("PW MAINTENANCE WORKER")).toBe("PW Maintenance Worker");
    expect(titleCase("WATER OPERATOR D3")).toBe("Water Operator D3");
    expect(titleCase("OPERATOR A")).toBe("Operator A");
  });

  it("accepts extra acronyms", () => {
    expect(titleCase("NPDES INSPECTOR")).toBe("NPDES Inspector");
    expect(titleCase("VCOE LIAISON", { extraAcronyms: ["VCOE"] })).toBe("VCOE Liaison");
  });

  it("keeps mixed-case sources as published", () => {
    expect(displayTitle("APCD AQ Eng I")).toBe("APCD AQ Eng I");
    expect(displayTitle("Admin Services Technician Sr")).toBe("Admin Services Technician Sr");
    expect(displayTitle("  Accounting   Assistant I ")).toBe("Accounting Assistant I");
  });

  it("drops the confidential marker from the display title", () => {
    expect(displayTitle("ADMIN SERVICES ANALYST (C)")).toBe("Admin Services Analyst");
    expect(parseTitle("ADMIN SERVICES ANALYST (C)")).toEqual({
      display: "Admin Services Analyst",
      normalized: "administrative services analyst",
      confidential: true,
    });
  });
});

describe("employmentTypeFromTitle", () => {
  it("reads markers in the title only", () => {
    expect(employmentTypeFromTitle("Recreation Leader (PT)")).toBe("part_time");
    expect(employmentTypeFromTitle("Recreation Leader - Part-Time")).toBe("part_time");
    expect(employmentTypeFromTitle("Lifeguard (Seasonal)")).toBe("seasonal");
    expect(employmentTypeFromTitle("Office Assistant Temporary")).toBe("temporary");
    expect(employmentTypeFromTitle("Accountant I")).toBeNull();
  });

  it("reads per diem and extra help", () => {
    expect(employmentTypeFromTitle("Per Diem Registered Nurse II")).toBe("per_diem");
    expect(employmentTypeFromTitle("Medical Assistant I-PDP")).toBe("per_diem");
    expect(employmentTypeFromTitle("Nursing Assistant - PDP")).toBe("per_diem");
    expect(employmentTypeFromTitle("County Worker-Extra Help-Z")).toBe("temporary");
    expect(employmentTypeFromTitle("CalPERS Extra-Help Retired Annuitant")).toBe("temporary");
    expect(employmentTypeFromTitle("Diem Analyst")).toBeNull();
  });
});

describe("parseMoney", () => {
  it("parses published amounts", () => {
    expect(parseMoney("$1,234.56")).toBe(1234.56);
    expect(parseMoney("$ 160,242.64")).toBe(160242.64);
    expect(parseMoney("23.000000")).toBe(23);
    expect(parseMoney("$32.199938")).toBe(32.199938);
    expect(parseMoney("2080")).toBe(2080);
  });

  it("returns null instead of guessing", () => {
    for (const s of ["", "-", "N/A", "$", "1,23", "12.5 13.5", "-5.00", "approx 5", "$1,2345.00"]) expect(parseMoney(s)).toBeNull();
  });
});

describe("slugify and collapseWhitespace", () => {
  it("makes URL-safe slugs", () => {
    expect(slugify("Streets Maint I")).toBe("streets-maint-i");
    expect(slugify("senior technician")).toBe("senior-technician");
    expect(slugify("Parks & Rec")).toBe("parks-and-rec");
    expect(slugify("545/542")).toBe("545-542");
    expect(slugify("Café")).toBe("cafe");
  });

  it("collapses whitespace", () => {
    expect(collapseWhitespace(" a \t b\n c ")).toBe("a b c");
  });
});
