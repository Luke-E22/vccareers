import { getActiveSchool } from "@/lib/data/schools";
import { createSchoolRedirect } from "./handler";

// Sets a cookie per request; never cached.
export const dynamic = "force-dynamic";

export const GET = createSchoolRedirect(getActiveSchool);
