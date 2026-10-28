import { describe, expect, it } from "vitest";
import { storageLogoUrl } from "./employerLogo";

const BASE = "https://abc.supabase.co";
const LOGO = `${BASE}/storage/v1/object/public/employer-logos/curri/logo.png`;

describe("storageLogoUrl", () => {
  it("keeps a public object in this project's employer-logos bucket", () => {
    expect(storageLogoUrl(LOGO, BASE)).toBe(LOGO);
    expect(storageLogoUrl(LOGO, `${BASE}/`)).toBe(LOGO);
  });

  it("drops every other host, scheme and bucket (server-side request forgery, next/image hosts)", () => {
    for (const url of [
      "https://evil.example.com/storage/v1/object/public/employer-logos/x.png",
      "https://other.supabase.co/storage/v1/object/public/employer-logos/x.png",
      "http://abc.supabase.co/storage/v1/object/public/employer-logos/x.png",
      "https://abc.supabase.co:8443/storage/v1/object/public/employer-logos/x.png",
      "https://abc.supabase.co/storage/v1/object/public/other-bucket/x.png",
      "https://abc.supabase.co/storage/v1/object/sign/employer-logos/x.png",
      "https://abc.supabase.co/storage/v1/object/public/employer-logos/",
      "https://abc.supabase.co/storage/v1/object/public/employer-logos/%2e%2e/other/x.png",
      "https://abc.supabase.co/storage/v1/object/public/employer-logos/x.png?redirect=https://evil.example.com",
      "https://user:pass@abc.supabase.co/storage/v1/object/public/employer-logos/x.png",
      "http://169.254.169.254/latest/meta-data",
      "javascript:alert(1)",
      "/storage/v1/object/public/employer-logos/x.png",
      "not a url",
    ]) {
      expect(storageLogoUrl(url, BASE), url).toBeNull();
    }
  });

  it("resolves dot segments before checking the bucket", () => {
    expect(storageLogoUrl(`${BASE}/storage/v1/object/public/employer-logos/../other/x.png`, BASE)).toBeNull();
    // Encoded dots resolve too: this one stays inside the bucket, so its resolved URL is kept.
    expect(storageLogoUrl(`${BASE}/storage/v1/object/public/employer-logos/a/%2e%2e/b.png`, BASE)).toBe(
      `${BASE}/storage/v1/object/public/employer-logos/b.png`,
    );
  });

  it("is null with no logo or no Supabase project (seed mode)", () => {
    expect(storageLogoUrl(null, BASE)).toBeNull();
    expect(storageLogoUrl("", BASE)).toBeNull();
    expect(storageLogoUrl(LOGO, undefined)).toBeNull();
    expect(storageLogoUrl(LOGO, "not a url")).toBeNull();
  });
});
