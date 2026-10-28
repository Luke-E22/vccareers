"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { subscribeToNewsletter } from "@/app/newsletter/actions";
import { Callout } from "@/components/ui/Callout";
import { Field } from "@/components/ui/Field";
import { Tag, TagGroup } from "@/components/ui/Tag";
import { buttonClasses } from "@/components/ui/Button";
import { track } from "@/lib/analytics";
import {
  NEWSLETTER_AUDIENCES,
  NEWSLETTER_HONEYPOT,
  NEWSLETTER_IDLE,
  type NewsletterAudience,
  type NewsletterSource,
  type NewsletterState,
} from "@/lib/newsletter-shared";

export interface NewsletterFormProps {
  /** subscribers.source for this placement. */
  source?: NewsletterSource;
  /** The audience Tag pressed at first (for example from the quiz's "Right now you are"). */
  defaultAudience?: NewsletterAudience | null;
  /** Heading level for the block title. Default 3 (patterns.md "Forms and newsletter"). */
  headingLevel?: 2 | 3;
  /** Id for the heading, so a Band can point aria-labelledby at it. */
  headingId?: string;
  className?: string;
}

/**
 * The optional newsletter block (brand patterns.md "Forms and newsletter"): an h3, one line on what
 * you get and how often, the audience as filter Tags, and the email field and Button on one row at
 * desktop. Double opt-in through app/newsletter/actions.ts. Success replaces the form with a
 * success-tint Callout. The address is never shown back, stored in the browser or sent to analytics.
 */
export function NewsletterForm({
  source = "quiz_results",
  defaultAudience = null,
  headingLevel = 3,
  headingId,
  className = "",
}: NewsletterFormProps) {
  const [state, formAction, pending] = useActionState<NewsletterState, FormData>(subscribeToNewsletter, NEWSLETTER_IDLE);
  const [audience, setAudience] = useState<NewsletterAudience | null>(defaultAudience);
  // Controlled, because React resets uncontrolled fields after a form action, which would wipe the
  // address when the server asks for a fix. It lives only in this component state.
  const [email, setEmail] = useState("");
  const generatedId = useId();
  const titleId = headingId ?? `newsletter-${generatedId}`;
  const Heading = `h${headingLevel}` as const;
  const tracked = useRef(false);

  useEffect(() => {
    if (state.status === "success" && !tracked.current) {
      tracked.current = true;
      track("newsletter_subscribe", { audience: state.audience ?? "none" });
    }
  }, [state]);

  return (
    <div className={`flex max-w-measure flex-col gap-4 ${className}`.trim()}>
      <Heading id={titleId} className="type-h3 text-ink">
        Get local career news
      </Heading>
      {/* aria-live: the success Callout and form errors are announced when they replace the form. */}
      <div aria-live="polite">
        {state.status === "success" ? (
          <Callout
            icon={CircleCheck}
            className="bg-success-tint"
            headingLevel={headingLevel === 2 ? 3 : 4}
            title="Check your email"
            body={
              state.stored
                ? "We sent you a link. You're not signed up until you open it and press Confirm."
                : "This preview does not store sign-ups, so no email was sent."
            }
          />
        ) : (
          <form action={formAction} aria-labelledby={titleId} className="flex flex-col gap-4" noValidate>
            {/* [CONFIRM: newsletter cadence and contents before launch] */}
            <p className="type-body text-ink-muted">
              About once a month: new jobs, programs and events in Ventura County. We only email you after you confirm.
            </p>
            <TagGroup label="I am in">
              {NEWSLETTER_AUDIENCES.map((option) => (
                <Tag
                  key={option.value}
                  variant="filter"
                  pressed={audience === option.value}
                  onClick={() => setAudience((current) => (current === option.value ? null : option.value))}
                >
                  {option.label}
                </Tag>
              ))}
            </TagGroup>
            <input type="hidden" name="audience" value={audience ?? ""} />
            <input type="hidden" name="source" value={source} />
            {/* Honeypot: off screen, out of the tab order and hidden from assistive tech. */}
            <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
              <label>
                Leave this empty
                <input type="text" name={NEWSLETTER_HONEYPOT} tabIndex={-1} autoComplete="off" defaultValue="" />
              </label>
            </div>
            <div className="flex flex-col gap-3 md:flex-row md:items-start">
              <Field
                label="Email"
                name="email"
                type="email"
                autoComplete="email"
                inputMode="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="md:flex-1"
                error={state.status === "error" ? state.fieldError : undefined}
              />
              <button
                type="submit"
                disabled={pending}
                // md:mt-7: lines the Button up with the input under the label at desktop.
                className={buttonClasses({ variant: "primary", className: "md:mt-7 md:shrink-0" })}
              >
                {pending ? "Signing up..." : "Sign up"}
              </button>
            </div>
            {state.status === "error" && state.formError ? (
              <p role="alert" className="vcc-field__error m-0">
                <CircleAlert aria-hidden="true" size={16} strokeWidth={2.5} />
                <span>{state.formError}</span>
              </p>
            ) : null}
          </form>
        )}
      </div>
    </div>
  );
}
