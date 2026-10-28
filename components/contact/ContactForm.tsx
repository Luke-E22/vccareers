"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { sendContactMessage } from "@/app/contact/actions";
import { Notice } from "@/components/dashboard/Notice";
import { buttonClasses } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Field } from "@/components/ui/Field";
import {
  CONTACT_FIELD_IDS,
  CONTACT_FIELD_ORDER,
  CONTACT_HONEYPOT,
  CONTACT_IDLE,
  CONTACT_TOPICS,
  EMPTY_CONTACT_VALUES,
  MESSAGE_MAX,
  NAME_MAX,
  ORGANIZATION_MAX,
  PRIVACY_REQUESTS,
  TOPIC_HELP,
  isContactTopic,
  type ContactState,
  type ContactTopic,
  type ContactValues,
} from "./contact-shared";

export interface ContactFormProps {
  /** Id of the heading above the form, for the form's accessible name. */
  labelledBy?: string;
}

function successCopy(topic: ContactTopic, preview: boolean): { title: string; body: string } {
  if (preview) {
    return { title: "Message checked", body: "This preview does not store messages, so nothing was sent. On the live site we would reply by email." };
  }
  if (topic === "privacy") {
    return {
      title: "Request sent",
      body: "We got your privacy request and will reply to the email you gave us. We may ask you to confirm the request from that address.",
    };
  }
  return { title: "Message sent", body: "Thanks for writing. We got your message and will reply to the email you gave us." };
}

/**
 * An error summary link moves focus to its field, not just the scroll position: a fragment link
 * alone leaves focus on the link in most browsers. A radio group focuses its checked or first radio.
 */
function focusField(id: string) {
  return (event: { preventDefault: () => void }) => {
    const target = document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    const control =
      target instanceof HTMLFieldSetElement
        ? (target.querySelector<HTMLInputElement>("input:checked") ?? target.querySelector<HTMLInputElement>("input"))
        : target;
    target.scrollIntoView?.({ block: "center" });
    (control ?? target).focus({ preventScroll: true });
  };
}

/**
 * The contact form (patterns.md "Forms and newsletter"): Fields with errors in danger text, the
 * icon and aria-describedby, an error summary that takes focus and links to each field, and a
 * success-tint Callout that replaces the form. Controlled fields, and the action is dispatched by
 * hand with JavaScript, so a failed send keeps everything typed (React 19 resets a form submitted
 * through its action prop). Without JavaScript the form posts through the action prop and the
 * server echoes the values back.
 *
 * `?topic=privacy` (or any topic value) preselects the topic once the page is interactive, so the
 * page itself stays static.
 */
