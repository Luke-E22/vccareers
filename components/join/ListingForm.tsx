"use client";

import Link from "next/link";
import { useActionState, useId, useState, type ChangeEvent } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";
import { buttonClasses } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { saveListing } from "./listing-actions";
import {
  CAREER_TYPES_MAX,
  DEMO_MODE_MESSAGE,
  LOGO_MAX_BYTES,
  SUMMARY_MAX,
  initialListingState,
  type ListingField,
  type ListingValues,
} from "./listing-schema";

export interface CareerTypeOption {
  slug: string;
  title: string;
}

export interface ListingFormProps {
  employerId: string;
  employerName: string;
  employerSlug: string;
  published: boolean;
  logoUrl: string | null;
  initial: ListingValues;
  careerTypeOptions: readonly CareerTypeOption[];
  cityOptions: readonly string[];
  /** Demo mode (no Supabase): the form renders read-only and every write returns the demo message. */
  demo: boolean;
  /**
   * The listing cannot be changed yet (a claim waiting for admin review): the form renders
   * read-only. The page explains why; the server refuses the save either way.
   */
  locked?: boolean;
}

/**
 * The listing onboarding form (SPEC 10.2 step 4): logo, summary, description, hiring-for career
 * types (up to 10), cities, website and careers URL, then "Publish listing". Saves through the
 * saveListing Server Action; a failed save keeps what was typed.
 */
export function ListingForm(props: ListingFormProps) {
  const [state, formAction, pending] = useActionState(saveListing, initialListingState);
  const values = state.values ?? props.initial;
  const published = state.published ?? props.published;
  const logoUrl = state.logoUrl ?? props.logoUrl;

  return (
    <div className="flex flex-col gap-6">
      {props.demo ? (
        <p role="status" className="type-body flex items-start gap-3 rounded-lg bg-brand-tint p-5 text-ink">
          <CircleAlert aria-hidden="true" size={24} className="mt-0.5 shrink-0" />
          <span>
            <strong className="type-label block">Read only</strong>
            {DEMO_MODE_MESSAGE} This form shows {props.employerName}&apos;s seeded listing.
          </span>
        </p>
      ) : null}

      {state.status === "error" ? (
        <div role="alert" className="type-body flex items-start gap-3 rounded-lg bg-danger-tint p-5 text-ink">
          <CircleAlert aria-hidden="true" size={24} className="mt-0.5 shrink-0 text-danger" />
          <p>{state.message}</p>
        </div>
      ) : null}
      {state.status === "saved" ? (
        <div role="status" className="type-body flex items-start gap-3 rounded-lg bg-success-tint p-5 text-ink">
          <CircleCheck aria-hidden="true" size={24} className="mt-0.5 shrink-0 text-success" />
          <p>
            {state.message}{" "}
            {published ? (
              <Link href={`/directory/${props.employerSlug}`} className="text-link underline underline-offset-2">
                View your public profile
              </Link>
            ) : null}
          </p>
        </div>
      ) : null}

      <form key={state.version} action={formAction} className="flex flex-col gap-8" noValidate>
        <input type="hidden" name="employerId" value={props.employerId} />
        {/* The fieldset carries the read-only state (demo mode, claim under review): every control is disabled. */}
        <fieldset disabled={props.demo || props.locked} className="flex min-w-0 flex-col gap-8">
          <legend className="sr-only">{`Listing for ${props.employerName}`}</legend>
          <ListingFields
            values={values}
            errors={state.fieldErrors}
            logoUrl={logoUrl}
            employerName={props.employerName}
            careerTypeOptions={props.careerTypeOptions}
            cityOptions={props.cityOptions}
          />
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            {published ? (
              <button type="submit" name="intent" value="save" className={buttonClasses({ variant: "primary" })} disabled={pending}>
                {pending ? "Saving..." : "Save listing"}
              </button>
            ) : (
              <>
                <button
                  type="submit"
                  name="intent"
                  value="save"
                  className={buttonClasses({ variant: "secondary" })}
                  disabled={pending}
                >
                  Save for later
                </button>
                <button
                  type="submit"
                  name="intent"
                  value="publish"
                  className={buttonClasses({ variant: "primary" })}
                  disabled={pending}
                >
                  {pending ? "Saving..." : "Publish listing"}
                </button>
              </>
            )}
          </div>
        </fieldset>
      </form>
    </div>
  );
}

interface ListingFieldsProps {
  values: ListingValues;
  errors: Partial<Record<ListingField, string>>;
  logoUrl: string | null;
  employerName: string;
  careerTypeOptions: readonly CareerTypeOption[];
  cityOptions: readonly string[];
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} className="vcc-field__error m-0">
      <CircleAlert aria-hidden="true" size={16} strokeWidth={2.5} />
      <span>{message}</span>
    </p>
  );
}

const checkboxRow =
  "flex min-h-11 cursor-pointer items-center gap-3 rounded-md border-thin border-line bg-surface-raised px-3 py-2 type-body text-ink has-[:checked]:border-line-strong has-[:disabled]:cursor-not-allowed";

