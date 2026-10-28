import { describe, expect, it } from "vitest";
import { isHoneypotFilled, parseSchoolInquiry, schoolInquiryNotice } from "./school-inquiry";
import { SCHOOL_INQUIRY_HONEYPOT, SCHOOL_INQUIRY_MAX } from "./school-inquiry-shared";

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [k, v] of Object.entries(fields)) data.set(k, v);
  return data;
}

const VALID = {
  name: "  Pat   Lee ",
  organization: "Oxnard High School",
  role: "Counselor",
  email: " Pat.Lee@Example.ORG ",
  message: "We would like to try this with our juniors.\n\n\n\nThanks.",
};

describe("parseSchoolInquiry", () => {
  it("accepts a full inquiry, trims it and lowercases the email", () => {
    const result = parseSchoolInquiry(form(VALID));
    expect(result).toEqual({
      ok: true,
      data: {
        name: "Pat Lee",
        organization: "Oxnard High School",
        role: "Counselor",
        email: "pat.lee@example.org",
        message: "We would like to try this with our juniors.\n\nThanks.",
      },
    });
  });

  it("stores a blank role as null (school_inquiries.role is nullable)", () => {
    const result = parseSchoolInquiry(form({ ...VALID, role: "   " }));
    expect(result.ok && result.data.role).toBeNull();
  });

  it("says what to fix for every missing required field", () => {
    const result = parseSchoolInquiry(form({}));
    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        name: "Enter your name.",
        organization: "Enter your school, district or organization.",
        email: "Enter an email address like name@example.com.",
        message: "Tell us a little about your school or what you need.",
      },
    });
  });

  it("rejects an email without an @ or a domain", () => {
    for (const email of ["pat", "pat@", "pat@example", "pat @example.org"]) {
      const result = parseSchoolInquiry(form({ ...VALID, email }));
      expect(result.ok, email).toBe(false);
      if (!result.ok) expect(result.fieldErrors).toEqual({ email: "Enter an email address like name@example.com." });
    }
  });

  it("rejects values over each field's limit", () => {
    const result = parseSchoolInquiry(
      form({
        ...VALID,
        name: "a".repeat(SCHOOL_INQUIRY_MAX.name + 1),
        role: "r".repeat(SCHOOL_INQUIRY_MAX.role + 1),
        message: "m".repeat(SCHOOL_INQUIRY_MAX.message + 1),
      }),
    );
    expect(result).toEqual({
      ok: false,
      fieldErrors: {
        name: "Keep your name under 120 characters.",
        role: "Keep your role under 120 characters.",
        message: "Keep your message under 2,000 characters.",
      },
    });
  });

  it("turns control characters into spaces", () => {
    const result = parseSchoolInquiry(form({ ...VALID, name: "Pat\u0000Lee", message: "Line one\u0007\nLine two" }));
    expect(result.ok && result.data.name).toBe("Pat Lee");
    expect(result.ok && result.data.message).toBe("Line one \nLine two");
  });
});

describe("isHoneypotFilled", () => {
  it("is false when the hidden field is empty or absent", () => {
    expect(isHoneypotFilled(form({}))).toBe(false);
    expect(isHoneypotFilled(form({ [SCHOOL_INQUIRY_HONEYPOT]: "  " }))).toBe(false);
  });

  it("is true when a bot fills it", () => {
    expect(isHoneypotFilled(form({ [SCHOOL_INQUIRY_HONEYPOT]: "https://spam.example" }))).toBe(true);
  });
});

describe("schoolInquiryNotice", () => {
  it("gives admin everything needed to reply", () => {
    const result = parseSchoolInquiry(form({ ...VALID, role: "" }));
    if (!result.ok) throw new Error("expected a valid inquiry");
    const notice = schoolInquiryNotice(result.data);
    expect(notice.subject).toBe("School inquiry: Oxnard High School");
    expect(notice.text).toContain("Name: Pat Lee");
    expect(notice.text).toContain("Role: (not given)");
    expect(notice.text).toContain("Email: pat.lee@example.org");
    expect(notice.text).toContain("We would like to try this with our juniors.");
  });
});