export function ContactForm({ labelledBy }: ContactFormProps) {
  const [state, formAction, pending] = useActionState<ContactState, FormData>(sendContactMessage, CONTACT_IDLE);
  const [values, setValues] = useState<ContactValues>(() => (state.status === "error" ? state.values : EMPTY_CONTACT_VALUES));
  const summaryRef = useRef<HTMLDivElement>(null);
  const successRef = useRef<HTMLDivElement>(null);

  // Preselect the topic from the URL, unless the reader already picked one.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("topic");
    if (isContactTopic(fromUrl)) setValues((v) => (v.topic === "" ? { ...v, topic: fromUrl } : v));
  }, []);

  useEffect(() => {
    if (state.status === "error") summaryRef.current?.focus();
    if (state.status === "success") successRef.current?.focus();
  }, [state]);

  if (state.status === "success") {
    const copy = successCopy(state.topic, state.preview);
    return (
      <div ref={successRef} tabIndex={-1} role="status" className="rounded-lg">
        <Callout icon={CircleCheck} className="bg-success-tint" headingLevel={3} title={copy.title} body={copy.body} />
      </div>
    );
  }

  const set = (key: keyof ContactValues) => (event: { target: { value: string } }) =>
    setValues((v) => ({ ...v, [key]: event.target.value }));

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => formAction(data));
  };

  const fieldErrors = state.status === "error" ? state.fieldErrors : {};
  const errorFields = CONTACT_FIELD_ORDER.filter((field) => fieldErrors[field]);
  const formError = state.status === "error" ? state.formError : undefined;
  const topic = isContactTopic(values.topic) ? values.topic : null;
  const privacyId = CONTACT_FIELD_IDS.privacyRequest;
  const privacyErrorId = `${privacyId}-error`;

  return (
    <form action={formAction} onSubmit={onSubmit} noValidate aria-labelledby={labelledBy} className="flex flex-col gap-6">
      {errorFields.length > 0 ? (
        <Notice ref={summaryRef} tone="error">
          <p className="m-0 font-bold">
            {errorFields.length === 1 ? "Fix one thing and send again:" : `Fix ${errorFields.length} things and send again:`}
          </p>
          <ul className="m-0 mt-2 flex list-disc flex-col gap-1 pl-5">
            {errorFields.map((field) => (
              <li key={field}>
                <a href={`#${CONTACT_FIELD_IDS[field]}`} className="vcc-link" onClick={focusField(CONTACT_FIELD_IDS[field])}>
                  {fieldErrors[field]}
                </a>
              </li>
            ))}
          </ul>
        </Notice>
      ) : formError ? (
        <Notice ref={summaryRef} tone="error">
          {formError}
        </Notice>
      ) : null}

      {/* Honeypot: off screen, out of the tab order and hidden from assistive tech. */}
      <div aria-hidden="true" className="absolute -left-[10000px] h-px w-px overflow-hidden">
        <label>
          Leave this empty
          <input type="text" name={CONTACT_HONEYPOT} tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Field
          id={CONTACT_FIELD_IDS.name}
          label="Your name"
          name="name"
          autoComplete="name"
          required
          maxLength={NAME_MAX}
          value={values.name}
          onChange={set("name")}
          error={fieldErrors.name}
        />
        <Field
          id={CONTACT_FIELD_IDS.email}
          label="Email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          required
          value={values.email}
          onChange={set("email")}
          help="We reply here. We never add it to the newsletter."
          error={fieldErrors.email}
        />
      </div>

      <Field
        as="select"
        id={CONTACT_FIELD_IDS.topic}
        label="What is this about?"
        name="topic"
        required
        placeholder="Choose a topic"
        options={CONTACT_TOPICS}
        value={values.topic}
        onChange={set("topic")}
        error={fieldErrors.topic}
      />

      {topic === "privacy" ? (
        <fieldset
          id={privacyId}
          tabIndex={-1}
          aria-describedby={fieldErrors.privacyRequest ? privacyErrorId : undefined}
          aria-invalid={fieldErrors.privacyRequest ? true : undefined}
          className="vcc-field m-0 min-w-0 rounded-md border-0 p-0"
        >
          <legend className="vcc-field__label mb-2 p-0">
            What do you want us to do?
            <span aria-hidden="true" className="type-body-sm text-ink-muted">
              {" "}
              (required)
            </span>
          </legend>
          <div className="flex flex-col gap-1">
            {PRIVACY_REQUESTS.map((option) => {
              const optionId = `${privacyId}-${option.value}`;
              return (
                <label key={option.value} htmlFor={optionId} className="type-body flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    id={optionId}
                    type="radio"
                    name="privacyRequest"
                    value={option.value}
                    required
                    checked={values.privacyRequest === option.value}
                    onChange={set("privacyRequest")}
                    className="size-5 shrink-0 cursor-pointer accent-brand"
                  />
                  <span>{option.label}</span>
                </label>
              );
            })}
          </div>
          <p className="type-body-sm m-0 text-ink-muted">
            We do not sell or share personal information.{" "}
            <Link href="/privacy#your-rights" className="vcc-link">
              Read about your rights
            </Link>
            .
          </p>
          {fieldErrors.privacyRequest ? (
            <p id={privacyErrorId} className="vcc-field__error m-0">
              <CircleAlert aria-hidden="true" size={16} strokeWidth={2.5} />
              <span>{fieldErrors.privacyRequest}</span>
            </p>
          ) : null}
        </fieldset>
      ) : null}

      <Field
        id={CONTACT_FIELD_IDS.organization}
        label="School, company or agency (optional)"
        name="organization"
        autoComplete="organization"
        maxLength={ORGANIZATION_MAX}
        value={values.organization}
        onChange={set("organization")}
        error={fieldErrors.organization}
      />

      <Field
        as="textarea"
        id={CONTACT_FIELD_IDS.message}
        label="Message"
        name="message"
        required
        rows={7}
        maxLength={MESSAGE_MAX}
        value={values.message}
        onChange={set("message")}
        help={`${topic ? TOPIC_HELP[topic] : "Tell us what you need."} Please do not include passwords or card numbers.`}
        error={fieldErrors.message}
      />

      <div className="flex flex-col gap-4">
        <div>
          <button type="submit" disabled={pending} className={buttonClasses({ variant: "primary" })}>
            {pending ? "Sending..." : "Send message"}
          </button>
        </div>
        <p className="type-body-sm m-0 max-w-measure text-ink-muted">
          We keep your message so we can answer it, and we email a copy to the person who reads it.{" "}
          <Link href="/privacy#forms" className="vcc-link">
            How we handle messages
          </Link>
        </p>
      </div>
    </form>
  );
}
