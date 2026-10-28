/**
 * zod schemas for the admin Server Actions on /admin/claims and /admin/featured (the employer
 * editor has its own in employer-edit.ts). Each takes the submitted FormData and returns the parsed
 * input or the first error in plain words. Pure and client-safe.
 */
import { z } from "zod";
import { countyDateToIso } from "./employer-edit";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const REQUEST_GONE = "This request could not be found. Reload the page.";

const uuid = (message: string) => z.string().trim().regex(UUID, message);

function str(form: FormData, key: string): string {
  const v = form.get(key);
  return typeof v === "string" ? v : "";
}

export type Parsed<T, F extends string = string> = { ok: true; value: T } | { ok: false; message: string; fieldErrors: Partial<Record<F, string>> };

function result<T, F extends string>(parsed: z.ZodSafeParseResult<T>): Parsed<T, F> {
  if (parsed.success) return { ok: true, value: parsed.data };
  const fieldErrors: Partial<Record<F, string>> = {};
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0] ?? "") as F;
    if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
  }
  return { ok: false, message: parsed.error.issues[0]?.message ?? REQUEST_GONE, fieldErrors };
}

// ---------------------------------------------------------------------------------------------
// Claims
// ---------------------------------------------------------------------------------------------

const approveSchema = z.object({
  employerId: uuid(REQUEST_GONE),
  userId: uuid(REQUEST_GONE),
  removeOthers: z.boolean(),
});

export type ApproveInput = z.output<typeof approveSchema>;

export function parseApproveClaim(form: FormData): Parsed<ApproveInput> {
  return result(approveSchema.safeParse({ employerId: str(form, "employer_id"), userId: str(form, "user_id"), removeOthers: form.get("remove_others") === "on" }));
}

const rejectSchema = z.object({
  employerId: uuid(REQUEST_GONE),
  /** Blank for a pending claim with no account attached. */
  userId: z.union([z.literal("").transform(() => null), uuid(REQUEST_GONE)]),
  endMembershipIds: z.array(uuid(REQUEST_GONE)).max(50).transform((ids) => [...new Set(ids)]),
});

export type RejectInput = z.output<typeof rejectSchema>;

export function parseRejectClaim(form: FormData): Parsed<RejectInput> {
  return result(
    rejectSchema.safeParse({
      employerId: str(form, "employer_id"),
      userId: str(form, "user_id").trim(),
      endMembershipIds: form.getAll("end_membership").filter((v): v is string => typeof v === "string"),
    }),
  );
}

// ---------------------------------------------------------------------------------------------
// Featured placements
// ---------------------------------------------------------------------------------------------

const weight = z
  .string()
  .trim()
  .regex(/^\d{1,3}$/, "Enter a weight from 1 to 100.")
  .transform(Number)
  .refine((n) => n >= 1 && n <= 100, "Enter a weight from 1 to 100.");

export type PlacementField = "employer_id" | "weight" | "notes" | "ends_on";

const addSchema = z.object({
  employer_id: uuid("Choose a member employer."),
  weight,
  notes: z
    .string()
    .trim()
    .max(200, "Keep the notes under 201 characters.")
    .transform((v) => v || null),
  ends_on: z
    .string()
    .trim()
    .refine((v) => v === "" || countyDateToIso(v) !== null, "Enter the end as a date, like 2027-06-30.")
    .transform((v) => (v ? countyDateToIso(v) : null)),
});

export type AddPlacementInput = z.output<typeof addSchema>;

export function parseAddPlacement(form: FormData): Parsed<AddPlacementInput, PlacementField> {
  return result(addSchema.safeParse({ employer_id: str(form, "employer_id"), weight: str(form, "weight"), notes: str(form, "notes"), ends_on: str(form, "ends_on") }));
}

const updateSchema = z.discriminatedUnion("intent", [
  z.object({ placementId: uuid("That placement could not be found. Reload the page."), intent: z.literal("pause") }),
  z.object({ placementId: uuid("That placement could not be found. Reload the page."), intent: z.literal("resume") }),
  z.object({ placementId: uuid("That placement could not be found. Reload the page."), intent: z.literal("end") }),
  z.object({ placementId: uuid("That placement could not be found. Reload the page."), intent: z.literal("weight"), weight }),
]);

export type UpdatePlacementInput = z.output<typeof updateSchema>;

export function parseUpdatePlacement(form: FormData): Parsed<UpdatePlacementInput> {
  const intent = str(form, "intent");
  const raw = { placementId: str(form, "placement_id"), intent, ...(intent === "weight" ? { weight: str(form, "weight") } : {}) };
  const parsed = updateSchema.safeParse(raw);
  if (!parsed.success && !["pause", "resume", "end", "weight"].includes(intent)) {
    return { ok: false, message: "Choose an action.", fieldErrors: {} };
  }
  return result(parsed);
}
