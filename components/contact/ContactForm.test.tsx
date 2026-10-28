// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ContactState } from "./contact-shared";

const send = vi.fn<(prev: ContactState, data: FormData) => Promise<ContactState>>();
vi.mock("@/app/contact/actions", () => ({ sendContactMessage: (prev: ContactState, data: FormData) => send(prev, data) }));

import { ContactForm } from "./ContactForm";

const FILLED = {
  name: "Pat Lee",
  email: "pat@example.com",
  topic: "general",
  privacyRequest: "",
  organization: "",
  message: "Hello",
};

beforeEach(() => {
  send.mockReset();
  window.history.replaceState(null, "", "/contact");
});
afterEach(cleanup);

function submit() {
  fireEvent.submit(screen.getByRole("button", { name: "Send message" }).closest("form")!);
}

describe("ContactForm", () => {
  it("renders labeled fields, the topics, a hidden honeypot and the submit Button", () => {
    const { container } = render(<ContactForm />);
    expect(screen.getByLabelText(/Your name/)).toHaveAttribute("autocomplete", "name");
    expect(screen.getByLabelText(/Email/)).toHaveAttribute("type", "email");
    expect(screen.getByLabelText(/School, company or agency/)).not.toBeRequired();
    expect(screen.getByLabelText(/Message/)).toBeRequired();

    const topic = screen.getByLabelText(/What is this about/) as HTMLSelectElement;
    expect(Array.from(topic.options).map((o) => o.textContent)).toEqual([
      "Choose a topic",
      "General question",
      "Correct a listing",
      "Privacy request about your data",
      "Schools and counselors",
      "Employers and membership",
      "Report a problem with the site",
    ]);
    expect(topic.value).toBe("");

    const honeypot = container.querySelector('input[name="website"]') as HTMLInputElement;
    expect(honeypot).toHaveAttribute("tabindex", "-1");
    expect(honeypot.closest("[aria-hidden=true]")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Send message" })).toHaveAttribute("type", "submit");
    expect(screen.queryByRole("group", { name: /What do you want us to do/ })).toBeNull();
  });

  it("shows the privacy request choices only for the privacy topic, and changes the message help", () => {
    render(<ContactForm />);
    const topic = screen.getByLabelText(/What is this about/);
    fireEvent.change(topic, { target: { value: "privacy" } });
    const group = screen.getByRole("group", { name: /What do you want us to do/ });
    expect(Array.from(group.querySelectorAll("input[type=radio]")).map((r) => (r as HTMLInputElement).value)).toEqual([
      "access",
      "correct",
      "delete",
      "opt_out",
    ]);
    expect(screen.getByText(/paste the results link/)).toBeInTheDocument();

    fireEvent.change(topic, { target: { value: "listing" } });
    expect(screen.queryByRole("group", { name: /What do you want us to do/ })).toBeNull();
    expect(screen.getByText(/Name the employer or the page/)).toBeInTheDocument();
  });

  it("preselects a topic from ?topic= and ignores unknown values", async () => {
    window.history.replaceState(null, "", "/contact?topic=privacy");
    render(<ContactForm />);
    await waitFor(() => expect(screen.getByLabelText(/What is this about/)).toHaveValue("privacy"));
    expect(screen.getByRole("group", { name: /What do you want us to do/ })).toBeInTheDocument();
    cleanup();

    window.history.replaceState(null, "", "/contact?topic=nope");
    render(<ContactForm />);
    expect(screen.getByLabelText(/What is this about/)).toHaveValue("");
  });

  it("sends the form data through the Server Action", async () => {
    send.mockResolvedValue({ status: "success", topic: "general", preview: false });
    render(<ContactForm />);
    fireEvent.change(screen.getByLabelText(/Your name/), { target: { value: "Pat Lee" } });
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: "pat@example.com" } });
    fireEvent.change(screen.getByLabelText(/What is this about/), { target: { value: "general" } });
    fireEvent.change(screen.getByLabelText(/Message/), { target: { value: "Hello" } });
    submit();
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    const data = send.mock.calls[0]![1];
    expect(Object.fromEntries(data.entries())).toMatchObject({ name: "Pat Lee", email: "pat@example.com", topic: "general", message: "Hello", website: "" });
  });

  it("on errors: focuses a summary that links to each field, marks the fields and keeps what was typed", async () => {
    send.mockResolvedValue({
      status: "error",
      fieldErrors: { message: "Write your message.", name: "Enter your name." },
      values: { ...FILLED, name: "", message: "" , email: "pat@example.com" },
    });
    render(<ContactForm />);
    fireEvent.change(screen.getByLabelText(/Email/), { target: { value: "pat@example.com" } });
    submit();

    const summary = await screen.findByRole("alert");
    expect(summary).toHaveTextContent("Fix 2 things and send again:");
    await waitFor(() => expect(summary).toHaveFocus());
    // In field order, not the order the server listed them.
    const links = Array.from(summary.querySelectorAll("a"));
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["Enter your name.", "#contact-name"],
      ["Write your message.", "#contact-message"],
    ]);

    const name = screen.getByLabelText(/Your name/);
    expect(name).toHaveAttribute("aria-invalid", "true");
    expect(name.getAttribute("aria-describedby")).toContain("contact-name-error");
    expect(document.getElementById("contact-name-error")).toHaveTextContent("Enter your name.");
    expect(screen.getByLabelText(/Email/)).toHaveValue("pat@example.com");
    expect(screen.getByLabelText(/Email/)).not.toHaveAttribute("aria-invalid");

    fireEvent.click(links[1]!);
    expect(screen.getByLabelText(/Message/)).toHaveFocus();
  });

  it("shows a privacy request error on the group", async () => {
    send.mockResolvedValue({
      status: "error",
      fieldErrors: { privacyRequest: "Choose what you want us to do with your information." },
      values: { ...FILLED, topic: "privacy" },
    });
    render(<ContactForm />);
    fireEvent.change(screen.getByLabelText(/What is this about/), { target: { value: "privacy" } });
    submit();
    const group = await screen.findByRole("group", { name: /What do you want us to do/ });
    await waitFor(() => expect(group).toHaveAttribute("aria-invalid", "true"));
    expect(group.getAttribute("aria-describedby")).toBe("contact-privacy-request-error");
    fireEvent.click(screen.getByRole("link", { name: "Choose what you want us to do with your information." }));
    expect(screen.getByLabelText("Tell me what you have about me")).toHaveFocus();
  });

  it("shows a form error such as the rate limit", async () => {
    send.mockResolvedValue({ status: "error", fieldErrors: {}, formError: "Too many messages from here. Wait a few minutes and try again.", values: FILLED });
    render(<ContactForm />);
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many messages from here.");
  });

  it("replaces the form with a success Callout and moves focus to it", async () => {
    send.mockResolvedValue({ status: "success", topic: "general", preview: false });
    render(<ContactForm />);
    submit();
    expect(await screen.findByRole("heading", { level: 3, name: "Message sent" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send message" })).toBeNull();
    await waitFor(() => expect(screen.getByRole("status")).toHaveFocus());
  });

  it("says a privacy request was sent, and that a preview stores nothing", async () => {
    send.mockResolvedValueOnce({ status: "success", topic: "privacy", preview: false });
    render(<ContactForm />);
    submit();
    expect(await screen.findByRole("heading", { name: "Request sent" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(/confirm the request/);
    cleanup();

    send.mockResolvedValueOnce({ status: "success", topic: "general", preview: true });
    render(<ContactForm />);
    submit();
    expect(await screen.findByRole("heading", { name: "Message checked" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("This preview does not store messages, so nothing was sent.");
  });
});
