import type { NextConfig } from "next";
import { SECURITY_HEADERS } from "./lib/security-headers";

const supabaseHost = (() => {
  try {
    return process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname : null;
  } catch {
    return null;
  }
})();

const nextConfig: NextConfig = {
  // NEXT_DIST_DIR lets parallel builds and dev servers in one checkout use separate output folders.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  // Put metadata in <head> for every client, not only known bots: dynamic pages otherwise stream it
  // into <body>, which link previews and audits outside the bot list miss (SPEC 13.1).
  htmlLimitedBots: /.*/,
  poweredByHeader: false,
  // Referrer-Policy and frame rules (lib/security-headers.ts).
  async headers() {
    return SECURITY_HEADERS.map((rule) => ({ source: rule.source, headers: rule.headers.map((h) => ({ ...h })) }));
  },
  // Seed mode (no Supabase env vars) reads data/ at runtime with fs, so every serverless function
  // ships the seed files; the brand SVGs are read by next/og images that inline the logo.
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
