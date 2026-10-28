import type { Metadata } from "next";
import { CircleAlert, CircleCheck } from "lucide-react";
import { Band } from "@/components/layout/Band";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { pageMetadata } from "@/lib/seo/metadata";

/** Where /newsletter/confirm lands (SPEC 13.6). Says what happened and what to do next. */
export const metadata: Metadata = pageMetadata({
  title: "Newsletter sign-up",
  description: "Confirm your VC Careers newsletter sign-up.",
  path: "/newsletter/confirmed",
  noindex: true,
});

type Status = "confirmed" | "expired" | "invalid" | "unavailable";

const COPY: Record<Status, { heading: string; title: string; body: string }> = {
  confirmed: {
    heading: "You're on the list",
    title: "Sign-up confirmed",
    body: "Thanks for confirming. We'll send VC Careers news to this address.",
  },
  expired: {
    heading: "This link has expired",
    title: "Sign up again",
    body: "Confirmation links work for 7 days. Sign up again from your quiz results and we'll send a new link.",
  },
  invalid: {
    heading: "We couldn't confirm this link",
    title: "Sign up again",
    body: "The link may be cut off or already used. Sign up again from your quiz results and we'll send a new one.",
  },
  unavailable: {
    heading: "We couldn't confirm this right now",
    title: "Try again later",
    body: "Something on our side is not working. Open the link from your email again in a little while.",
  },
};

function toStatus(value: string | string[] | undefined): Status {
  return value === "confirmed" || value === "expired" || value === "invalid" ? value : "unavailable";
}

export default async function NewsletterConfirmedPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const status = toStatus((await searchParams).status);
  const copy = COPY[status];
  const ok = status === "confirmed";

  return (
    <Band size="quiz" aria-labelledby="newsletter-heading" containerClassName="flex flex-col gap-8">
      <h1 id="newsletter-heading" className="type-h1 text-ink">
        {ok ? (
          <>
            You&rsquo;re <span className="vcc-highlight">on the list</span>
          </>
        ) : (
          copy.heading
        )}
      </h1>
      <div role="status">
        <Callout
          variant={ok ? "brand" : "accent"}
          icon={ok ? CircleCheck : CircleAlert}
          className={ok ? "bg-success-tint" : undefined}
          headingLevel={2}
          title={copy.title}
          body={copy.body}
        />
      </div>
      <div className="flex flex-wrap gap-3">
        <Button href="/quiz" variant="secondary">
          {ok ? "Back to the quiz" : "Take the quiz"}
        </Button>
        <Button href="/directory" variant="ghost">
          Browse the directory
        </Button>
      </div>
    </Band>
  );
}
