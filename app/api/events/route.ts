import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isEmployerEventKind, recordEmployerEvents, type EmployerEventKind } from "@/lib/data/events";
import { allowRequest, hashKeyPart } from "@/lib/rate-limit";

/**
 * Client-side employer events that a server render cannot see: clicks out to an employer's site,
 * featured card clicks, post link clicks. Sent with navigator.sendBeacon. No PII is stored; the
 * caller's IP is only hashed into a rate limit key.
 */
const bodySchema = z.object({
  employer: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120),
  kind: z.string().refine(isEmployerEventKind),
  post: z.string().uuid().optional(),
});

// Views of ISR pages are counted from the client because the server render is cached.
const CLIENT_KINDS = new Set(["profile_view", "post_view", "featured_click", "outbound_click", "post_click"]);

export async function POST(request: NextRequest) {
  let json: unknown;
  try {
    json = JSON.parse(await request.text());
  } catch {
    return new NextResponse(null, { status: 400 });
  }
  const parsed = bodySchema.safeParse(json);
  if (!parsed.success || !CLIENT_KINDS.has(parsed.data.kind)) return new NextResponse(null, { status: 400 });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  if (!(await allowRequest(`events:${await hashKeyPart(ip)}`, 60, 60))) return new NextResponse(null, { status: 429 });

  await recordEmployerEvents([
    { employerSlug: parsed.data.employer, kind: parsed.data.kind as EmployerEventKind, newsPostId: parsed.data.post ?? null },
  ]);
  return new NextResponse(null, { status: 204 });
}
