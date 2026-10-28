/**
 * The inline employer editor on /admin/employers: the outreach fields, published, status and the
 * career type links. Parses the submitted FormData with zod into the patch
 * admin_update_employer() takes. Pure and client-safe.
 */
import { z } from "zod";
import { OUTREACH_STATUSES } from "./types";

/** Statuses admin can choose. member and lapsed follow billing; member needs a live membership. */
export const ADMIN_SETTABLE_STATUSES = ["basic", "hidden", "member"] as const;
export type AdminSettableStatus = (typeof ADMIN_SETTABLE_STATUSES)[number];

export const EMPLOYER_EDIT_FIELDS = [
  "outreach_status",
  "priority",
  "contact_name",
  "contact_title",
  "contact_email",
  "contact_phone",
  "last_contacted_at",
  "next_followup_at",
  "outreach_notes",
  "published",
  "status",
  "career_types",
] as const;
export type EmployerEditField = (typeof EMPLOYER_EDIT_FIELDS)[number];

const TIME_ZONE = "America/Los_Angeles";

function countyParts(at: Date): { date: string; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")), minute: Number(get("minute")) };
}

/** A YYYY-MM-DD date as the ISO instant of midnight that day in Ventura County (PST or PDT). */
export function countyDateToIso(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  for (const offset of ["-08:00", "-07:00"]) {
    const at = new Date(`${date}T00:00:00${offset}`);
    if (Number.isNaN(at.getTime())) return null;
    const p = countyParts(at);
    if (p.date === date && p.hour === 0 && p.minute === 0) return at.toISOString();
  }
  return null;
}

/** An ISO instant as the YYYY-MM-DD county date (the value of a date input), or "". */
export function isoToCountyDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? "" : countyParts(at).date;
}

const text = (max: number, label: string) =>
  z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v.length <= max, `Keep the ${label} under ${max + 1} characters.`)
    .transform((v) => (v === "" ? null : v));

const dateField = (label: string) =>
  z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v === "" || countyDateToIso(v) !== null, `Enter the ${label} as a date, like 2026-11-05.`)
    .transform((v) => (v === "" ? null : countyDateToIso(v)));

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const employerEditSchema = z.object({
  employer_id: z.string().regex(UUID, "This listing could not be found. Reload the page."),
  /**
   * The listing's updated_at when the editor was rendered (blank in demo mode). The save is
   * refused when the row changed since, so a stale form never overwrites status or published.
   */
  expected_updated_at: z
    .string()
    .transform((v) => v.trim())
    .refine((v) => v === "" || !Number.isNaN(Date.parse(v)), "This listing could not be found. Reload the page.")
    .transform((v) => (v === "" ? null : v)),
  outreach_status: z.enum(OUTREACH_STATUSES, { message: "Choose an outreach status." }),
  priority: z
    .enum(["", "1", "2", "3"], { message: "Choose a priority from 1 to 3, or none." })
    .transform((v) => (v === "" ? null : Number(v))),
  contact_name: text(120, "contact name"),
  contact_title: text(120, "contact title"),
  contact_email: text(254, "contact email").refine(
    (v) => v === null || z.email().safeParse(v).success,
    "Enter an email address like name@example.com, or leave it blank.",
  ),
  contact_phone: text(40, "phone number"),
  last_contacted_at: dateField("last contact"),
  next_followup_at: dateField("next follow-up"),
  outreach_notes: text(4000, "notes"),
  published: z.boolean(),
  // lapsed is accepted only as "unchanged": admin_update_employer() refuses a change to it.
  status: z.enum([...ADMIN_SETTABLE_STATUSES, "lapsed"], { message: "Choose basic, hidden or member." }),
  /** Null when the form had no career type group (links stay as they are). */
  career_types: z.array(z.string().regex(UUID, "Choose career types from the list.")).max(100).nullable(),
});

export type EmployerEdit = z.output<typeof employerEditSchema>;

export interface EmployerEditPatch {
  outreach_status: EmployerEdit["outreach_status"];
  priority: number | null;
  contact_name: string | null;
  contact_title: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  last_contacted_at: string | null;
  next_followup_at: string | null;
  outreach_notes: string | null;
  published: boolean;
  status: AdminSettableStatus | "lapsed";
}

export type EmployerEditResult =
  | { ok: true; employerId: string; expectedUpdatedAt: string | null; patch: EmployerEditPatch; careerTypeIds: string[] | null }
  | { ok: false; fieldErrors: Partial<Record<EmployerEditField | "employer_id", string>> };

function str(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
}

/**
 * The editor's FormData: text fields, `published` as a checkbox ("on" when checked), and the career
 * type checkboxes (`career_types`, one value each) when `career_types_present` says the group was
 * in the form.
 */
export function parseEmployerEdit(form: FormData): EmployerEditResult {
  const raw = {
    employer_id: str(form, "employer_id"),
    expected_updated_at: str(form, "expected_updated_at"),
    outreach_status: str(form, "outreach_status"),
    priority: str(form, "priority"),
    contact_name: str(form, "contact_name"),
    contact_title: str(form, "contact_title"),
    contact_email: str(form, "contact_email"),
    contact_phone: str(form, "contact_phone"),
    last_contacted_at: str(form, "last_contacted_at"),
    next_followup_at: str(form, "next_followup_at"),
    outreach_notes: str(form, "outreach_notes"),
    published: form.get("published") === "on",
    status: str(form, "status"),
    career_types: form.get("career_types_present") === "1"
      ? [...new Set(form.getAll("career_types").filter((v): v is string => typeof v === "string"))]
      : null,
  };
  const result = employerEditSchema.safeParse(raw);
  if (!result.success) {
    const fieldErrors: Partial<Record<EmployerEditField | "employer_id", string>> = {};
    for (const issue of result.error.issues) {
      const path = String(issue.path[0] ?? "");
      const key = (path === "expected_updated_at" ? "employer_id" : path) as EmployerEditField | "employer_id";
      if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, fieldErrors };
  }
  const { employer_id, expected_updated_at, career_types, ...patch } = result.data;
  return { ok: true, employerId: employer_id, expectedUpdatedAt: expected_updated_at, patch, careerTypeIds: career_types };
}

/** Field names in the order the form shows them, for focusing the first error. */
export function firstErrorField(errors: Partial<Record<string, string>>): string | null {
  return EMPLOYER_EDIT_FIELDS.find((f) => errors[f]) ?? null;
}
