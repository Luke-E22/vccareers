"use client";

import { startTransition, useActionState, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Field } from "@/components/ui/Field";
import { submittedString, type FormState } from "@/app/dashboard/_lib/form-state";
import {
  DEFAULT_LINK_LABEL,
  EXCERPT_MAX,
  LINK_LABELS,
  POST_TYPE_LABEL,
  POST_TYPES,
  TITLE_MAX,
  type LinkLabel,
  type PostField,
  type PostType,
} from "@/app/dashboard/_lib/post-rules";
import { Notice } from "./Notice";
import { SubmitButton } from "./SubmitButton";

export interface ComposerValues {
  title: string;
  type: PostType;
  body: string;
  excerpt: string;
  linkUrl: string;
  linkLabel: LinkLabel;
  /** datetime-local value in Pacific time. */
  eventStartsAt: string;
  eventLocation: string;
}

export interface PostComposerProps {
  action: (state: FormState<PostField>, formData: FormData) => Promise<FormState<PostField>>;
  /** The post being edited, or null for a new post. */
  postId: string | null;
  /** "new" and "draft" show Publish and Save draft; "published" shows Save changes. */
  mode: "new" | "draft" | "published";
  initial: ComposerValues;
  /** Publish (or Save changes) is allowed now: from the quota on the server. */
  canPublish: boolean;
  /** Why Publish is disabled and when it opens again. */
  publishHint: string | null;
  /** The post can't be changed at all. */
  readOnly?: boolean;
}

/** The values to show: what was last submitted (after a failed save), else the post's. */
function startingValues(initial: ComposerValues, submitted: FormState["values"]): ComposerValues {
  if (!submitted) return initial;
  const type = submittedString(submitted, "type", initial.type);
  const label = submittedString(submitted, "link_label", initial.linkLabel);
  return {
    title: submittedString(submitted, "title", initial.title),
    type: (POST_TYPES as readonly string[]).includes(type) ? (type as PostType) : initial.type,
    body: submittedString(submitted, "body", initial.body),
    excerpt: submittedString(submitted, "excerpt", initial.excerpt),
    linkUrl: submittedString(submitted, "link_url", initial.linkUrl),
    linkLabel: (LINK_LABELS as readonly string[]).includes(label) ? (label as LinkLabel) : initial.linkLabel,
    eventStartsAt: submittedString(submitted, "event_starts_at", initial.eventStartsAt),
    eventLocation: submittedString(submitted, "event_location", initial.eventLocation),
  };
}

const TYPE_OPTIONS = POST_TYPES.map((t) => ({ value: t, label: POST_TYPE_LABEL[t] }));
const LABEL_OPTIONS = LINK_LABELS.map((l) => ({ value: l, label: l }));

/**
 * The news composer (SPEC 10.3, brand patterns.md "News"): title, type, body in limited markdown,
 * an optional excerpt, the link and its label, and the event date and place for events. The
 * fields are controlled so a failed save keeps what was typed. The server decides everything:
 * this form only mirrors the quota it was given.
 */
