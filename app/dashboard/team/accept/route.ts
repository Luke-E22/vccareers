import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { acceptInvite, isUuid } from "@/lib/data/dashboard";
import { hasSupabase } from "@/lib/env";
import { acceptPath } from "../../_lib/invite";

/**
 * Where an invited editor lands: the invitation email links to /auth/callback with
 * next=/dashboard/team/accept?employer=<id>. The callback signs them in and already accepts pending
 * invitations; this handler makes sure the signed-in user's own row for this employer has
 * accepted_at (what is_employer_user() checks), then opens the dashboard with a welcome note.
 */
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const employer = request.nextUrl.searchParams.get("employer");
  const to = (path: string) => NextResponse.redirect(new URL(path, request.nextUrl.origin), { status: 303 });
  if (!hasSupabase || !isUuid(employer)) return to("/dashboard");

  const user = await getSessionUser();
  if (!user) return to(`/sign-in?next=${encodeURIComponent(acceptPath(employer))}`);

  const accepted = await acceptInvite(employer, user.id);
  return to(accepted ? "/dashboard?saved=joined" : "/dashboard");
}
