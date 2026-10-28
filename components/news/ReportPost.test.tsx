// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ReportPost } from "./ReportPost";
import { REPORT_HONEYPOT_FIELD, type ReportAction, type ReportState } from "./report-state";

afterEach(cleanup);

const POST_ID = "00000000-0000-4000-8000-000000000101";

function setup(result: ReportState) {
  const calls: FormData[] = [];
  const action: ReportAction = vi.fn(async (_prev, fd) => {
    calls.push(fd);
    return result;
  });
  render(<ReportPost postId={POST_ID} postSlug="now-hiring-2026-10-26" action={action} />);
  return { action, calls };
}

describe("ReportPost", () => {
  it("starts as a small Report control with a confirmation step behind it", async () => {
    setup({ status: "done", message: "Thanks. We will review this post." });
    const summary = screen.getByText("Report this post").closest("summary")!;
    const details = summary.closest("details")!;
    expect(details.open).toBe(false);
    await userEvent.click(summary);
    expect(details.open).toBe(true);
    expect(screen.getByText(/breaks our/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "employer terms" })).toHaveAttribute("href", "/employer-terms");
    expect(screen.getByRole("button", { name: "Send report" })).toBeInTheDocument();
  });

  it("Cancel closes the confirmation and returns focus to Report", async () => {
    setup({ status: "done", message: "x" });
    const summary = screen.getByText("Report this post").closest("summary")!;
    await userEvent.click(summary);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(summary.closest("details")!.open).toBe(false);
    expect(document.activeElement).toBe(summary);
  });

  it("sends the post id, slug and an empty honeypot, then shows the result and moves focus to it", async () => {
    const { calls } = setup({ status: "done", message: "Thanks. We will review this post." });
    await userEvent.click(screen.getByText("Report this post").closest("summary")!);
    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "Send report" }));
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.get("postId")).toBe(POST_ID);
    expect(calls[0]!.get("slug")).toBe("now-hiring-2026-10-26");
    expect(calls[0]!.get(REPORT_HONEYPOT_FIELD)).toBe("");
    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Thanks. We will review this post.");
    expect(screen.queryByText("Report this post")).toBeNull();
    expect(document.activeElement).toBe(status);
  });

  it("keeps the form after an error and shows the message", async () => {
    setup({ status: "error", message: "We could not send your report. Try again in a few minutes." });
    await userEvent.click(screen.getByText("Report this post").closest("summary")!);
    await act(async () => {
      await userEvent.click(screen.getByRole("button", { name: "Send report" }));
    });
    expect(await screen.findByRole("status")).toHaveTextContent("We could not send your report.");
    expect(screen.getByRole("button", { name: "Send report" })).toBeInTheDocument();
  });

  it("hides the honeypot from people and from the tab order", () => {
    setup({ status: "done", message: "" });
    const honeypot = document.querySelector<HTMLInputElement>(`input[name="${REPORT_HONEYPOT_FIELD}"]`)!;
    expect(honeypot.tabIndex).toBe(-1);
    expect(honeypot.closest('[aria-hidden="true"]')).not.toBeNull();
  });
});
