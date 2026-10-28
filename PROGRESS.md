# PROGRESS

Build log for vccareer.com against SPEC.md (v2.0). Newest phase first.

## Status

| Phase | State | Notes |
| --- | --- | --- |
| 0 Scaffold | Done locally | `npm run check` and `npm run test:e2e` pass. CI and Vercel preview not yet run (no GitHub remote or Vercel project). |
| 1 Components | Next | |

## Phase 0: Scaffold

- Next.js 15.5.28 (App Router, TypeScript strict with `noUncheckedIndexedAccess`), React 19.3, Tailwind CSS 4.3, npm.
- `app/globals.css` holds the SPEC section 4 tokens verbatim (light and dark), the non-color tokens bundle.css references (`--space-*`, `--border-*`, `--container`, `--measure`), and the Tailwind theme: token colors only (the default palette is removed), brand radii, the three brand shadows, a 480px `xs` breakpoint and `max-w-content` / `max-w-measure` / `max-w-quiz`.
- Type scale as utilities: `type-display-xl`, `type-display-lg`, `type-h1` to `type-h4`, `type-stat`, `type-body-lg`, `type-body`, `type-body-sm`, `type-caption`, `type-eyebrow`, `type-button`, `type-button-sm`, `type-label` (mobile sizes first, desktop from 768px).
- Fonts through `next/font/google`: Bricolage Grotesque with the `opsz` axis (`--font-display`) and Figtree (`--font-sans`).
- `styles/vcc-components.css` is `brand/components/bundle.css` copied unchanged into the `components` layer, so React components can use the `vcc-` class contracts.
- `lib/tokens.ts` reads `brand/tokens.json` for places CSS variables cannot reach (theme-color meta, next/og, manifest). `lib/tokens.test.ts` checks every color and shadow in `globals.css` against `tokens.json` in both themes.
- `scripts/check-raw-colors.mjs` (`npm run lint:colors`) fails on hex, rgb() or hsl() colors anywhere outside `app/globals.css`.
- `lib/env.ts` parses every SPEC section 5 env var with zod; all optional so the site builds without secrets. `.env.example` documents them.
- Supabase clients: `lib/supabase/client.ts` (browser, employer and admin sign-in), `lib/supabase/server.ts` (cookie-bound and cookieless anon), `lib/supabase/admin.ts` (service role, server-only).
- Stripe: `lib/billing/stripe.ts`, lazily created, refuses a live key outside production.
- Header (logo, five-section nav, accent `Take the quiz`), Footer (reverse logo, sections, legal links, founding partner line, footer line), skip link, favicon, apple icon and default OG image from `brand/assets/Logos`.
- `npm run check` = typecheck, eslint, no-raw-colors, vitest, next build. `npm run test:e2e` = Playwright smoke plus axe (mobile and desktop). CI in `.github/workflows/ci.yml` runs both.
- Dev server: `npm run dev` on port 3400 (preview config `vccareer-dev`).

## Assumptions

- Next.js 15 because SPEC section 5 names it (15.5.28 is the maintained `backport` line; 16.4 is npm `latest`).
- Locally Playwright drives the installed Google Chrome (`channel: "chrome"`), so no browser download is needed; CI installs Playwright Chromium.

## Open [CONFIRM] items

From SPEC section 15, still open:

1. Prices for Annual, Quarterly, Monthly, Weekly and the featured add-on; which tiers can buy the add-on; whether public agencies list free.
2. Curri: founding partner wording, whether the featured placement is billed, logo files and approval (the footer shows the name only until then), the career types Curri hires for.
3. Attorney review: featured-placement disclosure, SOPIPA/COPPA posture for school sessions, Privacy, Terms, Employer terms.
4. Legal name and tax line for footer and About.
5. Email provider (Resend?) and the notification address.
6. Analytics: Vercel only, or add Plausible.
7. O*NET Web Services API key.
8. The first 20 career types and the first 25 outreach targets.
9. County proposal PDF author; who to name on `/about/schools`.
10. Launch offer for the first 25 members.

## Not yet verified

- CI green on GitHub and the Vercel preview: no remote repository or Vercel project exists yet.
