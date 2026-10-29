// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";

vi.mock("server-only", () => ({}));

import { LegalPage, type LegalSection } from "./LegalPage";
import { privacySections } from "./privacy-content";
import { termsSections } from "./terms-content";
import { employerTermsSections } from "./employer-terms-content";
import { EMPLOYER_TERMS_LAST_UPDATED, PRIVACY_LAST_UPDATED, TERMS_LAST_UPDATED, formatLegalDate, operatorLegalName } from "./entity";
import { SCHOOL_COOKIE, SCHOOL_COOKIE_MAX_AGE } from "@/lib/quiz/school-code";
import { EMPLOYER_HINT_COOKIE, EMPLOYER_HINT_MAX_AGE } from "@/lib/auth/config";
import { QUIZ_STORAGE_KEY } from "@/components/quiz/progress-storage";
import { CONFIRM_TOKEN_TTL_SECONDS } from "@/lib/newsletter";
import { GRACE_DAYS, REMINDER_DAYS } from "@/lib/billing/webhooks";
import { TIERS } from "@/lib/billing/tiers";
import { REPORT_HIDE_THRESHOLD } from "@/lib/data/news";
import { CAREER_TYPES_MAX, DESCRIPTION_MAX, LOGO_MAX_BYTES, LOGO_MIN_PX, SUMMARY_MAX } from "@/components/join/listing-schema";
import { BODY_MAX, EXCERPT_MAX, TITLE_MAX } from "@/app/dashboard/_lib/post-rules";
import { addOnTierList } from "@/components/join/join-model";

afterEach(cleanup);

const DAY = 24 * 60 * 60;

const docs = [
  { name: "privacy", sections: privacySections({ featuredInSchoolSessions: true, analytics: "plausible" }), lastUpdated: PRIVACY_LAST_UPDATED },
  { name: "privacy without analytics", sections: privacySections({ featuredInSchoolSessions: true, analytics: null }), lastUpdated: PRIVACY_LAST_UPDATED },
  { name: "terms", sections: termsSections(), lastUpdated: TERMS_LAST_UPDATED },
  {
    name: "employer terms",
    sections: employerTermsSections({ featuredInSchoolSessions: true }),
    lastUpdated: EMPLOYER_TERMS_LAST_UPDATED,
  },
];

function renderDoc(sections: LegalSection[], lastUpdated = "2026-10-28") {
  return render(
    <LegalPage
      title={
        <>
          Test page, <span className="vcc-highlight">in plain words</span>
        </>
      }
      intro="Intro line."
      lastUpdated={lastUpdated}
      sections={sections}
    />,
  );
}

function sectionText(sections: LegalSection[], id: string): string {
  const { container, unmount } = renderDoc(sections);
  const text = container.querySelector(`section#${id}`)?.textContent ?? "";
  unmount();
  return text.replace(/\s+/g, " ");
}

describe.each(docs)("$name", ({ sections, lastUpdated }) => {
  it("has unique slug ids and a title for every section", () => {
    const ids = sections.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of sections) {
      expect(s.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(s.title).toMatch(/^[A-Z][^A-Z]*/); // sentence case starts with a capital
    }
    expect(ids.at(-1)).toBe("contact");
  });

  it("renders one h1, the Last updated line, and a table of contents whose anchors all land", () => {
    const { container } = renderDoc(sections, lastUpdated);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByText(/^Last updated/)).toHaveTextContent(`Last updated ${formatLegalDate(lastUpdated)}`);
    expect(container.querySelector("time")).toHaveAttribute("dateTime", lastUpdated);

    const toc = screen.getByRole("navigation", { name: "On this page" });
    const links = within(toc).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(sections.map((s) => `#${s.id}`));
    for (const [i, s] of sections.entries()) {
      expect(links[i]).toHaveTextContent(s.title);
      const target = container.querySelector(`#${s.id}`);
      expect(target?.tagName).toBe("SECTION");
      expect(within(target as HTMLElement).getByRole("heading", { level: 2, name: s.title })).toBeInTheDocument();
      expect(target).toHaveAttribute("aria-labelledby", `${s.id}-title`);
    }
  });

  it("shows no [CONFIRM] marker, no exclamation point and one highlight", () => {
    const { container } = renderDoc(sections);
    const text = container.textContent ?? "";
    expect(text).not.toMatch(/\[CONFIRM|CONFIRM:|TODO|lorem ipsum/);
    expect(text).not.toContain("!");
    expect(container.querySelectorAll(".vcc-highlight")).toHaveLength(1);
  });

  it("names the operator neutrally until the legal entity is confirmed", () => {
    expect(operatorLegalName()).toBe("VC Careers");
  });
});

