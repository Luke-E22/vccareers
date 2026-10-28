import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EmployerContext } from "@/lib/auth/types";
import { CLAIM_PENDING_WRITE_ERROR, DEMO_WRITE_ERROR } from "@/lib/auth/config";

/*
 * saveListing with injected fakes: the auth guard, the lib/data/dashboard writes and a fake
 * service-role client. Proves the order of checks (demo, owner, stale form, validation) and that
 * the service role is reached only to publish, after the employer_users owner check.
 */

const h = vi.hoisted(() => ({
  check: null as unknown,
  hiringFor: [] as { slug: string; title: string }[],
  updateListing: vi.fn(),
  replaceHiringFor: vi.fn(),
  uploadLogo: vi.fn(),
  adminCalls: [] as string[],
  ownerRow: { id: "eu-1" } as { id: string } | null,
  adminNotices: [] as { subject: string; text: string }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/env", () => ({ hasSupabase: true, siteUrl: "https://vccareer.test" }));
vi.mock("@/lib/email/send", () => ({
  notifyAdmin: vi.fn(async (subject: string, text: string) => {
    h.adminNotices.push({ subject, text });
    return { ok: true };
  }),
}));
vi.mock("@/lib/auth/session", () => ({ employerForWrite: vi.fn(async () => h.check) }));
vi.mock("@/lib/rate-limit", () => ({ allowRequest: vi.fn(async () => true), hashKeyPart: vi.fn(async (v: string) => v) }));
vi.mock("@/lib/data/careers", () => ({
  getCareerTypes: vi.fn(async () => [
    { id: "ct-cnc", slug: "cnc-machinist", title: "CNC machinist" },
    { id: "ct-acc", slug: "accountant", title: "Accountant" },
  ]),
}));
vi.mock("@/lib/data/industries", () => ({ getIndustry: vi.fn(async () => ({ id: "ind-mfg", slug: "manufacturing" })) }));
vi.mock("@/lib/data/supabase", () => ({ dbError: (where: string, e: { message: string }) => new Error(`${where}: ${e.message}`) }));
vi.mock("@/lib/data/dashboard", () => ({
  getEmployerHiringFor: vi.fn(async () => h.hiringFor),
  updateListing: h.updateListing,
  replaceHiringFor: h.replaceHiringFor,
  uploadLogo: h.uploadLogo,
}));
vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => {
    const builder = (table: string) => {
      const chain: Record<string, unknown> = {};
      const self = (name: string) => (...args: unknown[]) => {
        h.adminCalls.push(`${table}.${name}(${args.map((a) => JSON.stringify(a)).join(",")})`);
        return chain;
      };
      for (const m of ["select", "eq", "not", "update"]) chain[m] = self(m);
      chain.maybeSingle = async () => ({ data: h.ownerRow, error: null });
      chain.then = (resolve: (v: unknown) => void) => resolve({ data: [{ id: "emp-1" }], error: null });
      return chain;
    };
    return { from: (table: string) => builder(table) };
  },
}));

const { saveListing } = await import("./listing-actions");
const { initialListingState } = await import("./listing-schema");

function context(overrides: Partial<EmployerContext["employer"]> = {}, role: "owner" | "editor" = "owner"): EmployerContext {
  return {
    user: { id: "user-1", email: "owner@haascnc.com" },
    role,
    demo: false,
    membership: null,
    employer: {
      id: "emp-1",
      slug: "haas-automation",
      name: "Haas Automation",
      status: "member",
      published: false,
      claimPending: false,
      summary: null,
      description: null,
      logoUrl: null,
      website: null,
      careersUrl: null,
      cities: [],
      hqCity: "Oxnard",
      industrySlug: "manufacturing",
      size: "1000+",
      emailDomain: "haascnc.com",
      ...overrides,
    },
  };
}

function form(fields: Record<string, string | string[]>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) for (const item of Array.isArray(v) ? v : [v]) f.append(k, item);
  return f;
}

const complete = {
  employerId: "emp-1",
  summary: "Machine tool builder in Oxnard.",
  description: "We build CNC machines.",
  careerTypes: ["cnc-machinist"],
  cities: ["Oxnard"],
  website: "https://www.haascnc.com",
  careersUrl: "",
};

beforeEach(() => {
  h.check = { ok: true, context: context() };
  h.hiringFor = [];
  h.adminCalls = [];
  h.adminNotices = [];
  h.ownerRow = { id: "eu-1" };
  h.updateListing.mockReset().mockResolvedValue({ ok: true, value: null });
  h.replaceHiringFor.mockReset().mockResolvedValue({ ok: true, value: null });
  h.uploadLogo.mockReset().mockResolvedValue({ ok: true, value: { url: "https://x.supabase.co/storage/v1/object/public/employer-logos/emp-1/logo.png" } });
});

