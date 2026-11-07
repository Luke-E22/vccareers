import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { ImageResponse } from "next/og";
import { getCareerType } from "@/lib/data/careers";
import { getIndustry } from "@/lib/data/industries";
import { tokenColor } from "@/lib/tokens";
import { ogPayLine } from "./format";

/** OG image size for career types (SPEC 13.2). */
export const CAREER_OG_SIZE = { width: 1200, height: 630 } as const;
export const CAREER_OG_ALT = "A Ventura County career type on VC Careers, with its county median pay when published";

/** The reverse horizontal lockup (for surface-ink grounds) and its intrinsic size. */
const LOGO_FILE = path.join(process.cwd(), "public", "brand", "vc-careers-logo-horizontal-reverse.svg");
const LOGO_RATIO = 623.41 / 156.3;
const LOGO_HEIGHT = 72;

let logoDataUrl: Promise<string | null> | null = null;

/**
 * The reverse logo inlined as a data URL, read once. public/ is not traced into server functions by
 * default (on Netlify, Vercel or any standalone build); next.config.ts outputFileTracingIncludes
 * must include this file or the image renders without the logo.
 */
function reverseLogo(): Promise<string | null> {
  logoDataUrl ??= readFile(LOGO_FILE)
    .then((svg) => `data:image/svg+xml;base64,${svg.toString("base64")}`)
    .catch((error: unknown) => {
      console.warn("[careers/og] could not read the reverse logo; rendering without it", error);
      logoDataUrl = null;
      return null;
    });
  return logoDataUrl;
}

/**
 * The career type OG image (SPEC 13.2): surface-ink ground, the reverse logo, the industry, the
 * title and the median pay when it exists. Colors come from brand/tokens.json via tokenColor.
 */
export async function careerOgImage(slug: string): Promise<ImageResponse> {
  const ct = await getCareerType(slug);
  const [industry, logo] = await Promise.all([ct ? getIndustry(ct.industry) : Promise.resolve(null), reverseLogo()]);
  const title = ct?.title ?? "Careers in Ventura County";
  const pay = ct ? ogPayLine(ct.median_pay_annual) : null;
  const titleSize = title.length > 26 ? 72 : 88;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: tokenColor("surface-ink"),
          color: tokenColor("ink-on-dark"),
        }}
      >
        {logo ? (
          // eslint-disable-next-line @next/next/no-img-element -- next/og renders plain img elements.
          <img src={logo} alt="" width={Math.round(LOGO_HEIGHT * LOGO_RATIO)} height={LOGO_HEIGHT} />
        ) : (
          <div style={{ display: "flex", fontSize: 40, fontWeight: 700 }}>VC Careers</div>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {industry ? (
            <div
              style={{
                display: "flex",
                fontSize: 28,
                fontWeight: 700,
                letterSpacing: 2,
                textTransform: "uppercase",
                color: tokenColor("ink-muted-on-dark"),
              }}
            >
              {industry.name}
            </div>
          ) : null}
          <div style={{ display: "flex", fontSize: titleSize, fontWeight: 800, lineHeight: 1.05, letterSpacing: -2 }}>
            {title}
          </div>
          <div style={{ display: "flex", width: 120, height: 10, borderRadius: 5, background: tokenColor("accent") }} />
          {pay ? (
            <div style={{ display: "flex", fontSize: 40, fontWeight: 700, color: tokenColor("ink-on-dark") }}>{pay}</div>
          ) : null}
        </div>
        <div style={{ display: "flex", fontSize: 26, color: tokenColor("ink-muted-on-dark") }}>venturacountycareers.com</div>
      </div>
    ),
    { ...CAREER_OG_SIZE },
  );
}