describe("privacy policy", () => {
  const sections = privacySections({ featuredInSchoolSessions: true, analytics: "plausible" });
  const noAnalytics = privacySections({ featuredInSchoolSessions: true, analytics: null });

  it("puts students first", () => {
    expect(sections.map((s) => s.id).slice(0, 4)).toEqual(["short-version", "quiz", "school-codes", "students"]);
    for (const id of ["newsletter", "forms", "employers", "analytics", "cookies", "sharing", "retention", "your-rights", "changes", "contact"]) {
      expect(sections.some((s) => s.id === id), id).toBe(true);
    }
  });

  it("says what the quiz saves and what it never saves", () => {
    const text = sectionText(sections, "quiz");
    expect(text).toMatch(/your answers to the 40 questions/);
    expect(text).toMatch(/We do not save your name, your email, your IP address/);
    expect(text).toMatch(/Anyone who has the link can open your results/);
  });

  it("lists every cookie and storage key with the lifetimes the code sets", () => {
    const text = sectionText(sections, "cookies");
    expect(text).toContain(SCHOOL_COOKIE);
    expect(text).toContain(`${SCHOOL_COOKIE_MAX_AGE / DAY} days`);
    expect(text).toContain(EMPLOYER_HINT_COOKIE);
    expect(text).toContain(`${EMPLOYER_HINT_MAX_AGE / DAY} days`);
    expect(text).toContain(QUIZ_STORAGE_KEY);
    expect(text).toContain("vcc-checkout-complete");
    expect(sectionText(sections, "school-codes")).toContain(`${SCHOOL_COOKIE_MAX_AGE / DAY} days`);
  });

  it("matches the newsletter's confirmation link lifetime", () => {
    expect(sectionText(sections, "newsletter")).toContain(`after ${CONFIRM_TOKEN_TTL_SECONDS / DAY} days`);
  });

  it("explains CCPA rights and sends requests to the contact form's privacy topic", () => {
    const { container } = renderDoc(sections);
    const rights = container.querySelector("section#your-rights") as HTMLElement;
    expect(rights).toHaveTextContent(/California Consumer Privacy Act/);
    expect(within(rights).getByRole("link", { name: "contact form" })).toHaveAttribute("href", "/contact?topic=privacy");
    expect(rights).toHaveTextContent(/send us the results link/);
  });

  it("says we do not sell or share, and names the service providers", () => {
    const text = sectionText(sections, "sharing");
    expect(text).toMatch(/We do not sell your personal information/);
    for (const name of ["Netlify", "Supabase", "Stripe", "Resend", "Plausible"]) expect(text).toContain(name);
    expect(text).toMatch(/Netlify hosts the website/);
    expect(text).toMatch(/Like any web host, Netlify and Supabase see the internet address/);
  });

  it("never names Vercel, which no longer hosts or measures anything", () => {
    for (const doc of [sections, noAnalytics]) {
      const { container, unmount } = renderDoc(doc);
      expect(container.textContent).not.toMatch(/Vercel/);
      unmount();
    }
  });

  it("names Plausible and says it is cookieless only when Plausible runs", () => {
    const on = sectionText(sections, "analytics");
    expect(on).toMatch(/We use Plausible Analytics/);
    expect(on).toMatch(/It does not use cookies/);
    expect(on).toMatch(/Nothing is sent from the employer dashboard or the admin pages/);
    expect(on).toMatch(/A search sends how long it was and how many results it found, not what you typed/);

    const off = sectionText(noAnalytics, "analytics");
    expect(off).toMatch(/We do not use an analytics service on this site right now/);
    expect(off).toMatch(/does not use cookies/);
    expect(off).not.toMatch(/Plausible/);
    expect(off).toMatch(/how many quizzes are started each day/);
    expect(sectionText(noAnalytics, "sharing")).not.toMatch(/Plausible/);
  });

  it("follows FEATURED_IN_SCHOOL_SESSIONS", () => {
    expect(sectionText(sections, "school-codes")).toMatch(/follow the same Featured employer rules/);
    const off = privacySections({ featuredInSchoolSessions: false, analytics: null });
    expect(sectionText(off, "school-codes")).toMatch(/shows only when it is the one featured employer that fits/);
  });
});

