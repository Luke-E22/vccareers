"use server";

import { redirect } from "next/navigation";
import { confirmedPath, confirmSubscription } from "./confirm";

/**
 * The Confirm button on /newsletter/confirm (SPEC 13.6 double opt-in): confirms the subscriber the
 * token names, then redirects (303) to /newsletter/confirmed, whose URL carries no token.
 */
export async function confirmNewsletter(formData: FormData): Promise<void> {
  const status = await confirmSubscription(formData.get("token"));
  redirect(confirmedPath(status));
}
