/**
 * generateStaticParams for /directory/[slug] and its social images, in seed mode on the real files
 * in data/. The lib/data helpers behind it are tested in lib/data/employers-directory.test.ts.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/env", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/env")>()), hasSupabase: false }));

import { getPublishedEmployerSlugs } from "@/lib/data/employers";
import { RESERVED_DIRECTORY_SLUGS, employerProfileParams } from "./ProfileStaticParams";

describe("employerProfileParams", () => {
  it("lists every public employer without the reserved static segments", async () => {
    const params = await employerProfileParams();
    const slugs = await getPublishedEmployerSlugs();
    expect(params.length).toBeGreaterThan(0);
    expect(params.map((p) => p.slug)).toEqual(slugs.filter((s) => !RESERVED_DIRECTORY_SLUGS.has(s)));
    for (const { slug } of params) expect(RESERVED_DIRECTORY_SLUGS.has(slug)).toBe(false);
  });

  it("reserves the static segments that win over [slug]", () => {
    expect([...RESERVED_DIRECTORY_SLUGS].sort()).toEqual(["government", "industries"]);
  });
});
