import Link from "next/link";
import { redirect } from "next/navigation";
import { Band } from "@/components/layout/Band";
import { Callout } from "@/components/ui/Callout";
import { buttonClasses } from "@/components/ui/Button";
import { AuthMessage } from "@/components/auth/AuthMessage";
import { SignInForm } from "@/components/auth/SignInForm";
import { SignOutButton } from "@/components/auth/SignOutButton";
import { ADMIN_HOME, safeNextPath } from "@/lib/auth/config";
import { getEmployerContext, getSessionUser, isAdminEmail, isDemo } from "@/lib/auth/session";
import { awaitingOwnerReview, userDb } from "@/lib/auth/supabase-source";
import { pageMetadata } from "@/lib/seo/metadata";
import { requestMagicLinkAction } from "./actions";

export const metadata = pageMetadata({
  title: "Employer sign-in",
  description:
    "Sign in to your VC Careers employer dashboard with a one-time link sent to your email. For members and the editors they invite.",
  path: "/sign-in",
  noindex: true,
});

// Reads the session cookie and the query string on every request.
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function ArrivalMessage({ error, signedOut }: { error?: string; signedOut: boolean }) {
  if (error === "link") {
    return (
      <AuthMessage tone="error" role="alert" title="That sign-in link did not work">
        It may have expired or been used already. Enter your email and we will send a new one.
      </AuthMessage>
    );
  }
  if (error === "unavailable") {
    return (
      <AuthMessage tone="error" role="alert" title="Sign-in is not available right now">
        Try again later. If you need to change your listing today, contact us.
      </AuthMessage>
    );
  }
  if (signedOut) {
    return <AuthMessage tone="success" role="status" title="You are signed out" />;
  }
  return null;
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const next = safeNextPath(first(params.next));
  const demo = isDemo();

  // Already signed in with a listing: carry on to where they were going.
  if (!demo && (await getEmployerContext())) redirect(next);
  const user = demo ? null : await getSessionUser();
  // A purchase held for admin review (the listing already has a member, is on hold, or has another
  // claim waiting) leaves an owner row with no accepted_at: say so instead of "ask to be invited".
  const reviewing = user ? await awaitingOwnerReview(await userDb(), user.id) : false;

  return (
    <>
      <Band tone="surface" aria-labelledby="sign-in-title">
        <div className="flex max-w-measure flex-col gap-6">
          <div className="flex flex-col gap-3">
            <p className="type-eyebrow m-0 text-brand-deep">For employers</p>
            <h1 id="sign-in-title" className="type-h1 m-0 text-ink">
              Sign in
            </h1>
            <p className="type-body-lg m-0 text-ink-muted">
              Enter the email you joined with. We will send you a link that signs you in, so there is no password to
              remember.
            </p>
          </div>

          <ArrivalMessage error={first(params.error)} signedOut={first(params.signed_out) === "1"} />

          {user ? (
            <div className="flex flex-col gap-4">
              {reviewing ? (
                <AuthMessage tone="info" title="We are reviewing your purchase">
                  Your membership is paid. We check this purchase by hand within one business day and email{" "}
                  {user.email} when the listing is yours to manage.
                </AuthMessage>
              ) : (
                <AuthMessage tone="info" title={`You are signed in as ${user.email}`}>
                  This account does not manage an employer listing. If your team added you, ask the account owner to
                  invite you again.
                </AuthMessage>
              )}
              <div className="flex flex-wrap gap-3">
                {isAdminEmail(user.email) ? (
                  <Link href={ADMIN_HOME} className={buttonClasses({ variant: "primary" })}>
                    Go to admin
                  </Link>
                ) : null}
                <SignOutButton />
              </div>
            </div>
          ) : (
            <SignInForm action={requestMagicLinkAction} next={next} />
          )}

          <p className="type-body-sm m-0 text-ink-muted">
            Accounts are for members, the editors they invite and our team. Not a member yet?{" "}
            <Link href="/join">See membership</Link>.
          </p>
        </div>
      </Band>

      {demo ? (
        <Band tone="warm" aria-label="Preview">
          <Callout
            variant="brand"
            title="This preview has no account system"
            body="Sign-in is off here. The dashboard opens in demo mode with a sample listing, and nothing you change is saved."
            actions={
              <Link href="/dashboard" className={buttonClasses({ variant: "secondary" })}>
                Open the demo dashboard
              </Link>
            }
          />
        </Band>
      ) : null}
    </>
  );
}
