# PROGRESS

Build log for vccareer.com against SPEC.md (v2.0). Newest phase first.

## Status

| Phase | State | Notes |
| --- | --- | --- |
| 0 Scaffold | Done locally | `npm run check` and `npm run test:e2e` pass. CI and Vercel preview not yet run (no GitHub remote or Vercel project). |
| 1 Components | Done locally, review fixes applied | Acceptance review findings fixed. tsc, vitest (383), lint:colors, Playwright (10 of 10), axe and `visual:compare` pass. `npm run lint` and the lint step of `npm run build` fail only on two Phase 2 files (`lib/data/seed-load.ts`, `scripts/lib/supabase-executor.ts`, unused imports); `next build --no-lint` passes. |

## Phase 1: Design foundation and components

### What was built

Components in `components/ui/`, one per file, named exports, Server Components unless marked client:

| Component | File | Notes |
| --- | --- | --- |
| Button, `buttonClasses()` | `components/ui/Button.tsx` | primary, accent, secondary, ghost, on-ink; sm, md, lg. With `href` an anchor (`next/link` inside the site), without it a `<button type="button">`. Other components style links and submit controls with `buttonClasses()`. |
| Tag, TagGroup | `components/ui/Tag.tsx` | Static Tags are spans; filter Tags are `<button aria-pressed>` at least 44px wide, in a `TagGroup` (`role="group"`). |
| CareerCard | `components/ui/CareerCard.tsx` | One link card. At most four Tags and one highlight Tag (Top match drops the consumer's highlight Tags). A null stat says `Not published`. |
| QuizOption (client) | `components/ui/QuizOption.tsx` | `role="radio"` tiles in a `role="radiogroup"`, roving tabindex, arrow keys and letter shortcuts. |
| LikertScale (client) | `components/ui/LikertScale.tsx` | Five points as radios, number and arrow keys. |
| SearchInput, Field | `components/ui/SearchInput.tsx`, `components/ui/Field.tsx` | SearchInput is a GET `<form role="search">` named by its label, with an optional `resultsStatus` live region for the Phase 4 count. Field: label, help and error with `aria-describedby` and `aria-invalid`. |
| Pathway, PathwayStep | `components/ui/PathwayStep.tsx` | Rail layout, and a columns layout for the home How it works strip. |
| ResourceRow | `components/ui/ResourceRow.tsx` | |
| Callout | `components/ui/Callout.tsx` | highlight, brand, accent, ink. |
| EmployerCard | `components/ui/EmployerCard.tsx` | featured (`Featured employer`), member, basic. A basic listing requires `claimHref` and links to the claim flow on Join. |
| NewsCard, `formatNewsDate()` | `components/ui/NewsCard.tsx` | Dates in Pacific time, with the year when older than 11 months. |
| PricingTier | `components/ui/PricingTier.tsx` | `price: null` shows `Price coming soon`. |

Layout primitives in `components/layout/`: `Container`, `Band`, `SectionHeader`, `Header`, `NavLinks` (client), `MobileDrawer` (client, focus trap, Escape, scroll lock), `Footer`, `Progress` (`progressbar` with `aria-valuetext` "Question n of total").

- Unit tests sit next to each component (`*.test.tsx`, Testing Library in jsdom).
- `/styleguide` (`app/styleguide/page.tsx`, `parts.tsx` and three client demos) has one section per component. Each section opens with a live copy of the brand preview, then shows the other states, with forced hover and focus specimens marked inert. Layout, type and color sections follow. The page is `noindex` and returns 404 when `VERCEL_ENV` is `production`.
- `e2e/styleguide.spec.ts` checks every section renders and is not indexed, axe (WCAG 2.0 and 2.1 A and AA), and a visible focus ring when tabbing to a Button, a filter Tag, a quiz option and a field input. `e2e/smoke.spec.ts` opens Menu first under 768px, where the header nav moves into MobileDrawer.
- `npm run lint:colors` now also scans `.svg` files. `app/icon.svg` is allowlisted by name: it is `brand/assets/Logos/favicon.svg` copied unchanged.

### How to run the comparison

```
npm run build
npx next start -p 3401        # leave running
npm run visual:compare        # then open .cache/visual/compare.html
```

`scripts/visual/brand-previews.mjs` shoots each `brand/components/<Name>/preview.html` at 1100px, with the site's tokens and `bundle.css` injected. It saves the shots to `.cache/visual/brand/`. It then shoots each `/styleguide` section and its preview frame at 1150px, so the frame is 1100px wide inside, into `.cache/visual/styleguide/`. Finally it writes the pairs side by side to `.cache/visual/compare.html`. `npm run visual:compare -- brand` needs no server. `BASE_URL` points it at another server.

Result on 2026-10-27: every component matches its preview apart from the deviations below. Element boxes were measured in both. NewsCard, PathwayStep, PricingTier, CareerCard and Callout match to the pixel. EmployerCard's name and meta block now matches (74px).

### Deviations from the previews

1. Heading levels: Callout and PathwayStep titles default to h3 (the previews use h4) so they fit under a band's h2. A prop sets the level and the style does not change. ResourceRow keeps h4.
2. QuizOption: the styleguide question uses `type-h2` (32px). The preview sets 28px by hand. Only the demo is affected.
3. SearchInput: the inline Search button is 44px tall (36px in the preview) to meet the 44px target.
4. Filter Tags are at least 44px wide, so the `All` chip is 44px rather than 42px and the chips after it shift 2px.
5. PricingTier: an excluded row shows a minus in `ink-muted` and the hidden words `Not included:`. The preview shows a check in `--line` (1.36:1, fails WCAG 1.4.11).
6. Static Tags may wrap (`max-w-full whitespace-normal`) where bundle.css makes them `nowrap`. The change only shows when a Tag is wider than its column. At 320px, the PathwayStep Tag `Promise program covers tuition` used to break out of the step (WCAG 1.4.10).
7. NewsCard: the excerpt is never clamped, as in the preview, so the employer's words are not cut. The README calls it a "two-line excerpt". The Phase 5 composer must enforce the 160-character limit. The employer name and date are one flex item, so a long name wraps beside the avatar and the date follows it.
8. Inherited line-height: the app's body line-height is 1.55, and the previews have none (`normal`). Elements that set no line-height of their own are 4 to 5px taller, so an EmployerCard is 8px taller than the preview. These are the employer `Hiring for` label, the card foot lines and the NewsCard link line.
9. Tag icons are 16px (14px for small Tags), following the Tag README, bundle.css and the preview. SPEC section 4 says 20px "in buttons/tags". Buttons use 20px, and Tags stay at 16px. Do not change this.
10. Card focus: CareerCard, EmployerCard, QuizOption and Likert points draw the focus ring as a 2px outline 2px out, the same geometry as the two-ring shadow, because bundle.css gives them a box-shadow on focus or when selected.

### Upstream bundle.css issues

Report these to the brand owner. Each one is worked around with utilities in the component; `styles/vcc-components.css` is still an unchanged copy.

- `.vcc-root :focus-visible` sets `border-radius: var(--radius-md)` on every focused element. Pills, large Buttons and cards restate their radius.
- `.vcc-card:focus-visible`, `.vcc-employer:focus-visible`, `.vcc-quiz-option[aria-checked="true"]` and `.vcc-likert__opt[aria-checked="true"]` set `box-shadow`, which replaces the two-ring focus.
- `.vcc-callout svg` resizes every SVG inside a Callout, including Button and Tag icons.
- `.vcc-employer__meta` has no margin reset, so the preview shows the browser's 14px paragraph margins (reproduced with `my-3.5`).
- `.vcc-tag` is `white-space: nowrap`, which breaks reflow at 320px.
- There is no `.vcc-field__help` class. Field help uses `type-body-sm text-ink-muted`.
- `.vcc-tier__list li.off svg` is `--line`, 1.36:1 against the tier.
- `.vcc-btn:disabled` (45%) compounds with a disabled container at 45%. The SearchInput button keeps full opacity inside its dimmed bar.

### [CONFIRM] items

No new items. PricingTier (prices, item 1) and Footer (Curri logo files, item 2) carry the existing items in code comments.

### Not done here

- `app/page.tsx` and the skip link in `app/layout.tsx` (Phase 0 files) still hand-write `vcc-btn` classes. The home page's large Buttons lack the `focus-visible:rounded-lg` restatement. Switch them to `Button` or `buttonClasses()` when the home page is built.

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
