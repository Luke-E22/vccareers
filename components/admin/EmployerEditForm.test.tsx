// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { EmployerEditForm, type EmployerEditAction } from "./EmployerEditForm";
import { AdminNav } from "./AdminNav";
import type { AdminEmployer, CareerTypeOption } from "@/lib/admin/types";

const nav = vi.hoisted(() => ({ pathname: "/admin/employers/import" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));

afterEach(cleanup);

const CAREER_TYPES: CareerTypeOption[] = Array.from({ length: 12 }, (_, i) => ({
  id: `00000000-0000-4000-8000-0000000000${String(i + 10)}`,
  slug: `type-${i + 1}`,
  title: `Type ${String(i + 1).padStart(2, "0")}`,
}));

const EMPLOYER: AdminEmployer = {
  id: "00000000-0000-4000-8000-000000000001",
  slug: "example-co",
  name: "Example Co",
  website: null,
  careers_url: null,
  industry_slug: null,
  industry_name: null,
  sector: null,
  size: null,
  hq_city: "Oxnard",
  cities: ["Oxnard"],
  region: ["west"],
  summary: null,
  description: null,
  logo_url: null,
  status: "basic",
  published: true,
  claimed_at: null,
  claim_pending: false,
  claim_requested_email: null,
  email_domain: null,
  source: null,
  source_url: null,
  outreach_status: "contacted",
  contact_name: "Pat Example",
  contact_title: null,
  contact_email: null,
  contact_phone: null,
  last_contacted_at: "2026-10-20T07:00:00.000Z",
  next_followup_at: null,
  outreach_notes: null,
  priority: 1,
  career_type_slugs: ["type-1", "type-2"],
  career_type_titles: ["Type 01", "Type 02"],
  created_at: null,
  updated_at: null,
};

function setup(result: Awaited<ReturnType<EmployerEditAction>>, over: Partial<AdminEmployer> = {}, hasLiveMembership = false) {
  const action = vi.fn<EmployerEditAction>(async () => result);
  render(<EmployerEditForm employer={{ ...EMPLOYER, ...over }} careerTypes={CAREER_TYPES} hasLiveMembership={hasLiveMembership} action={action} />);
  return { action, user: userEvent.setup() };
}

describe("EmployerEditForm", () => {
  it("fills the fields from the employer and lets admin pick more than 10 career types", async () => {
    const { action, user } = setup({ status: "success", message: "Saved.", fieldErrors: {} });
    expect(screen.getByRole("combobox", { name: "Outreach status" })).toHaveValue("contacted");
    expect(screen.getByRole("textbox", { name: "Contact name" })).toHaveValue("Pat Example");
    expect(screen.getByLabelText("Last contacted")).toHaveValue("2026-10-20");
    expect(screen.getByRole("checkbox", { name: "Published in the directory" })).toBeChecked();
    expect(screen.getByText("2 career types chosen.")).toBeInTheDocument();
    for (let i = 3; i <= 12; i++) await user.click(screen.getByRole("checkbox", { name: `Type ${String(i).padStart(2, "0")}` }));
    expect(screen.getByText("12 career types chosen.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    const data = action.mock.calls[0]![1];
    expect(data.get("employer_id")).toBe(EMPLOYER.id);
    expect(data.get("career_types_present")).toBe("1");
    expect(data.getAll("career_types")).toHaveLength(12);
    expect(data.get("published")).toBe("on");
    expect(await screen.findByRole("status")).toHaveTextContent("Saved.");
  });

  it("keeps member unavailable without a live membership, and offers it with one", () => {
    setup({ status: "idle", message: null, fieldErrors: {} });
    const status = () => within(screen.getByRole("combobox", { name: "Status" }));
    expect(status().getByRole("option", { name: "Member (needs a live membership)" })).toBeDisabled();
    cleanup();
    setup({ status: "idle", message: null, fieldErrors: {} }, {}, true);
    expect(status().getByRole("option", { name: "Member" })).not.toBeDisabled();
  });

  it("shows field errors under their fields, keeps what was typed and focuses the first one", async () => {
    const { user } = setup({ status: "error", message: "Check the fields marked below, then save again.", fieldErrors: { contact_email: "Enter an email address like name@example.com, or leave it blank." } });
    const email = screen.getByRole("textbox", { name: "Contact email" });
    await user.type(email, "not-an-email");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Check the fields marked below");
    await waitFor(() => expect(email).toHaveFocus());
    expect(email).toHaveAttribute("aria-invalid", "true");
    expect(email).toHaveValue("not-an-email");
    expect(email).toHaveAccessibleDescription(/Enter an email address/);
  });
});

describe("AdminNav", () => {
  it("links every section and marks the current one", () => {
    render(<AdminNav />);
    const links = screen.getAllByRole("link").map((a) => a.textContent);
    expect(links).toEqual(["Overview", "Employers", "Claims", "Memberships", "Featured", "News", "Quiz stats", "School codes", "Inquiries", "Public careers review"]);
    expect(screen.getByRole("link", { name: "Employers" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Overview" })).not.toHaveAttribute("aria-current");
  });

  it("marks Overview on /admin", () => {
    nav.pathname = "/admin";
    render(<AdminNav />);
    expect(screen.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
  });
});
