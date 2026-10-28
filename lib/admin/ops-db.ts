import "server-only";

import { isAdminEmail } from "@/lib/auth/config";
import { isDemo } from "@/lib/auth/session";
import type { SessionUser } from "@/lib/auth/types";
import type { OpsDb } from "@/lib/data/admin-ops";
import { serviceDbOrNull } from "@/lib/data/supabase";

/**
 * The service role client for the admin operations pages and actions (quiz, schools, inquiries,
 * news, careers), built only for the admin that requireAdmin() or adminForWrite() returned.
 * Checks the email against ADMIN_EMAILS again (like lib/data/admin-employers.ts serviceDb), so a
 * caller that skipped the guard fails loudly instead of reading the inboxes. Null in demo mode
 * (whatever env values are set) and without a fully configured Supabase project, which the
 * lib/data/admin-ops.ts functions treat as seed mode.
 */
export function opsServiceDb(admin: Pick<SessionUser, "email">): OpsDb | null {
  if (isDemo()) return null;
  if (!isAdminEmail(admin.email)) throw new Error("admin ops: the caller is not on ADMIN_EMAILS");
  return serviceDbOrNull();
}
