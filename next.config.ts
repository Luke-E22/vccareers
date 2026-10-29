import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./lib/security-headers";

const supabaseHost = (() => {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname : null;
  } catch {
    return null;
  }
})();

/**
 * Netlify sets CONTEXT, URL and DEPLOY_PRIME_URL during the build but not at runtime in functions
 * and edge functions. Copy them into every bundle at build time under our own names (lib/deploy.ts
 * reads them); a Netlify deploy is a build of its own, so the values fit that deploy. Off Netlify
 * they are "", so a stray CONTEXT or URL in a local shell changes nothing. None is secret.
 */
const onNetlify = process.env.NETLIFY === "true";
const netlifyBuildEnv = {
  VCC_NETLIFY_CONTEXT: (onNetlify && process.env.CONTEXT) || "",
  VCC_NETLIFY_URL: (onNetlify && process.env.URL) || "",
  VCC_NETLIFY_DEPLOY_PRIME_URL: (onNetlify && process.env.DEPLOY_PRIME_URL) || "",
};

const nextConfig: NextConfig = {
  // NEXT_DIST_DIR lets parallel builds and dev servers in one checkout use separate output folders.
  // Never set it on Netlify: the adapter publishes .next (netlify.toml) and fails on a mismatch.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  env: netlifyBuildEnv,
  reactStrictMode: true,
  // Put metadata in <head> for every client, not only known bots: dynamic pages otherwise stream it
  // into <body>, which link previews and audits outside the bot list miss (SPEC 13.1).
  htmlLimitedBots: /.*/,
  poweredByHeader: false,
  // Referrer-Policy and frame rules (lib/security-headers.ts).
  async headers() {
    return SECURITY_HEADERS.map((rule) => ({ source: rule.source, headers: rule.headers.map((h) => ({ ...h })) }));
  },
  // Seed mode (no Supabase env vars) reads data/ at runtime with fs, so every server function ships
  // the seed files; the brand SVGs are read by next/og images that inline the logo. Netlify's
  // adapter builds its server function from Next's standalone output, which follows this tracing.
  // [CONFIRM: on the first Netlify deploy preview, a seed-mode page and a career OG image with the logo load]
  outputFileTracingIncludes: { "/**": ["./data/**/*", "./public/brand/*.svg"] },
  // Logo uploads go through Server Actions (onboarding and the listing editor): 1 MB files plus fields.
  experimental: { serverActions: { bodySizeLimit: "2mb" } },
  images: {
    // Employer logos come only from this project's employer-logos bucket.
    remotePatterns: [
      {
        protocol: "https",
        hostname: supabaseHost ?? "*.supabase.co",
        pathname: "/storage/v1/object/public/employer-logos/**",
      },
    ],
  },
};

export default nextConfig;
