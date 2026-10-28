// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SignInForm, type SignInAction } from "./SignInForm";
import { SIGN_IN_MESSAGES, type SignInState } from "@/lib/auth/sign-in";

afterEach(cleanup);

function setup(result: (formData: FormData) => SignInState) {
  const action = vi.fn<SignInAction>(async (_state, formData) => result(formData));
  render(<SignInForm action={action} next="/dashboard/posts/new" />);
  return { action, user: userEvent.setup() };
}

describe("SignInForm", () => {
  it("labels the email field and posts it with next and an empty honeypot", async () => {
    const { action, user } = setup((fd) => ({ status: "sent", email: String(fd.get("email")) }));
    const input = screen.getByRole("textbox", { name: /Work email/ });
    expect(input).toHaveAttribute("type", "email");
    expect(input).toHaveAttribute("autocomplete", "email");
    await user.type(input, "pat@curri.com");
    await user.click(screen.getByRole("button", { name: "Email me a link" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(1));
    const formData = action.mock.calls[0]![1];
    expect(formData.get("email")).toBe("pat@curri.com");
    expect(formData.get("next")).toBe("/dashboard/posts/new");
    expect(formData.get("website")).toBe("");
  });

  it("shows a field error tied to the input and moves focus there", async () => {
    const { user } = setup((fd) => ({
      status: "invalid",
      email: String(fd.get("email")),
      fieldErrors: { email: SIGN_IN_MESSAGES.emailInvalid },
    }));
    await user.type(screen.getByRole("textbox", { name: /Work email/ }), "pat");
    await user.click(screen.getByRole("button", { name: "Email me a link" }));
    const input = await screen.findByRole("textbox", { name: /Work email/, description: /like name@company\.com/ });
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveValue("pat");
    await waitFor(() => expect(input).toHaveFocus());
  });

  it("replaces the form with a confirmation that takes focus", async () => {
    const { user } = setup((fd) => ({ status: "sent", email: String(fd.get("email")) }));
    await user.type(screen.getByRole("textbox", { name: /Work email/ }), "pat@curri.com");
    await user.click(screen.getByRole("button", { name: "Email me a link" }));
    const heading = await screen.findByRole("heading", { name: "Check your email" });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByText("pat@curri.com")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Use a different email" })).toHaveAttribute(
      "href",
      "/sign-in?next=%2Fdashboard%2Fposts%2Fnew",
    );
  });

  it("announces a send failure as an alert", async () => {
    const { user } = setup((fd) => ({ status: "error", email: String(fd.get("email")), message: SIGN_IN_MESSAGES.sendFailed }));
    await user.type(screen.getByRole("textbox", { name: /Work email/ }), "pat@curri.com");
    await user.click(screen.getByRole("button", { name: "Email me a link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(SIGN_IN_MESSAGES.sendFailed);
  });

  it("explains demo mode and links to the demo dashboard", async () => {
    const { user } = setup((fd) => ({ status: "demo", email: String(fd.get("email")) }));
    await user.type(screen.getByRole("textbox", { name: /Work email/ }), "pat@curri.com");
    await user.click(screen.getByRole("button", { name: "Email me a link" }));
    expect(await screen.findByText(SIGN_IN_MESSAGES.demo, { exact: false })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the demo dashboard" })).toHaveAttribute("href", "/dashboard");
  });
});
