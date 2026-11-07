import { ImageResponse } from "next/og";
import { employerInitials } from "@/components/ui/EmployerCard";
import { getEmployer } from "@/lib/data/employers";
import { tokenColor } from "@/lib/tokens";
import { storageLogoUrl } from "./employerLogo";

/**
 * The employer profile's social image (SPEC 13.2): the employer logo on a brand-tint tile, or
 * initials when there is no logo, the name, and `Hiring in Ventura County`, with the VC Careers
 * mark and domain. 1200x630 PNG through next/og. Colors come from brand/tokens.json via
 * tokenColor, never typed hex. Used by opengraph-image.tsx and twitter-image.tsx.
 */
export const EMPLOYER_OG_SIZE = { width: 1200, height: 630 } as const;

const TAGLINE = "Hiring in Ventura County";
const DOMAIN = "venturacountycareers.com";
const FONT_TIMEOUT_MS = 4000;
const LOGO_TIMEOUT_MS = 4000;
/** Formats satori can draw from a data URI. */
const LOGO_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/svg+xml"]);
const MAX_LOGO_BYTES = 1_000_000;

export type OgFont = { name: string; data: ArrayBuffer; weight: 600 | 800; style: "normal" };

/**
 * One whole Google Fonts face as TrueType (the CSS API serves one full TTF to a client that does not
 * ask for woff2, and satori cannot read woff2). Null when the network or the API fails; the image
 * then falls back to next/og's bundled font rather than failing.
 */
async function googleFont(family: string, axes: string): Promise<ArrayBuffer | null> {
  try {
    const cssUrl = `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, "+")}:${axes}`;
    const css = await fetch(cssUrl, { signal: AbortSignal.timeout(FONT_TIMEOUT_MS) });
    if (!css.ok) return null;
    const src = /src:\s*url\(([^)]+)\)\s*format\('(?:opentype|truetype)'\)/.exec(await css.text())?.[1];
    if (!src) return null;
    const font = await fetch(src, { signal: AbortSignal.timeout(FONT_TIMEOUT_MS) });
    return font.ok ? await font.arrayBuffer() : null;
  } catch {
    return null;
  }
}

async function loadBrandFonts(): Promise<OgFont[]> {
  const [display, sans] = await Promise.all([
    googleFont("Bricolage Grotesque", "opsz,wght@96,800"),
    googleFont("Figtree", "wght@600"),
  ]);
  const fonts: OgFont[] = [];
  if (display) fonts.push({ name: "Bricolage Grotesque", data: display, weight: 800, style: "normal" });
  if (sans) fonts.push({ name: "Figtree", data: sans, weight: 600, style: "normal" });
  return fonts;
}

/** The two faces, fetched once per server process (4 requests in all, not 4 per image). */
let brandFontsOnce: Promise<OgFont[]> | null = null;

/**
 * The brand fonts for every employer image. A complete result is kept for the life of the process;
 * a partial or failed one is used for this image and fetched again for the next, so one network
 * blip during a build does not leave every later image in the fallback font.
 */
export async function brandFonts(load: () => Promise<OgFont[]> = loadBrandFonts): Promise<OgFont[]> {
  const pending = (brandFontsOnce ??= load());
  const fonts = await pending;
  if (fonts.length < 2 && brandFontsOnce === pending) brandFontsOnce = null;
  return fonts;
}

/** Test seam: forget the cached fonts. */
export function resetBrandFontsForTest(): void {
  brandFontsOnce = null;
}

/**
 * The employer's logo as a data URI satori can draw, or null (no logo, unsupported type, fetch
 * failure). Only a public object in this project's logo bucket is fetched (storageLogoUrl), and
 * redirects are refused, so an employer-written URL cannot point this server at another host.
 */
async function logoDataUri(url: string | null): Promise<string | null> {
  const safe = storageLogoUrl(url);
  if (!safe) return null;
  try {
    const res = await fetch(safe, { redirect: "error", signal: AbortSignal.timeout(LOGO_TIMEOUT_MS) });
    if (!res.ok) return null;
    const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!LOGO_TYPES.has(type)) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_LOGO_BYTES) return null;
    return `data:${type};base64,${bytes.toString("base64")}`;
  } catch {
    return null;
  }
}

