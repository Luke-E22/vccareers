"use server";

import { revalidatePath } from "next/cache";
import { employerForWrite } from "@/lib/auth/session";
import { hasSupabase, siteUrl } from "@/lib/env";
import { getCareerTypes } from "@/lib/data/careers";
import { getEmployerHiringFor, replaceHiringFor, updateListing, uploadLogo } from "@/lib/data/dashboard";
import { getIndustry } from "@/lib/data/industries";
import { dbError, type Db } from "@/lib/data/supabase";
import { notifyAdmin } from "@/lib/email/send";
import { newListingPublishedAdminEmail } from "@/lib/email/templates/listing";
import { allowRequest, hashKeyPart } from "@/lib/rate-limit";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  CLAIM_PENDING_MESSAGE,
  DEMO_MODE_MESSAGE,
  checkLogo,
  parseListing,
  publishProblems,
  readListingValues,
  type ListingField,
  type ListingFormState,
  type ListingValues,
} from "./listing-schema";

function fail(
  prev: ListingFormState,
  message: string,
  values: ListingValues | null,
  fieldErrors: Partial<Record<ListingField, string>> = {},
): ListingFormState {
  return { status: "error", message, fieldErrors, values, published: null, logoUrl: null, version: prev.version + 1 };
}

const SAVE_FAILED = "We could not save your listing. Try again in a minute, or write to us if it keeps happening.";

/**
 * Saves the onboarding form (SPEC 10.2 step 4) and, with intent "publish", makes the listing
 * public. The profile columns, career types and logo go through lib/data/dashboard with the
 * cookie-bound client, so RLS and the column grants limit them to the signed-in user's own
 * employer. `published` is not granted to employer users, so publishing uses the service role,
 * and only after employerForWrite has verified an owner session and employer_users confirms the
 * accepted owner row.
 */
