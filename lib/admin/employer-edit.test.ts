import { describe, expect, it } from "vitest";
import { countyDateToIso, firstErrorField, isoToCountyDate, parseEmployerEdit } from "./employer-edit";

const ID = "00000000-0000-4000-8000-000000000001";
const CT1 = "00000000-0000-4000-8000-0000000000a1";
const CT2 = "00000000-0000-4000-8000-0000000000a2";

function form(values: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(values)) for (const one of Array.isArray(v) ? v : [v]) data.append(k, one);
  return data;
}

const BASE = {
  employer_id: ID,
  outreach_status: "contacted",
  priority: "2",
  contact_name: "  Pat Example ",
  contact_title: "",
  contact_email: "pat@example.com",
  contact_phone: "+1 805 555 0100",
  last_contacted_at: "2026-10-20",
  next_followup_at: "",
  outreach_notes: "Called twice.",
  status: "basic",
};

describe("county dates", () => {
  it("stores a date as midnight in Ventura County, in PDT and in PST", () => {
    expect(countyDateToIso("2026-07-04")).toBe("2026-07-04T07:00:00.000Z");
    expect(countyDateToIso("2026-12-01")).toBe("2026-12-01T08:00:00.000Z");
    expect(isoToCountyDate("2026-12-01T08:00:00.000Z")).toBe("2026-12-01");
    expect(isoToCountyDate("2026-12-02T05:00:00.000Z")).toBe("2026-12-01");
    expect(isoToCountyDate(null)).toBe("");
  });

  it("refuses dates that are not dates", () => {
    expect(countyDateToIso("2026-13-01")).toBeNull();
    expect(countyDateToIso("11/05/2026")).toBeNull();
  });
});

describe("parseEmployerEdit", () => {
  it("passes the updated_at the editor was opened with, and refuses one that is not a time", () => {
    const at = "2026-10-28T17:04:05.123456+00:00";
    const ok = parseEmployerEdit(form({ ...BASE, expected_updated_at: at }));
    expect(ok.ok && ok.expectedUpdatedAt).toBe(at);
    const bad = parseEmployerEdit(form({ ...BASE, expected_updated_at: "yesterday" }));
    expect(bad).toEqual({ ok: false, fieldErrors: { employer_id: "This listing could not be found. Reload the page." } });
  });

  it("parses the outreach fields, trims text and turns blanks into null", () => {
    const result = parseEmployerEdit(form({ ...BASE, published: "on", career_types_present: "1", career_types: [CT1, CT2, CT1] }));
    expect(result).toEqual({
      ok: true,
      employerId: ID,
      expectedUpdatedAt: null,
      careerTypeIds: [CT1, CT2],
      patch: {
        outreach_status: "contacted",
        priority: 2,
        contact_name: "Pat Example",
        contact_title: null,
        contact_email: "pat@example.com",
        contact_phone: "+1 805 555 0100",
        last_contacted_at: "2026-10-20T07:00:00.000Z",
        next_followup_at: null,
        outreach_notes: "Called twice.",
        published: true,
        status: "basic",
      },
    });
  });

  it("reads an unchecked box as unpublished, no priority as null, and no career type group as unchanged", () => {
    const result = parseEmployerEdit(form({ ...BASE, priority: "" }));
    expect(result.ok && result.patch.published).toBe(false);
    expect(result.ok && result.patch.priority).toBeNull();
    expect(result.ok && result.careerTypeIds).toBeNull();
  });

  it("allows more than 10 career types (the cap does not bind admins) and an empty list", () => {
    const many = Array.from({ length: 14 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    const result = parseEmployerEdit(form({ ...BASE, career_types_present: "1", career_types: many }));
    expect(result.ok && result.careerTypeIds).toHaveLength(14);
    const none = parseEmployerEdit(form({ ...BASE, career_types_present: "1" }));
    expect(none.ok && none.careerTypeIds).toEqual([]);
  });

  it("returns a plain-words error per field", () => {
    const result = parseEmployerEdit(
      form({ ...BASE, outreach_status: "maybe", priority: "7", contact_email: "not an email", next_followup_at: "soon", status: "gold", contact_name: "x".repeat(200) }),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.fieldErrors).toEqual({
      outreach_status: "Choose an outreach status.",
      priority: "Choose a priority from 1 to 3, or none.",
      contact_email: "Enter an email address like name@example.com, or leave it blank.",
      next_followup_at: "Enter the next follow-up as a date, like 2026-11-05.",
      status: "Choose basic, hidden or member.",
      contact_name: "Keep the contact name under 121 characters.",
    });
    expect(firstErrorField(result.fieldErrors)).toBe("outreach_status");
  });

  it("refuses a missing or malformed employer id and career type ids", () => {
    const result = parseEmployerEdit(form({ ...BASE, employer_id: "x", career_types_present: "1", career_types: ["nope"] }));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.fieldErrors.employer_id).toBe("This listing could not be found. Reload the page.");
      expect(result.fieldErrors.career_types).toBe("Choose career types from the list.");
    }
  });
});