export function PostComposer({ action, postId, mode, initial, canPublish, publishHint, readOnly = false }: PostComposerProps) {
  const [state, formAction, isPending] = useActionState(action, { status: "idle", message: null, fieldErrors: {} } as FormState<PostField>);
  // After a submit that arrived before hydration the page re-renders from the action state, so the
  // fields start from what was submitted; after a hydrated submit the typed state is kept as is.
  const [values, setValues] = useState<ComposerValues>(() => startingValues(initial, state.values));
  const [intent, setIntent] = useState<string | null>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const uid = useId();
  const hintId = `${uid}-publish-hint`;

  // With JavaScript the form dispatches its action by hand. A form submitted through its action
  // prop is reset by React 19 when the action settles, and a reset puts the DOM back to the
  // defaults (type opening, link label Apply) while the controlled state keeps the typed values,
  // so the next submit would send an Event as an Opening. Without JavaScript the action prop posts
  // the form as usual.
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const data = new FormData(e.currentTarget, submitter ?? undefined);
    const sent = data.get("intent");
    setIntent(typeof sent === "string" ? sent : null);
    startTransition(() => formAction(data));
  };

  useEffect(() => {
    if (state.status !== "idle") messageRef.current?.focus();
  }, [state]);

  const set = <K extends keyof ComposerValues>(key: K, value: ComposerValues[K]) => setValues((v) => ({ ...v, [key]: value }));

  const onTypeChange = (next: PostType) =>
    setValues((v) => ({
      ...v,
      type: next,
      // Follow the type's usual label unless the employer picked another one.
      linkLabel: v.linkLabel === DEFAULT_LINK_LABEL[v.type] ? DEFAULT_LINK_LABEL[next] : v.linkLabel,
    }));

  const errors = state.fieldErrors;
  const isEvent = values.type === "event";

  return (
    <form action={formAction} onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      {state.message ? (
        <Notice ref={messageRef} id={`${uid}-message`} tone={state.status === "success" ? "success" : "error"}>
          {state.message}
        </Notice>
      ) : null}

      {postId ? <input type="hidden" name="id" value={postId} /> : null}

      <fieldset disabled={readOnly} className="m-0 flex min-w-0 flex-col gap-6 border-0 p-0">
        <legend className="sr-only">Post</legend>
        <Field
          label="Title"
          name="title"
          required
          maxLength={TITLE_MAX}
          value={values.title}
          onChange={(e) => set("title", e.target.value)}
          help={`Under 80 characters. ${values.title.length} of ${TITLE_MAX} used.`}
          error={errors.title}
          autoComplete="off"
        />

        <Field
          as="select"
          label="Type"
          name="type"
          required
          options={TYPE_OPTIONS}
          value={values.type}
          onChange={(e) => onTypeChange(e.target.value as PostType)}
          help="An opening is a job or program to apply for. An update is company news. An event has a date and a place."
          error={errors.type}
        />

        <Field
          as="textarea"
          label="Post"
          name="body"
          required
          rows={10}
          value={values.body}
          onChange={(e) => set("body", e.target.value)}
          help="Paragraphs, lists and links only. Leave a blank line between paragraphs, start list lines with a dash, and write links as [text](https://example.com)."
          error={errors.body}
        />

        <Field
          as="textarea"
          label="Summary for the news card"
          name="excerpt"
          rows={2}
          maxLength={EXCERPT_MAX}
          value={values.excerpt}
          onChange={(e) => set("excerpt", e.target.value)}
          help={`Optional, plain text, under 160 characters (${values.excerpt.length} used). Leave it blank and we use the start of your post.`}
          error={errors.excerpt}
        />

        {isEvent ? (
          <div className="grid gap-6 md:grid-cols-2">
            <Field
              type="datetime-local"
              label="Event date and time"
              name="event_starts_at"
              required
              value={values.eventStartsAt}
              onChange={(e) => set("eventStartsAt", e.target.value)}
              help="Pacific time. The post leaves the feed after this day."
              error={errors.event_starts_at}
            />
            <Field
              label="Event location"
              name="event_location"
              required
              maxLength={120}
              value={values.eventLocation}
              onChange={(e) => set("eventLocation", e.target.value)}
              help="An address, a campus, or Online."
              error={errors.event_location}
            />
          </div>
        ) : null}

        <div className="grid gap-6 md:grid-cols-[2fr_1fr]">
          <Field
            type="url"
            label="Link"
            name="link_url"
            inputMode="url"
            value={values.linkUrl}
            onChange={(e) => set("linkUrl", e.target.value)}
            help="Optional. Where readers go next, like your application or sign-up page."
            error={errors.link_url}
            autoComplete="url"
          />
          <Field
            as="select"
            label="Link button"
            name="link_label"
            options={LABEL_OPTIONS}
            value={values.linkLabel}
            onChange={(e) => set("linkLabel", e.target.value as LinkLabel)}
            help="The words on the post's button."
            error={errors.link_label}
          />
        </div>
      </fieldset>

      {readOnly ? null : (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            {mode === "published" ? (
              <SubmitButton name="intent" value="publish" disabled={!canPublish} describedBy={publishHint ? hintId : undefined} pendingLabel="Saving" pending={isPending} pendingValue={intent}>
                Save changes
              </SubmitButton>
            ) : (
              <>
                <SubmitButton name="intent" value="publish" disabled={!canPublish} describedBy={publishHint ? hintId : undefined} pendingLabel="Publishing" pending={isPending} pendingValue={intent}>
                  Publish
                </SubmitButton>
                <SubmitButton name="intent" value="draft" variant="secondary" pendingLabel="Saving" pending={isPending} pendingValue={intent}>
                  Save draft
                </SubmitButton>
              </>
            )}
          </div>
          {publishHint ? (
            <p id={hintId} className="type-body-sm m-0 text-ink-muted">
              {publishHint}
            </p>
          ) : null}
        </div>
      )}
    </form>
  );
}