function ListingFields({ values, errors, logoUrl, employerName, careerTypeOptions, cityOptions }: ListingFieldsProps) {
  const id = useId();
  const [summaryLength, setSummaryLength] = useState(values.summary.length);
  const [careerCount, setCareerCount] = useState(values.careerTypes.length);
  const [logoError, setLogoError] = useState<string | null>(null);
  const logoMessage = logoError ?? errors.logo;
  const ids = {
    logo: `${id}-logo`,
    logoHelp: `${id}-logo-help`,
    logoError: `${id}-logo-error`,
    careers: `${id}-careers`,
    careersHelp: `${id}-careers-help`,
    careersError: `${id}-careers-error`,
    cities: `${id}-cities`,
    citiesHelp: `${id}-cities-help`,
    citiesError: `${id}-cities-error`,
  };

  function onLogoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) return setLogoError(null);
    if (file.size > LOGO_MAX_BYTES) {
      event.currentTarget.value = "";
      return setLogoError("That file is over 1 MB. Export a smaller PNG or SVG.");
    }
    if (file.type && file.type !== "image/png" && file.type !== "image/svg+xml") {
      event.currentTarget.value = "";
      return setLogoError("Choose a PNG or SVG file. Other formats are not accepted.");
    }
    setLogoError(null);
  }

  return (
    <>
      <div className={`vcc-field ${logoMessage ? "vcc-field--invalid" : ""}`.trim()}>
        <label htmlFor={ids.logo} className="vcc-field__label">
          Logo
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-md border-thin border-line bg-surface">
            {logoUrl ? (
              // A plain img: logos may be SVG, which next/image does not serve without dangerouslyAllowSVG.
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logoUrl} alt={`Current ${employerName} logo`} className="size-full object-contain p-2" />
            ) : (
              <span className="type-caption px-2 text-center text-ink-muted">No logo yet</span>
            )}
          </div>
          <input
            id={ids.logo}
            name="logo"
            type="file"
            accept="image/png,image/svg+xml"
            aria-describedby={[ids.logoHelp, logoMessage ? ids.logoError : null].filter(Boolean).join(" ")}
            aria-invalid={logoMessage ? true : undefined}
            onChange={onLogoChange}
            className="type-body-sm max-w-full text-ink file:mr-4 file:min-h-11 file:cursor-pointer file:rounded-md file:border-bold file:border-solid file:border-line-strong file:bg-surface-raised file:px-4 file:type-button-sm file:text-ink disabled:cursor-not-allowed disabled:opacity-45"
          />
        </div>
        <p id={ids.logoHelp} className="type-body-sm m-0 text-ink-muted">
          PNG or SVG, up to 1 MB. A square PNG at least 512 by 512 pixels works best. Leave it empty to keep the
          current logo.
        </p>
        <FieldError id={ids.logoError} message={logoMessage ?? undefined} />
      </div>

      <Field
        as="textarea"
        name="summary"
        label="Summary"
        rows={2}
        maxLength={SUMMARY_MAX}
        defaultValue={values.summary}
        onChange={(e) => setSummaryLength(e.currentTarget.value.length)}
        help={`One sentence on who you are and what you do. It shows on your card. ${summaryLength} of ${SUMMARY_MAX} characters.`}
        error={errors.summary}
      />

      <Field
        as="textarea"
        name="description"
        label="Description"
        rows={8}
        defaultValue={values.description}
        help="A few short paragraphs in your own words. Markdown works for paragraphs, lists and links. It shows on your profile while you are a member."
        error={errors.description}
      />

      <fieldset
        className="flex min-w-0 flex-col gap-3"
        aria-describedby={[ids.careersHelp, errors.careerTypes ? ids.careersError : null].filter(Boolean).join(" ")}
        onChange={(e) => {
          if (e.target instanceof HTMLInputElement && e.target.name === "careerTypes") {
            setCareerCount(e.currentTarget.querySelectorAll('input[name="careerTypes"]:checked').length);
          }
        }}
      >
        <legend className="vcc-field__label mb-2">Hiring for</legend>
        <p id={ids.careersHelp} className="type-body-sm m-0 text-ink-muted">
          Choose up to {CAREER_TYPES_MAX} career types you hire for. Quiz takers whose top career types match can see you
          in their results.{" "}
          <span aria-live="polite">
            {careerCount > CAREER_TYPES_MAX
              ? `${careerCount} chosen. We set more than ${CAREER_TYPES_MAX} for you, so you can remove career types but not add new ones.`
              : `${careerCount} of ${CAREER_TYPES_MAX} chosen.`}
          </span>
        </p>
        <FieldError id={ids.careersError} message={errors.careerTypes} />
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {careerTypeOptions.map((ct) => (
            <label key={ct.slug} className={checkboxRow}>
              <input
                type="checkbox"
                name="careerTypes"
                value={ct.slug}
                defaultChecked={values.careerTypes.includes(ct.slug)}
                className="size-5 shrink-0 accent-brand"
              />
              <span>{ct.title}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset
        className="flex min-w-0 flex-col gap-3"
        aria-describedby={[ids.citiesHelp, errors.cities ? ids.citiesError : null].filter(Boolean).join(" ")}
      >
        <legend className="vcc-field__label mb-2">Cities</legend>
        <p id={ids.citiesHelp} className="type-body-sm m-0 text-ink-muted">
          The Ventura County cities where you have a site.
        </p>
        <FieldError id={ids.citiesError} message={errors.cities} />
        <div className="grid grid-cols-1 gap-2 xs:grid-cols-2 lg:grid-cols-5">
          {cityOptions.map((city) => (
            <label key={city} className={checkboxRow}>
              <input
                type="checkbox"
                name="cities"
                value={city}
                defaultChecked={values.cities.includes(city)}
                className="size-5 shrink-0 accent-brand"
              />
              <span>{city}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <Field
          type="url"
          name="website"
          label="Website"
          inputMode="url"
          autoComplete="url"
          placeholder="https://"
          defaultValue={values.website}
          error={errors.website}
        />
        <Field
          type="url"
          name="careersUrl"
          label="Careers page"
          inputMode="url"
          placeholder="https://"
          defaultValue={values.careersUrl}
          help="Where people see your openings and apply."
          error={errors.careersUrl}
        />
      </div>
    </>
  );
}