/** Name size steps so long names still fit two lines beside the tile. */
function nameFontSize(name: string): number {
  if (name.length <= 18) return 84;
  if (name.length <= 32) return 68;
  if (name.length <= 48) return 56;
  return 46;
}

/** The VC Careers mark (brand/assets/Logos/vc-careers-mark.svg), drawn with the brand and accent tokens. */
function Mark({ size }: { size: number }) {
  const brand = tokenColor("brand");
  const accent = tokenColor("accent");
  return (
    <svg width={size} height={size} viewBox="0 0 100 100">
      <g transform="translate(0 -5)">
        <path d="M30.07 49.31 L50 92 L69.93 49.31" fill="none" stroke={accent} strokeWidth={13} strokeLinejoin="round" />
        <circle cx="69.93" cy="49.31" r="6.5" fill={accent} />
        <path d="M30.07 49.31 A22 22 0 0 1 69.05 29" fill="none" stroke={brand} strokeWidth={13} />
        <circle cx="69.05" cy="29" r="6.5" fill={brand} />
      </g>
    </svg>
  );
}

/** Renders the OG image for an employer slug. An unknown slug gets the same layout for the directory. */
export async function employerOgImage(slug: string): Promise<ImageResponse> {
  const employer = await getEmployer(slug);
  const name = employer?.name ?? "Employers in Ventura County";
  const initials = employer ? employerInitials(employer.name) : "VC";
  // Members only, like the profile header: basic and lapsed listings show initials.
  const logo = employer?.status === "member" ? await logoDataUri(employer.logo_url) : null;
  const fonts = await brandFonts();

  const surface = tokenColor("surface");
  const ink = tokenColor("ink");
  const inkMuted = tokenColor("ink-muted");
  const line = tokenColor("line");
  const brandTint = tokenColor("brand-tint");
  const brandDeep = tokenColor("brand-deep");
  const highlight = tokenColor("highlight");

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: surface,
          padding: "72px 80px 56px",
          fontFamily: "Figtree",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 56, flex: 1 }}>
          <div
            style={{
              width: 264,
              height: 264,
              flexShrink: 0,
              borderRadius: 40,
              background: brandTint,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- satori draws <img>, not next/image
              <img src={logo} width={184} height={184} alt="" style={{ objectFit: "contain" }} />
            ) : (
              <span
                style={{
                  fontFamily: "Bricolage Grotesque",
                  fontWeight: 800,
                  fontSize: 120,
                  letterSpacing: -2,
                  color: brandDeep,
                }}
              >
                {initials}
              </span>
            )}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 24, flex: 1, minWidth: 0 }}>
            <div
              style={{
                display: "flex",
                fontFamily: "Bricolage Grotesque",
                fontWeight: 800,
                fontSize: nameFontSize(name),
                lineHeight: 1.04,
                letterSpacing: -1.5,
                color: ink,
              }}
            >
              {name}
            </div>
            <div style={{ display: "flex", fontWeight: 600, fontSize: 40, color: inkMuted }}>
              <span
                style={{
                  // The .vcc-highlight marker: a Citrus stroke behind the lower part of the phrase.
                  backgroundImage: `linear-gradient(transparent 58%, ${highlight} 58%, ${highlight} 94%, transparent 94%)`,
                  color: ink,
                  padding: "0 4px",
                }}
              >
                {TAGLINE}
              </span>
            </div>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: `2px solid ${line}`,
            paddingTop: 28,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <Mark size={56} />
            <span style={{ fontWeight: 600, fontSize: 30, color: ink }}>{DOMAIN}</span>
          </div>
        </div>
      </div>
    ),
    // An empty fonts array would replace next/og's bundled font and leave satori with none.
    { ...EMPLOYER_OG_SIZE, ...(fonts.length > 0 ? { fonts } : {}) },
  );
}
