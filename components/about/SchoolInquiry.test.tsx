// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { SchoolInquiryState } from "./school-inquiry-shared";

const submit = vi.fn<(prev: SchoolInquiryState, data: FormData) => Promise<SchoolInquiryState>>();
vi.mock("@/app/about/schools/actions", () => ({
  submitSchoolInquiry: (prev: SchoolInquiryState, data: FormData) => submit(prev, data),
}));
const track = vi.fn();
vi.mock("@/lib/analytics", () => ({ track: (...args: unknown[]) => track(...args) }));

import { SchoolInquiry } from "./SchoolInquiry";

beforeEach(() => {
  submit.mockReset();
  track.mockReset();
});
afterEach(cleanup);

function openForm() {
  const toggle = screen.getByRole("button", { name: "Bring VC Careers to your school" });
  fireEvent.click(toggle);
  return toggle;
}

function fill(values: Partial<Record<string, string>>) {
  const labels: Record<string, RegExp> = {
    name: /Your name/,
    organization: /School or organization/,
    role: /Your role/,
    email: /Email/,
    message: /Message/,
  };
  for (const [field, value] of Object.entries(values)) {
    fireEvent.change(screen.getByLabelText(labels[field]!), { target: { value } });
  }
}

describe("SchoolInquiry", () => {
  it("starts closed, then the Button opens the form and moves focus to the first field", async () => {
    render(<SchoolInquiry secondary={<p>The County proposal is being written.</p>} />);
    const toggle = screen.getByRole("button", { name: "Bring VC Careers to your school" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    expect(panel).not.toBeVisible();
    expect(screen.getByText("The County proposal is being written.")).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(panel).toBeVisible();
    await waitFor(() => expect(screen.getByLabelText(/Your name/)).toHaveFocus());
    expect(screen.getByRole("form", { name: "Tell us about your school" })).toBeInTheDocument();
    for (const label of [/Your name/, /School or organization/, /Email/, /Message/]) {
      expect(screen.getByLabelText(label)).toBeRequired();
    }
    expect(screen.getByLabelText(/Your role/)).not.toBeRequired();
    expect(screen.getByLabelText(/Email/)).toHaveAttribute("type", "email");
    // The honeypot is out of the tab order and hidden from assistive tech.
    const honeypot = document.querySelector<HTMLInputElement>('input[name="website"]')!;
    expect(honeypot.tabIndex).toBe(-1);
    expect(honeypot.closest("[aria-hidden=true]")).not.toBeNull();
  });

  it("shows each field error under its field, linked with aria-describedby, and focuses the first", async () => {
    submit.mockResolvedValue({
      status: "error",
      fieldErrors: { email: "Enter an email address like name@example.com.", message: "Tell us a little about your school or what you need." },
    });
    render(<SchoolInquiry />);
    openForm();
    fill({ name: "Pat Lee", organization: "Oxnard High School", email: "pat" });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    const email = screen.getByLabelText(/Email/);
    await waitFor(() => expect(email).toHaveAttribute("aria-invalid", "true"));
    expect(email).toHaveAccessibleDescription("Enter an email address like name@example.com.");
    expect(screen.getByLabelText(/Message/)).toHaveAttribute("aria-invalid", "true");
    await waitFor(() => expect(email).toHaveFocus());
    // What the visitor typed is kept.
    expect(screen.getByLabelText(/Your name/)).toHaveValue("Pat Lee");
    expect(email).toHaveValue("pat");
    expect(track).not.toHaveBeenCalled();
  });

  it("replaces the form with a success Callout, focuses it and tracks school_inquiry with no properties", async () => {
    submit.mockResolvedValue({ status: "success" });
    render(<SchoolInquiry />);
    openForm();
    fill({ name: "Pat Lee", organization: "Oxnard High School", email: "pat@example.org", message: "Hello" });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Thanks. We got your message.");
    expect(screen.queryByRole("form")).toBeNull();
    await waitFor(() => expect(status).toHaveFocus());
    expect(track).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith("school_inquiry", {});

    const sent = submit.mock.calls[0]![1];
    expect(sent.get("email")).toBe("pat@example.org");
    expect(sent.get("website")).toBe("");
  });

  it("says plainly when a preview (no database) stored and sent nothing", async () => {
    submit.mockResolvedValue({ status: "success", preview: true });
    render(<SchoolInquiry />);
    openForm();
    fill({ name: "Pat Lee", organization: "Oxnard High School", email: "pat@example.org", message: "Hello" });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Message checked");
    expect(status).toHaveTextContent("This preview does not store messages, so nothing was sent.");
    expect(status).not.toHaveTextContent("Thanks. We got your message.");
  });

  it("marks the toggle and panel for the no-JavaScript styles (the panel shows, the toggle hides)", () => {
    render(<SchoolInquiry />);
    expect(screen.getByRole("button", { name: "Bring VC Careers to your school" })).toHaveAttribute("data-nojs-hide");
    expect(screen.getByTestId("school-inquiry-panel")).toHaveAttribute("data-nojs-show");
  });

  it("shows a form-level error as an alert", async () => {
    submit.mockResolvedValue({ status: "error", fieldErrors: {}, formError: "Too many tries from here. Wait a few minutes and try again." });
    render(<SchoolInquiry />);
    openForm();
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many tries from here.");
  });
});
