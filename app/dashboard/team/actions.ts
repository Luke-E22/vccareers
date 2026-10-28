"use server";

import { revalidatePath } from "next/cache";
import { getEmployerContext, OWNER_ONLY_ERROR, SIGNED_OUT_WRITE_ERROR } from "@/lib/auth/session";

const CLAIM_PENDING_INVITE_ERROR = "Your claim is waiting for review. You can invite editors once we confirm it.";
import { inviteDeps } from "@/lib/data/dashboard";
import { siteUrl } from "@/lib/env";
import { allowRequest } from "@/lib/rate-limit";
import { DEMO_WRITE_MESSAGE, errorState, successState, type FormState } from "../_lib/form-state";
import { inviteEditorFlow, inviteSchema } from "../_lib/invite";

/**
 * Team: the owner invites an editor by email (SPEC 10.4). The caller is verified as the
 * employer's owner before the service role is touched (auth admin invite, employer_users row).
 */
export async function inviteEditor(_prev: FormState<"email">, formData: FormData): Promise<FormState<"email">> {
  const ctx = await getEmployerContext();
  if (!ctx) return errorState(SIGNED_OUT_WRITE_ERROR);

  const raw = formData.get("email");
  const submitted = { email: typeof raw === "string" ? raw : "" };
  const parsed = inviteSchema.safeParse(submitted);
  const fieldErrors = parsed.success ? {} : { email: parsed.error.issues[0]?.message ?? "Enter an email address." };
  if (ctx.demo) return errorState(DEMO_WRITE_MESSAGE, fieldErrors, submitted);
  if (ctx.role !== "owner") return errorState(OWNER_ONLY_ERROR, {}, submitted);
  // Invites use the service role, so this check is the only guard: a claim waiting for review does
  // not get to add people to someone else's listing.
  if (ctx.employer.claimPending) return errorState(CLAIM_PENDING_INVITE_ERROR, {}, submitted);
  if (!parsed.success) return errorState("Check the email address.", fieldErrors, submitted);

  if (!(await allowRequest(`dashboard-invite:${ctx.employer.id}`, 10, 86_400))) {
    return errorState("You've sent a lot of invitations today. Try again tomorrow.");
  }

  const result = await inviteEditorFlow(inviteDeps(), {
    employer: { id: ctx.employer.id, name: ctx.employer.name },
    inviterEmail: ctx.user.email,
    email: parsed.data.email,
    siteUrl,
    now: new Date(),
  });
  if (!result.ok) return errorState(result.message, {}, submitted);
  revalidatePath("/dashboard");
  return successState(result.message);
}