describe("employer terms", () => {
  const sections = employerTermsSections({ featuredInSchoolSessions: true });

  it("quotes the posting cadence of every tier and no rollover", () => {
    const text = sectionText(sections, "membership");
    for (const tier of TIERS) expect(text).toContain(`${tier.name}: ${tier.cadenceLine}`);
    expect(text).toMatch(/does not carry over/);
    expect(text).toMatch(/weeks start on Monday/);
  });

  it("quotes the lapse grace and reminder the billing code uses", () => {
    expect(GRACE_DAYS).toBe(14);
    expect(sectionText(sections, "lapse")).toContain(`plus ${GRACE_DAYS} days of grace`);
    expect(sectionText(sections, "payment")).toContain(`${REMINDER_DAYS} days before a period ends`);
  });

  it("quotes the listing and post limits the editors enforce", () => {
    const listing = sectionText(sections, "listings");
    expect(listing).toContain(`under ${SUMMARY_MAX + 1} characters`);
    expect(listing).toContain(`up to ${DESCRIPTION_MAX.toLocaleString("en-US")} characters`);
    expect(listing).toContain(`up to ${CAREER_TYPES_MAX} career types`);
    expect(listing).toContain(`up to ${LOGO_MAX_BYTES / 1_048_576} MB`);
    expect(listing).toContain(`${LOGO_MIN_PX} by ${LOGO_MIN_PX} pixels`);

    const posting = sectionText(sections, "posting-rules");
    expect(posting).toContain(`title under ${TITLE_MAX + 1} characters`);
    expect(posting).toContain(`summary under ${EXCERPT_MAX + 1}`);
    expect(posting).toContain(`up to ${BODY_MAX.toLocaleString("en-US")} characters`);
    for (const rule of ["discriminatory language", "multi-level marketing", "unpaid “internships”"]) expect(posting).toContain(rule);
  });

  it("quotes the report threshold that hides a post", () => {
    expect(REPORT_HIDE_THRESHOLD).toBe(3);
    expect(sectionText(sections, "moderation")).toMatch(/three reports, it is hidden/);
  });

  it("describes the featured fit gate, the label and the add-on tiers", () => {
    const text = sectionText(sections, "featured");
    expect(text).toContain("Featured employer");
    expect(text).toContain("top five career types");
    expect(text).toContain("never has more than one featured employer");
    expect(text).toContain(`an add-on for ${addOnTierList()} members`);
    expect(sectionText(employerTermsSections({ featuredInSchoolSessions: false }), "featured")).toMatch(
      /only when you are the one featured employer that fits/,
    );
  });
});

describe("terms of use", () => {
  it("says the quiz is guidance and paid placement is labeled", () => {
    const sections = termsSections();
    expect(sectionText(sections, "quiz-guidance")).toMatch(/not career, school, legal or money advice/);
    expect(sectionText(sections, "featured")).toContain("Featured employer");
    expect(sectionText(sections, "numbers")).toMatch(/county medians/);
  });
});

describe("formatLegalDate", () => {
  it("reads the ISO date as a calendar date", () => {
    expect(formatLegalDate("2026-10-28")).toBe("October 28, 2026");
    expect(formatLegalDate("2027-01-01")).toBe("January 1, 2027");
    expect(() => formatLegalDate("10/28/2026")).toThrow();
  });
});
