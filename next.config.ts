import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // NEXT_DIST_DIR lets parallel builds and dev servers in one checkout use separate output folders.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  poweredByHeader: false,
  // Seed mode (no Supabase env vars): lib/data reads data/ at runtime with fs, so every
  // serverless function ships the seed files on Vercel.
  outputFileTracingIncludes: { "/**": ["./data/**/*"] },
  images: {
    // Employer logos live in Supabase Storage once a project exists.
    remotePatterns: [{ protocol: "https", hostname: "*.supabase.co" }],
  },
};

export default nextConfig;
