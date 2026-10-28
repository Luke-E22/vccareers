import { env } from "@/lib/env";

/** The public path of the logo bucket (supabase/migrations/20261027000500_storage.sql). */
export const EMPLOYER_LOGO_PATH_PREFIX = "/storage/v1/object/public/employer-logos/";

/**
 * The logo URL when it is a public object in this project's `employer-logos` bucket, else null.
 *
 * Employer users can write `employers.logo_url` (RLS), so it is untrusted: the OG image fetches it
 * server-side (any other host would be a server-side request forgery) and next/image only accepts
 * Supabase hosts (next.config.ts). Same origin as NEXT_PUBLIC_SUPABASE_URL and a path inside the
 * bucket; no credentials, query or fragment. Null in seed mode, where no Supabase project exists.
 */
export function storageLogoUrl(
  url: string | null | undefined,
  supabaseUrl: string | undefined = env.NEXT_PUBLIC_SUPABASE_URL,
): string | null {
  if (!url || !supabaseUrl) return null;
  let parsed: URL;
  let base: URL;
  try {
    parsed = new URL(url);
    base = new URL(supabaseUrl);
  } catch {
    return null;
  }
  if (parsed.origin !== base.origin) return null;
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return null;
  if (!parsed.pathname.startsWith(EMPLOYER_LOGO_PATH_PREFIX)) return null;
  const rest = parsed.pathname.slice(EMPLOYER_LOGO_PATH_PREFIX.length);
  // An object name, not the bucket root, and no dot segments (URL already resolved literal ones).
  if (rest === "" || rest.split("/").some((part) => part === "" || /^(%2e|\.){1,2}$/i.test(part))) return null;
  return parsed.toString();
}
