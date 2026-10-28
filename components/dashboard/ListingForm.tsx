"use client";

import { startTransition, useActionState, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Field } from "@/components/ui/Field";
import { employerInitials } from "@/components/ui/EmployerCard";
import { submittedList, submittedString, type FormState } from "@/app/dashboard/_lib/form-state";
import { HIRING_FOR_MAX, LOGO_MAX_BYTES, SIZE_BANDS, SIZE_LABEL, SUMMARY_MAX, type ListingField } from "@/app/dashboard/_lib/listing-rules";
import { CheckboxGroup, type CheckboxChoice } from "./CheckboxGroup";
import { Notice } from "./Notice";
import { SubmitButton } from "./SubmitButton";

export interface ListingValues {
  summary: string;
  description: string;
  website: string;
  careersUrl: string;
  industry: string;
  size: string;
  hqCity: string;
  cities: string[];
  careerTypes: string[];
}

export interface ListingFormProps {
  action: (state: FormState<ListingField>, formData: FormData) => Promise<FormState<ListingField>>;
  employerName: string;
  logoUrl: string | null;
  initial: ListingValues;
  industries: readonly { slug: string; name: string }[];
  cities: readonly string[];
  careerTypes: readonly { slug: string; title: string }[];
  /** Shown but not editable (a claim waiting for review, SPEC 10.2 step 3). */
  readOnly?: boolean;
}

/** What was last submitted (after a failed save, even one sent before hydration), else the listing's values. */
function startingValues(initial: ListingValues, submitted: FormState["values"]): ListingValues {
  if (!submitted) return initial;
  return {
    summary: submittedString(submitted, "summary", initial.summary),
    description: submittedString(submitted, "description", initial.description),
    website: submittedString(submitted, "website", initial.website),
    careersUrl: submittedString(submitted, "careers_url", initial.careersUrl),
    industry: submittedString(submitted, "industry", initial.industry),
    size: submittedString(submitted, "size", initial.size),
    hqCity: submittedString(submitted, "hq_city", initial.hqCity),
    cities: submittedList(submitted, "cities", initial.cities),
    careerTypes: submittedList(submitted, "career_types", initial.careerTypes),
  };
}

/**
 * Edit listing (SPEC 10.4), the same fields as onboarding (SPEC 10.2 step 4). Controlled fields,
 * so a failed save keeps what was typed; the logo file has to be chosen again after an error.
 */
