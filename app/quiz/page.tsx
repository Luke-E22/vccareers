import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Band } from "@/components/layout/Band";
import { QuizFlow } from "@/components/quiz/QuizFlow";
import { getActiveSchool, type ActiveSchool } from "@/lib/data/schools";
import { SCHOOL_COOKIE } from "@/lib/quiz/school-code";
import { pageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = pageMetadata({
  title: "Career quiz",
  description:
    "A free career quiz for Ventura County students. Answer 40 quick questions and see the careers that fit you and the local employers hiring for them. No account, no email.",
  path: "/quiz",
});

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * /quiz (SPEC 6, 8.1). The page resolves school attribution on the server (?school= first, then
 * the vcc_school cookie, active codes only); everything else happens in the client QuizFlow.
 */
export default async function QuizPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const schoolParam = first(params.school);
  const cookieCode = (await cookies()).get(SCHOOL_COOKIE)?.value ?? null;

  // `/quiz?school=` (empty) is the remove-school link without JavaScript.
  const removeRequested = schoolParam !== undefined && schoolParam.trim() === "";
  let school: ActiveSchool | null = null;
  let fromParam = false;
  if (!removeRequested) {
    if (schoolParam) {
      school = await getActiveSchool(schoolParam);
      fromParam = school !== null;
    }
    if (!school && cookieCode) school = await getActiveSchool(cookieCode);
  }

  return (
    <Band as="div" tone="surface" size="quiz">
      <QuizFlow
        school={school ? { code: school.code, name: school.schoolName } : null}
        rememberSchool={fromParam && school !== null && cookieCode !== school.code}
        forgetSchool={removeRequested && cookieCode !== null}
        restart={params.retake !== undefined}
      />
      <noscript>
        <p className="type-body mt-6 text-center text-ink">The quiz needs JavaScript. Turn it on, then reload this page.</p>
      </noscript>
    </Band>
  );
}
