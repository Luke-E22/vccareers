/**
 * Validation for the listing onboarding form (SPEC 10.2 step 4): logo, summary, description,
 * hiring-for career types, cities, website and careers URL. Pure, so it runs in the Server Action
 * and in unit tests. Limits follow the schema: employers.summary is under 160 characters
 * (check constraint), at most 10 career types per employer (trigger), and the employer-logos
 * bucket takes PNG or SVG up to 1 MB.
 *
 * The shared listing rules live here: the limits and the logo check are also what the dashboard's
 * listing editor uses (app/dashboard/_lib/listing-rules.ts re-exports them), and the description
 * follows the same markdown rules as news posts in both editors.
 */
import { z } from "zod";
import { markdownIssues } from "@/app/dashboard/_lib/post-rules";
import { CLAIM_PENDING_WRITE_ERROR, DEMO_WRITE_ERROR } from "@/lib/auth/config";
import { COUNTY_CITIES } from "@/lib/geo";

/** employers.summary: char_length(summary) < 160 (check constraint). */
export const SUMMARY_MAX = 159;
/** A technical default, not a SPEC number. [CONFIRM: listing description length limit] */
export const DESCRIPTION_MAX = 4000;
/** SPEC 7: max 10 career types per employer (trigger enforce_employer_career_type_limit). */
export const CAREER_TYPES_MAX = 10;
/** The employer-logos bucket's file_size_limit. [CONFIRM: 1 MB logo upload limit] */
export const LOGO_MAX_BYTES = 1_048_576;
/** SPEC 10.2 "512px": a PNG must be at least this many pixels on each side. [CONFIRM: logo size rule] */
export const LOGO_MIN_PX = 512;

export type ListingIntent = "save" | "publish";

export type ListingField = "logo" | "summary" | "description" | "careerTypes" | "cities" | "website" | "careersUrl";

export interface ListingValues {
  summary: string;
  description: string;
  careerTypes: string[];
  cities: string[];
  website: string;
  careersUrl: string;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Summary is plain text and the description is markdown without HTML (SPEC 7, 10.3). */
const HTML_TAG = /<\/?[a-z][\w-]*(?:\s[^>]*)?\/?>/i;

/** Collapses runs of spaces and line breaks in one-line text, so "under 160" counts what shows. */
function oneLine(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

const httpUrl = (label: string) =>
  z
    .string()
    .trim()
    .max(2000, { message: `${label} is too long. Use a shorter link.` })
    .refine((v) => v === "" || isHttpUrl(v), {
      message: `Enter ${label.toLowerCase()} starting with https://, like https://example.com`,
    });

export function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".");
  } catch {
    return false;
  }
}

export const listingSchema = z.object({
  summary: z
    .string()
    .transform(oneLine)
    .pipe(
      z
        .string()
        .max(SUMMARY_MAX, { message: "Keep the summary under 160 characters." })
        .refine((v) => !HTML_TAG.test(v), { message: "The summary is plain text. Remove the HTML tags." }),
    ),
  description: z
    .string()
    .trim()
    .max(DESCRIPTION_MAX, { message: `Keep the description under ${DESCRIPTION_MAX.toLocaleString("en-US")} characters.` })
    .refine((v) => !HTML_TAG.test(v), { message: "Use markdown, not HTML: remove the HTML tags." })
    .superRefine((v, ctx) => {
      // Paragraphs, lists and links only, as in news posts and the dashboard's editor.
      const issue = v ? markdownIssues(v)[0] : undefined;
      if (issue) ctx.addIssue({ code: "custom", message: issue });
    }),
  // The 10 cap is checked in parseListing, which knows the current set (see careerTypeLimitError).
  careerTypes: z.array(z.string().regex(SLUG, { message: "Choose career types from the list." })),
  cities: z.array(z.enum(COUNTY_CITIES, { message: "Choose cities from the list." })),
  website: httpUrl("Your website"),
  careersUrl: httpUrl("Your careers page"),
});

/** Reads the form's raw values (strings and repeated checkboxes) without validating them. */
export function readListingValues(form: FormData): ListingValues {
  const text = (name: string) => {
    const v = form.get(name);
    return typeof v === "string" ? v : "";
  };
  const list = (name: string) =>
    [...new Set(form.getAll(name).filter((v): v is string => typeof v === "string" && v !== ""))];
  return {
    summary: text("summary"),
    description: text("description"),
    careerTypes: list("careerTypes"),
    cities: list("cities"),
    website: text("website"),
    careersUrl: text("careersUrl"),
  };
}

export type ListingParse =
  | { ok: true; data: ListingValues }
  | { ok: false; fieldErrors: Partial<Record<ListingField, string>> };

/**
 * SPEC 7 caps an employer at 10 career types, but admin may set more (SPEC 9.3, Curri; the
 * trigger binds only employer users). A set already over 10 may shrink but not grow.
 */
export function careerTypeLimitError(next: readonly string[], current: readonly string[] = []): string | null {
  if (next.length <= CAREER_TYPES_MAX) return null;
  const have = new Set(current);
  const added = next.some((slug) => !have.has(slug));
  if (current.length > CAREER_TYPES_MAX && !added) return null;
  return `Choose up to ${CAREER_TYPES_MAX} career types. You chose ${next.length}.`;
}

export function parseListing(values: ListingValues, opts: { currentCareerTypes?: readonly string[] } = {}): ListingParse {
  const result = listingSchema.safeParse(values);
  const limit = careerTypeLimitError(values.careerTypes, opts.currentCareerTypes);
  if (result.success && !limit) return { ok: true, data: result.data };
  const fieldErrors: Partial<Record<ListingField, string>> = limit ? { careerTypes: limit } : {};
  if (result.success) return { ok: false, fieldErrors };
  for (const issue of result.error.issues) {
    const key = issue.path[0];
    if (typeof key === "string" && !(key in fieldErrors)) fieldErrors[key as ListingField] = issue.message;
  }
  return { ok: false, fieldErrors };
}

