// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { NewsletterState } from "@/lib/newsletter-shared";

const subscribe = vi.fn<(prev: NewsletterState, data: FormData) => Promise<NewsletterState>>();
vi.mock("@/app/newsletter/actions", () => ({ subscribeToNewsletter: (prev: NewsletterState, data: FormData) => subscribe(prev, data) }));
const track = vi.fn();
vi.mock("@/lib/analytics", () => ({ track: (...args: unknown[]) => track(...args) }));

import { NewsletterForm } from "./NewsletterForm";

beforeEach(() => {
  subscribe.mockReset();
  track.mockReset();
});
afterEach(cleanup);

describe("NewsletterForm", () => {
  it("renders the heading, the five audience filter Tags and an email field with its Button", () => {
    render(<NewsletterForm defaultAudience="college" />);
    expect(screen.getByRole("heading", { level: 3, name: "Get local career news" })).toBeInTheDocument();
    const group = screen.getByRole("group", { name: "I am in" });
    const tags = Array.from(group.querySelectorAll("button"));
    expect(tags.map((t) => t.textContent)).toEqual(["High school", "College", "Early career", "Parent or counselor", "Employer"]);
    expect(screen.getByRole("button", { name: "College" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText(/Email/)).toHaveAttribute("type", "email");
    expect(screen.getByRole("button", { name: "Sign up" })).toHaveAttribute("type", "submit");
  });

  it("presses one audience at a time and can clear it", () => {
    const { container } = render(<NewsletterForm />);
    const hidden = () => (container.querySelector('input[name="audience"]') as HTMLInputElement).value;
    fireEvent.click(screen.getByRole("button", { name: "Parent or counselor" }));
    expect(hidden()).toBe("parent_counselor");
    fireEvent.click(screen.getByRole("button", { name: "Employer" }));
    expect(screen.getByRole("button", { name: "Parent or counselor" })).toHaveAttribute("aria-pressed", "false");
    expect(hidden()).toBe("employer");
    fireEvent.click(screen.getByRole("button", { name: "Employer" }));
    expect(hidden()).toBe("");
  });

  it("keeps the honeypot out of the tab order and hidden from assistive tech", () => {
    const { container } = render(<NewsletterForm />);
    const trap = container.querySelector('input[name="website"]') as HTMLInputElement;
    expect(trap).toHaveAttribute("tabindex", "-1");
    expect(trap.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it("replaces the form with a success Callout that never shows the email", async () => {
    subscribe.mockResolvedValue({ status: "success", audience: "high_school", stored: true });
    const { container } = render(<NewsletterForm defaultAudience="high_school" />);
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: "pat@example.com" } });
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    await waitFor(() => expect(screen.getByRole("heading", { name: "Check your email" })).toBeInTheDocument());
    expect(container.querySelector("form")).toBeNull();
    expect(container.textContent).not.toContain("pat@example.com");
    const sent = subscribe.mock.calls[0]![1];
    expect(sent.get("email")).toBe("pat@example.com");
    expect(sent.get("audience")).toBe("high_school");
    expect(sent.get("source")).toBe("quiz_results");
    expect(track).toHaveBeenCalledWith("newsletter_subscribe", { audience: "high_school" });
    expect(JSON.stringify(track.mock.calls)).not.toContain("@");
  });

  it("shows the field error and keeps what was typed", async () => {
    subscribe.mockResolvedValue({ status: "error", fieldError: "Enter an email address like name@example.com." });
    const { container } = render(<NewsletterForm />);
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: "pat@" } });
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    await waitFor(() => expect(screen.getByText("Enter an email address like name@example.com.")).toBeInTheDocument());
    expect(screen.getByLabelText(/Email/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/Email/)).toHaveValue("pat@");
    expect(track).not.toHaveBeenCalled();
  });
});