describe("saveListing", () => {
  it("returns the demo message and writes nothing in demo mode", async () => {
    h.check = { ok: false, error: DEMO_WRITE_ERROR };
    const state = await saveListing(initialListingState, form({ ...complete, intent: "publish" }));
    expect(state).toMatchObject({ status: "error", message: DEMO_WRITE_ERROR });
    expect(state.values?.summary).toBe(complete.summary);
    expect(h.updateListing).not.toHaveBeenCalled();
    expect(h.adminCalls).toEqual([]);
  });

  it("refuses a form for another employer", async () => {
    const state = await saveListing(initialListingState, form({ ...complete, employerId: "emp-2" }));
    expect(state.status).toBe("error");
    expect(state.message).toMatch(/out of date/);
    expect(h.updateListing).not.toHaveBeenCalled();
  });

  it("returns field errors and keeps the values when publishing an incomplete listing", async () => {
    const state = await saveListing(initialListingState, form({ ...complete, website: "", cities: [], intent: "publish" }));
    expect(state.status).toBe("error");
    expect(Object.keys(state.fieldErrors).sort()).toEqual(["cities", "website"]);
    expect(state.values?.summary).toBe(complete.summary);
    expect(h.updateListing).not.toHaveBeenCalled();
  });

  it("saves without the service role when the intent is save", async () => {
    const state = await saveListing(initialListingState, form({ ...complete, intent: "save" }));
    expect(state).toMatchObject({ status: "saved", published: false });
    expect(h.updateListing).toHaveBeenCalledWith("emp-1", {
      summary: complete.summary,
      description: complete.description,
      website: complete.website,
      careers_url: null,
      industry_id: "ind-mfg",
      size: "1000+",
      hq_city: "Oxnard",
      cities: ["Oxnard"],
    });
    expect(h.replaceHiringFor).toHaveBeenCalledWith("emp-1", ["ct-cnc"]);
    expect(h.adminCalls).toEqual([]);
  });

  it("publishes with the service role after confirming the owner row", async () => {
    const state = await saveListing(initialListingState, form({ ...complete, intent: "publish" }));
    expect(state).toMatchObject({ status: "saved", published: true, message: "Your listing is published." });
    expect(h.adminCalls[0]).toBe('employer_users.select("id")');
    expect(h.adminCalls).toContain('employer_users.eq("role","owner")');
    expect(h.adminCalls).toContain('employers.update({"published":true})');
    // A listing that goes public for the first time gets a human look.
    expect(h.adminNotices).toHaveLength(1);
    expect(h.adminNotices[0]).toMatchObject({ subject: "New listing published: Haas Automation" });
    expect(h.adminNotices[0]!.text).toContain("https://vccareer.test/directory/haas-automation");
  });

  it("does not publish when employer_users has no accepted owner row", async () => {
    h.ownerRow = null;
    const state = await saveListing(initialListingState, form({ ...complete, intent: "publish" }));
    expect(state.status).toBe("error");
    expect(h.adminCalls.some((c) => c.startsWith("employers.update"))).toBe(false);
  });

  it("changes nothing while the claim waits for review (no save, no publish)", async () => {
    h.check = { ok: true, context: context({ claimPending: true }) };
    const state = await saveListing(initialListingState, form({ ...complete, intent: "publish" }));
    expect(state).toMatchObject({ status: "error", message: CLAIM_PENDING_WRITE_ERROR });
    expect(h.updateListing).not.toHaveBeenCalled();
    expect(h.replaceHiringFor).not.toHaveBeenCalled();
    expect(h.adminCalls).toEqual([]);
  });

  it("refuses an unsafe SVG logo before any write", async () => {
    const f = form({ ...complete, intent: "save" });
    f.set("logo", new File(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], "logo.svg", { type: "image/svg+xml" }));
    const state = await saveListing(initialListingState, f);
    expect(state.fieldErrors.logo).toMatch(/script/);
    expect(h.uploadLogo).not.toHaveBeenCalled();
    expect(h.updateListing).not.toHaveBeenCalled();
  });

  it("lets an admin-set list over 10 shrink but not grow", async () => {
    h.hiringFor = Array.from({ length: 12 }, (_, i) => ({ slug: `c-${i}`, title: `C ${i}` }));
    const grown = await saveListing(
      initialListingState,
      form({ ...complete, careerTypes: [...h.hiringFor.map((c) => c.slug), "accountant"] }),
    );
    expect(grown.fieldErrors.careerTypes).toMatch(/up to 10/);
  });
});
