import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { recordQuizStart } from "@/lib/data/admin-ops";
import { getActiveSchool } from "@/lib/data/schools";
import { serviceDbOrNull } from "@/lib/data/supabase";
import { allowRequest, hashKeyPart } from "@/lib/rate-limit";
import { clientIp } from "@/lib/client-ip";

/**
 * POST /api/quiz/start: counts one quiz start for the completion rate on /admin/quiz (completed
 * sessions / starts). The quiz sends it with navigator.sendBeacon when Start is pressed, with the
 * school code or nothing.
 *
 * Stores a count per county day and school code (quiz_starts_daily), nothing else: no IP, no user
 * agent, no session id. The caller's IP is only hashed into the rate limit key. A school code is
 * kept only when it names an active school; any other code counts as a start with no school.
 * Always answers 204 when the body is valid, whether or not the count could be saved (seed mode
 * has no database), so the quiz never waits on it.
 */
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 512;
/** Generous per network: a whole class may start at once behind one school IP address. */
export const STARTS_PER_WINDOW = 120;
export const WINDOW_SECONDS = 600;

const bodySchema = z
  .object({
    school: z.string().max(100).optional(),
  })
  .strict();

function sameSiteOrNone(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.nextUrl.host;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!sameSiteOrNone(request)) return new NextResponse(null, { status: 403 });

  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return new NextResponse(null, { status: 413 });
  let json: unknown = {};
  if (text.trim() !== "") {
    try {
      json = JSON.parse(text);
    } catch {
      return new NextResponse(null, { status: 400 });
    }
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) return new NextResponse(null, { status: 400 });

  const ip = clientIp(request.headers);
  if (!(await allowRequest(`quiz-start:${await hashKeyPart(ip)}`, STARTS_PER_WINDOW, WINDOW_SECONDS))) {
    return new NextResponse(null, { status: 429 });
  }

  const school = parsed.data.school ? await getActiveSchool(parsed.data.school) : null;
  await recordQuizStart(serviceDbOrNull(), school?.code ?? null);
  return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
