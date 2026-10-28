import { describe, expect, it } from "vitest";
import { contactAdminEmail, formatStoredMessage, multiLine, oneLine, validateContactForm } from "./contact-schema";
import { CONTACT_FIELD_ORDER, CONTACT_FIELD_IDS, CONTACT_TOPICS, EMPTY_CONTACT_VALUES, TOPIC_HELP } from "./contact-shared";

describe("contact-schema", () => {
  it("cleans one-line and multi-line text", () => {
    expect(oneLine("  Pat\u0000\n  Lee\t ")).toBe("Pat Lee");
    expect(multiLine("\r\n Line one\r\nLine two\u0007\n\n")).toBe("Line one\nLine two");
  });

  it("returns a clean message: lowercased email, null organization, no request outside privacy", () => {
    const result = validateContactForm({
      ...EMPTY_CONTACT_VALUES,
      name: " Pat  Lee ",
      email: " PAT@Example.COM ",
      topic: "schools",
      privacyRequest: "delete",
      message: " Hi ",
    });
    expect(result).toEqual({
      ok: true,
      data: { name: "Pat Lee", email: "pat@example.com", topic: "schools", privacyRequest: null, organization: null, message: "Hi" },
    });
  });

  it("formats the stored message with the topic first", () => {
    expect(formatStoredMessage({ topic: "problem", privacyRequest: null, message: "The map is blank." })).toBe(
      "Topic: Report a problem with the site\n\nThe map is blank.",
    );
    expect(formatStoredMessage({ topic: "privacy", privacyRequest: "access", message: "Please." })).toBe(
      "Topic: Privacy request about your data\nRequest: Tell me what you have about me\n\nPlease.",
    );
  });

  it("keeps the sender out of the admin email subject", () => {
    const email = contactAdminEmail({
      name: "Pat Lee",
      email: "pat@example.com",
      topic: "employers",
      privacyRequest: null,
      organization: null,
      message: "Free listing for the library?",
    });
    expect(email.subject).toBe("Contact form: Employers and membership");
    expect(email.subject).not.toMatch(/Pat|example/);
    expect(email.text).toContain("Organization: not given");
  });

  it("has help text for every topic and an id for every field", () => {
    for (const topic of CONTACT_TOPICS) expect(TOPIC_HELP[topic.value]).toMatch(/\.$/);
    for (const field of CONTACT_FIELD_ORDER) expect(CONTACT_FIELD_IDS[field]).toMatch(/^contact-[a-z-]+$/);
  });
});
