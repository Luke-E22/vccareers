import { z } from "zod";
import { pinnedSiteUrlFromEnv, readDeployEnv, siteUrlFromEnv } from "@/lib/deploy";

/**
 * Typed access to environment variables. Every value is optional at build time so the site
 * renders from seed data on a fresh clone or a Netlify deploy preview without secrets.
 * Server-only values must never be read from a client component.
 */
const boolish = z
  .enum(["true", "false"])
  .optional()
  .transform((v) => v !== "false");

const schema = z.object({
  NEXT_PUBLIC_SITE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_URL: z.string().url().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1).optional(),
  STRIPE_SECRET_KEY: z.string().min(1).optional(),
  STRIPE_WEBHOOK_SECRET: z.string().min(1).optional(),
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  STRIPE_PRICE_ANNUAL: z.string().min(1).optional(),
  STRIPE_PRICE_QUARTERLY: z.string().min(1).optional(),
  STRIPE_PRICE_MONTHLY: z.string().min(1).optional(),
  STRIPE_PRICE_WEEKLY: z.string().min(1).optional(),
  STRIPE_PRICE_FEATURED_MONTHLY: z.string().min(1).optional(),
  STRIPE_PRICE_FEATURED_YEARLY: z.string().min(1).optional(),
  RESEND_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().min(1).optional(),
  ADMIN_NOTIFY_EMAIL: z.string().email().optional(),
  ADMIN_EMAILS: z.string().optional(),
  FEATURED_IN_SCHOOL_SESSIONS: boolish,
  NEWSLETTER_SECRET: z.string().min(16).optional(),
  CRON_SECRET: z.string().min(16).optional(),
  RATE_LIMIT_SECRET: z.string().min(16).optional(),
});

function blankToUndefined(source: Record<string, string | undefined>) {
  return Object.fromEntries(Object.entries(source).map(([k, v]) => [k, v === "" ? undefined : v]));
}

export const env = schema.parse(
  blankToUndefined({
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY,
    STRIPE_WEBHOOK_SECRET: process.env.STRIPE_WEBHOOK_SECRET,
    NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY,
    STRIPE_PRICE_ANNUAL: process.env.STRIPE_PRICE_ANNUAL,
    STRIPE_PRICE_QUARTERLY: process.env.STRIPE_PRICE_QUARTERLY,
    STRIPE_PRICE_MONTHLY: process.env.STRIPE_PRICE_MONTHLY,
    STRIPE_PRICE_WEEKLY: process.env.STRIPE_PRICE_WEEKLY,
    STRIPE_PRICE_FEATURED_MONTHLY: process.env.STRIPE_PRICE_FEATURED_MONTHLY,
    STRIPE_PRICE_FEATURED_YEARLY: process.env.STRIPE_PRICE_FEATURED_YEARLY,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
    ADMIN_NOTIFY_EMAIL: process.env.ADMIN_NOTIFY_EMAIL,
    ADMIN_EMAILS: process.env.ADMIN_EMAILS,
    FEATURED_IN_SCHOOL_SESSIONS: process.env.FEATURED_IN_SCHOOL_SESSIONS,
    NEWSLETTER_SECRET: process.env.NEWSLETTER_SECRET,
    CRON_SECRET: process.env.CRON_SECRET,
    RATE_LIMIT_SECRET: process.env.RATE_LIMIT_SECRET,
  }),
);

const deployEnv = { ...readDeployEnv(), NEXT_PUBLIC_SITE_URL: env.NEXT_PUBLIC_SITE_URL };

/**
 * The site origin (lib/deploy.ts siteUrlFromEnv). On a deploy preview or branch deploy, the
 * deploy's own address (DEPLOY_PRIME_URL) before NEXT_PUBLIC_SITE_URL. On Netlify production,
 * NEXT_PUBLIC_SITE_URL only when it is https on a public host, else Netlify's URL when it is a
 * custom domain, else https://venturacountycareers.com, so the sitemap, robots and canonicals never point at
 * localhost or *.netlify.app there. Locally, NEXT_PUBLIC_SITE_URL, else the dev server (or
 * https://venturacountycareers.com in a production build).
 */
export const siteUrl = siteUrlFromEnv(deployEnv);

/**
 * The origin magic links and Stripe return URLs use whatever the request's Host says: siteUrl on
 * a host's production deployment, undefined elsewhere (the request's own host then comes first;
 * lib/deploy.ts pinnedSiteUrlFromEnv). Pass it as resolveOrigin's siteUrl.
 */
export const pinnedSiteUrl = pinnedSiteUrlFromEnv(deployEnv);

/** True when the Supabase project is configured; otherwise lib/data serves seed JSON. */
export const hasSupabase = Boolean(env.NEXT_PUBLIC_SUPABASE_URL && env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

export const adminEmails = (env.ADMIN_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);
