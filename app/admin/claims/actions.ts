"use server";

import { revalidatePath } from "next/cache";
import { REQUEST_GONE, parseApproveClaim, parseRejectClaim } from "@/lib/admin/action-schemas";
import { claimApprovedEmail, claimRejectedEmail } from "@/lib/admin/emails";
import { ADMIN_WRITE_FAILED, adminError, adminSuccess, type AdminFormState } from "@/lib/admin/form-state";
import { adminForWrite } from "@/lib/auth/session";
import { getStripe, hasStripe } from "@/lib/billing/stripe";
import { approveClaim, rejectClaim, type AdminWriteResult } from "@/lib/data/admin-employers";
import { billingSiteUrl } from "@/lib/data/memberships";
import { env } from "@/lib/env";
import { sendEmail } from "@/lib/email/send";

function failure(result: Extract<AdminWriteResult<unknown>, { ok: false }>): string {
  if (result.code === "not_found") return REQUEST_GONE;
  if (result.code === "conflict" && /another claim/.test(result.message)) {
    return "Another claim on this listing is waiting. Decide that one first, or check Remove the other team members.";
  }
  if (result.code === "conflict") return "This request was already decided. Reload the page.";
  if (result.code === "invalid" && /live membership/.test(result.message)) {
    return "This listing has no live membership any more, so it cannot become a member. Reject the request, or check its billing in Stripe.";
  }
  return ADMIN_WRITE_FAILED;
}

function revalidateListing(): void {
  revalidatePath("/admin", "layout");
  revalidatePath("/directory", "layout");
  revalidatePath("/news", "layout");
  revalidatePath("/about/featured");
  // Home lists members first and shows their news.
  revalidatePath("/");
}

/**
 * Approve (SPEC 10.2 step 3, PROGRESS.md Phase 5 "Next"): admin_approve_claim() accepts the
 * requester's owner row, makes the listing a claimed member, clears the claim flags and resumes the
 * placements held for the claim; then the owner gets an email.
 */
export async function approveClaimAction(_prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  const guard = await adminForWrite();
  if (!guard.ok) return adminError(guard.error);
  const input = parseApproveClaim(formData);
  if (!input.ok) return adminError(input.message);

  const result = await approveClaim(guard.admin, input.value);
  if (!result.ok) return adminError(failure(result));
  revalidateListing();

  const { employerName, requesterEmail, placementsResumed, teamRemoved } = result.value;
  const parts = [`Approved. ${employerName} is now a member listing.`];
  if (placementsResumed > 0) parts.push(`${placementsResumed === 1 ? "Its featured placement is" : `${placementsResumed} featured placements are`} running again.`);
  if (teamRemoved > 0) parts.push(`We removed ${teamRemoved === 1 ? "1 other team member" : `${teamRemoved} other team members`}.`);
  if (requesterEmail) {
    const sent = await sendEmail(
      claimApprovedEmail({ to: requesterEmail, employerName, signInUrl: new URL("/sign-in", billingSiteUrl()).toString() }),
    );
    parts.push(sent.sent ? `We emailed ${requesterEmail}.` : `The email to ${requesterEmail} did not send, so write to them yourself.`);
  }
  return adminSuccess(parts.join(" "));
}

/**
 * Reject: admin_reject_claim() removes the requester from the listing, keeps the listing's status
 * (basic stays basic), hides posts the claimant wrote while waiting, ends the memberships admin
 * checked (lapsed, no grace) and the placements held for the claim. Those subscriptions are then
 * canceled in Stripe when Stripe is configured. Nothing is refunded here: refunds are decided in
 * Stripe by hand [CONFIRM: refund policy for a rejected claim]. The requester gets an email.
 */
export async function rejectClaimAction(_prev: AdminFormState, formData: FormData): Promise<AdminFormState> {
  const guard = await adminForWrite();
  if (!guard.ok) return adminError(guard.error);
  const input = parseRejectClaim(formData);
  if (!input.ok) return adminError(input.message);

  const result = await rejectClaim(guard.admin, input.value);
  if (!result.ok) return adminError(failure(result));
  revalidateListing();

  const { employerName, requesterEmail, postsHidden, placementsEnded, membershipsEnded } = result.value;
  const parts = [`Rejected. ${requesterEmail ?? "The requester"} is off the ${employerName} listing, which keeps its status.`];
  if (postsHidden > 0) parts.push(`We hid ${postsHidden === 1 ? "1 post" : `${postsHidden} posts`} they wrote while they waited.`);
  if (placementsEnded > 0) parts.push(`${placementsEnded === 1 ? "1 held featured placement" : `${placementsEnded} held featured placements`} ended.`);

  const canceled: string[] = [];
  const cancelByHand: string[] = [];
  for (const m of membershipsEnded) {
    if (!m.stripeSubscriptionId) continue;
    if (!hasStripe) {
      cancelByHand.push(m.stripeSubscriptionId);
      continue;
    }
    try {
      await getStripe().subscriptions.cancel(m.stripeSubscriptionId, {
        prorate: false,
        cancellation_details: { comment: "Listing claim rejected by VC Careers admin" },
      });
      canceled.push(m.stripeSubscriptionId);
    } catch (err) {
      console.error(`[admin] cancel ${m.stripeSubscriptionId} failed: ${err instanceof Error ? err.message : String(err)}`);
      cancelByHand.push(m.stripeSubscriptionId);
    }
  }
  if (membershipsEnded.length > 0) parts.push(`${membershipsEnded.length === 1 ? "1 membership" : `${membershipsEnded.length} memberships`} ended.`);
  if (canceled.length > 0) parts.push(`Canceled in Stripe: ${canceled.join(", ")}.`);
  if (cancelByHand.length > 0) parts.push(`Cancel in Stripe yourself: ${cancelByHand.join(", ")}.`);
  if (membershipsEnded.length > 0) parts.push("Nothing was refunded. Refund in Stripe if the refund policy calls for it.");

  if (requesterEmail) {
    const sent = await sendEmail(
      claimRejectedEmail({ to: requesterEmail, employerName, membershipEnded: membershipsEnded.length > 0, replyTo: env.ADMIN_NOTIFY_EMAIL }),
    );
    parts.push(sent.sent ? `We emailed ${requesterEmail}.` : `The email to ${requesterEmail} did not send, so write to them yourself.`);
  }
  return adminSuccess(parts.join(" "));
}
