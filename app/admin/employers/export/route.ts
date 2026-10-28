import { NextResponse, type NextRequest } from "next/server";
import { CSV_CONTENT_TYPE, attachmentHeader } from "@/lib/admin/csv";
import { employersCsv, employersCsvFilename } from "@/lib/admin/employer-csv";
import { parseEmployerFilters } from "@/lib/admin/employer-filters";
import { getAdminUser } from "@/lib/auth/session";
import { listAdminEmployers, recordAdminAudit } from "@/lib/data/admin-employers";

export const dynamic = "force-dynamic";

/**
 * GET /admin/employers/export?q=&status=&outreach=: the current filtered view of the admin
 * employers table, every page, every column (outreach included), as a UTF-8 CSV with a BOM and
 * spreadsheet formulas neutralized (lib/admin/csv.ts). Admin only: middleware sends signed-out
 * visitors to sign-in, and anyone not on ADMIN_EMAILS gets a 404. The export is audited (it holds
 * contact details), and refused with 503 when the audit row cannot be written. In demo mode the
 * contact columns are blank (lib/data/admin-employers.ts loadSeedAdmin).
 */
export async function GET(request: NextRequest) {
  const admin = await getAdminUser();
  if (!admin) return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

  const filters = parseEmployerFilters(request.nextUrl.searchParams);
  const page = await listAdminEmployers(admin, { q: filters.q, status: filters.status, outreach: filters.outreach }, { perPage: null });
  const now = new Date();
  const audit = await recordAdminAudit(admin, {
    action: "employer.export",
    targetTable: "employers",
    targetId: null,
    changes: { rows: page.items.length, q: filters.q || null, status: filters.status, outreach: filters.outreach },
  });
  // Fail closed: contact details are never served without their audit row.
  if (!audit.ok) {
    return new NextResponse("The export could not be logged, so it was not sent. Try again in a minute.", {
      status: 503,
      headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return new NextResponse(employersCsv(page.items), {
    status: 200,
    headers: {
      "Content-Type": CSV_CONTENT_TYPE,
      "Content-Disposition": attachmentHeader(employersCsvFilename(now)),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
