import { NextResponse, type NextRequest } from "next/server";
import type { ActiveSchool } from "@/lib/data/schools";
import { SCHOOL_COOKIE, SCHOOL_COOKIE_MAX_AGE, normalizeSchoolCode } from "@/lib/quiz/school-code";

/**
 * `/s/[schoolCode]` (SPEC 6): validates the code, sets the vcc_school attribution cookie and sends
 * the taker to `/quiz?school=<code>`. An unknown, inactive or malformed code goes to plain `/quiz`
 * and sets nothing. Built as a factory so tests can inject the school lookup.
 */
export type SchoolLookup = (code: string) => Promise<ActiveSchool | null>;

export interface SchoolRouteContext {
  params: Promise<{ schoolCode: string }>;
}

export function createSchoolRedirect(lookup: SchoolLookup) {
  return async function GET(request: NextRequest, context: SchoolRouteContext): Promise<NextResponse> {
    const { schoolCode } = await context.params;
    const code = normalizeSchoolCode(schoolCode);
    let school: ActiveSchool | null = null;
    if (code) {
      try {
        school = await lookup(code);
      } catch (err) {
        console.error("[/s] school lookup failed", err);
      }
    }

    // A plain URL (not nextUrl.clone(), which keeps a trailing slash from /s/).
    const target = new URL("/quiz", request.url);
    if (school) target.searchParams.set("school", school.code);

    const response = NextResponse.redirect(target, 307);
    response.headers.set("Cache-Control", "private, no-store");
    if (school) {
      response.cookies.set({
        name: SCHOOL_COOKIE,
        value: school.code,
        path: "/",
        maxAge: SCHOOL_COOKIE_MAX_AGE,
        sameSite: "lax",
        httpOnly: false,
        secure: target.protocol === "https:",
      });
    }
    return response;
  };
}