/**
 * What a listing needs before it goes public. The sweep publishes rows with a name, a website
 * and a city (SPEC 11); a member listing also needs its one-line summary.
 */
export function publishProblems(values: Pick<ListingValues, "summary" | "cities" | "website">): Partial<Record<ListingField, string>> {
  const problems: Partial<Record<ListingField, string>> = {};
  if (!values.summary) problems.summary = "Add a one-line summary before you publish.";
  if (values.cities.length === 0) problems.cities = "Choose at least one city before you publish.";
  if (!values.website) problems.website = "Add your website before you publish.";
  return problems;
}

// ---------------------------------------------------------------------------------------------
// Logo files
// ---------------------------------------------------------------------------------------------

export type LogoCheck =
  | { ok: true; contentType: "image/png" | "image/svg+xml"; extension: "png" | "svg" }
  | { ok: false; error: string };

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** Width and height from a PNG's IHDR chunk, or null when the bytes are not a PNG. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.length < 24) return null;
  if (!PNG_SIGNATURE.every((b, i) => bytes[i] === b)) return null;
  // IHDR is the first chunk: length (4), type "IHDR" (4), width (4), height (4).
  const type = String.fromCharCode(bytes[12]!, bytes[13]!, bytes[14]!, bytes[15]!);
  if (type !== "IHDR") return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

/*
 * SVG can carry script and external references. Logos are shown through <img>, which never runs
 * script, but the public bucket URL can be opened on its own, so anything active is refused
 * rather than cleaned up. Only files that pass this check reach the bucket: employer users cannot
 * write to it directly (20261028000500_logo_uploads.sql). [CONFIRM: rasterize SVG logos to PNG
 * instead of refusing unsafe ones?]
 */
const SVG_FORBIDDEN: { pattern: RegExp; reason: string }[] = [
  { pattern: /<script[\s>/]/i, reason: "a script" },
  { pattern: /\son[a-z]+\s*=/i, reason: "an event handler" },
  { pattern: /javascript:/i, reason: "a javascript: link" },
  { pattern: /<foreignObject[\s>/]/i, reason: "embedded HTML" },
  { pattern: /<(iframe|embed|object|audio|video|animate|set)[\s>/]/i, reason: "embedded content or animation" },
  { pattern: /<!(ENTITY|DOCTYPE)/i, reason: "a DOCTYPE or entity" },
  { pattern: /(?:xlink:)?href\s*=\s*["']?\s*(?!#)[^\s"'>]/i, reason: "a link to another file" },
  { pattern: /url\(\s*["']?\s*(?!#)[^)\s"']/i, reason: "a link to another file" },
  { pattern: /@import/i, reason: "an imported style sheet" },
];

/** Checks a logo upload: PNG (at least 512px a side) or plain SVG, up to 1 MB. Reads the bytes, not the claimed type. */
export function checkLogo(bytes: Uint8Array): LogoCheck {
  if (bytes.length === 0) return { ok: false, error: "That file is empty. Choose a PNG or SVG logo." };
  if (bytes.length > LOGO_MAX_BYTES) return { ok: false, error: "That file is over 1 MB. Export a smaller PNG or SVG." };

  const png = pngSize(bytes);
  if (png) {
    if (png.width < LOGO_MIN_PX || png.height < LOGO_MIN_PX) {
      return {
        ok: false,
        error: `That PNG is ${png.width} by ${png.height} pixels. Use one at least ${LOGO_MIN_PX} by ${LOGO_MIN_PX}, or an SVG.`,
      };
    }
    return { ok: true, contentType: "image/png", extension: "png" };
  }

  const text = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
  const head = text.replace(/^﻿/, "").trimStart();
  const looksSvg = /^(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head);
  if (!looksSvg) return { ok: false, error: "Choose a PNG or SVG file. Other formats are not accepted." };
  const found = SVG_FORBIDDEN.find((f) => f.pattern.test(text));
  if (found) {
    return {
      ok: false,
      error: `That SVG contains ${found.reason}, which we cannot accept. Export a plain SVG or a PNG.`,
    };
  }
  return { ok: true, contentType: "image/svg+xml", extension: "svg" };
}

// ---------------------------------------------------------------------------------------------
// Form state shared by the Server Action and the client form
// ---------------------------------------------------------------------------------------------

/** The message every write returns in demo mode (the AUTH contract wording, lib/auth/config.ts). */
export const DEMO_MODE_MESSAGE = DEMO_WRITE_ERROR;

/** The message a save returns while the claim waits for admin review (lib/auth/config.ts). */
export const CLAIM_PENDING_MESSAGE = CLAIM_PENDING_WRITE_ERROR;

export interface ListingFormState {
  status: "idle" | "error" | "saved";
  /** Form-level message: the error summary or the success line. */
  message: string;
  fieldErrors: Partial<Record<ListingField, string>>;
  /** The submitted values, so a failed submit keeps what the employer typed. */
  values: ListingValues | null;
  /** Whether the listing is public after this save. */
  published: boolean | null;
  /** The logo URL after this save, when a new logo was uploaded. */
  logoUrl: string | null;
  /** Bumped on every response, so the form remounts with the returned values. */
  version: number;
}

export const initialListingState: ListingFormState = {
  status: "idle",
  message: "",
  fieldErrors: {},
  values: null,
  published: null,
  logoUrl: null,
  version: 0,
};