export async function saveListing(prev: ListingFormState, form: FormData): Promise<ListingFormState> {
  const values = readListingValues(form);
  const check = await employerForWrite({ role: "owner" });
  if (!check.ok) return fail(prev, check.error, values);
  const ctx = check.context;
  if (!hasSupabase) return fail(prev, DEMO_MODE_MESSAGE, values);
  // A claim waiting for admin review cannot change the public listing (RLS refuses it too,
  // 20261028000200_claim_guard.sql).
  if (ctx.employer.claimPending) return fail(prev, CLAIM_PENDING_MESSAGE, values);
  if (form.get("employerId") !== ctx.employer.id) {
    return fail(prev, "This form is out of date. Reload the page and try again.", values);
  }
  if (!(await allowRequest(`listing:${await hashKeyPart(ctx.user.id)}`, 30, 600))) {
    return fail(prev, "That was a lot of saves in a few minutes. Wait a little, then try again.", values);
  }

  const intent = form.get("intent") === "publish" ? "publish" : "save";
  let current: string[];
  try {
    current = (await getEmployerHiringFor(ctx.employer, false)).map((h) => h.slug);
  } catch (error) {
    console.error("[saveListing]", error instanceof Error ? error.message : error);
    return fail(prev, SAVE_FAILED, values);
  }
  const parsed = parseListing(values, { currentCareerTypes: current });
  const fieldErrors: Partial<Record<ListingField, string>> = parsed.ok ? {} : { ...parsed.fieldErrors };

  const logo = form.get("logo");
  let logoUpload: { bytes: Uint8Array; contentType: "image/png" | "image/svg+xml"; extension: "png" | "svg" } | null = null;
  if (logo instanceof File && logo.size > 0) {
    const bytes = new Uint8Array(await logo.arrayBuffer());
    const logoCheck = checkLogo(bytes);
    if (logoCheck.ok) logoUpload = { bytes, contentType: logoCheck.contentType, extension: logoCheck.extension };
    else fieldErrors.logo = logoCheck.error;
  }

  if (parsed.ok && intent === "publish") {
    for (const [key, message] of Object.entries(publishProblems(parsed.data))) {
      fieldErrors[key as ListingField] ??= message;
    }
  }
  if (!parsed.ok || Object.keys(fieldErrors).length > 0) {
    const count = Object.keys(fieldErrors).length;
    const lead = count === 1 ? "One thing needs a fix" : `${count} things need a fix`;
    return fail(prev, `${lead} before we can save.${fieldErrors.logo ? " Choose the logo file again too." : ""}`, values, fieldErrors);
  }
  const data = parsed.data;

  try {
    const [careerTypes, industry] = await Promise.all([
      getCareerTypes(),
      ctx.employer.industrySlug ? getIndustry(ctx.employer.industrySlug) : Promise.resolve(null),
    ]);
    const idBySlug = new Map(careerTypes.map((ct) => [ct.slug, ct.id]));
    const careerTypeIds = data.careerTypes.map((slug) => idBySlug.get(slug));
    if (careerTypeIds.some((id) => !id)) {
      return fail(prev, "One thing needs a fix before we can save.", values, {
        careerTypes: "One of those career types is no longer listed. Reload the page and choose again.",
      });
    }

    let logoUrl: string | null = null;
    if (logoUpload) {
      const uploaded = await uploadLogo(ctx.employer.id, logoUpload.bytes, logoUpload);
      if (!uploaded.ok) throw new Error(`uploadLogo: ${uploaded.message}`);
      logoUrl = uploaded.value.url;
    }

    // industry, size and HQ city are not on this form: write back what the listing has.
    const listing = await updateListing(ctx.employer.id, {
      summary: data.summary,
      description: data.description || null,
      website: data.website || null,
      careers_url: data.careersUrl || null,
      industry_id: industry?.id ?? null,
      size: ctx.employer.size,
      hq_city: ctx.employer.hqCity,
      cities: data.cities,
      ...(logoUrl ? { logo_url: logoUrl } : {}),
    });
    if (!listing.ok) throw new Error(`updateListing: ${listing.message}`);

    const hiring = await replaceHiringFor(ctx.employer.id, careerTypeIds as string[]);
    if (!hiring.ok) {
      if (hiring.code === "limit") {
        return fail(prev, "One thing needs a fix before we can save.", values, { careerTypes: "Choose up to 10 career types." });
      }
      throw new Error(`replaceHiringFor: ${hiring.message}`);
    }

    revalidatePath(`/directory/${ctx.employer.slug}`);
    revalidatePath("/directory");
    revalidatePath("/join/welcome");

    let published = ctx.employer.published;
    if (intent === "publish" && !published) {
      if (ctx.employer.status === "hidden") {
        return fail(prev, "Your changes are saved, but this listing is on hold. Write to us to publish it.", data);
      }
      const admin = createSupabaseAdminClient() as unknown as Db;
      const owner = await admin
        .from("employer_users")
        .select("id")
        .eq("employer_id", ctx.employer.id)
        .eq("user_id", ctx.user.id)
        .eq("role", "owner")
        .not("accepted_at", "is", null)
        .maybeSingle();
      if (owner.error) throw dbError("saveListing owner check", owner.error);
      if (!owner.data) return fail(prev, "Your changes are saved. Only the account owner can publish the listing.", data);
      const pub = await admin.from("employers").update({ published: true }).eq("id", ctx.employer.id).select("id");
      if (pub.error) throw dbError("saveListing publish", pub.error);
      if (pub.data.length !== 1) throw new Error("saveListing publish: no row updated");
      published = true;
      // Every listing that goes public for the first time gets a human look (a made-up or
      // look-alike employer, for example). [CONFIRM: review new listings before they publish?]
      const notice = newListingPublishedAdminEmail({
        employerName: ctx.employer.name,
        employerSlug: ctx.employer.slug,
        ownerEmail: ctx.user.email,
        profileUrl: new URL(`/directory/${ctx.employer.slug}`, siteUrl).toString(),
      });
      await notifyAdmin(notice.subject, notice.text).catch((error: unknown) => {
        console.error("[saveListing] admin notice failed", error instanceof Error ? error.message : error);
      });
    }

    const justPublished = published && !ctx.employer.published;
    return {
      status: "saved",
      message: justPublished
        ? "Your listing is published."
        : published
          ? "Your listing is saved and live."
          : "Your listing is saved. Publish it when you are ready.",
      fieldErrors: {},
      values: data,
      published,
      logoUrl,
      version: prev.version + 1,
    };
  } catch (error) {
    console.error("[saveListing]", error instanceof Error ? error.message : error);
    return fail(prev, SAVE_FAILED, values);
  }
}