export function ListingForm({ action, employerName, logoUrl, initial, industries, cities, careerTypes, readOnly = false }: ListingFormProps) {
  const [state, formAction, isPending] = useActionState(action, { status: "idle", message: null, fieldErrors: {} } as FormState<ListingField>);
  const [values, setValues] = useState<ListingValues>(() => startingValues(initial, state.values));
  const [logoError, setLogoError] = useState<string | null>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const uid = useId();

  useEffect(() => {
    if (state.status !== "idle") messageRef.current?.focus();
  }, [state]);

  const set = <K extends keyof ListingValues>(key: K, value: ListingValues[K]) => setValues((v) => ({ ...v, [key]: value }));
  const toggle = (key: "cities" | "careerTypes") => (value: string, on: boolean) =>
    setValues((v) => ({ ...v, [key]: on ? [...new Set([...v[key], value])] : v[key].filter((x) => x !== value) }));

  const errors = state.fieldErrors;
  const cityChoices: CheckboxChoice[] = [...new Set([...cities, ...values.cities])].map((c) => ({ value: c, label: c }));
  const careerChoices: CheckboxChoice[] = careerTypes.map((c) => ({ value: c.slug, label: c.title }));
  const picked = values.careerTypes.length;
  // A set over 10 that we made with the employer may shrink but not grow (listing-rules).
  const overByUs = initial.careerTypes.length > HIRING_FOR_MAX;
  const addedNew = values.careerTypes.some((slug) => !initial.careerTypes.includes(slug));

  // With JavaScript the form dispatches its action by hand: React 19 resets a form submitted
  // through its action prop, which puts selects and checkboxes back to their defaults in the DOM
  // while the controlled state keeps the edits, and the next save would send the defaults. The
  // action prop still posts the form without JavaScript.
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (readOnly) return;
    const file = (e.currentTarget.elements.namedItem("logo") as HTMLInputElement | null)?.files?.[0];
    if (file && file.size > LOGO_MAX_BYTES) {
      setLogoError("The logo is over 1 MB. Export a smaller PNG, or an SVG.");
      return;
    }
    setLogoError(null);
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter ?? undefined);
    startTransition(() => formAction(data));
  };

  return (
    <form action={formAction} noValidate className="flex flex-col gap-8" onSubmit={onSubmit}>
      {state.message ? (
        <Notice ref={messageRef} tone={state.status === "success" ? "success" : "error"}>
          {state.message}
        </Notice>
      ) : null}

      <fieldset disabled={readOnly} className="m-0 flex min-w-0 flex-col gap-8 border-0 p-0">
        <legend className="sr-only">Listing</legend>

        <div className="flex flex-col gap-4 md:flex-row md:items-start">
          <div
            className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border-thin border-line bg-surface-raised"
            aria-hidden={logoUrl ? undefined : true}
          >
            {logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- logos are SVG or PNG from Supabase Storage at any size
              <img src={logoUrl} alt={`${employerName} logo`} className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="type-h4 text-ink-muted">{employerInitials(employerName)}</span>
            )}
          </div>
          <div className="vcc-field flex-1">
            <label htmlFor={`${uid}-logo`} className="vcc-field__label">
              Logo
            </label>
            <input
              id={`${uid}-logo`}
              name="logo"
              type="file"
              accept="image/png,image/svg+xml"
              aria-describedby={[`${uid}-logo-help`, errors.logo || logoError ? `${uid}-logo-error` : null].filter(Boolean).join(" ")}
              aria-invalid={errors.logo || logoError ? true : undefined}
              className="type-body-sm min-h-11 file:mr-4 file:min-h-11 file:cursor-pointer file:rounded-md file:border-bold file:border-line-strong file:bg-surface-raised file:px-4 file:font-bold file:text-ink"
            />
            <p id={`${uid}-logo-help`} className="type-body-sm m-0 text-ink-muted">
              PNG or SVG, square, at least 512 by 512 pixels, up to 1 MB. Leave it empty to keep the current logo.
            </p>
            {errors.logo || logoError ? (
              <p id={`${uid}-logo-error`} className="vcc-field__error m-0">
                <span>{logoError ?? errors.logo}</span>
              </p>
            ) : null}
          </div>
        </div>

        <Field
          as="textarea"
          label="Summary"
          name="summary"
          required
          rows={2}
          maxLength={SUMMARY_MAX}
          value={values.summary}
          onChange={(e) => set("summary", e.target.value)}
          help={`One sentence on what you do, under 160 characters (${values.summary.length} used). It shows on your card in the directory and in quiz results.`}
          error={errors.summary}
        />

        <Field
          as="textarea"
          label="About"
          name="description"
          rows={8}
          value={values.description}
          onChange={(e) => set("description", e.target.value)}
          help="Shown on your profile. Paragraphs, lists and links; write links as [text](https://example.com)."
          error={errors.description}
        />

        <div className="grid gap-6 md:grid-cols-2">
          <Field
            type="url"
            label="Website"
            name="website"
            inputMode="url"
            autoComplete="url"
            value={values.website}
            onChange={(e) => set("website", e.target.value)}
            error={errors.website}
          />
          <Field
            type="url"
            label="Careers page"
            name="careers_url"
            inputMode="url"
            value={values.careersUrl}
            onChange={(e) => set("careersUrl", e.target.value)}
            help="Where people see your openings and apply."
            error={errors.careers_url}
          />
          <Field
            as="select"
            label="Industry"
            name="industry"
            placeholder="Choose one"
            options={industries.map((i) => ({ value: i.slug, label: i.name }))}
            value={values.industry}
            onChange={(e) => set("industry", e.target.value)}
            error={errors.industry}
          />
          <Field
            as="select"
            label="Size"
            name="size"
            placeholder="Choose one"
            options={SIZE_BANDS.map((s) => ({ value: s, label: SIZE_LABEL[s] }))}
            value={values.size}
            onChange={(e) => set("size", e.target.value)}
            help="People who work for you across all sites."
            error={errors.size}
          />
          <Field
            label="Headquarters city"
            name="hq_city"
            maxLength={80}
            autoComplete="address-level2"
            value={values.hqCity}
            onChange={(e) => set("hqCity", e.target.value)}
            help="It can be outside Ventura County."
            error={errors.hq_city}
          />
        </div>

        <CheckboxGroup
          id={`${uid}-cities`}
          legend="Where you have a site"
          name="cities"
          choices={cityChoices}
          checked={new Set(values.cities)}
          onToggle={toggle("cities")}
          help="Ventura County cities. Quiz takers who pick a part of the county see you first when you have a site there."
          error={errors.cities}
          columns={3}
        />

        <CheckboxGroup
          id={`${uid}-career-types`}
          legend="Career types you hire for"
          name="career_types"
          choices={careerChoices}
          checked={new Set(values.careerTypes)}
          onToggle={toggle("careerTypes")}
          help={
            <>
              Up to {HIRING_FOR_MAX}. You show in quiz results for these.{" "}
              {overByUs ? `We set up more than ${HIRING_FOR_MAX} with you, so you can remove career types but not add new ones. ` : null}
              <span aria-live="polite">
                {picked} of {HIRING_FOR_MAX} picked.
              </span>
            </>
          }
          error={errors.career_types ?? (picked > HIRING_FOR_MAX && addedNew ? `Pick up to ${HIRING_FOR_MAX}. Clear ${picked - HIRING_FOR_MAX} to save new ones.` : undefined)}
        />

      </fieldset>

      {readOnly ? null : (
        <div>
          <SubmitButton pendingLabel="Saving" pending={isPending}>
            Save listing
          </SubmitButton>
        </div>
      )}
    </form>
  );
}
