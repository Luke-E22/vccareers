import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const check = vi.hoisted(() => ({ result: "valid" as "valid" | "expired" | "invalid" | "unavailable" }));

vi.mock("server-only", () => ({}));
vi.mock("./confirm", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./confirm")>();
  return { ...actual, checkConfirmToken: vi.fn(async () => check.result) };
});
vi.mock("./actions", () => ({ confirmNewsletter: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((url: string) => {
    throw Object.assign(new Error("NEXT_REDIRECT"), { url });
  }),
}));

import NewsletterConfirmPage, { metadata } from "./page";

const TOKEN = "v1.payload.signature";

async function open(token: string | string[] | undefined) {
  return NewsletterConfirmPage({ searchParams: Promise.resolve({ token }) });
}

beforeEach(() => {
  check.result = "valid";
});

describe("/newsletter/confirm", () => {
  it("shows a Confirm button that posts the token, and confirms nothing on open", async () => {
    const html = renderToStaticMarkup(await open(TOKEN));
    expect(html).toContain("Confirm your <span class=\"vcc-highlight\">sign-up</span>");
    expect(html).toMatch(/<input type="hidden" name="token" value="v1\.payload\.signature"\/>/);
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*>.*Confirm sign-up/);
    expect(html.match(/vcc-highlight/g)).toHaveLength(1);
    // The copy has no exclamation points. React's form replay <script> (it has "!" in its code) is not copy.
    expect(html.replace(/<script[\s\S]*?<\/script>/g, "")).not.toContain("!");
  });

  it("sends a bad, expired or unusable link to the page that explains it", async () => {
    for (const status of ["expired", "invalid", "unavailable"] as const) {
      check.result = status;
      await expect(open(TOKEN)).rejects.toMatchObject({ url: `/newsletter/confirmed?status=${status}` });
    }
  });

  it("is noindex and sends no referrer, so the token stays on this page", () => {
    expect(metadata.robots).toMatchObject({ index: false });
    expect(metadata.referrer).toBe("no-referrer");
  });
});
