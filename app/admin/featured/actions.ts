"use server";

import { revalidatePath } from "next/cache";
import { parseAddPlacement, parseUpdatePlacement } from "@/lib/admin/action-schemas";
import { ADMIN_WRITE_FAILED, adminError, adminSuccess, type AdminFormState } from "@/lib/admin/form-state";
import { adminForWrite } from "@/lib/auth/session";
import { createAdminPlacement, updateAdminPlacement, type AdminWriteResult, type PlacementPatch } from "@/lib/data/admin-employers";

function failure(result: Extract<AdminWriteResult<unknown>, { ok: false }>): string {
  if (result.code === "not_found") return "That placement or employer no longer exists. Reload the page.";
  if (result.code === "invalid" && /only a member/.test(result.message)) return "Only a member listing can be featured.";
  if (result.code === "invalid" && /end must come after/.test(result.message)) return "The end date must come after the start.";
  if (result.code === "invalid") return "That change is not allowed. Check the weight and the dates.";
  return ADMIN_WRITE_FAILED;
}

function revalidateFeatured(): void {
  revalidatePath("/admin", "layout");
  revalidatePath("/about/featured");
}

/** Adds an admin-made placement (no Stripe subscription item), active from now. */
export async function addPlacementAction(_prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  const guard = await adminForWrite();
  if (!guard.ok) return adminError(guard.error);
  const input = parseAddPlacement(formData);
  if (!input.ok) return adminError(input.message, input.fieldErrors);
  const { employer_id: employerId, weight, notes, ends_on: endsAt } = input.value;

  const result = await createAdminPlacement(guard.admin, { employerId, weight, notes, startsAt: null, endsAt });
  if (!result.ok) return adminError(failure(result));
  revalidateFeatured();
  return adminSuccess(`Added. The placement runs from now${endsAt ? " until the end date" : ""}, with weight ${weight}, and shows only when the employer fits a taker's top career types.`);
}

/** Pause, resume, end, or change the weight of one placement. */
export async function updatePlacementAction(_prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  const guard = await adminForWrite();
  if (!guard.ok) return adminError(guard.error);
  const input = parseUpdatePlacement(formData);
  if (!input.ok) return adminError(input.message);
  const { placementId } = input.value;
  let patch: PlacementPatch;
  let done: string;
  switch (input.value.intent) {
    case "pause":
      patch = { status: "paused" };
      done = "Paused. It stops showing in quiz results until you resume it.";
      break;
    case "resume":
      patch = { status: "active" };
      done = "Resumed. It shows in quiz results again when the employer fits.";
      break;
    case "end":
      patch = { status: "ended" };
      done = "Ended today.";
      break;
    case "weight":
      patch = { weight: input.value.weight };
      done = `Weight set to ${input.value.weight}.`;
      break;
  }
  const result = await updateAdminPlacement(guard.admin, placementId, patch);
  if (!result.ok) return adminError(failure(result));
  revalidateFeatured();
  return adminSuccess(Object.keys(result.value.changes).length === 0 ? "Nothing changed." : done);
}
