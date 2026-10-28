"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { CircleAlert, Mail } from "lucide-react";
import { Field } from "@/components/ui/Field";
import { buttonClasses } from "@/components/ui/Button";
import { HONEYPOT_FIELD, SIGN_IN_IDLE, SIGN_IN_MESSAGES, type SignInState } from "@/lib/auth/sign-in";
import { AuthMessage } from "./AuthMessage";

export type SignInAction = (state: SignInState, formData: FormData) => Promise<SignInState>;

export type SignInFormProps = {
  /** The Server Action (app/sign-in/actions.ts); injected so tests can pass a fake. */
  action: SignInAction;
  /** Safe path to land on after the link is followed. */
  next: string;
};

const EMAIL_ID = "sign-in-email";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={buttonClasses({ variant: "primary", className: "self-start" })}
      aria-disabled={pending || undefined}
      onClick={(event) => {
        if (pending) event.preventDefault();
      }}
    >
      {pending ? "Sending link" : "Email me a link"}
      <Mail aria-hidden="true" size={20} className="size-5 shrink-0" />
    </button>
  );
}

/**
 * The magic link form: one email Field, a hidden `next`, a honeypot, and a primary Button. The
 * server validates (zod); the form uses `noValidate` so every error reads the same way, through
 * Field's danger message and aria-describedby, and focus moves to the field. On success the form
 * is replaced by a confirmation that takes focus.
 */
export function SignInForm({ action, next }: SignInFormProps) {
  const [state, formAction] = useActionState(action, SIGN_IN_IDLE);
  const sentRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (state.status === "invalid") document.getElementById(EMAIL_ID)?.focus();
    if (state.status === "sent") sentRef.current?.focus();
  }, [state]);

  if (state.status === "sent") {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2 rounded-lg bg-success-tint p-5 text-ink md:p-6">
          <h2 ref={sentRef} tabIndex={-1} className="type-h4 m-0 rounded-md">
            Check your email
          </h2>
          <p className="type-body m-0">
            If {state.email ? <strong>{state.email}</strong> : "that address"} has an account, we sent it a sign-in
            link. Open the link in this browser. It can take a minute to arrive.
          </p>
          <p className="type-body-sm m-0">
            No email? Check your spam folder. If your team added you, ask the account owner to invite you again.
          </p>
        </div>
        <Link href={`/sign-in?next=${encodeURIComponent(next)}`} className={buttonClasses({ variant: "ghost", className: "self-start" })}>
          Use a different email
        </Link>
      </div>
    );
  }

  const email = state.status === "idle" ? "" : state.email;
  const fieldError = state.status === "invalid" ? state.fieldErrors.email : undefined;

  return (
    <form action={formAction} noValidate className="flex flex-col gap-5" aria-label="Sign in with an email link">
      <Field
        id={EMAIL_ID}
        label="Work email"
        name="email"
        type="email"
        autoComplete="email"
        inputMode="email"
        spellCheck={false}
        required
        defaultValue={email}
        help="The address you joined with, or the one your team invited."
        error={fieldError}
      />
      <input type="hidden" name="next" value={next} />
      {/* Honeypot: hidden from people and assistive tech; bots that fill it are ignored. */}
      <div aria-hidden="true" className="sr-only">
        <label htmlFor="sign-in-website">Leave this field empty</label>
        <input id="sign-in-website" type="text" name={HONEYPOT_FIELD} tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>

      {state.status === "error" ? (
        <p role="alert" className="vcc-field__error m-0">
          <CircleAlert aria-hidden="true" size={16} strokeWidth={2.5} />
          <span>{state.message}</span>
        </p>
      ) : null}

      <SubmitButton />

      <div aria-live="polite">
        {state.status === "demo" ? (
          <AuthMessage tone="info" title="Sign-in is off in this preview">
            {SIGN_IN_MESSAGES.demo} <Link href="/dashboard">Open the demo dashboard</Link> to see Curri&apos;s listing.
          </AuthMessage>
        ) : null}
      </div>
    </form>
  );
}
