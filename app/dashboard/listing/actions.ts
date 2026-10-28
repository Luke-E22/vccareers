"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { CLAIM_PENDING_WRITE_ERROR } from "@/lib/auth/config";
import { getEmployerContext, SIGNED_OUT_WRITE_ERROR } from "@/lib/auth/session";
import {
  getEmployerHiringFor,
  getListingOptions,
  replaceHiringFor,
  updateListing,
  uploadLogo,
  type ListingWrite,
} from "@/lib/data/dashboard";
import { allowRequest, hashKeyPart } from "@/lib/rate-limit";
import { DEMO_WRITE_MESSAGE, errorState, type FormState } from "../_lib/form-state";
import { checkLogo, diffCareerTypes, parseListingForm, type ListingField } from "../_lib/listing-rules";
import type { FieldErrors } from "../_lib/post-rules";

/**
 * Listing editor Server Action (SPEC 10.4 "Edit listing"). The owner and editors update their own
 * employers row's public columns and employer_career_types through the cookie-bound client; RLS
 * and the column grants allow exactly those columns. status, published, slug and name stay with
 * admin.
 */

function str(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}

function strings(formData: FormData, key: string): string[] {
  return formData.getAll(key).filter((v): v is string => typeof v === "string");
}

export async function saveListing(_prev: FormState<ListingField>, formData: FormData): Promise<FormState<ListingField>> {
  const submitted = {
    summary: str(formData, "summary"),
    description: str(formData, "description"),
    website: str(formData, "website"),
    careers_url: str(formData, "careers_url"),
    industry: str(formData, "industry"),
    size: str(formData, "size"),
    hq_city: str(formData, "hq_city"),
    cities: strings(formData, "cities"),
    career_types: strings(formData, "career_types"),
  };
  // Every error echoes what was sent, so the form shows it again (the logo file has to be re-picked).
  const fail = (message: string, fieldErrors: FieldErrors<ListingField> = {}) => errorState(message, fieldErrors, submitted);

  const ctx = await getEmployerContext();
  if (!ctx) return fail(SIGNED_OUT_WRITE_ERROR);

  const [options, current] = await Promise.all([getListingOptions(), getEmployerHiringFor(ctx.employer, ctx.demo)]);
  const parsed = parseListingForm(
    submitted,
    {
      industrySlugs: new Set(options.industries.map((i) => i.slug)),
      careerTypeSlugs: new Set(options.careerTypes.map((c) => c.slug)),
      currentCareerTypeSlugs: current.map((c) => c.slug),
    },
  );

  const fieldErrors: FieldErrors<ListingField> = parsed.ok ? {} : { ...parsed.fieldErrors };
  const logo = formData.get("logo");
  let logoBytes: Uint8Array | null = null;
  let logoFile: Extract<ReturnType<typeof checkLogo>, { ok: true }> | null = null;
  if (logo instanceof File && logo.size > 0) {
    logoBytes = new Uint8Array(await logo.arrayBuffer());
    const check = checkLogo(logoBytes);
    if (check.ok) logoFile = check;
    else fieldErrors.logo = check.error;
  }

  if (ctx.demo) return fail(DEMO_WRITE_MESSAGE, fieldErrors);
  // An unverified claim cannot change the public listing until admin approves it (RLS refuses the
  // write too, 20261028000200_claim_guard.sql).
  if (ctx.employer.claimPending) return fail(CLAIM_PENDING_WRITE_ERROR);
  if (!parsed.ok || fieldErrors.logo) return fail("Check the fields marked below.", fieldErrors);

  if (!(await allowRequest(`dashboard-listing:${await hashKeyPart(ctx.user.id)}`, 30, 3600))) {
    return fail("You've saved a lot of changes in a short time. Wait a few minutes and try again.");
  }

  const input = parsed.data;
  const patch: ListingWrite = {
    summary: input.summary,
    description: input.description,
    website: input.website,
    careers_url: input.careersUrl,
    industry_id: input.industrySlug ? (options.industries.find((i) => i.slug === input.industrySlug)?.id ?? null) : null,
    size: input.size,
    hq_city: input.hqCity,
    cities: input.cities,
  };

  if (logoBytes && logoFile) {
    const uploaded = await uploadLogo(ctx.employer.id, logoBytes, logoFile);
    if (!uploaded.ok) return fail("We couldn't upload the logo. Try again, or save without it.", { logo: "The upload did not go through." });
    patch.logo_url = uploaded.value.url;
  }

  const saved = await updateListing(ctx.employer.id, patch);
  if (!saved.ok) {
    return fail(saved.code === "denied" ? "Your account can't change this listing. Sign in again." : "We couldn't save the listing. Try again in a minute.");
  }

  const diff = diffCareerTypes(
    current.map((c) => c.slug),
    input.careerTypeSlugs,
  );
  if (diff.add.length > 0 || diff.remove.length > 0) {
    const idBySlug = new Map(options.careerTypes.map((c) => [c.slug, c.id]));
    const ids = input.careerTypeSlugs.map((s) => idBySlug.get(s)).filter((id): id is string => Boolean(id));
    const hiring = await replaceHiringFor(ctx.employer.id, ids);
    if (!hiring.ok) {
      return fail(
        "Your listing is saved, but the career types are not.",
        hiring.code === "limit" ? { career_types: "Pick up to 10 career types." } : { career_types: "Try saving the career types again." },
      );
    }
  }

  revalidatePath("/dashboard");
  revalidatePath("/directory", "layout");
  revalidatePath("/quiz/careers", "layout");
  revalidatePath("/");
  redirect("/dashboard?saved=listing");
}
