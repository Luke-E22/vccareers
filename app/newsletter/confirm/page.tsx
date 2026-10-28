import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Band } from "@/components/layout/Band";
import { Button } from "@/components/ui/Button";
import { pageMetadata } from "@/lib/seo/metadata";
import { confirmNewsletter } from "./actions";
import { checkConfirmToken, confirmedPath } from "./confirm";

/**
 * The link in the confirmation email (SPEC 13.6 double opt-in). Opening it only checks the token;
 * the sign-up is confirmed when the person presses Confirm (a POST through confirmNewsletter), so
 * an email security scanner that opens the link confirms nobody. A bad, expired or unusable token
 * goes straight to /newsletter/confirmed with a status the page explains.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  ...pageMetadata({
    title: "Confirm your sign-up",
    description: "Confirm your VC Careers newsletter sign-up.",
    path: "/newsletter/confirm",
    noindex: true,
  }),
  // The token is in this page's URL: keep it out of the Referer of anything the page loads or links to.
  referrer: "no-referrer",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function NewsletterConfirmPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const raw = (await searchParams).token;
  const token = Array.isArray(raw) ? raw[0] : raw;
  const check = await checkConfirmToken(token);
  if (check !== "valid") redirect(confirmedPath(check));

  return (
    <Band size="quiz" aria-labelledby="confirm-heading" containerClassName="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <h1 id="confirm-heading" className="type-h1 text-ink">
          Confirm your <span className="vcc-highlight">sign-up</span>
        </h1>
        <p className="type-body-lg text-ink-muted">
          Press the button to get VC Careers news at this address. If you didn&rsquo;t ask for this, close this page and we
          won&rsquo;t email you again.
        </p>
      </div>
      <form action={confirmNewsletter}>
        <input type="hidden" name="token" value={token} />
        <Button type="submit" variant="primary">
          Confirm sign-up
        </Button>
      </form>
    </Band>
  );
}
