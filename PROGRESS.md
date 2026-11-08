# PROGRESS

Build log for venturacountycareers.com against SPEC.md (v2.0). Newest phase first.

## Status

| Phase | State | Notes |
| --- | --- | --- |
| 0 Scaffold | Done locally | `npm run check` and `npm run test:e2e` pass. CI and a Netlify deploy preview not yet run (no GitHub remote or Netlify site). |
| 1 Components | Done, committed | Acceptance review findings fixed. Playwright, axe and `visual:compare` pass. |
| 2 Data | Done, committed | Migrations and RLS tested on PGlite (98 tests); seed and import idempotent; 20 career types and 20 sample employers sourced and audited. `npm run check` (900 tests) and Playwright pass. No Supabase project yet. |
| 3 Quiz | Done, committed | Flow, sessions, results with the labeled featured card, career pages, school links, newsletter double opt-in. |
| 4 Directory | Done, committed | URL-driven search and filters, profiles, industry pages, claim path, OG images. Lighthouse mobile 97 to 98 on profiles. |
| 5 Join, billing, dashboard, news | Done locally, committed | Proven with Stripe fixtures, PGlite and demo mode; needs real Stripe and Supabase keys for an end-to-end run. |
| 6 Home, About, County pitch, admin | Done, committed | Live home counts, About and schools pitch, featured disclosure, data page, contact, legal drafts ([CONFIRM] attorney), admin (outreach, CSV, claims, memberships, featured, news, quiz stats, school codes, inquiries, careers review), sitemap, robots, manifest, analytics. |
| 7 QA and launch | Next | Needs Supabase, Stripe, GitHub, a Netlify site, domain, attorney review. |
| Hosting on Netlify | Committed (36cb9ab); review fixes on top, not committed | `lib/deploy.ts` replaces every `VERCEL_ENV` check; `netlify.toml`; lapse job as a Netlify Scheduled Function; Netlify-only client IP header; Plausible replaces Vercel Analytics. Review fixes: pre-launch noindex switch (`SEARCH_INDEXING`), site URL per context, Plausible script allowlist, per-context secrets checklist. Not yet deployed. |
| Public careers (City and County) | Catalog and pages committed | 1,579 job classes with pay from six agencies (County, Port Hueneme, Moorpark, Santa Paula, Fillmore, Ojai), 309 series, 598 inferred ladder edges (proposed), 15 starter series. Four cities need manual downloads; Simi Valley a records request. Pages: /directory/government, agency and class pages, Public jobs on career pages and quiz results. |

## Hosting on Netlify (2026-10-28)

Luke: "we are hosting on netlify". SPEC 5 named Vercel; SPEC.md is left as written (the owner's document) and the change is recorded under Assumptions. The code no longer asks Vercel anything directly: one helper, `lib/deploy.ts`, answers "which deploy is this?", with Netlify first and Vercel's variables kept as a fallback. The switch is committed as `36cb9ab "netlify swap"`; the review fixes and the pre-launch noindex switch below sit on top of it, not yet committed.

### What changed

- `lib/deploy.ts` (+ `lib/deploy.test.ts`): `deployTarget()` / `deployContext()` (production, preview, development) from Netlify's `CONTEXT` (production; deploy-preview, branch-deploy and preview-server are previews; dev is development; an unknown value counts as a preview), else `VERCEL_ENV`, else `NODE_ENV` (a production build with no host context is production). `isProductionDeployment()` is true only when a host says production. `showsDevOnlyPages()`, `deployUrlFromEnv()`, `siteUrlFromEnv()`, `pinnedSiteUrlFromEnv()` and `searchIndexingAllowed()` (review fixes, below).
- `next.config.ts`: `env` copies Netlify's build-only `CONTEXT`, `URL` and `DEPLOY_PRIME_URL` into every bundle as `VCC_NETLIFY_CONTEXT`, `VCC_NETLIFY_URL`, `VCC_NETLIFY_DEPLOY_PRIME_URL` (only when `NETLIFY=true`, else ""), because Netlify functions and edge functions do not get `CONTEXT` or `DEPLOY_PRIME_URL` at runtime. Middleware (a Netlify Edge Function), route handlers, pages and client code all read the same values. It also writes `VCC_SEARCH_INDEXING` ("on" or "off") the same way.
- Every former `VERCEL_ENV` decision now goes through the helper: the Stripe live-key guard (`lib/billing/stripe.ts`, `isProductionDeployment`), demo mode (`lib/auth/config.ts` `isDemoMode({ supabaseConfigured, deploy, demoFlag })`, used by `middleware.ts`, `lib/auth/session.ts` and now also `lib/data/memberships.ts`, whose own looser rule is gone), robots.txt (`lib/seo/sitemap.ts` `buildRobots({ indexingAllowed })`, `app/robots.ts`), the /styleguide gate, `siteUrl` (`lib/env.ts`), `billingSiteUrl()` (now `siteUrl`), and the `resolveOrigin` fallback (`vercelUrl` became `fallbackUrl: siteUrl` in /join/checkout, the billing portal and featured routes and the sign-in action).
- `netlify.toml`: `npm run build`, publish `.next`, `NODE_VERSION = "22"`, no plugin line (Netlify adds its Next.js adapter itself), no env vars (they never reach functions from there).
- Lapse job: `netlify/functions/lapse-cron.mts` (Scheduled Function, `schedule: "0 15 * * *"`, same time as before) calls GET `<URL>/api/cron/lapse` with `Authorization: Bearer <CRON_SECRET>`; skips any deploy context other than production; logs the status and the job's counts only. Logic in `netlify/lib/lapse-cron.ts` (+ test). `vercel.json` deleted. `tsconfig.json` now includes `**/*.mts` so the function is type-checked.
- Analytics: `@vercel/analytics` uninstalled (package.json and package-lock through npm). `lib/analytics.ts` keeps the typed SPEC 13.4 events and sends each event and page view through the scrubber (`scrubAnalyticsEvent`, rules unchanged) to Plausible (`components/analytics/plausible.ts`, the documented `window.plausible` queue) or nowhere. `components/analytics/config.ts`: Plausible only when `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` is set and the deploy context is production. `SiteAnalytics` loads the script with `data-domain` and sends one scrubbed page view per pathname.
- /privacy: "Netlify hosts the website"; the analytics section names Plausible and says it is cookieless only when Plausible is configured, and otherwise says the site uses no analytics service; request logs now say Netlify and Supabase. `privacySections` takes `analytics`.
- `e2e/styleguide.spec.ts`: a production build (CI) now checks that /styleguide is a 404; the page, axe and focus checks run under `E2E_DEV=1` (next dev), now also as their own CI step.
- Docs: `.env.example`, `CLAUDE.md`, and the Vercel wording in this file's status rows, Phase 5 Stripe and env notes, Phase 6 notes and the open lists. Comments in the cron route, `lib/billing/webhooks.ts`, `lib/data/seed-store.ts`, `lib/data/admin-employers.ts`, `components/careers/og-image.tsx`, `components/join/request-origin.ts`, `lib/security-headers.ts`, `scripts/visual/brand-previews.mjs`. `.gitignore` adds `.netlify` and no longer lists `.vercel`.

### Review fixes and the pre-launch switch (2026-10-28, on top of 36cb9ab)

From the Netlify review (`.cache/netlify-review.md`), plus Luke's rule that nothing is indexed until he launches.

1. **Client IP (MUST).** `lib/client-ip.ts` `clientIp(headers, target = deployTarget())`. On Netlify only `x-nf-client-connection-ip`, and only when it is one valid IPv4 or IPv6 address (`isSingleIpAddress`: no list, port, brackets or zone); otherwise `"unknown"` and one `console.warn` per process (no header values). `x-forwarded-for` and `x-real-ip` are read only with no host (next dev, next start, CI, e2e). On a Vercel deployment only `x-forwarded-for` as one address (Vercel overwrites it), never the Netlify header. Tests: Netlify with only `x-forwarded-for` gives "unknown"; Netlify with `1.1.1.1, 2.2.2.2` gives "unknown"; the warning fires once.
2. **Pre-launch noindex switch.** `searchIndexingAllowed(env)` in `lib/deploy.ts`: true only when the deploy context is production AND `SEARCH_INDEXING` is exactly "on". `next.config.ts` decides once at build: when not allowed, `headers()` starts with `source: "/:path*"`, `X-Robots-Tag: noindex, nofollow` (`lib/security-headers.ts` `responseHeaders`, `NOINDEX_RULE`), and the prerendered `app/robots.ts` serves `Disallow: /` with no sitemap line. So previews and branch deploys (finding 2: Netlify skips its own noindex header on the latest branch deploy) and production before launch are all noindex. `SEARCH_INDEXING` is a build-time variable: Production context, Builds scope, redeploy. CI sets it for the whole job so the e2e run checks the indexed rules; `e2e/platform.spec.ts` checks whichever mode its environment says (the noindex test asserts `Disallow: /` and the header on `/`, `/directory`, `/news`, `/sitemap.xml`). Unit tests: the truth table (`lib/deploy.test.ts`), `next.config.ts` headers per context (`lib/security-headers.test.ts`), `app/robots.ts` per context (`lib/seo/sitemap.test.ts`).
3. **Site URL.** `siteUrlFromEnv`: on a host preview the deploy's own address comes before `NEXT_PUBLIC_SITE_URL` (Netlify gives a variable the same value in every context by default). On a host's production deployment an http or localhost/127.0.0.1/[::1] `NEXT_PUBLIC_SITE_URL` is ignored; then Netlify's `URL` only when it is a custom domain, else `CANONICAL_SITE_URL` (https://venturacountycareers.com), never `*.netlify.app`. Always an origin. `pinnedSiteUrlFromEnv` (`lib/env.ts` `pinnedSiteUrl`): the checked site URL on a production deployment, undefined elsewhere; the sign-in action and `/join/checkout` both pass it to `resolveOrigin`, so production links are pinned and previews and local runs use the request's own host (where the PKCE cookie is).
4. **Plausible script.** `components/analytics/config.ts` `acceptedPlausibleSrc`: `NEXT_PUBLIC_PLAUSIBLE_SRC` may only be `https://plausible.io/.../script.manual.js` (no port, credentials, query or hash) or a same-origin path ending in `/script.manual.js`. Anything else (a per-site `pa-*.js`, `script.js`, another host, `http:`) turns analytics off and logs once. `sendToPlausible` sends the scrubbed URL as both `u` (manual script) and `url` (newer script).
5. **Admin and referrer.** `SiteAnalytics` does not render the Plausible `<Script>` while the path is under /admin or /dashboard (`isBlockedPath`). `Referrer-Policy: strict-origin` on `/admin`, `/admin/:path*`, `/dashboard`, `/dashboard/:path*` and the pages whose query can carry search words: `/directory`, `/directory/government` (forwards `?q=`), `/directory/government/search`, `/join` (employer claim search). Not `no-referrer`, which would make form posts send `Origin: null` and fail the billing routes' Origin check. `/news` was not added: it reads only `type`, `industry` and `page`, no search words, and strict-origin there would only cost the "news" source of `employer_view` on full page loads. The /privacy analytics text is now accurate as written, so it is unchanged.
6. **CI.** `.github/workflows/ci.yml` runs `npx playwright test e2e/styleguide.spec.ts` with `E2E_DEV=1` and `PORT=3402` after the main e2e step.
7. **Per-context variables.** Documented in `.env.example` and in the setup checklist below.
8. **Nits.** `.vercel` removed from `.gitignore`. The "Vercel cron" wording in the committed migration `supabase/migrations/20261027000300_functions.sql` (a comment above `rollup_employer_stats`) is left as is: changing a committed migration is not needed for behavior; the open item below covers the missing schedule.

### What each deploy does

| Where | Context source | `deployContext()` | Production deployment | Search indexing | /styleguide | Live Stripe key | Demo mode (no Supabase value) | Plausible (domain set) | Site URL |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Netlify production, before launch | CONTEXT=production | production | yes | no: X-Robots-Tag noindex, robots `Disallow: /` | 404 | accepted | never, even with VCC_DEMO_MODE=1 | on | https `NEXT_PUBLIC_SITE_URL`, else custom-domain `URL`, else https://venturacountycareers.com |
| Netlify production, launched (SEARCH_INDEXING=on at build) | CONTEXT=production | production | yes | yes: rules + sitemap, no header | 404 | accepted | never | on | as above |
| Netlify deploy preview | CONTEXT=deploy-preview | preview | no | no, even with the flag | renders | refused | on | off | `DEPLOY_PRIME_URL`, then `NEXT_PUBLIC_SITE_URL` |
| Netlify branch deploy | CONTEXT=branch-deploy | preview | no | no, even with the flag | renders | refused | on | off | `DEPLOY_PRIME_URL`, then `NEXT_PUBLIC_SITE_URL` |
| netlify dev | CONTEXT=dev | development | no | no | renders | refused | on | off | `NEXT_PUBLIC_SITE_URL`, else localhost:3400 |
| next dev | NODE_ENV=development | development | no | no | renders | refused | on | off | `NEXT_PUBLIC_SITE_URL`, else localhost:3400 |
| next start, CI e2e | NODE_ENV=production | production | no | only with SEARCH_INDEXING=on at build (CI sets it) | 404 | refused | only with VCC_DEMO_MODE=1 | on (Plausible ignores localhost) | `NEXT_PUBLIC_SITE_URL`, else https://venturacountycareers.com |
| Vercel production (fallback) | VERCEL_ENV=production | production | yes | only with SEARCH_INDEXING=on | 404 | accepted | never | on | https `NEXT_PUBLIC_SITE_URL`, else https://venturacountycareers.com |
| Vercel preview (fallback) | VERCEL_ENV=preview | preview | no | no | renders | refused | on | off | https://$VERCEL_URL, then `NEXT_PUBLIC_SITE_URL` |

Client IP for rate limits: Netlify, `x-nf-client-connection-ip` only (one address, else "unknown"); Vercel, `x-forwarded-for` only (one address); no host, the Netlify header, then the first `x-forwarded-for`, then `x-real-ip`.

### Netlify setup (owner)

A checklist for the Netlify UI. Variables live under Site configuration > Environment variables, never in `netlify.toml`. When adding one, pick its scopes and choose "Different value for each deploy context", then fill in only the contexts named here (Netlify's default gives a variable the same value in every context, which would hand previews the production secrets). Any change needs a redeploy.

1. New site from the GitHub repo; build settings come from `netlify.toml`. Leave the Next.js adapter unpinned.
2. Scopes: `NEXT_PUBLIC_*` values and `SEARCH_INDEXING` need the Builds scope (they are written in or decided when the build runs); every other value needs the Functions scope (pages, route handlers, Server Actions, middleware and lapse-cron read them at runtime). "All scopes" covers both.
3. Production context only:
   - `NEXT_PUBLIC_SITE_URL=https://venturacountycareers.com` (https; an http or localhost value is ignored in production).
   - Supabase: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
   - Stripe live: `STRIPE_SECRET_KEY` (sk_live_), `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` (pk_live_), the six `STRIPE_PRICE_*` live Price ids.
   - Email: `RESEND_API_KEY`, `EMAIL_FROM`, `ADMIN_NOTIFY_EMAIL`.
   - `CRON_SECRET` (lapse-cron runs only on production), `NEWSLETTER_SECRET`, `RATE_LIMIT_SECRET`, `ADMIN_EMAILS`, `FEATURED_IN_SCHOOL_SESSIONS`.
   - `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` once analytics is chosen; `NEXT_PUBLIC_PLAUSIBLE_SRC` only for a same-origin proxy of `script.manual.js`.
4. Deploy Previews and Branch deploys, one of:
   - (a) Nothing from step 3 (the default to start with): seed data, the read-only demo, no email, checkout shows "unavailable". Leave those contexts blank.
   - (b) A separate staging Supabase project (its own URL, anon key and service role key), Stripe test keys (sk_test_, pk_test_, a test-mode webhook secret) and test Price ids, and its own `NEWSLETTER_SECRET` and `RATE_LIMIT_SECRET` values. Still no `RESEND_API_KEY` unless it is a separate key limited to test sending, and never `CRON_SECRET` (scheduled functions do not run on previews).
   - Never production's service role key, Resend key, live Stripe keys or `CRON_SECRET`: a preview builds and runs the code of any pull request. Never `NEXT_PUBLIC_SITE_URL` or `SEARCH_INDEXING` there (previews use their own address and are always noindex).
5. Tick "Contains secret values" for `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `NEWSLETTER_SECRET`, `CRON_SECRET` and `RATE_LIMIT_SECRET`. Never for `NEXT_PUBLIC_*` values: they end up in the public bundles, so Netlify's secret scan would find them in the build output and fail the deploy.
6. Under Site configuration > Build & deploy > Continuous deployment, check the sensitive variable policy for deploy previews from forked repositories (require approval, or no secrets).
7. Never set `NODE_ENV`, `NEXT_DIST_DIR`, `VCC_DEMO_MODE`, `VCC_SEARCH_INDEXING` or the `VCC_NETLIFY_*` names.
8. Domains: add venturacountycareers.com and www.venturacountycareers.com; Netlify sends www to the primary domain. Until the custom domain is primary, Netlify's `URL` is the .netlify.app address, which the site URL now skips in favor of https://venturacountycareers.com.
9. Functions region (Site configuration > Functions): match the Supabase project's region (the default is Ohio, us-east-2).
10. Stripe webhook: `https://venturacountycareers.com/api/stripe/webhook` (see the Phase 5 Stripe setup below). Supabase Auth Redirect URLs: `https://venturacountycareers.com/auth/callback`, `https://deploy-preview-*--<site>.netlify.app/auth/callback`, branch deploy hosts, localhost.
11. After the first production deploy: Functions > lapse-cron shows the schedule; use Run now once and read its log line. Check the function log for a `[client-ip]` warning (see the open items).
12. At launch only: add `SEARCH_INDEXING=on`, Production context, Builds scope, then Deploys > Trigger deploy > Deploy site. Check that `/robots.txt` names the sitemap and that `curl -sI https://venturacountycareers.com/ | grep -i x-robots-tag` prints nothing. Deleting the variable and redeploying turns noindex back on.
13. Optional: `NETLIFY_NEXT_SKEW_PROTECTION=true` (production only).

### Verification

- Review-fix pass: see the reply for this pass's counts; `npx vitest run` (whole suite), `npx tsc --noEmit`, `npx eslint . --max-warnings=0` and `npm run lint:colors`.
- Not run here: `next build`, Playwright, or anything on Netlify (no site yet). To check the switch at build level: `NETLIFY=true CONTEXT=production URL=https://venturacountycareers.com NEXT_DIST_DIR=.next-nf npx next build`, then `.next-nf/server/app/robots.txt.body` is `Disallow: /` and `.next-nf/routes-manifest.json` has the `X-Robots-Tag` rule; repeat with `SEARCH_INDEXING=on` for the sitemap line and no rule; delete `.next-nf`.

### Open [CONFIRM] items (Netlify)

- First deploy preview: robots.txt is `Disallow: /`, pages send `X-Robots-Tag: noindex, nofollow`, /styleguide renders, the dashboard and admin show the demo, seed-mode pages and a career OG image with the logo load (file tracing through Netlify's adapter); production before launch is noindex with a /styleguide 404; after launch the reverse for indexing.
- Whether Netlify's adapter applies the `next.config.ts` `X-Robots-Tag` rule to files it serves straight from the CDN (`public/`, `_next/static`); HTML pages and robots.txt are what matter.
- `x-nf-client-connection-ip` reaches the Next server function as one address and Netlify overwrites a value the client sends. If the `[client-ip]` warning shows in the function log, every visitor shares the "unknown" rate limit bucket.
- Plausible's `script.manual.js` still works for a newly registered site (Plausible's docs now describe the per-site `pa-*.js` snippet; the code sends `url` as well as `u` so either reads the scrubbed address).
- Netlify's current Scheduled Function limit (30 s per the docs) against one lapse job run; the trigger stops waiting at 25 s, and the route itself has the 60 s function limit.
- What Netlify keeps in its request logs and for how long (/privacy).
- Analytics choice (SPEC 15 item 6): Plausible built and recommended; custom properties need its Business plan (the Starter plan drops event properties); Umami Cloud's free plan is the $0 fallback. Check Plausible's data policy against /privacy (country, region and city; the daily-salted visitor hash).
- Middleware's own redirects (the 308 lowercase redirect, the 307 to sign-in) leave without the next.config headers on Netlify, which applies headers after middleware and not to edge responses. Only Referrer-Policy, nosniff and (before launch) X-Robots-Tag are missing on a redirect; confirm that is acceptable.
- `rollup_employer_stats` still runs nowhere on a schedule (its migration comment, left unchanged, mentions a Vercel cron): pg_cron in Supabase, or a second Netlify Scheduled Function.

### Deviations and notes

- The Stripe guard uses `isProductionDeployment()`, not `deployContext() === "production"`, so a local production build still refuses a live key, as before.
- Demo mode's "never production" means the host's production deployment. A local `next start` (production context, no host) is a demo only with `VCC_DEMO_MODE=1`, which playwright.config.ts sets, so the e2e dashboard and admin specs keep working.
- Analytics also needs the production context, so deploy previews never count visits even if the domain is set for every context.
- /styleguide is a 404 in a local production build, so its axe and focus checks run with `E2E_DEV=1` (a CI step of their own), and `npm run visual:compare` needs next dev.
- `SEARCH_INDEXING` cannot be flipped at runtime: robots.txt is prerendered and the header rules live in the build's routes manifest, so setting it for `next start` or in playwright.config.ts's webServer env changes nothing. The e2e run therefore expects the mode of its own environment, and CI sets the flag for the whole job.
- Robots `Disallow: /` before launch also keeps crawlers from fetching pages and seeing the noindex header; a URL linked from elsewhere could still be listed without content until launch. Both are in place because Luke asked for both.
- With no host (next dev, next start, CI), `clientIp` still trusts whatever headers arrive, including a client-sent `x-nf-client-connection-ip`; behind any other proxy, strip it there.
- `strict-origin` on /directory and /join means a profile opened in a new tab from those pages no longer gets `from: directory` (document.referrer is only the origin); client-side navigation still reports it through the in-app route history.
- No `@netlify/functions` dependency (package.json was off limits); the function declares the one context field it reads.
- Plausible's script sends `document.referrer` as it is; the `no-referrer` paths (results, auth, newsletter, welcome, sign-in, school links) keep ids and tokens out of it, and the `strict-origin` paths keep admin, dashboard and search URLs out of it.

## Phase 6: Home, About, County pitch, admin

Status (2026-10-28): built by six parallel builders, reviewed twice (content and accessibility; security and privacy), every MUST from both reviews fixed, and the clearly right SHOULDs fixed (two declined or narrowed, see Deviations). Verified in seed and demo mode only: there is no Supabase project, so the Supabase paths are written, type-checked and tested on PGlite and with a PostgREST stand-in, never against real Supabase. Committed after the orchestrator verification below.

Verification in the fix pass:

- `npx vitest run` (whole suite): 168 files, 2,128 tests pass.
- `npx tsc --noEmit`: 0 errors. `npx eslint . --max-warnings=0`: clean. `npm run lint:colors`: clean.
- `E2E_DEV=1 PORT=3479 NEXT_DIST_DIR=.next-p6 npx playwright test e2e/home.spec.ts e2e/about.spec.ts e2e/legal.spec.ts e2e/admin*.spec.ts e2e/platform.spec.ts e2e/smoke.spec.ts --output .cache/pw-p6`: 107 passed, 1 skipped (the CSV download-event check runs on desktop only), mobile and desktop, on the first and the last run. One run in between, while another project's vitest held the machine at a load average of about 22, had 5 timeouts (client navigations on /admin/employers, /admin/quiz, /admin/careers waiting past 5 s, and the sitemap URL sweep past 30 s); the admin and platform specs then passed 47 of 47 with `--workers=2`, and the full run passed again once the load dropped. Confirm on the production-build e2e run.
- axe with every rule set (WCAG and best-practice, so `landmark-unique` too) on the nine admin pages, /about, /about/data, /about/schools and /contact at 390 and 1280 px: no violations, no sideways scroll, no standalone link or button under 44 px tall.
- A probe server with `VERCEL_ENV=preview`, the Supabase URL and a service role key but no anon key: `/admin/inquiries`, `/admin/schools`, `/admin/quiz` and `/admin/employers/export` all 307 to `/sign-in?next=...` without a cookie, and no request reached the fake Supabase URL (security MUST 1).

### Routes

| Route | What | Render |
| --- | --- | --- |
| `/` | Hero, live stat tiles, how it works, employers (members first), City and County starter families, latest news, schools, closing CTA strip; Organization JSON-LD | ISR 600 |
| `/about` | Mission, how it works for students and employers (PathwayStep columns), schools pitch in short, featured and data links, who is behind it | static |
| `/about/schools` | The County pitch (SPEC 12) with the school inquiry form (`school_inquiries`), proposal button or "being written" caption, named public bodies, privacy posture, FEATURED_IN_SCHOOL_SESSIONS rule | static + Server Action |
| `/about/featured` | How featured results work, and the active featured employers from `getActiveFeaturedPlacements` | ISR 600 (admin edits revalidate it) |
| `/about/data` | Datasets from `data/sources/*.json` and README, education mapping, scoring rules, agency pay sources, limits, update plan, corrections | static |
| `/contact` | Contact form (`contact_messages`), topics incl. privacy requests, `?topic=` preselect, works without JavaScript | static + Server Action |
| `/privacy`, `/terms`, `/employer-terms` | Plain-language drafts tied to code values, every unverified fact [CONFIRM] | static |
| `/admin` and `/admin/{employers,employers/import,employers/export,claims,memberships,featured,news,quiz,schools,inquiries,careers}` | SPEC 10.5 admin: tables, forms, Server Actions; demo mode read-only | dynamic, noindex, no-store |
| `/api/quiz/start` (POST) | Counts a quiz start per county day and school code (completion rate) | route handler |
| `/sitemap.xml`, `/robots.txt`, `/manifest.webmanifest` | 1,654 URLs in seed mode; previews get `Disallow: /` | revalidate 3600 |
| 404 (`app/not-found.tsx`) | "This page is not here", status 404, noindex | |

### Files

- Home: `app/page.tsx`, `app/not-found.tsx`, `components/home/*` (HomeHero, HomeStatTiles, stat-tiles, HowItWorks, HomeEmployers, HomeGovernment, HomeNews, HomeSchools, HomeClosingCta, bands, home-data + tests), `e2e/home.spec.ts`; `components/layout/HeaderQuizCta.tsx` (header accent button hidden on `/`).
- About: `app/about/{page,schools/page,schools/actions,featured/page,data/page}.tsx`, `components/about/*` (SchoolInquiry, school-inquiry, school-inquiry-shared, featured, FeaturedList, sources, DatasetFacts, AgencyPaySources, proposal, bodies, links + tests), `e2e/about.spec.ts`.
- Contact and legal: `app/contact/{page,actions}.tsx`, `app/{privacy,terms,employer-terms}/page.tsx`, `components/contact/*`, `components/legal/*`, `e2e/legal.spec.ts`.
- Admin, employer side: `supabase/migrations/20261028003000_admin.sql`, `supabase/tests/admin.test.ts`, `lib/admin/*`, `lib/data/admin-employers.ts`, `components/admin/*`, `app/admin/{layout,page}.tsx`, `app/admin/{employers,claims,memberships,featured}/**`, `e2e/admin-employers.spec.ts`.
- Admin, operations: `supabase/migrations/20261028003200_admin_ops.sql`, `supabase/tests/admin-ops.test.ts`, `lib/data/admin-ops.ts` (+ test), `lib/admin/ops-db.ts` (new in the fix pass), `app/admin/{news,quiz,schools,inquiries,careers}/**`, `components/admin/ops/*`, `app/api/quiz/start/route.ts` (+ test), `components/quiz/QuizFlow.tsx` (start beacon), `e2e/admin-ops.spec.ts`.
- Platform: `lib/seo/sitemap.ts` (+ test), `app/{sitemap,robots,manifest}.ts` (+ manifest test), `components/analytics/*`, `app/layout.tsx` (SiteAnalytics), `lib/analytics.ts` (additions), `components/directory/ProfileViewBeacon.tsx`, `components/news/PostLinkButton.tsx`, `components/gov/AgencyHeader.tsx`, `e2e/platform.spec.ts`.
- Shared files changed in the fix pass (outside the builders' sets): `lib/data/database.types.ts` (admin tables and functions merged), `supabase/tests/migrations.test.ts` (PUBLIC_TABLES), `lib/auth/config.ts` + `lib/auth/session.ts` + `middleware.ts` (demo mode needs every Supabase value missing), `lib/data/supabase.ts` (+ new test), `lib/env.ts` (+ new test), `lib/rate-limit.ts` (+ new test), `lib/client-ip.ts` (+ test, new) and its callers (`app/{contact,about/schools,newsletter,sign-in,quiz,news/[slug]}/actions.ts`, `app/join/checkout/route.ts`, `app/api/events/route.ts`, `app/api/quiz/start/route.ts`), `lib/email/send.ts`, `lib/security-headers.ts` (+ test, new) and `next.config.ts`, `app/globals.css` (no-JavaScript disclosure rule), `scripts/lib/run.ts` + `scripts/import-sweep.test.ts`, `components/gov/{OfficialLinks,GovSearchForm}.tsx`, `components/gov/GovFilterForm.tsx` (+ test, new), `app/directory/government/[agency]/[class]/page.tsx`.

### Acceptance criteria and their proof

| Criterion | Proof |
| --- | --- |
| Home stats are live counts | `components/home/home-data.test.ts` "returns the live counts from lib/data, with quizzes null"; `components/home/stat-tiles.test.ts`; e2e `home › stat tiles show the live counts from the data` (20 employers from the directory's count, 20 career types and 1,528 City and County jobs with pay read from `data/`; the quizzes tile hides while that count is null). |
| Every page has unique metadata | e2e `About pages › every About page has its own title and description`, `/about/* renders its h1, a unique title and description, and no axe violations`, `/contact › has its heading, unique metadata and no axe violations`, `/privacy`, `/terms`, `/employer-terms` `renders its h1, Last updated, ...`, `home › has unique metadata and the site's Organization JSON-LD`. The content review crawled all 1,678 URLs (sitemap plus private routes): one title and one description per 200 page, all unique except query-string variants of one page; admin, dashboard, sign-in, welcome and newsletter noindex. |
| Admin can edit outreach fields and export CSV | `supabase/tests/admin.test.ts` `admin_update_employer › changes outreach fields and writes one audit row with from and to` (and the status rule, the 10-type cap, and the new `refuses a save from an editor opened before the listing changed, so a stale status never wins`); `lib/admin/employer-edit.test.ts`; `lib/admin/csv.test.ts` and `lib/admin/import.test.ts` (an export re-imports with no changes; list cells round-trip); e2e `admin-employers › the inline editor opens from the table, and a save shows the demo message` and `Export CSV downloads the filtered view with the header row, a BOM and a dated name`. |
| School codes create and attribute sessions | `supabase/tests/admin-ops.test.ts` `school codes create and attribute sessions (SPEC 14 Phase 6)`: `creates a code with its audit row...`, `/s/<code> sets the vcc_school cookie for the new code`, `a quiz finished with the code saves a session row that carries the school_code`, `shows the code's sessions and starts in the admin stats, per month`, `a deactivated code stops attributing`; new `admin quiz aggregates › totals the top career types per campus and per district`. e2e `admin-ops › /s/<unknown code> goes to the plain quiz and sets no cookie`, `pressing Start sends one start beacon with no school`. |
| The disclosure page lists active featured employers automatically | `components/about/featured.test.ts`; e2e `/about/featured › lists Curri, the seeded active placement, with the exact Featured employer label`. Reads `getActiveFeaturedPlacements`, ISR 600; admin featured, employer and claim actions call `revalidatePath("/about/featured")`. |
| Sitemap validates | `lib/seo/sitemap.test.ts` (`is absolute, unique, free of excluded routes, and valid XML`, `has every static page and as many dynamic URLs as lib/data publishes`); e2e `sitemap.xml › is valid XML with every kind of page and none of the private ones`, `its dynamic URLs load`, `robots.txt allows the site, disallows the private routes and names the sitemap`, `manifest.webmanifest › ...`. |

### SPEC 13.4 analytics events

| Event | Fires in |
| --- | --- |
| quiz_start, quiz_block_complete, quiz_complete | `components/quiz/QuizFlow.tsx` |
| career_type_view | `components/careers/CareerTypeView.tsx` |
| employer_view (slug, from) | `components/directory/ProfileViewBeacon.tsx`; `?from=featured` from `quiz/results/model.ts`; results, directory and news from the in-app page history (`components/analytics/route-history.ts`) |
| featured_impression, featured_click | `quiz/results/FeaturedEmployerCard.tsx` |
| outbound_click (host, employer) | `ProfileOutboundLinks`, `components/news/PostLinkButton.tsx`, `components/gov/AgencyHeader.tsx`, and (fix pass) the class page's official links (`components/gov/OfficialLinks.tsx`, employer = the agency's directory slug or agency slug) |
| post_view, post_click | `PostViewBeacon`, `PostLinkButton` |
| directory_search | `DirectorySearch` |
| filter_apply | `DirectoryFilters`, `NewsFilterForm`, and (fix pass) the City and County search filters (`components/gov/GovFilterForm.tsx`, `gov_agency:<slug>` and `gov_series:<slug>`, never the search text) |
| join_view, checkout_start | `JoinAnalytics` |
| checkout_complete, listing_claimed | `CheckoutCompleteEvent` on /join/welcome |
| newsletter_subscribe | `NewsletterForm` |
| school_inquiry | `components/about/SchoolInquiry.tsx` on success, once, no properties (no TrackOnMount as well, or it would count twice) |
| share | `ShareCallout` (results only; career types and posts have no share button yet) |

Since 2026-10-28 (Hosting on Netlify, above): Plausible loads only when `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` is set, in production; before that, Vercel Analytics loaded when `VERCEL === "1"`. The scrubber (`components/analytics/scrub.ts`, run by `lib/analytics.ts` on every page view and event) drops /admin and /dashboard entirely, rewrites results ids to `[id]`, keeps only the site's own enum and slug query parameters (allowlist, fix pass), drops any value that looks like an email or runs past 80 characters, redacts email-looking path segments and always drops the hash.

### Migrations, RLS and grants

Both Phase 6 migrations were edited in place in the fix pass: they are uncommitted and have never been applied anywhere (no Supabase project). Verified on PGlite with Supabase's default grants (`supabase/tests/admin.test.ts`, `admin-ops.test.ts`, `migrations.test.ts`, `database-types.test.ts`).

- `20261028003000_admin.sql`
  - `admin_audit`: append-only admin log. RLS on, no policies; anon and authenticated revoked; service role select and insert only (no update, delete or truncate).
  - Functions, service role only (execute revoked from public, anon, authenticated): `admin_audit_value`, `admin_changed_fields`, `admin_has_live_membership`, `admin_employers`, `admin_update_employer`, `admin_claim_queue`, `admin_approve_claim`, `admin_reject_claim`, `admin_create_featured_placement`, `admin_update_featured_placement`. `admin_claim_queue`, `admin_approve_claim` and `admin_reject_claim` are SECURITY DEFINER (they read auth.users) with `search_path` set.
  - Fix pass: `admin_update_employer(..., p_expected_updated_at timestamptz default null)` refuses with 55000 when the row changed since the editor opened (a webhook made it a member); the editor sends it as a hidden field and shows "This listing changed since you opened it. Reload the page...". `admin_approve_claim` refuses with 23514 when the listing has no live membership any more.
- `20261028003200_admin_ops.sql`
  - `quiz_starts_daily` (date, school_code, starts): RLS on, service role only. `record_quiz_start(p_school_code)`.
  - `handled_at` on `school_inquiries`, `contact_messages`, `employer_inquiries` (the inboxes stay service role only).
  - Aggregates, SECURITY INVOKER, service role only: `admin_quiz_daily`, `admin_quiz_top_career_types`, `admin_quiz_school_months`, `admin_featured_appearances`, and (fix pass) `admin_quiz_school_career_types` and `admin_quiz_district_career_types` (per-campus and per-district top career types, shown on /admin/quiz).
  - Writes, each with its `admin_audit` row in one transaction, no SECURITY DEFINER: `admin_moderate_news_post`, `admin_create_school_code`, `admin_set_school_code_active`, `admin_set_inquiry_handled`, `admin_review_gov_item`.
- `lib/data/database.types.ts` now holds `admin_audit`, `quiz_starts_daily`, the `handled_at` columns and every function above; `lib/admin/database.types.ts` only derives the RPC row types from it, and `lib/data/admin-employers.ts` uses `Database`. PUBLIC_TABLES lists 31 tables.

### Review findings: what changed

Content and accessibility review:

1. Correction link: `/contact?topic=listing`.
2. School totals: built (option a) and the copy kept honest. New per-campus and per-district aggregates and two /admin/quiz sections; /about, /about/schools and /privacy now describe what exists ("finished the quiz each month and which career types came up most"); sharing them with a school stays [CONFIRM].
3. /about/data programs line: "Each step links to the college's or program's own page when there is one, and we record the day we checked it." (every pathway source has an accessed date; 83 of 84 steps have a link). The update plan line now says "We record the day we last checked each step."
4. `size="sm"` removed from the /about and /about/data Buttons.
5. Shared schema tests: merged and passing.
6. Housekeeping: `tsconfig.json` restored to HEAD; this file is the Phase 6 section for PROGRESS.md. `npm run check` is left to the orchestrator's build.
7. School form in seed mode returns `preview: true` and says "Message checked. This preview does not store messages, so nothing was sent."
8. School form without JavaScript: `@media (scripting: none)` in `app/globals.css` shows the panel and hides the toggle; e2e `/about/schools without JavaScript › shows the inquiry form instead of the toggle, and the form posts`.
9. "Student data is never sold. Only the companies that run the site for us handle it." [CONFIRM] beside "We share the totals with each school".
10. "ahead of basic listings in quiz results" on /about, the home closing CTA and /terms.
11. "with the pay in Ventura County where it is published".
12. /about/data names the in-demand boost.
13. `siteUrl` falls back to `https://venturacountycareers.com` on Vercel production and `https://$VERCEL_URL` on previews. (Since 2026-10-28, `lib/deploy.ts` `siteUrlFromEnv`: previews use `DEPLOY_PRIME_URL` first; production uses an https `NEXT_PUBLIC_SITE_URL`, else a custom-domain `URL`, else https://venturacountycareers.com; the Vercel values as a fallback.)
14. Demo mode blanks the outreach contact fields and notes in the admin table and CSV.
15. Admin captions renamed ("Employer list", "Membership list", "Placement list"); small admin buttons now 48 px; edit links `min-w-11`; table links `min-h-11`; /about/data pay schedule links `min-h-11`.
16. Class-page outbound_click and gov search filter_apply added; school_inquiry left as is.
17. `revalidatePath("/")` after employer edits, imports (also partial ones), news moderation and claims.
18. Letter step: "A short letter from the Board of Supervisors and the Workforce Development Board..."
19. /contact h1 "Contact us. We reply by email." (highlight on the promise); /about/data agencies not in the catalog say "Not in our catalog yet."; update plan intro "We plan to update each kind of data on this schedule."; /privacy and /employer-terms descriptions 152 and 153 characters; the 45-word privacy sentence is a list.
20. Admin e2e under load: not changed. The same navigation tests timed out once under a load average of about 22 (another project's tests) and passed on rerun and in the final run; check them on the production build before raising timeouts.

Security review:

1. MUST fixed: `isDemo()` and middleware treat any Supabase value as configured; `serviceDbOrNull()` needs the URL, anon key and service key; ops pages and actions get their client from `lib/admin/ops-db.ts` `opsServiceDb(admin)` (null in demo mode, re-checks ADMIN_EMAILS). Tests: `lib/auth/session.test.ts` (`has no demo admin when only the URL and service role key are set`, `turns demo mode off when any one Supabase value is set`), `lib/data/supabase.test.ts`, plus the probe server above.
2. Declined (see Deviations).
3. Fixed with content 14.
4. Fixed: `p_expected_updated_at` (above).
5. Fixed: approve needs a live membership.
6. Fixed: a partial import writes an audit row (`partial: true`, the error cut to 200 characters); `recordAdminAudit` returns `{ ok }` and the export answers 503 when its audit row fails.
7. Fixed: without `RATE_LIMIT_SECRET` the limiter never writes to `rate_limits` (memory only, logged once). Test `lib/rate-limit.test.ts`.
8. Fixed: the outbox fills only under NODE_ENV=test; the log line is fixed text.
9. Fixed: `lib/security-headers.ts` via `next.config.ts` headers(): Referrer-Policy strict-origin-when-cross-origin and nosniff everywhere; no-referrer on `/quiz/results/*`, `/auth/*`, `/newsletter/*`, `/join/welcome`, `/sign-in`, `/s/*`; `X-Frame-Options: DENY` and `frame-ancestors 'none'` on /admin and /dashboard. Checked with curl on the dev server.
10. Narrowed: the importer re-reads status and claim right before its upsert and leaves alone listings that changed (`scripts/import-sweep.test.ts` `leaves alone a listing that became a member between the importer's read and its write`). A row lock in one transaction would close it fully.
11. Fixed: cells with ";" or a tab are quoted and every list item is neutralized; the import restores items in list columns.
12. Fixed: allowlist scrubber and email path redaction.
13. Fixed: ClaimCard gets `stripeTestMode` (a boolean), never the key.
14. Fixed with 1 (`opsServiceDb`).
15. Fixed: /admin/quiz says the counts are self-reported; minimum count stays [CONFIRM].
16. Fixed: `lib/client-ip.ts` `clientIp()` (x-vercel-forwarded-for, then x-real-ip, then the first x-forwarded-for) at all nine call sites. (Since 2026-10-28: on Netlify only x-nf-client-connection-ip as one address, else "unknown"; the x-forwarded-for and x-real-ip fallbacks only with no host. See Hosting on Netlify.)

### Deviations and notes

- Security 2 declined: demo mode still applies to a non-Vercel `next start` without Supabase. The local production-build e2e run (`npm run test:e2e`, `next start`, no VERCEL_ENV) depends on demo mode for the dashboard and admin specs, and SPEC 5 deploys to Vercel, where production never runs demo mode. If the site is ever hosted elsewhere, set `VERCEL_ENV=production` there or add an explicit opt-in. Revisited 2026-10-28 for Netlify: `lib/deploy.ts` reads Netlify's deploy context (written in at build time), so Netlify production never runs demo mode, even with `VCC_DEMO_MODE=1`; a local `next start` still needs the flag. No `VERCEL_ENV` setting is needed on Netlify.
- Migrations edited in place rather than new 20261028003xxx files: both are uncommitted and were never applied.
- Admin pages read with the service role in Server Components, after `requireAdmin` and an ADMIN_EMAILS re-check (`serviceDb(admin)`, `opsServiceDb(admin)`): no client role can read the outreach columns or the inboxes. SPEC 5 says service role only in Server Actions and route handlers.
- `lib/data/admin-ops.ts` still takes an untyped `SupabaseClient` (OpsDb); typing it with `Database` is a follow-up.
- `contact_messages` has no topic column; the stored message starts with `Topic: <label>` (and `Request: <label>` for privacy requests).
- Home band tones flipped after the City and County band to keep strict alternation (City and County warm, news surface, schools warm).
- The /about/schools form uses `@media (scripting: none)` (Chrome 120+, Firefox 113+, Safari 17+) for no-JavaScript visitors.
- /about/data no longer prints why an agency is missing; /directory/government keeps those reasons.
- Set on Netlify production (UI, Functions scope; `NEXT_PUBLIC_SITE_URL` with the Builds scope): `NEXT_PUBLIC_SITE_URL=https://venturacountycareers.com` (Netlify's URL covers it once the domain is primary), `RATE_LIMIT_SECRET` (else limits are in memory per instance), `ADMIN_EMAILS`, `ADMIN_NOTIFY_EMAIL`, Supabase and Stripe keys.
- Plausible's script sends `document.referrer` as it is (the Vercel script did too); the new Referrer-Policy headers keep ids and tokens out of it.

### Open [CONFIRM] items

Legal (attorney review before launch, SPEC 13.6 and 15 item 3, covers the three legal pages and /about/schools):

- SOPIPA and COPPA review of SPEC 9.5 and FEATURED_IN_SCHOOL_SESSIONS before /about/schools goes live; counsel may want no featured card in school sessions at all.
- The privacy posture wording ("never sold", shared only with the companies that run the site).
- Legal entity name, tax line and the Startup Ventura relationship (SPEC 15 item 4); pages say "VC Careers" until then.
- Public contact email (not the owner's personal address) and mailing address.
- Governing law and venue.
- Whether the CCPA applies (thresholds), and the rights listed (know, copy, correct, delete, opt out, equal treatment).
- How privacy requests are verified, authorized agent rules, and the answer deadline.
- The steps for deleting one saved quiz result by its id.
- Retention periods for quiz sessions, messages, subscribers, employer records and event counts.
- The children-under-13 rule (no age gate on the newsletter or contact form); wording for users under 18.
- A one-click unsubscribe link in every newsletter before the first send (no unsubscribe route yet).
- What Supabase Auth's log keeps (it can include the IP) and for how long; what Netlify and Supabase keep in request logs; Supabase auth cookie names and lifetime.
- Outreach contacts come from public pages (SPEC 11): notice to those people.
- Wording for disclosures the law requires; rules on scraping and automated access; ownership of the name, logo and writing; the warranty disclaimer and limit of liability; how people are told about a material change (and members before a change to what they pay or can post).
- Employer terms: taking down a basic listing on request; proof for a claim that does not match by domain; posting rules beyond the three the composer shows (pay in openings, equal opportunity wording); ending a membership for breaking the terms and any refund; license wording for employer content (including the share image made from a logo).
- Billing terms: prices (SPEC 15 item 1); which tiers can buy featured placement and whether it bills monthly, yearly or both; how a placement's share of turns is set; Stripe Customer Portal settings, proration of a mid-period add-on, receipts on, sales tax; grace counted from the paid-through date (SPEC 7 says period end plus 14 days); refund policy (memberships, the add-on, a rejected claim); free Annual-level listing for public agencies and schools; Curri's terms and whether its placement is billed.

County pitch:

- Luke writes the County proposal PDF from the SPEC 12 outline (`public/county-proposal.pdf`; the page shows "The County proposal is being written." until it exists).
- Who to name publicly on /about/schools (only bodies today), and which ask goes to which body.
- "County of Ventura Board of Supervisors" is our composite of the page title "Board of Supervisors" and the footer "County of Ventura"; print it that way or as "Ventura County Board of Supervisors"?
- Whether and how per-school totals are shared with a school, district, the County or VCOE, and a minimum count before any per-school number is shared (the counts are self-reported).
- Should the home page name the County of Ventura and VCOE (today only "the County" in the eyebrow)?
- The notification address for inquiries (SPEC 15 item 5).

Analytics:

- Analytics choice (SPEC 15 item 6): Plausible is built and recommended on Netlify (custom properties need its Business plan; Umami Cloud's free plan is the fallback); check Plausible's current data policy against /privacy before launch. Vercel Web Analytics is gone.
- Keep the school code in analytics URLs (`/quiz?school=`) or drop it.

Admin:

- Invite each ADMIN_EMAILS address in Supabase Auth.
- Rejected claim: memberships the admin ticks end at once (lapsed, no grace) and Stripe cancels them without proration; nothing is refunded automatically.
- Status rules: admin sets basic or hidden, and member only with a live membership; lapsed is set by billing only.
- Reject hides every post created since the claimant's request (on a lapsed listing that window could include an old owner's posts).
- Held placements: approve resumes all of them; reject ends them only when no other request waits on the listing.
- Curri's placement is labeled "Admin-made, not billed through Stripe" (term and billing open).
- News moderation: should the hidden-post email include the admin's reason, and which address do employers reply to? Hide and Restore both reset the report count to 0 (kept in the audit row): is that the rule?
- Completion rate counts from the first day a start was recorded and is not capped at 100%; starts can be undercounted.
- The start counter allows 120 starts per hashed IP per 10 minutes, so a class behind one school network still counts.
- Admin forms have zod and the admin check but no honeypot or rate limit (sign-in required).
- Featured appearances count saved sessions only; quizzes saved under a local id are not counted.
- Which featured placement notes, if any, show publicly (none today; "Founding partner" stays admin text).

Content:

- The "jobs with pay" home tile (1,528) includes 20 classes whose pay the pages withhold (single-incumbent offices and court positions): subtract them?
- Luke's own voice for the /about mission text.
- Exact wording of the Startup Ventura connection, and whether to name people.
- Update cadence for each dataset (the /about/data list is a plan, not a schedule anyone runs yet); how often to take a new O*NET release.
- The O*NET credit line names "venturacountycareers.com" as the party that modified the data: name the operating organization instead?
- New home copy to review: "from Oxnard to Simi Valley", "Each with the steps to get there", the schools callout.
- "Your career types come from your answers and public job data, never from who pays" replaces "answers only" on /about/featured, because scoring also uses the in-demand data.

### Next

- Orchestrator: merge this section and the [CONFIRM] lists into PROGRESS.md, set the status row for Phase 6, run `npm run check` and the production-build `npm run test:e2e`, then commit.
- With a Supabase project: run the admin pages, the inquiry and contact inserts, the start counter and the stats against real PostgREST; type `OpsDb` with `Database`.

### Orchestrator verification and changes (2026-10-28)

- Demo mode is secure by default: `isDemoMode` now also needs `next dev`, a Vercel preview or development deployment (since 2026-10-28: a Netlify deploy preview or branch deploy, via `lib/deploy.ts`), or the explicit flag `VCC_DEMO_MODE=1` (set by playwright.config.ts for local and CI e2e; documented in .env.example; never on a real deployment). A production-mode server elsewhere (next start, Docker) without Supabase is no longer a demo. Tests in lib/auth/config.test.ts.
- `npm run check`: 2,129 tests in 168 files, types, lint, no-raw-colors, production build.
- `npm run test:e2e` on the production build: 342 passed, 4 skipped by design, 18 spec files, mobile and desktop.
- Lighthouse mobile on /, /about, /about/schools, /about/featured, /about/data, /contact, /privacy, /employer-terms: performance 97 to 98, accessibility, best practices and SEO 100; LCP 2.4 to 2.6 s; CLS 0.
- sitemap.xml lists 1,654 URLs; robots.txt disallows results, dashboard, admin, styleguide, api, auth, sign-in, checkout, welcome, newsletter and the government search page.

## Integration of Phases 3, 4, 5 and the City and County pages (2026-10-28)

The four builds ran in parallel in one checkout, each with its own reviewer and fix pass. The orchestrator then merged them and verified the whole:

- `npm run check`: typecheck, eslint, no-raw-colors, 1,747 tests in 133 files, production build.
- `npm run test:e2e` on the production build: 239 passed, 3 skipped by design (desktop-only PDF and copy-link checks), mobile and desktop.
- Lighthouse mobile (production build, localhost): every page 96 to 99 performance, 100 accessibility, 100 SEO once metadata moved to the head; LCP 2.2 to 2.9 s, CLS 0. Pages checked: /directory/curri, /directory/haas-automation, /directory, /quiz, /quiz/careers/registered-nurse, a County class page, /join, /news. The LCP element is a body-lg intro paragraph (font load), not an image.

Cross-phase fixes made during integration:

- `lib/seo/JsonLd.tsx` renamed to `JsonLdScript.tsx`: on a case-insensitive disk webpack resolved `@/lib/seo/jsonld` to the component.
- Middleware redirects uppercase slugs under /directory, /quiz/careers and /news before the page (matcher only matches paths with an uppercase letter, so lowercase public pages still skip middleware). A cached redirect for /directory/Haas-Automation had replaced the lowercase ISR page on the macOS disk.
- `pageMetadata` adds the brand share images by default; routes with their own opengraph-image pass `image: false` (config images override route image files).
- `htmlLimitedBots: /.*/`: metadata in <head> for every client (dynamic pages streamed it into <body>).
- Header: the accent "Take the quiz" Button hides on /quiz and results (one accent per page).
- `hashKeyPart` is an HMAC with `RATE_LIMIT_SECRET` (new, in .env.example).
- next.config: Server Action body limit 2 MB for logo uploads; next/image limited to this project's employer-logos bucket; brand SVGs traced for next/og.
- The directory links to City and County careers; the County's employer profile links to every job at the County.
- Catalog caveats: flat rates within a cent, and the Public Defender, are single-incumbent (20 classes withheld).
- Gov tables merged into `lib/data/database.types.ts` and the migration test list; `npm run seed:gov`.
- e2e: the directory spec waits for hydration, not network idle (prefetches of the Phase 6 pages, which do not exist yet, never settle).

Known until Phase 6: the header and footer link to /about, /contact, /privacy, /terms, /employer-terms and /about/featured, which 404 (their prefetches show as console errors). Home is still the Phase 0 placeholder.

## Phase 5: Join, billing, dashboard, news

Status (2026-10-28): built, reviewed, every review MUST fixed, verified with fixtures, fakes, PGlite and Playwright in demo mode. Not verified end to end: a real Stripe test-mode purchase and real Supabase (PostgREST, Auth, Storage). Nothing committed.

### Routes

| Route | What | Render |
| --- | --- | --- |
| `/join` | Hero, live stat tiles, four PricingTiers from Stripe Prices ("Price coming soon" without them), featured add-on and public agency Callouts, claim search, FAQ, `?employer=` preselect, `?checkout=unavailable/invalid/member/error` notices | dynamic (reads query) |
| `/join/checkout` (GET) | Stripe Checkout, subscription mode, cards only, tier Price plus add-on for Quarterly and up, `client_reference_id` slug or `new`, org name custom field for new | route handler |
| `/join/welcome` | Greeting from the Checkout session, onboarding form with Publish listing (owner), read-only in demo mode and while a claim is pending; noindex | dynamic |
| `/dashboard` | Listing status (Finish and publish link when unpublished), Posts with the quota Callout, Stats (30 days), Billing (Manage billing, Add featured placement, Renew), Team (owner); `?saved=` and `?billing=` notes; noindex | dynamic, auth |
| `/dashboard/listing` | Edit listing (read-only while a claim is pending) | dynamic, auth |
| `/dashboard/posts/new`, `/dashboard/posts/[id]` | Composer | dynamic, auth |
| `/dashboard/billing/portal` (POST) | Stripe Customer Portal, owner only, same-origin | route handler |
| `/dashboard/billing/featured` (POST) | Adds the featured add-on item to the owner's existing subscription | route handler |
| `/dashboard/team/accept` (GET) | Accepts an editor invitation | route handler |
| `/news` | Feed: newest first, 24 per page (Load more works without JS), type and industry filters, past events and lapsed or claim-pending employers hidden | server, URL params |
| `/news/[slug]` | Post page, Event JSON-LD, Report (honeypot, rate limits), past event notice | ISR 600 |
| `/sign-in` | Magic link (`shouldCreateUser: false`), no account enumeration, "We are reviewing your purchase" for held purchases; noindex | dynamic |
| `/auth/callback` (GET), `/auth/sign-out` (POST) | Code or token_hash exchange, editor invitations accepted, `vcc_employer` hint cookie | route handlers |
| `/api/stripe/webhook` (POST) | Raw body, signature check, `stripe_events` idempotency, planned mutations | route handler |
| `/api/cron/lapse` (GET) | Bearer `CRON_SECRET`; lapse after grace, 14-day reminder, lapse email; daily 15:00 UTC from the Netlify Scheduled Function `netlify/functions/lapse-cron.mts` (was `vercel.json`) | route handler |

`middleware.ts` refreshes the session for `/dashboard`, `/admin`, `/auth`, `/join/welcome` only and redirects signed-out `/dashboard` and `/admin` to `/sign-in?next=` (skipped in demo mode). `components/layout/Header.tsx` has the one-line `DashboardLink` change.

### Files

- `lib/auth/`: config, types, context, supabase-source, demo, session, sign-in (+ tests)
- `lib/billing/`: prices, checkout, claims, webhooks, featured (new in the fix pass) (+ tests), `__fixtures__/stripe.ts`, `__fixtures__/pglite-supabase.ts` (supabase-js lookalike over PGlite, now with set-returning RPCs)
- `lib/data/`: memberships.ts, dashboard.ts, news.ts (extended; `getNewsPosts`/`getNewsPost` unchanged), news.test.ts
- `lib/email/templates/`: billing.ts, news.ts (the single "post is live" template), listing.ts (new listing published, to admin)
- `app/join/**`, `app/dashboard/**`, `app/news/**`, `app/sign-in/**`, `app/auth/**`, `app/api/stripe/webhook`, `app/api/cron/lapse`, `components/{join,dashboard,news,auth}/**`, `middleware.ts`, `vercel.json` (replaced on 2026-10-28 by `netlify/functions/lapse-cron.mts`)
- Migrations: `20261028000100_billing_claims.sql`, `20261028000200_claim_guard.sql`, `20261028000300_news_quota_guard.sql`, `20261028000400_private_reads.sql`, `20261028000500_logo_uploads.sql`
- DB tests: `supabase/tests/phase5-billing.test.ts`, `phase5-guards.test.ts`, `phase5-news.test.ts`, `phase5-auth.test.ts`
- E2E: `e2e/join.spec.ts`, `e2e/news.spec.ts`, `e2e/dashboard.spec.ts`, `e2e/auth.spec.ts`
- Outside the Phase 5 list, changed because Phase 5 migrations change behavior: `supabase/tests/rls.test.ts` (the publish test moves the fixture's period key aside for the quota trigger; the storage tests now expect no direct employer-user writes), `lib/data/database.types.ts` (the four new functions under `Functions`; the gov work has also edited this file)

### Schema and RLS changes (add to PROGRESS.md's RLS list)

- `employer_has_active_membership(uuid)` also requires `not claim_pending` (same signature and grants): an unverified claimant's posts and `hiring_now` results stay off the public site. Index `memberships (status, grace_until)` for the lapse job.
- `can_edit_listing(uuid)` (security definer, authenticated and service_role): `is_employer_user` and no claim pending. Used by `employers_update_own`, `employer_career_types_{insert,update,delete}_own` and `employer_logo_path_allowed`.
- `employers_guard_urls` trigger: employer users may write only http(s) `website`/`careers_url` and a `logo_url` in their own folder of the employer-logos bucket.
- `news_posts_quota_guard` trigger (anon and authenticated only): publishing needs an active, trialing or in-grace past_due membership; sets `period_key` from the tier in Pacific time and `published_at = now()` whatever was sent; edits keep both; published cannot go back to draft; drafts hold neither; `link_url` must be http(s). With `news_posts_one_per_period_idx` this enforces the quota in the database.
- `employer_private_state(uuid)`, `employer_event_counts(uuid, timestamptz)` (own employer only, authenticated) and `quiz_session_count()` (anon): replace every service-role read in Server Components.
- Storage: the `employer_logos_insert_own`, `_update_own`, `_delete_own` policies are dropped; uploads go through the service role inside the listing Server Actions after `checkLogo` and `can_edit_listing` asked as the user. Employer users keep `employer_logos_select_own`.

### Acceptance criteria and the tests that prove them

| SPEC 14 Phase 5 criterion | Proof |
| --- | --- |
| A test-mode purchase creates a member and a signed-in owner | `phase5-billing.test.ts` "checkout.session.completed for a new employer > creates the employer, member status, membership, owner and magic link email" (owner reads own membership through RLS; the email's link is `/auth/callback?token_hash=…&next=/join/welcome`); `lib/auth/routes.test.ts` "verifies a token_hash link"; Stripe test mode itself is not run (no keys) |
| Matching domain attaches instantly; mismatch lands in the admin queue | `phase5-billing.test.ts` "a claim with a matching email domain > attaches at once…", "a claim with a different email domain > creates the membership, sets claim_pending… notifies admin", "keeps the claimant's posts off the public site until admin approves", "a pending claimant who pays again > stays pending after two checkouts from a free mail address (no self-approval)"; `webhooks.test.ts` "never lets a pending claimant approve their own claim by paying again"; `phase5-guards.test.ts` "a pending claim cannot change the public listing" (4 tests) |
| Quota blocks a second Monthly post in the month and reopens next month (frozen time) | `lib/billing/quotas.test.ts` "blocks a second Monthly post in the same month and reopens next month"; `app/dashboard/_lib/post-rules.test.ts` same name; `app/dashboard/posts/actions.test.ts` "blocks a second Monthly post in the same month even when the form asks to publish, and reopens next month"; database: `phase5-guards.test.ts` "the database enforces the posting quota" (7 tests, including "blocks a second Monthly post in the same month, insert or draft -> published" and "matches lib/billing/quotas periodKey on boundary instants") |
| A canceled subscription lapses to basic after grace and hides posts | `phase5-billing.test.ts` "the lapse job (frozen time)" (4 tests); `webhooks.test.ts` "planBillingCron" (4 tests) |
| Webhooks are idempotent on replay | `phase5-billing.test.ts` "is a no-op on replay (stripe_events)", "the event ledger > takes over an abandoned claim and holds a recent one"; signature: "signature verification" (2 tests), `app/api/stripe/webhook/route.test.ts` |
| Emails send in test | outbox assertions throughout `phase5-billing.test.ts` (welcome, admin claim review, payment failed, lapse, 14-day reminder once per period), `lib/email/templates/billing.test.ts`, `components/join/listing-actions.test.ts` (new listing admin notice), `app/dashboard/posts/actions.test.ts` (post is live) |
| axe passes on the composer | `e2e/dashboard.spec.ts` "has no axe violations" on `/dashboard/posts/new`, "shows field errors from the server next to the fields" (axe after a failed submit), plus axe on `/dashboard`, `/dashboard/listing`, `/join` (three states), `/join/welcome`, `/news`, `/sign-in` |

### Verification run (fix pass)

- `npx vitest run lib/billing lib/auth lib/data/news.test.ts lib/email components/join components/dashboard components/news components/auth components/layout app/join app/dashboard app/news app/sign-in app/auth app/api/stripe app/api/cron supabase`: 54 files, 629 tests pass (supabase alone: 13 files, 182 tests).
- `npx tsc --noEmit`: 0 errors in the repo.
- `npx eslint <Phase 5 paths> --max-warnings=0`: clean. `npm run lint:colors`: clean.
- `E2E_DEV=1 PORT=3451 NEXT_DIST_DIR=.next-p5 npx playwright test e2e/join.spec.ts e2e/news.spec.ts e2e/dashboard.spec.ts e2e/auth.spec.ts --workers=3`: 78 of 78 pass (mobile and desktop). Dev server stopped, `.next-p5` removed, `tsconfig.json` reverted to HEAD.

### Needs real Stripe and Supabase keys to verify end to end

1. A Checkout purchase in Stripe test mode for a new employer: webhook creates employer, membership, owner, magic link; the link signs in on another device and lands on `/join/welcome`; Publish listing works (service-role publish after the owner check).
2. A claim with a matching domain and one with gmail; the admin email arrives at `ADMIN_NOTIFY_EMAIL`.
3. Customer Portal: card change, cancel at period end (cancel_at set), cancel now (canceled, grace), tier change (membership tier follows).
4. A failed renewal (`4000 0000 0000 0341` card): past_due, grace from the paid-through date, owner email.
5. Lapse job from the Netlify Scheduled Function `lapse-cron` with `CRON_SECRET` (Netlify UI: Functions > lapse-cron > Run now).
6. Add featured placement from the dashboard on a Quarterly or higher membership; placement row appears through `customer.subscription.updated`.
7. Real PostgREST for the supabase-js chains (feed query with `employers_public!inner`, report count update, RPCs returning tables) and Storage uploads with the service role.
8. Supabase magic link email (custom SMTP) and the Redirect URLs allowlist.

### Stripe dashboard setup

- Products and Prices (test mode first, then live):
  - One membership product per tier (or one product with four Prices): Annual, Quarterly, Monthly, Weekly. Each Price recurring, yearly, fixed amount, currency usd. Add Price metadata `tier=annual|quarterly|monthly|weekly` (the webhook falls back to it when a Price id is not in env).
  - Featured placement product with a monthly and/or yearly recurring Price, Price metadata `kind=featured`.
  - Env: `STRIPE_PRICE_ANNUAL`, `STRIPE_PRICE_QUARTERLY`, `STRIPE_PRICE_MONTHLY`, `STRIPE_PRICE_WEEKLY`, `STRIPE_PRICE_FEATURED_MONTHLY`, `STRIPE_PRICE_FEATURED_YEARLY`, plus `STRIPE_SECRET_KEY` (sk_test_ outside production; `getStripe` refuses live keys there), `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, `STRIPE_WEBHOOK_SECRET`.
  - A monthly add-on Price on a yearly subscription needs Stripe's mixed-interval subscriptions; otherwise offer only the yearly add-on Price (leave `STRIPE_PRICE_FEATURED_MONTHLY` empty).
- Webhook endpoint: `https://venturacountycareers.com/api/stripe/webhook` on the Netlify production domain (`https://<site>.netlify.app/api/stripe/webhook` until venturacountycareers.com is the site's primary domain; a test-mode endpoint per deploy preview as needed, `https://deploy-preview-<n>--<site>.netlify.app/api/stripe/webhook`), API version pinned to `2026-09-30.endive` (the stripe 23.0.1 package's version; the code also reads the pre-basil `invoice.subscription`). Events, exactly: `checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`. Copy its signing secret into `STRIPE_WEBHOOK_SECRET`.
- Customer Portal (Settings > Billing > Customer portal): allow updating payment methods, viewing invoices, canceling subscriptions (at period end), and switching between the four tier Prices (the webhook follows tier changes). Do not allow quantity changes. Return URL is set per session (`/dashboard`).
- Emails: turn on Stripe's receipt emails for successful payments and refunds (the app never emails amounts).
- Checkout: cards only (`allowed_payment_method_types: ["card"]`); promotion codes are not enabled.
- Netlify (UI, Functions scope): `CRON_SECRET` (the `lapse-cron` Scheduled Function sends it as `Authorization: Bearer`), `RESEND_API_KEY`, `ADMIN_NOTIFY_EMAIL`, `ADMIN_EMAILS`; `NEXT_PUBLIC_SITE_URL` for the Production context with the Builds scope. Live Stripe keys only in the Production context (`getStripe` refuses them on previews).
- Supabase Auth: add `<origin>/auth/callback` for production, previews and localhost to Redirect URLs; custom SMTP; optionally switch the magic link template to the `token_hash` style; invite every `ADMIN_EMAILS` address (sign-in never creates accounts).

### Review findings: fixed and declined

Fixed (MUST 1 to 10): self-approving double claim (`alreadyManages` needs a settled claim; "verified" notice only on a domain match; a review purchase never downgrades or upgrades an existing row); held owner rows never accepted by `/auth/callback` or `/dashboard/team/accept` (editor rows only), and the hand-review welcome email carries no one-time link; a pending claimant cannot change the listing, career types, logo or team (database and app; forms read-only; copy changed); the database enforces the quota; React 19 form reset (composer and listing editor dispatch by hand; `SubmitButton` takes `pending`); welcome email goes to `/join/welcome`, dashboard has Finish and publish; renew links carry `employer=`; Add featured placement adds an item to the existing subscription; no service role in Server Components (three RPCs); tsconfig reverted, this file written.

Fixed (SHOULD): 11 (Join and dashboard notes for every redirect reason), 13 (URL and logo checks in the database; direct Storage writes closed; uploads only after `checkLogo`), 14 (one set of listing limits and one logo check for both editors, description follows the post markdown rules in both; one "post is live" template), 15, 16 (cards only, unpaid completion grants nothing and tells admin), 18 (`listing_claimed`), 19, 20 (admin notified when a listing first publishes), 22, 23.

Declined, for the orchestrator:
- 12: `next.config.ts` is outside Phase 5's files. Add `experimental: { serverActions: { bodySizeLimit: "2mb" } }` (a 1 MB logo plus the form exceeds the 1 MB default) and narrow `images.remotePatterns` from `*.supabase.co` to the project's host once it exists. Until then the forms refuse files over 1 MB in the browser.
- 17: `lib/data/employers.ts` `getEmployersForCareerTypes` (Phase 3 and 4 are editing it) filters `status in (member, basic)`; SPEC 10.2 says a lapsed listing shows as basic, so include `lapsed` there and render it as basic.
- 21: demo mode stays gated on `VERCEL_ENV !== "production"`. CI runs Playwright against `npm run start` (production build, no `VERCEL_ENV`, no Supabase) and the dashboard e2e depends on demo mode; demo mode is read-only seed data, and deployment is Vercel. (Since 2026-10-28 the gate is `lib/deploy.ts`: never on the Netlify or Vercel production deployment.)

### Deviations from SPEC

- `/join` is dynamic (reads `?employer`, `?q`, `?checkout` on the server so the claim flow works without JavaScript); SPEC 6 lists it as static.
- grace_until runs from the paid-through date, not always the current period end (Stripe moves the period forward on a failed renewal).
- Featured placement bought after joining is added to the existing subscription from the dashboard, not through Checkout.
- A pending claimant may sign in and draft or publish news (hidden until approval) but cannot change the public listing, its logo, career types or team until admin approves.
- "Schools reached" stat tile omitted (no data source); "Quizzes taken" hidden in seed mode.
- One listing per user (no team switcher).
- Report count uses compare-and-set with retries (no `report_news_post` function).

### Next (Phase 6 admin needs these)

- Claim-pending queue: approving sets `claim_pending = false`, `claim_requested_email = null`, `status = member`, `claimed_at`, unpauses placements whose notes are `Held until the listing claim is approved`, and accepts or removes held owner rows (`role = owner`, `accepted_at is null`).
- Restoring a reported post must reset `reported_count` to 0.
- Memberships view: membership rows with no Stripe ids (admin-made) never get renewal reminders.

### Open [CONFIRM] items

1. Prices for each tier and the featured add-on (SPEC 15 item 1); which tiers can buy the add-on; add-on cadence (monthly, yearly, both; mixed-interval billing for monthly).
2. Free Annual-level listing for public agencies and schools.
3. Refund policy for memberships and the add-on; attorney review of the Employer terms (lapse and posting rules).
4. Subscribe the webhook endpoint to exactly the four events; pin its API version to `2026-09-30.endive`.
5. Grace measured from the paid-through date (SPEC 7 says period end + 14 days).
6. Cards only at launch, or add ACH for agencies and nonprofits (needs async payment handling).
7. Charge the prorated add-on now (always_invoice) or on the next invoice.
8. Promotion codes for the SPEC 11 / SPEC 15 item 10 launch offer (not enabled).
9. Stripe sends receipts (enable in Stripe).
10. SPEC 10.2 "can still complete onboarding" read as "can draft posts, cannot change the public listing until approved".
11. Should new listings wait for admin review before they publish (today: publish at once, admin is emailed).
12. Notification address for claims, new listings and reports (SPEC 15 item 5).
13. Logo rules: 1 MB upload limit, "512px" read as a PNG at least 512 by 512, unsafe SVG refused rather than rasterized.
14. Length caps: 5,000 characters for post bodies, 4,000 for listing descriptions (now shared by both editors).
15. Whether a moderation-hidden post uses up its period; published posts cannot be edited after their period ends; may employers delete a published post (the database allows it and frees the period; the dashboard deletes drafts only).
16. Show teammates' email addresses on Team (needs a service-role read).
17. No team switcher in v1.
18. Header Dashboard link is hidden between 768 and 1023px.
19. Supabase: Redirect URLs for `/auth/callback`, custom SMTP, token_hash email template, invite each `ADMIN_EMAILS` address.

## Phase 4: Directory

Status: built and verified in seed mode on a dev server (port 3441, `.next-p4`). Not committed. The production build, Lighthouse (mobile 90+ on a profile) and the OG route prerender still need the orchestrator's `next build` run.

### Routes

| Route | Rendering | What it is |
| --- | --- | --- |
| `/directory` | server, URL params | Search, filter Tags (industry, city, size, Hiring now, Members only, career type chip), count line, grid, Load more, `Browse by industry` |
| `/directory/[slug]` | ISR 600s, `generateStaticParams` from every public slug | Employer profile. Member: header, About, Hiring for, Latest news. Basic or lapsed: header, About, Hiring for, claim Callout |
| `/directory/[slug]/opengraph-image`, `/twitter-image` | ISR 600s, `generateStaticParams` | 1200x630 employer card (next/og) |
| `/directory/industries` | ISR 600s | New. Every industry with live employer and career type counts |
| `/directory/industries/[slug]` | ISR 600s, `generateStaticParams` | Industry header, first 24 employers (members first) plus `See all {n} in the directory`, career types |

Redirects: a page past the end (`/directory?page=999`) gets a 307 to the last page there is. Capitalized slugs (`/directory/Haas-Automation`, `/directory/industries/Healthcare`) get a 308 to the lowercase URL.

### Files

- Pages:
  - `app/directory/page.tsx`
  - `app/directory/[slug]/{page,opengraph-image,twitter-image}.tsx`
  - `app/directory/industries/page.tsx` (new)
  - `app/directory/industries/[slug]/page.tsx`
- Client components in `components/directory/`: `DirectoryProvider`, `DirectoryLink`, `DirectoryFilters`, `DirectorySearch`, `DirectoryResults`, `DirectoryLoadMore`, `ProfileViewBeacon`, `ProfileOutboundLinks`.
- Server and plain components in `components/directory/`:
  - Index: `DirectoryGrid` (also exports `DirectoryEmployerCard`, the one directory card used by the index and industry pages), `DirectoryEmpty`, `DirectoryIds`.
  - Shared: `directoryMetadata` (brand OG and X images), `employerLogo` (`storageLogoUrl`). JSON-LD comes straight from `@/lib/seo/jsonld` (`breadcrumbs`, `employerOrganization`) and renders through `@/lib/seo/JsonLdScript`; no directory-local copy.
  - Profile: `ProfileHeader`, `ProfileAbout`, `ProfileDescription`, `ProfileHiringFor`, `ProfileNews` (with `loadProfileNews`), `ProfileClaimCallout`, `ProfileBreadcrumbs`, `ProfileOgImage`, `ProfileStaticParams`.
  - Industry: `IndustryHeader`, `IndustryEmployers`, `IndustryCareerTypes`, `IndustryIndex` (new).
- Data:
  - `lib/data/directory.ts`: pure and client-safe. It holds the URL contract, the paths (`employerProfilePath`, `industryPagePath`, `industryDirectoryHref`, `DIRECTORY_INDUSTRIES_PATH`), the breadcrumb trails (`directoryTrail`, `industriesTrail`, `industryTrail`, `employerTrail`) and `directoryClaimHref`.
  - `lib/data/employers.ts`: code added at the end only. It adds `getPublishedEmployerSlugs`, `getEmployersInIndustry` and `getEmployerCountsByIndustry`. Every existing export is unchanged.
- Unit tests:
  - `lib/data/directory.test.ts`, `lib/data/employers-directory.test.ts`
  - In `components/directory/`: `DirectoryFilters`, `DirectoryGrid`, `DirectoryLoadMore`, `ProfileHeader`, `ProfileDescription`, `ProfileHiringFor`, `ProfileNews`, `ProfileViewBeacon`, `ProfileStaticParams`, `ProfileOgImage`, `IndustryCareerTypes`, `IndustryPages`, `directoryMetadata` and `employerLogo`, each in its own `.test.ts(x)` file.
- E2E: `e2e/directory-index.spec.ts`, `e2e/directory-profile.spec.ts`.

### URL contract (`/directory`)

- **Params**, in this order: `q`, `industry`, `city`, `size`, `career_type`, `hiring=1`, `members=1`, `page`.
- **Values:** cities are slugs (`port-hueneme`) and sizes use `1000-plus`. Parsing also accepts city names, `1000+` and `true`/`yes`/`on`, and drops unknown values. Each group is single-choice with an `All` Tag.
- **Filters** are links with `role="button"` and `aria-pressed`, so they work without JavaScript, and Space activates them. With JavaScript the URL changes without a reload, and the pressed state updates at once.
- **Search** is a GET form that keeps the active filters as hidden fields.
- **Load more** is cumulative: `?page=3` shows the first 72.
- **Metadata:** canonical is always `/directory`. Every view other than the plain one is `noindex, follow`, with a title that names the filters.

### Acceptance criteria and their proof

| SPEC 14 Phase 4 criterion | Proven by |
| --- | --- |
| Filters round-trip through the URL | e2e `directory index > filters round-trip through the URL: apply, reload, Back` (no full reload, Back and Forward); `filters work from the keyboard alone`; `directory index without JavaScript > filters are links and search keeps them, with aria-pressed from the server`; unit `lib/data/directory.test.ts > parse and serialize round trip`; `DirectoryFilters.test.tsx` |
| `oxnard` and `haas` find Haas Automation | e2e `searching "oxnard" finds Haas Automation`, `searching "haas" finds Haas Automation` |
| Basic listings show the claim Callout | e2e `basic listing profile > shows Basic listing and the claim Callout linking to Join with the employer` (`/join?employer=haas-automation`); `members come first, basic listings link to the claim flow, and nothing is featured`; unit `DirectoryGrid.test.tsx` |
| Member profiles show description, hiring-for and news | e2e `member profile > shows the Member Tag, the description, hiring-for Tags and the news section` (seed news is empty, so the e2e sees the empty state); unit `ProfileNews.test.tsx` proves the posts path: 6 of 7 posts as NewsCards linking `/news/<slug>` with the employer and date, link labels as on /news (Apply, Register, Read more), excerpt fallback, the `All news` ghost Button, the empty state, and `loadProfileNews` reading only for members (basic and lapsed read nothing); `ProfileHiringFor.test.tsx`; `ProfileDescription.test.tsx` |
| Lighthouse mobile 90+ on a profile | Not run here (needs the production build). Profile client JavaScript is `ProfileViewBeacon` and `ProfileOutboundLinks` only |

Other checks covered:

- **SPEC 9 (featured is quiz-results only):** the e2e asserts `Featured employer` is absent on the index, profiles and industry pages.
- **SPEC 13.1:**
  - unique titles and canonicals (`metadata: one canonical URL, filtered views are noindex`, `has unique metadata and Organization JSON-LD with an address`);
  - BreadcrumbList from Home that matches the visible breadcrumb (`expectBreadcrumbs` in the profile spec);
  - 404s for unknown slugs;
  - every industry page reachable from `/directory` (`links to the industries index, and from there to every industry page`, `industries index > links every industry page with its live counts, and is indexable`).
- **SPEC 13.2:**
  - employer images are 1200x630 PNGs (`serves a 1200x630 PNG OG image`), and a profile's `og:image` points at its own route;
  - `/directory`, `/directory/industries` and industry pages carry the brand `og:image` and `twitter:image`, which the e2e fetches as 200 PNGs.
- **SPEC 13.5:**
  - axe is clean on 4 index views, 2 profiles, an industry page and the industries index;
  - 44px industry link (`the industry link in the header is a 44px target`);
  - Load more focus (`DirectoryLoadMore.test.tsx > pushes ?page=2 without a reload, then focuses the first new card`).

### Review findings: what changed

| # | Finding | Outcome |
| --- | --- | --- |
| 1 | News with posts untested | Fixed. `loadProfileNews` added and tested; `ProfileNews.test.tsx` added. Cards now use Phase 5's `toNewsCardData`, so a profile card reads the same as on /news. This replaces the old `newsLinkLabel`, which used `link_label` |
| 2 | No OG or X image on `/directory` and industry pages | Fixed for Phase 4 pages with `components/directory/directoryMetadata.ts`. The shared `pageMetadata` default is still needed for `/quiz/careers`, `/news` and `/join` (orchestrator) |
| 3 | No internal links to industry pages | Fixed. New `/directory/industries` index, plus a ghost `Browse by industry` Button in the `/directory` header |
| 4 | Basic profiles unreachable | Not changed: the brand rule says basic cards link to Join. Decision for Luke (see CONFIRM). Option (b), the sitemap, is already in SPEC 13.1 for Phase 6 |
| 5 | PROGRESS and tsconfig | This file is the Phase 4 section. `tsconfig.json` is not mine to edit: revert it to HEAD (my dev server did not change it further) |
| 6 | Logo URL not restricted | Fixed. `storageLogoUrl` keeps a URL only when it has this project's Supabase origin and a path in the `employer-logos` bucket, with no credentials, query or fragment. It applies to the header logo, JSON-LD `logo`, the OG fetch (also `redirect: "error"`), directory cards and profile news avatars. A database CHECK constraint is still optional (shared) |
| 7 | OG fonts fetched per image | Fixed. The full TTFs are fetched once per process into a memoized promise; a partial or failed result is retried for the next image. The per-employer `alt` through `generateImageMetadata` was declined: it moves the image URL to `/opengraph-image/<id>` and adds a dynamic segment that `generateStaticParams` does not cover, and the generic alt is accurate |
| 8 | Industry link 19px | Fixed (`inline-flex min-h-11 items-center`) |
| 9 | Icon outside `dt`/`dd` | Fixed. The icon is inside the `<dd>` |
| 10 | Empty state names an unlinked step | Fixed. `Browse the directory` is a link |
| 11 | Placeholder cut off on mobile | Fixed. A body-sm hint under the bar below 640px reads `Try a name, a city like Oxnard, or a role like nurse.` (`?q=nurse` returns 4) |
| 12 | Clear filters misaligned | Fixed. Wrapper `md:pl-28` and `-ml-4`, not `-ml-3`: the small ghost Button has 16px padding. The e2e checks the alignment to within 4px |
| 13 | Duplicate helpers | Fixed: one claim href (`directoryClaimHref`), one card (`DirectoryEmployerCard`/`DirectoryGrid`), `industryDirectoryHref` built on `directoryHref`, and no JSON-LD workaround: after the orchestrator renamed `lib/seo/JsonLd.tsx` to `JsonLdScript.tsx`, all four directory pages import `breadcrumbs` and `employerOrganization` from `@/lib/seo/jsonld` and render with `JsonLdScript`. `DirectoryJsonLd.tsx`, `ProfileJsonLd.tsx`, the hand-built index version and the `@ts-expect-error` `.ts` import are gone |
| 14 | Breadcrumb JSON-LD inconsistent | Fixed. Every directory page starts at Home, and the visible breadcrumb and the JSON-LD come from the same trail function |
| 15 | No card limit on industry pages | Fixed. The page reads `searchEmployers({ industry, perPage: 24 })` and shows `See all {n} in the directory`; `getEmployersInIndustry` keeps its signature but no page uses it now |
| 16 | Past-the-end pages and capitalized slugs | Fixed (307 and 308 redirects; see Routes) |
| 17 | Test gaps | Fixed. The lib/data tests moved to `lib/data/employers-directory.test.ts`, and `DirectoryLoadMore.test.tsx` was added |

### Deviations

- **Hiring now:** always returns the empty state in seed mode, because there are no seed news posts. When Phase 5 adds seed posts, `seed-queries.ts` needs a real hiring-now implementation.
- **Load more:** never appears with the 20-row sample. The e2e covers both branches but only runs "no Load more"; `DirectoryLoadMore.test.tsx` and `fetchDirectoryPages` unit tests cover paging.
- **Count line:** it is the results `h2` with an `aria-live` status inside, not SearchInput's `resultsStatus` slot.
- **Breadcrumb:** the visible breadcrumb now starts with Home on profiles, industry pages and the industries index. On mobile the current page wraps to its own line.
- **Outbound links:** website and careers links carry `rel="nofollow"`.
- **Event tracking:** `employer_view` is sent only with a known source (`?from=` or a same-site referrer). The `profile_view` beacon fires on every load.
- **Logos:** they show for members only, as in EmployerCard. Basic profiles show a "Listing source" line.
- **Training years:** `formatTrainingYears` in shared `lib/format.ts` prints "0.1 to 1 yr". The industry career cards show "Up to 1 yr" locally.
- **Dev-server flakiness:** under machine load, while other phases' edits recompile the shared dev server, an e2e run can fail for reasons outside the app. Seen in this checkout:
  - `ERR_ABORTED` on a goto, when the previous page's HMR client reloads itself. `open()` in `e2e/directory-index.spec.ts` now retries a goto once on `net::ERR_ABORTED` only.
  - A 30s hydration timeout, when a JS chunk is served half-written (`SyntaxError: Invalid or unexpected token` in the trace).
  - `Unexpected end of JSON input` 500s, a manifest race.
  - Short-lived 404s on every route, including `/directory`, while `/_not-found` compiles.
  
  Each passed on re-run. None of these can happen against a production build.

### Verification (2026-10-28, seed mode)

- `npx tsc --noEmit`: 0 errors in Phase 4 paths (0 in the whole repo at the time of the run).
- `npx eslint app/directory components/directory lib/data/directory.ts lib/data/directory.test.ts lib/data/employers.ts lib/data/employers-directory.test.ts e2e/directory-index.spec.ts e2e/directory-profile.spec.ts --max-warnings=0`: clean.
- `npm run lint:colors`: `no-raw-colors: clean`.
- `npx vitest run components/directory lib/data/directory.test.ts lib/data/employers-directory.test.ts lib/data/employers.test.ts`: 17 files, 131 tests pass. `npx vitest run components/directory lib/data`: 28 files, 443 tests pass.
- `E2E_DEV=1 PORT=3441 NEXT_DIST_DIR=.next-p4 npx playwright test e2e/directory-index.spec.ts e2e/directory-profile.spec.ts --workers=4`: 68 of 68 pass (34 mobile, 34 desktop) in 1.1m. Earlier runs at load averages of 20 to 40 had the dev-server failures listed above. The dev server is stopped.

### For the orchestrator (shared files)

1. **`lib/seo/JsonLd.tsx` rename: done** (`JsonLdScript.tsx`), and Phase 4 now uses it. `components/careers/seo.ts` (Phase 3) and `components/gov/GovBreadcrumbs.tsx` (City and County) still import `@/lib/seo/jsonld.ts` with the extension workaround and can switch to `@/lib/seo/jsonld`; the GovBreadcrumbs comment also names `components/directory/ProfileJsonLd.tsx`, which no longer exists.
2. **`pageMetadata` default images:** when `image` is not given, add `openGraph.images: [{ url: "/opengraph-image.png", width: 1200, height: 630, alt: "VC Careers" }]` and `twitter.images: ["/twitter-image.png"]`. After that, `directoryPageMetadata` can be replaced by `pageMetadata`.
3. **Revert `tsconfig.json` to HEAD** (`.next-p3`, `.next-p4`, `.next-p4-index`, `.next-p5` and `.next-gov` include lines).
4. **Optional:** a CHECK constraint on `employers.logo_url` (bucket path only); a `tagClasses()` helper in `components/ui/Tag.tsx`; `formatTrainingYears` returning "Up to 1 yr".
5. **Phase 5:** `NewsGrid` on /news passes `post.employer.logo_url` straight to next/image. Consider `storageLogoUrl` there too.

### [CONFIRM] items

- [CONFIRM: Should basic EmployerCards keep linking to Join (the brand rule), so basic profiles are reached only through the Phase 6 sitemap (SPEC 13.1 lists every employer profile) and Join's listing form, or link to `/directory/<slug>`, where the claim Callout already is?]
- [CONFIRM: Curri `claimed_at`, so the header can show "Member since"; the seed has none, so it shows the Member Tag alone.]
- [CONFIRM: 10 of Curri's 14 Hiring-for Tags are SPEC 9.3 placeholder links shown publicly.]
- [CONFIRM: Do the OG routes prerender in `next build` (`generateStaticParams` with `revalidate = 600`)? Not verified.]

## Phase 3: Quiz

Status: built, review findings fixed, and verified in seed mode on a dev server of its own (port 3431, `.next-p3`, stopped afterwards). Not committed. `next build` and `npm run check` were not run (parallel-build rule); the orchestrator runs them before the commit.

### Routes

| Route | Rendering | What it is |
| --- | --- | --- |
| `/quiz` | dynamic (reads the `vcc_school` cookie) | Intro (h1 `Find careers that fit you`, accent `Start`, school caption with a clear link), 40 questions in three blocks with two interstitials, progress bar, Back, number and letter keys, 250ms advance, `sessionStorage` progress. `?retake` clears progress. |
| `/quiz/results/[sessionId]` | dynamic, `no-store`, noindex | Top three (Top match, `Why this fits`), 3 more to explore, employers (featured first when the gate passes, up to six members, then basic listings, nine in all), public jobs (only when `lib/data/gov` has rows), Share / Print / Retake, newsletter, disclosure. Prints on one Letter page. Unknown ids are 404. |
| `/quiz/careers` | ISR 600s | Every career type grouped by industry, BreadcrumbList JSON-LD, O*NET credit. |
| `/quiz/careers/[slug]` | ISR 600s, `generateStaticParams` | `How to become a … in Ventura County`: stats with sources, description, pathway on `surface-warm`, employers (member and basic only, never featured), public jobs when present, related types. Occupation and BreadcrumbList JSON-LD. |
| `/quiz/careers/[slug]/opengraph-image`, `/twitter-image` | ISR 600s | next/og card: navy ground, reverse logo, title, median pay only when it exists. |
| `/s/[schoolCode]` | route handler, `no-store` | Active code: sets `vcc_school` (path /, 90 days, SameSite=Lax, not HttpOnly, Secure on https) and 307s to `/quiz?school=<code>`. Unknown or malformed: 307 to `/quiz`, no cookie. |
| `/newsletter/confirm` | dynamic, noindex, `referrer: no-referrer` | Opening the emailed link only checks the token and shows a `Confirm sign-up` button; the POST (server action) confirms. Bad, expired or unusable tokens redirect to `/newsletter/confirmed?status=…`. |
| `/newsletter/confirmed` | noindex | Explains `confirmed`, `expired`, `invalid` or `unavailable`. |

### Files

- Quiz engine additions (`lib/quiz`, existing files unchanged from HEAD):
  - `session-id.ts` (+ test): `encodeLocalSessionId`, `decodeLocalSessionId`, `isLocalSessionId`. Local ids are `l1-` plus 40 characters (digits 1 to 5 for Q1 to Q32, letters A to E for Q33 to Q40), validated with `parseAnswers`.
  - `school-code.ts`: `SCHOOL_COOKIE`, `SCHOOL_COOKIE_MAX_AGE`, `normalizeSchoolCode` (client-safe).
  - `result-employers.ts` (+ test): `orderResultEmployersCapped`, `RESULT_MEMBER_LIMIT` (6). Wraps `orderResultEmployers` to cap members at six (patterns.md) and refill with basic listings; `featured.ts` is untouched.
- Data:
  - `lib/data/quiz-sessions.ts` (+ `quiz-sessions.test.ts` seed mode, `quiz-sessions.supabase.test.ts` against a fake client): `createQuizSession`, `getQuizSession(id, { schoolCode? })`, `StoredQuizSession`.
  - `lib/data/schools.ts` (+ test): `getActiveSchool` (Supabase anon select on `school_codes`; seed mode reads `data/school-codes.json`, which does not exist, so there are no codes).
- Newsletter:
  - `lib/newsletter-shared.ts`: zod-free constants and types the browser form needs.
  - `lib/newsletter.ts` (+ test): the zod schema, HMAC confirm tokens, `confirmUrl`, `confirmationEmail`; re-exports the shared file.
  - `app/newsletter/actions.ts` (+ test): `subscribeToNewsletter` (double opt-in, honeypot, rate limit).
  - `app/newsletter/confirm/{page.tsx, actions.ts, confirm.ts}` (+ `page.test.tsx`, `confirm.test.ts`). The old GET `route.ts` is gone.
  - `app/newsletter/confirmed/page.tsx`.
  - `components/forms/NewsletterForm.tsx` (+ test).
- Quiz flow: `app/quiz/page.tsx`, `app/quiz/actions.ts` (`saveQuizSession` → `{ id, topSlug }`), `components/quiz/{QuizFlow, QuizIntro, QuestionScreen, Interstitial}.tsx`, `progress.ts`, `progress-storage.ts` (the storage key and `clearQuizProgress`, import-free so Retake does not pull the question set), `school-cookie.ts`, tests `QuizFlow.test.tsx`, `progress.test.ts`.
- School route: `app/s/[schoolCode]/{route.ts, handler.ts, route.test.ts}`. `handler.ts` holds the injectable factory, because a route file may only export route fields.
- Results: `app/quiz/results/[sessionId]/page.tsx`; `components/quiz/results/{model, load, copy, print}.ts`, `results-print.css`, `FeaturedEmployerCard.tsx`, `ShareCallout.tsx`, `RetakeButton.tsx`, tests `model.test.ts`, `copy.test.ts`, `print.test.ts`.
- Career pages: `app/quiz/careers/page.tsx`, `app/quiz/careers/[slug]/{page, opengraph-image, twitter-image}.tsx`; `components/careers/{format, career-card}.ts`, `CareerStats`, `CareerDescription`, `CareerPathway`, `CareerEmployers`, `PublicJobs`, `Breadcrumbs`, `OnetAttribution`, `CareerTypeView` (client island for `career_type_view`), `og-image.tsx`; tests `format.test.ts`, `career-card.test.ts`, `components.test.tsx`. JSON-LD now comes straight from `@/lib/seo/jsonld` and renders through `@/lib/seo/JsonLdScript`; the workaround files `components/careers/seo.ts` and `StructuredData.tsx` are deleted.
- E2E: `e2e/quiz-flow.spec.ts`, `e2e/quiz-results.spec.ts`, `e2e/careers.spec.ts`.

### How each acceptance criterion is proven (SPEC 14, Phase 3)

| Criterion | Proof |
| --- | --- |
| Scoring and gating tests pass | `lib/quiz/scoring.test.ts` (all-R profile returns trades first; edu_max 0 never places a graduate type in the top 3 unless fit > 0.95; identical answers, identical results; exclusion rule; regression fixture), `lib/quiz/featured.test.ts` (`never shows a featured employer with no overlap`, `returns at most one employer`, rotation, school sessions), `lib/quiz/explain.test.ts`, `lib/quiz/result-employers.test.ts`, `lib/data/quiz-sessions.test.ts` › `featured employer in sessions (SPEC 9.2)`. |
| Keyboard-only completion works | `e2e/quiz-flow.spec.ts` › `keyboard only: all 40 questions end on a results URL` (mobile and desktop; focus moves to each screen's heading), `arrow keys move the selection without moving on; Enter confirms`; `QuizFlow.test.tsx` › `a number key answers and moves on after 250ms`, `multiple-choice questions take letters and digits`. |
| Refresh keeps progress | `e2e/quiz-flow.spec.ts` › `refresh mid-quiz keeps the question and the answers`; `progress.test.ts` › `saved progress`; `QuizFlow.test.tsx` › `resumes saved progress on load`. |
| Results URL opens in a private window and is noindex | `e2e/quiz-results.spec.ts` › `a results URL renders in a fresh browser and is noindex` (new browser context; robots `noindex, nofollow, nocache`, googlebot noindex, Cache-Control no-store), `an unknown session id is a 404`. |
| Featured card shows only when the gate passes and is labeled | `e2e/quiz-results.spec.ts` › `the featured card shows first, labeled, when one of the top five fits` (exact `Featured employer`, first, once, never in either career type list, click sends `featured_click`), `no featured card when none of the top five is a type Curri hires for`; `model.test.ts` › `featured employer` (including `when dropped, never comes back as an unlabeled card at the head of its group`); `e2e/careers.spec.ts` › every career page has no `Featured employer`. |
| Appearances are logged on the session | `lib/data/quiz-sessions.supabase.test.ts` › `inserts one row with only the session fields: no IP, user agent or email`, `picks the featured employer keyed on the new UUID and stores its id`, `records a results appearance for every employer shown and a featured appearance`, `falls back to the local id with no events when the insert fails`. |
| Print works on one page | `e2e/quiz-results.spec.ts` › `prints on one Letter page (with a featured card)` and `(with nine basic listings)`: pdfjs counts exactly 1 page, with no margins and with 0.5in margins (desktop project); `print.test.ts` › `hides the header, footer, Buttons, share band, public jobs band and newsletter`. |
| Career pages: metadata and JSON-LD | `e2e/careers.spec.ts` › `every career type page renders its header, stats, pathway and Occupation JSON-LD`, `a career type without published pay says Not published and leaves estimatedSalary out`, `the career type OG image renders`; axe tests on the index and `registered-nurse`. |
| School code attribution via /s/[code] | `app/s/[schoolCode]/route.test.ts` (cookie attributes, canonical code, unknown and malformed codes, lookup failure); `e2e/quiz-flow.spec.ts` › `school attribution`; `quiz-sessions.test.ts` › `school codes in sessions`. |

### Answer sets for the featured gate tests (seed data as of 2026-10-28)

Curri is the one active featured placement and hires for 14 of the 20 career types (all but biotech-lab-technician, cnc-machinist, electrician, elementary-teacher, medical-assistant and registered-nurse).

- **Gate passes:** `l1-11115555111111111111444433333333BDBCDDDB`. Problem-solving (Q5 to Q8) at 5, organized (Q21 to Q24) at 4, other interests at 1, Block B all 3, Block C `B D B C D D D B`. Top five: software-developer, data-analyst, accountant, digital-marketing-specialist, product-designer. Curri is the featured card.
- **Gate fails:** `l1-35544341114332452113113451525453BDAEBBCB`. Found by a search over the seed data. Top five: medical-assistant, cnc-machinist, registered-nurse, elementary-teacher, electrician. Curri's best type (software-developer, fit 0.717) is 0.10 below the fifth (electrician, 0.816). 11 basic listings match; the page shows nine.

Both are documented in `e2e/quiz-results.spec.ts`. Re-check them if `data/` changes.

### Review findings (.cache/review-p3)

| # | Finding | Outcome |
| --- | --- | --- |
| 1 | MUST: print ran to 3 or 4 pages (public jobs band) | Fixed. The band has `results-band--public` and is hidden in print; unit test and both PDF e2e tests assert it. |
| 2 | MUST: zod shipped on the results page | Fixed. `lib/newsletter-shared.ts` is zod-free; the form and `copy.ts` import it. Checked on the dev server: the results page's client chunk has `lib/newsletter-shared.ts` and no `lib/newsletter.ts` or `node_modules/zod`. |
| 3 | MUST (orchestrator): PROGRESS.md Phase 3 entry | This file is that entry, ready to paste. |
| 4 | MUST (orchestrator): restore `tsconfig.json` | Not mine to edit. My two dev-server runs left it byte-identical (diffed before and after); the reformatting and the `.next-p3/-p4/-p5/-gov` include lines came from earlier runs. Run `git checkout tsconfig.json` before committing. |
| 5 | SHOULD: school sessions lose the school flag on a local id | Fixed. `getQuizSession(id, { schoolCode })`; `loadResults` passes the `vcc_school` cookie for `l1-` ids and the code is validated with `getActiveSchool`. Test: `a local id re-scored with the school cookie keeps the school flag (SPEC 9.5)`. |
| 6 | SHOULD: a dropped featured employer could show unlabeled, first in its group | Fixed. `orderShownEmployers(…, { exclude: session.featuredEmployerSlug, featuredShown })`. Test: `when dropped, never comes back as an unlabeled card at the head of its group`. |
| 7 | SHOULD: cap members at six | Fixed without touching `featured.ts`: new `lib/quiz/result-employers.ts` (`orderResultEmployersCapped`), used by `quiz-sessions.ts`, so `employer_slugs_shown` matches what is displayed. The page applies the same cap. |
| 8 | SHOULD: no h1 on question screens | Fixed. `<h1 className="sr-only">Career quiz</h1>` during the quiz; `QuizFlow.test.tsx` asserts exactly one h1. |
| 9 | SHOULD: two accent buttons on `/quiz` (Header) | Declined here: `components/layout/Header.tsx` is shared and Phase 5 is editing it. Proposed change below. |
| 10 | SHOULD: `JsonLd.tsx` / `jsonld.ts` clash | Fixed on the Phase 3 side now that `lib/seo/JsonLdScript.tsx` has landed: the careers pages import `@/lib/seo/jsonld` and `JsonLdScript`, and `components/careers/seo.ts` and `StructuredData.tsx` are deleted. |
| 11 | SHOULD: OG logo file tracing (`next.config.ts`) | Shared file; proposed change below. |
| 12 | SHOULD: unsalted IP hash (`lib/rate-limit.ts`) | Shared file; proposed change below. |
| 13 | SHOULD: email link scanners can confirm a sign-up | Fixed. GET shows a Confirm button; the POST confirms. Tests: `confirm.test.ts` › `accepts a valid token without writing anything, so a link scanner confirms nobody`; e2e `opening a newsletter confirmation link never confirms by itself`. |
| 14 | SHOULD: flaky 404 test | Fixed with `page.request.get(...).status()`. The careers 404 test got the same change, and `careers.spec.ts` now uses a retrying `open()` (the quiz-flow helper), because a Fast Refresh full reload aborted one navigation in the 20-page loop. |
| 15 | SHOULD: Retake duplicates the storage key | Fixed. `RetakeButton` imports `clearQuizProgress` from `components/quiz/progress-storage.ts`, the one definition. |
| 16 | SHOULD (low): directory link filters to the top type only | Kept. Phase 4's `/directory` takes one `career_type`; widen it if Phase 4 adds multi-select. |
| 17 | SHOULD (Phase 6 / shared): `/about/featured`, `robots.txt`, `<Analytics/>` `beforeSend` | Not Phase 3 files; listed below. |
| 18 | SHOULD (shared Phase 1): footer Curri link and header mark link under 44px | Not Phase 3 files; listed below. |

### Deviations from SPEC, and why

- **Scoring runs in the Server Action, not on the client** (SPEC 8.1 says client-side). `saveQuizSession` scores and picks employers on the server, which keeps zod and the scoring weights out of the quiz bundle (about 10 KB gzipped of our own code on `/quiz`). If the action throws, the client encodes a local id and still navigates, and the results page re-scores it.
- **`/quiz` renders dynamically** because it reads the `vcc_school` cookie for the school caption.
- **Second interstitial copy** `Last part. A few practical questions.` is not in SPEC (SPEC gives only the first). It comes from `lib/quiz/questions.ts`.
- **Results gained a `Public jobs that fit` band** (City and County classes from `lib/data/gov`). It renders only when there are rows and is hidden in print.
- **Career pages have two `surface` bands in a row** (header, then `What you'd do`), divided by a line, because `How to get there` has to sit on `surface-warm` and patterns.md fixes the band order.
- **Featured card on a local id depends on the viewer's cookie.** A local id cannot carry a school code, so the results page uses the viewer's `vcc_school` cookie. A school student and a parent opening the same `l1-` link can see different featured cards when `FEATURED_IN_SCHOOL_SESSIONS=false`. Saved (UUID) sessions always use the stored `school_code`. Local ids record no appearance events.
- **Newsletter confirmation is two steps** (open the link, press Confirm) so link scanners cannot opt someone in. The success copy now says `You're not signed up until you open it and press Confirm.`
- **Extra files:** `app/s/[schoolCode]/handler.ts`, `/newsletter/confirmed`, `lib/newsletter-shared.ts`, `components/quiz/progress-storage.ts`, `lib/quiz/result-employers.ts`, `app/quiz/careers/[slug]/twitter-image.tsx` (without it the root X image would replace the career card).
- **Training time** on cards and stats uses `components/careers/format.ts` `formatTrainingTime` (`Up to 4 yrs`, `6 months to 2 yrs`), not `lib/format.formatTrainingYears`, which prints `0 to 4 yrs`. Results cards use `careerCardProps` so they match `/quiz/careers`.
- **OG image font:** next/og's default font; the repo has no local Bricolage file.
- **Rate limits:** the quiz save allows 120 per 10 minutes per hashed IP (a class shares one school IP); over the limit the session is not saved and gets a local id. The newsletter allows 5 per 10 minutes.

### Open [CONFIRM] items

1. **SPEC 9.5 counsel** (`lib/quiz/featured.ts`): with `FEATURED_IN_SCHOOL_SESSIONS=false`, school sessions show the featured card only when it is the sole fitting placement. Counsel may prefer none at all. Resolve before `/about/schools` goes live.
2. **Newsletter cadence and contents** (`components/forms/NewsletterForm.tsx`): `About once a month: new jobs, programs and events in Ventura County.`
3. **Newsletter sign-ups from minors** (`app/newsletter/actions.ts`): the form sits on quiz results, so high school students can sign up. Is double opt-in with no age gate enough under COPPA and SOPIPA? Attorney review.
4. **Training-time caption** (`components/careers/CareerStats.tsx`): `Training time is based on the typical education for this job and the local programs in How to get there.` Check it describes how the figure is derived.
5. **O\*NET credit line** (`components/careers/OnetAttribution.tsx`): it names venturacountycareers.com as the party that modified the data; should it name the operating organization? Already open in `data/sources/README.md`.

### Changes needed in files Phase 3 does not own

- **`tsconfig.json`:** `git checkout tsconfig.json` before the commit (finding 4).
- **`components/layout/Header.tsx`:** hide the header's accent `Take the quiz` when the pathname starts with `/quiz` (one accent per page; the intro's `Start` is the page's).
- **`next.config.ts`:** add `./public/brand/vc-careers-logo-horizontal-reverse.svg` to `outputFileTracingIncludes` for the career OG routes; `components/careers/og-image.tsx` reads it with `readFile`, and on Vercel it would otherwise render without the logo (SPEC 13.2).
- **`lib/rate-limit.ts`:** `hashKeyPart` is unsalted SHA-256, and the IPv4 space is small enough to reverse. Use an HMAC with a server secret, since quiz and newsletter keys come from student IPs (SPEC 13.6).
- **Phase 6:** build `/about/featured` (the disclosure links to it; 404 today). Add `robots.txt` disallowing `/quiz/results/` and `/newsletter/` (SPEC 13.1). When `<Analytics/>` is mounted in `app/layout.tsx`, add a `beforeSend` that rewrites `/quiz/results/<id>` to `/quiz/results/[id]` (local ids carry the full answer set) and strips `?token=` from `/newsletter/confirm`.
- **Phase 1 components:** the footer `Curri` link (31×17) and, at 390px, the header mark link (28×44) are under 44px (SPEC 13.5).
- **Phase 4 (`employers.ts`):** `EmployerMatch` has no latest-news date, so `quiz-sessions.ts` passes lib/data's own order as the tie-break key. Exposing `latestPostAt` would be cleaner. `/directory` must keep accepting `?career_type=`.

### Commands and results (2026-10-28)

- `npx vitest run lib/quiz lib/data/quiz-sessions lib/data/schools lib/newsletter components/quiz components/careers components/forms app/s app/newsletter app/quiz`: 22 files, 221 tests, all pass.
- `npx tsc --noEmit`: no errors in Phase 3 paths. Remaining errors at the time are in the public-careers build's files (`app/directory/government/**`, `components/gov/format.test.ts`), which were being edited during the run.
- `npx eslint <Phase 3 paths> --max-warnings=0`: clean.
- `npm run lint:colors`: `no-raw-colors: clean`.
- Playwright, `E2E_DEV=1 PORT=3431 NEXT_DIST_DIR=.next-p3`, `e2e/quiz-flow.spec.ts e2e/quiz-results.spec.ts e2e/careers.spec.ts`, mobile and desktop: 53 passed, 3 skipped by design (the 2 PDF tests and the copy-link Share test run on desktop only). A later full rerun, while other agents edited 16 files, had 2 mobile quiz-flow failures caused by Fast Refresh full reloads mid-test. A rerun of `quiz-flow.spec.ts` straight after passed 16 of 16.

### Not verified here

- `next build`, the production bundle size (the 150 KB budget), Lighthouse and the OG prerender need the orchestrator's build.
- The Supabase path runs only against a fake client; there is no Supabase project yet.
- No `data/school-codes.json`, so the happy path of `/s/<code>` is unit-tested only.

## Public careers pages: City and County careers

Updated 2026-10-28. Owner: the public careers pages build. Design and rules: `docs/public-careers/README.md`. Data: `data/public/README.md`. Nothing committed.

### Status

All 8 MUST and all 12 SHOULD review findings are fixed. Three are fixed only in part, with the rest outside this build's paths or waiting on Luke (see "Fixed in part" below). Every check passes:

| Check | Result |
|---|---|
| `npx vitest run lib/data/gov components/gov scripts/seed-gov supabase/tests/gov.test.ts` | 6 files, 96 tests pass (was 68) |
| `npx vitest run supabase` (every migration, after gov) | 13 files, 182 tests pass: the 11 `supabase/tests` files (170 tests), plus `lib/data/gov-supabase.test.ts` and `lib/data/quiz-sessions.supabase.test.ts`, which the filter also matches |
| `npx tsc --noEmit` | 0 errors repo-wide |
| `npx eslint <gov paths> --max-warnings=0` | clean |
| `npm run lint:colors` | clean |
| `E2E_DEV=1 PORT=3461 NEXT_DIST_DIR=.next-gov npx playwright test e2e/government.spec.ts` | 30 of 30 (15 tests x mobile and desktop) |

The e2e ran five times. Three runs passed 30 of 30. Two runs had one failure each, and neither was in the page code:
- The 390px test timed out: it loads six pages in 30s under `next dev`. It now has a 90s timeout.
- The Ojai agency page and the Assessor page each returned one 404. Both came right after `next dev` recompiled for another workflow's file edit (log: `Compiled in 367ms (1289 modules)`). The same URLs returned 200 within a second, and no catalog issue was logged.

The dev server on 3461 is stopped. Screenshots after the fixes are in `.cache/review-gov/fix/`.

### Routes and files

| Route | File | Rendering |
|---|---|---|
| `/directory/government` | `app/directory/government/page.tsx` | ISR hourly |
| `/directory/government/search` | `app/directory/government/search/page.tsx` | dynamic, noindex/follow |
| `/directory/government/[agency]` | `app/directory/government/[agency]/page.tsx` | ISR hourly, the 6 agencies with data built ahead, others 404 |
| `/directory/government/[agency]/[class]` | `app/directory/government/[agency]/[class]/page.tsx` | ISR hourly, the 259 starter-series classes built ahead |

The search page reads these URL params: `q`, `agency`, `series` (a starter job family), `family` (one of the agency's own job families; requires `agency`, and results come lowest pay first) and `page`.

Components live in `components/gov/`:
- `AgencyHeader`, `AgencyJobs` (`AgencySeriesGroups`, `AgencyOtherJobs`, `seriesPayText`, `jobLinePay`), `AgencyList`.
- `GoodToKnow` (and `HowToRead`), `GovBreadcrumbs`, `GovJobList` (`jobRowMeta`, `JobTitle`), `GovSearchForm`.
- `Ladder` (`LadderBelow`, `LadderAbove`, `CheckSpecLine`), `OfficialLinks`, `PayBlock` (`variantText`), `SearchParamsForward`, `StarterSeriesGrid`.
- `format.ts`: the pure helpers, tested in `format.test.ts`.
- `load.ts`: now a thin alias of `getGovClasses`, used by nothing. It is safe to remove.

The data layer lives in `lib/data/`: `gov.ts` (the public API) and the `gov-*.ts` modules. The migration is `supabase/migrations/20261028002000_gov.sql`, with its tests in `supabase/tests/gov.test.ts`. The seed is `scripts/seed-gov.ts`, tested in `scripts/seed-gov.test.ts`. The e2e is `e2e/government.spec.ts`.

The data API gained two things in this pass. `getPublicJobsForCareerTypes` and `PublicJobMatch` are unchanged.
- `GovSearchParams.family`: one agency's own job family, in the family's order.
- `GovAgency.payAsOfKind`, `payDatesVary`, `payDatesFrom` and `payDatesTo`, plus `GovClassSummary.payAsOfKind` and `ratesOnFile`.

### How each rule is enforced and tested

| Rule | Enforced in | Tested in |
|---|---|---|
| Pay only from the agency's own schedule, with its source link, date and status | The pay block shows the source link, the Effective date and the Status line. Every row with pay adds its status and date (`rowStatusText`, for example "County payroll listing as of Sep 2026"). Each pay variant line has its own status and date (`variantText`). | e2e: County class, search rows, Port Hueneme rows. format tests: "row status and date". |
| Proposed: a Tag plus "not adopted yet" | The Proposed Tag shows in the pay block, job rows, ladder steps and variant lines. The status line uses `GOV_COPY.proposedNote`. Family pay ranges say "proposed schedule". | e2e: Santa Paula 268 and the 280 ladder. |
| hr_report: County says payroll listing; a city only what the document is | `GOV_COPY.hrReportCounty` and `hrReportCity` ("compiled by the City's HR office. It does not say which council action adopted these rates.") | format tests: "status". |
| Full-time equivalent: hourly rate first | `payDisplay` leads with the hourly rate. Rows use `payText`: "$X an hour ($Y a year full-time equivalent)". Volunteer classes show the rate only, with no yearly figure. | format tests; e2e: lifeguard search, Ojai Recreation Leader, Port Hueneme Accountant P/T. |
| Hours a year named only when printed | Shown only for an hourly rate with hours other than 2,080 (Fillmore's 2,912 and 1,885) | format tests; e2e: Port Hueneme police-officer (no line) and Fillmore firefighter (line shown). |
| single_incumbent and court_position: no amount | `gov-model` withholds the pay, raw row and variants. It also adds `single_incumbent` to flat-rate heads the ingest missed (County Public Defender 01427). The schema check and the `gov_class_pay` trigger refuse such rows, and the anon policy hides variants of withheld classes. | gov.test (20 withheld, Public Defender with no leak); seed-gov test (20 withheld, 0 leaked); supabase gov.test (trigger and policy); e2e Assessor and Public Defender (no "13,475" or "350,363" in the HTML). |
| Elected and single-incumbent offices | The intro says "an elected office or the top job at...". No openings link. | e2e. |
| Court positions are not County jobs | The intro gives the Superior Court sentence, the eyebrow says "Superior Court position", and the metadata names the salary listing. The page has no ladder, official links, openings or career band. Rows say "Superior Court position, pay set separately". | e2e: 01845. format tests. |
| Below the state minimum wage | A note on the class page. These rates are left out of starter cards, family ranges and public job rows. | format tests; e2e: starter cards. |
| Starter cards | They count only pay that needs no caveat (`isCardPay`: not withheld, proposed, below minimum wage or volunteer). A caption under the grid explains the figure. | format tests; e2e: Recreation, Intern, Mechanic and Police cards no longer start at $34k or $55k. |
| Dates | Agency pay dates are one of: "Pay as of ...", "Adopted ..." (Moorpark), "Pay dates vary by section ... from July 1, 2024 to October 12, 2026" (Port Hueneme), or "does not print". Port Hueneme job lines add "as of Mon YYYY". A future-dated class says "Rate starts January 2, 2027". | format tests; gov.test; e2e: Port Hueneme, Moorpark, the landing. |
| Ladders: basis on every step, never "official" unless approved | `edgeBasisLabel` uses the data module's label, with a guard so an unapproved edge is never called official. The check line with the spec link sits under both "How to get here" and "Where it leads". Held edges are dropped in the data layer. | format tests; gov.test; e2e: County class. |
| Spec links are keyword searches | The row reads "Find the official job description". The link text is "Search the official job descriptions for {title}". Where an agency posts none, the page says so (Fillmore and Ojai). The "Official links" intro names only the links that exist. | e2e: County class and Fillmore. |
| No fetching other sites | Links are plain `href`s built in the catalog. Nothing in the gov paths fetches. | review grep (unchanged). |
| No individual data, no agency branding | No person columns; no logos. | supabase gov.test: column-name check. |
| One `.vcc-highlight` per page | The landing, agency and search h1s each have one. The class page has it in "How to get here", or in "Part of the state courts" for court positions. | e2e: landing, County class and court pages. |
| WCAG 2.1 AA | axe on 11 pages; no sideways scroll at 390px on 6 pages; 44px targets | e2e. |

### Review findings

| # | Finding | Status |
|---|---|---|
| 1 | Public Defender pay shown | Fixed in `lib/data/gov-model.ts` (`modelCaveats`: one-cent tolerance plus the missing title). Tests were added in this pass. The ingest fix itself is outside these paths (below). |
| 2 | Court positions presented as County jobs | Fixed: new intro, no ladder, links or openings, and the row text above. |
| 3 | False "as the schedule prints it" line | Fixed: shown for hourly rates only. |
| 4 | Port Hueneme "no effective date" | Fixed: a date range in the header, "dates vary" on the landing, "as of" on agency lines, and "Rate starts ..." in the pay block. |
| 5 | Starter cards counted below-minimum-wage and proposed pay | Fixed, and volunteer rates are left out too. The caption was added. |
| 6 | Ladder steps had no Proposed Tag | Fixed. Step pay also carries its status and date now. |
| 7 | Search rows had no date or status | Fixed for every row with pay. |
| 8 | City hr_report copy | Fixed in `GOV_COPY.hrReportCity`. |
| 9 | Moorpark adoption date read as "Pay as of" | Fixed: "Adopted July 1, 2026"; the pay block says "No single effective date printed; see the adoption date below." |
| 10 | Full-time-equivalent rows led with the yearly figure; volunteers got a yearly figure | Fixed. |
| 11 | Elected offices read like openings | Fixed. |
| 12 | Future-dated rates said "Pay not published" | Fixed on pages. `getPublicJobsForCareerTypes` now skips classes with no current pay. |
| 13 | The first career type took most quiz rows | Fixed: a round robin per career type, interleaved. |
| 14 | "Coming soon" | Fixed: the data's plain note under "Waiting on a pay schedule". |
| 15 | Spec links labeled as the description | Fixed. [CONFIRM] added. |
| 16 | No check line under "Where it leads" | Fixed. |
| 17 | `edgeBasisLabel` ignored the model's label | Fixed, with the guard. |
| 18 | The database did not block variants on withheld classes | Fixed with a policy and a trigger, plus a test. |
| 19 | The County page was heavy | Fixed. Agencies with more than 24 families link each family to `search?agency=...&family=...` (lowest pay first). The page reads its classes in one `getGovClasses` call. County markup went from 478 KB to 232 KB without scripts, and from 5,690 to 3,811 elements in the browser (2,512 in markup). It has 652 links and no `<details>`. The production RSC payload was not measured. |
| 20 | e2e gaps | Fixed: 10 tests became 15 per project, covering 1 to 6 and more. |

**Fixed in part, or left for others**

- **Finding 1.** The root cause is in `ingest/gov/caveats.ts`, which is not this build's file. The pages are safe now because the model applies the rule again.
- **Finding 19.** "Other jobs, A to Z" on the County page still lists its 389 classes inline. They are single titles with no family to link to, and listing them keeps every class one click from an indexable page.
- **Finding 2.** Court positions stay in the County's search and class list, labeled as above, until Luke decides.
- **Finding 15.** County spec links are still keyword searches. Building them from the class code is a [CONFIRM] and an ingest change.

**Also fixed while here**

- The "Official links" intro said Fillmore and Ojai keep job descriptions on their job site. They post none.
- The no-pay intro said "Here is what it pays".
- The future-rate Effective line repeated the pay sentence.
- An agency family name mid-sentence read "accounting Assistant". Title-case names now stay as printed.

### Changes needed in files this build does not own

1. **`ingest/gov/caveats.ts`** (ingest owner): `isFlatRate` should use `Math.abs(p.max - p.min) < 0.01`, and "public defender" should be added to `HEAD_OR_ELECTED`. Then rerun `npx tsx ingest/gov/run.ts county-of-ventura` and `npx tsx ingest/gov/series-run.ts`, and update the counts in `data/public/README.md` (10 County single_incumbent, 17 single_incumbent in total). `gov-model`'s extra check then changes nothing.
2. **Directory index and nav** (`app/directory/page.tsx`, `components/layout/*`): link to `/directory/government` as a highlighted landing inside Directory, per the design doc. [CONFIRM: or a sixth nav item]
3. **Home** (`app/page.tsx`): add a "City and County" band. It can use `getStarterSeries()` and `StarterSeriesGrid`, plus the caption it already renders.
4. **Agency employer profiles** (`app/directory/[slug]/page.tsx`, `components/directory/*`): add "Every job here" for the County and the city profiles. Use `getGovAgencies()` to find the agency whose `employerSlug` matches, then `getGovSeries(slug)` for the families, and link to `govAgencyHref(slug)`. Also add a link from `/directory/county-of-ventura` to `/directory/government/county-of-ventura`.
5. **Sitemap** (none exists yet): add the landing, the 6 agency pages from `getGovAgencies().filter(a => a.available)` and the class pages from `getGovClasses(slug)`. Leave out the search route.
6. **`components/careers/PublicJobs.tsx`** (Phase 3): it shows "$75,794 to $106,112 (as of Sep 2026)". Add "a year". Rule 1 also wants the status there: either add "payroll salary listing" or "adopted schedule" text once `PublicJobMatch` carries a status (see the [CONFIRM] below), or link "pay from the agency's schedule" to the class page. The rows already exclude anything that needs a caveat.
7. **`PROGRESS.md`**: add a "Public careers pages" section with this status and the [CONFIRM] items below.
8. **`components/layout` footer**: the "Curri" link is 31x17px, under the 44px target (reported by review).
9. Already done by their owners (checked): `package.json` `seed:gov`, the gov tables in `supabase/tests/migrations.test.ts`, the gov tables in `lib/data/database.types.ts`, and `.next-*` excluded in `tsconfig.json`.

### [CONFIRM] items

- [CONFIRM: show pay for elected and single-incumbent offices? 20 classes are withheld: the 16 flagged by the ingest plus the County Public Defender (01427), added by gov-model, and the 3 court positions. The database enforces this, so showing them needs a migration.]
- [CONFIRM: County 01820 Presiding Court Judge, 01845 Superior Court Judge and 01509 Court Commissioner are Superior Court (state) positions. Keep them in the County catalog (now labeled as court positions, with no ladder or openings), or drop them?]
- [CONFIRM: add a pay status and a full-time-equivalent field to `PublicJobMatch`? Then full-time-equivalent, proposed and dated classes could appear in career and quiz rows with their labels, and `PublicJobs.tsx` could show the status.]
- [CONFIRM: public job rows use the unreviewed keyword career-type links (anything not rejected). OK until review?]
- [CONFIRM: build County spec links from the class code instead of a title keyword search? Payroll titles are abbreviated ("HS Public Authority Adminstrtr"), so a search can come back empty.]
- [CONFIRM: Port Hueneme: are the "City HR salary table" rows the council-approved MOA schedules, and under which resolutions? (The page says only that HR compiled them.)]
- [CONFIRM: Port Hueneme's 38 management classes show "Rate starts January 2, 2027" until View/10401 (the current rates) is approved for auto-fetch or saved to the inbox.]
- [CONFIRM: is the starter card stat right? It shows the range of the entry job's first step across agencies, leaving out proposed, below-minimum-wage and volunteer rates, and labels full-time equivalents.]
- [CONFIRM: Fillmore's paid fire volunteer hourly rates may be stipends. The pages show the rate only, with no yearly figure, and say to ask the agency.]
- [CONFIRM: show the County's 49 APCD classes under the County of Ventura? (from the data README)]
- [CONFIRM: City and County careers as a highlighted landing inside Directory, or a sixth nav item?]

## Public careers, Phase A: City and County pay catalog

Updated 2026-10-28, after the verification pass. Code: `ingest/gov/`. Output: `data/public/`. Docs: `data/public/README.md`, `docs/public-careers/ingest.md`, `docs/public-careers/requests.md`. Nothing committed.

### Status

Phase A is done for the six auto-fetch agencies. The four manual-download cities and Simi Valley (records request) are waiting on files. Every verification finding is fixed or declined with a reason, except finding 1 (outside Phase A; see below).

- `npx vitest run ingest`: 17 files, 312 tests pass.
- `npx tsc --noEmit`: no errors in `ingest/`. The 2 errors it reports are in other workflows' files (`app/join/page.tsx`, `e2e/quiz-results.spec.ts`).
- `npx eslint ingest --max-warnings=0`: clean.
- `npm run lint:colors`: clean.
- `npx tsx ingest/gov/run.ts all` (from `.cache/gov/`, no network) and `npx tsx ingest/gov/series-run.ts`: all files valid and current. `next build` was not run, per instructions.

### Counts (2026-10-28)

| Agency | Classes | With pay | Skipped | Confirm | Series | Edges | Career type links | Source status |
|---|---|---|---|---|---|---|---|---|
| County of Ventura | 1,134 | 1,132 | 2 | 19 | 237 | 485 | 50 | hr_report, effective 2026-09-13 |
| Port Hueneme | 114 | 75 | 0 | 13 | 22 | 35 | 4 | hr_report, dates per section |
| Moorpark | 102 | 102 | 2 | 11 | 19 | 26 | 2 | adopted, Reso 2026-4422, 2026-07-01 |
| Santa Paula | 97 | 95 | 0 | 19 | 13 | 22 | 2 | pay from FY 26/27 (proposed); FY 25/26 is the prior-year variant |
| Fillmore | 66 | 60 | 0 | 10 | 6 | 10 | 1 | adopted, effective 2026-07-01 |
| Ojai | 66 | 64 | 0 | 5 | 12 | 20 | 2 | adopted, Reso 2026-26, effective 2026-07-06 |
| **Total** | **1,579** | **1,528** | **4** | **77** | **309** | **598** | **61** | |

### Compliance cleanup (orchestrator, 2026-10-28)

The verifier found 31 cached page bodies under `.cache/audit/` from hosts our rules forbid (governmentjobs.com, schooljobs.com, oxnard.gov, a Camarillo redirect), fetched by the Phase 2 link audit. They were deleted along with 65 entries in `.cache/audit/links.json`; `npx tsx ingest/gov/blocked-report.ts` now reports 0. The Phase 2 data files still cite some governmentjobs.com URLs as evidence links (citations only, nothing copied).

### Verification findings

1. **MUST, not fixed here: blocked hosts in `.cache/audit/`.** These files belong to another workflow's link audit (`.cache/audit/03-links.mjs`). That is outside the paths this task owns, and deleting them can't be undone, so I did not delete or edit anything there. New read-only check: `npx tsx ingest/gov/blocked-report.ts` (exit 1). It lists **31** cached entries from blocked hosts in `.cache/audit/links.json`:
   - 21 governmentjobs.com
   - 7 schooljobs.com
   - 2 oxnard.gov
   - 1 cityofcamarillo.org redirect

   The toaks.gov home page is not blocked; only `/corecode/` is. Each entry names its body file under `.cache/audit/pages/`. **Owner action:** delete those 31 bodies and their `links.json` entries. Then make `03-links.mjs` call `blockedReason()` and send `USER_AGENT` from `ingest/gov/fetch.ts`, and never run it with `--refetch` against those hosts. `docs/public-careers/ingest.md` now states this rule for every tool that touches the web.
2. **MUST, fixed: Santa Paula order.** Each class's `pay`, `raw_row` and `source_document_id` now come from FY 26/27 (View/6174, status `proposed`). FY 25/26 is a "FY 25/26 (prior year)" variant. Parser 2.0.0.
3. **Fixed: minimum wage.** New caveat `below_state_minimum_wage` ($16.90 from 2026-01-01; table in `ingest/gov/caveats.ts`). It flags Santa Paula 801, 803, 804, 811, 818, 819, 821 and 822 and Port Hueneme Intern (Temporary). The numbers are kept, with one [CONFIRM] per file.
4. **Fixed: County confidential.** `confidential` is now true when the legend's unit name says Confidential: MCC, 13 classes, including 09156.
5. **Fixed: County employment type.** Added `per_diem` and `volunteer` to `EMPLOYMENT_TYPES`. "Per Diem" and "-PDP" titles are `per_diem` (50 classes), and Extra Help is `temporary`, with a [CONFIRM] on PDP. `series.ts` tracks agree.
6. **Fixed: County `adoption_ref`** is null. `adoption_url` and the notes are kept.
7. **Fixed (flagged, decision open):** new caveats `single_incumbent` (16 classes) and `court_position` (3 County classes), each with a [CONFIRM] for Luke. Pay is kept; pages should hide the amount until he decides.
8. **Fixed: Port Hueneme PHPOA hours.** Monthly rows keep the monthly unit, and `hours_per_year` is now the hours both Base and Top imply: 2,184 for Police Officer, Senior Police Officer and Sergeant. The value is derived, not printed, and has a [CONFIRM].
9. **Fixed in part: Port Hueneme.** Intern (Temporary) is `temporary`. The 38 management classes still have null pay. Fetching View/10401 needs Luke's approval and a robots.txt check; I did not fetch it.
10. **Fixed: Moorpark confirm text.** It now cites Exhibit A's own row labels: PUBLIC WORKS TECHNICIAN II starts at $5,276.27 a month, which is range 49 step A / 12. The by-range table is reported to HR as a typo. "Deputy City Clerk 51" is read as Deputy City Clerk I.
11. **Fixed in part: Moorpark coverage.** The parser now reads a hand transcription, `data/public/inbox/city-of-moorpark/hourly-plan-2026-4384.csv`, and refuses any row it cannot read exactly. It is tested, but no transcription exists yet: the plan is image-only and I did not transcribe numbers myself. Competitive / Non-Competitive gets a [CONFIRM] but is **not** mapped to `at_will` (declined: that would be a guess).
12. **Fixed: effective dates.** Fillmore and Ojai pay rows carry `effective_from` 2026-07-01 and 2026-07-06.
13. **Fixed: full-time equivalents.** New caveat `annual_is_full_time_equivalent` covers:
    - hourly part-time, seasonal, temporary, per diem and volunteer classes
    - Ojai's HOURLY RATED POSITIONS (`employment_type` stays unknown, with a [CONFIRM])
    - Santa Paula's hourly-only rows
    - the Moorpark hourly CSV

    Fillmore's PAID FIRE VOLUNTEER rows are `volunteer`; the two hourly ones keep their pay, with a stipend [CONFIRM]. 116 classes carry the caveat.
14. **Fixed: confirm format.** Santa Paula confirm lines are wrapped, and `runner.ts` now wraps any bare line from any parser, so all 77 lines use the [CONFIRM: ...] form.
15. **Fixed in part: `normalize.ts`.**
    - Pub, Cust, Fac, Wrk and Disp are expanded.
    - Tech before Sr, Lead, Trainee or PDP is the noun ("senior engineering technician").
    - No class key changed.
    - Declined: rewriting 405 "Police Senior" to "senior police officer" would invent the word "officer". It gets a [CONFIRM] instead, and series.ts already ranks it as Senior Officer.
16. **Fixed:** County Account Executive I to III is dropped and listed in the new `review.edges_to_review`.
17. **Fixed:** Resource Mgmt Agy Tech I to III loses 0.2 confidence (now 0.5) and goes to review.
18. **Fixed:** an edge whose upper class starts below the lower class's minimum loses 0.1 and goes to review. There are 3 County cases.
19. **Fixed:** a Supervisor to Manager edge that skips a "<base> Superintendent" title loses 0.1 and goes to review (Moorpark).
20. **Fixed in part:** added Sheriff's Captain to Commander (the County's bare "Commander", Sheriff units only) and Fire Battalion Chief to Fire Division Chief. Declined: Santa Paula Maintenance Wrk II to Street Maint Leadworker, which comes from the official qualification text and waits for Phase C.
21. **Fixed: career types.** GIS titles are excluded from software-developer, and every rule now excludes supervisors as well as managers. County links went from 53 to 50.

### Pending

- **Manual downloads:** Luke saves the City of Ventura, Oxnard, Camarillo and Thousand Oaks schedules into `data/public/inbox/<slug>/` (links in `data/public/inbox/README.md`). Each then needs a parser written against the real file; none exists yet.
- **Records requests:** the drafts in `docs/public-careers/requests.md` are ready, updated with the Phase A asks. Luke said he will send them himself; nothing has been sent. Simi Valley has no data until its files arrive.
- **Moorpark hourly plan:** hand-transcribe it into the inbox CSV, or wait for HR's text or Excel copy.
- **Port Hueneme:** Luke to approve View/10401 for auto-fetch, after a robots.txt check, to get the current management rates.

### Deviations

- Contract change: `GovClass.caveats` (sorted, unique enum), plus `per_diem` and `volunteer` in `EMPLOYMENT_TYPES`. Nothing outside `ingest/` imports the contract.
- `series.json` `review` gained `edges_to_review`.
- Santa Paula now uses the proposed FY 26/27 schedule as `pay`, per README rule 1 and the finding. Reverse it if Luke prefers.
- Parser versions: County, Port Hueneme, Moorpark, Fillmore and Ojai are 1.1.0; Santa Paula is 2.0.0.
- No new dependency. `csv-parse` was already in package.json.

### Open [CONFIRM] items (new or changed in this pass)

- [CONFIRM: single_incumbent classes (County elected offices, County Executive Officer, County Counsel; City Managers of Moorpark, Santa Paula, Fillmore, Ojai; Ojai Mayor & Council, City Clerk, Treasurer): keep, exclude, or show without the amount? (README rule 6)]
- [CONFIRM: County 01820, 01845, 01509 are Superior Court (state) positions: keep them in the County catalog?]
- [CONFIRM: Santa Paula FY 26/27 adoption (resolution, date). It is the pay now, labeled proposed.]
- [CONFIRM: below-minimum-wage rows: Santa Paula 801, 803, 804, 811, 818, 819, 821, 822 ($16.50); Port Hueneme Intern (Temporary) ($16.64). What is paid now?]
- [CONFIRM: the California minimum wage table in ingest/gov/caveats.ts ($16.00 / $16.50 / $16.90 for 2024 to 2026) was entered from the DIR FAQ, not re-read on this run; add 2027 when announced.]
- [CONFIRM: County "PDP" = per diem pool; "Extra Help" = temporary.]
- [CONFIRM: Port Hueneme PHPOA sworn hours_per_year 2,184 is derived from printed annual / hourly, not printed.]
- [CONFIRM: Port Hueneme: approve View/10401 for the current management rates?]
- [CONFIRM: Port Hueneme "Intern (Temporary)" is printed in Part Time Unrep; typed temporary from its title.]
- [CONFIRM: Moorpark: does Non-Competitive mean at-will? Is "Senior Account Technician I" the same class as "Senior Account Technician"? Hand-enter the hourly plan or wait for HR?]
- [CONFIRM: Santa Paula 405 "Police Senior": is it Senior Police Officer?]
- [CONFIRM: Fillmore paid fire volunteer hourly rates (CERT Program Instructor $45.75, Safety Movie Officer $60.00): stipends?]
- [CONFIRM: Ojai HOURLY RATED POSITIONS: part-time?]
- [CONFIRM: series: review `edges_to_review` first (County Resource Mgmt Agy Tech I to III, Attorney III to Senior Attorney, Senior Deputy Sheriff to Sheriff's Sergeant, Plan Check Engineer III to Senior Plan Check Engineer; Moorpark Public Works Supervisor to Manager).]
- [CONFIRM: requests.md: Gov. Code 7922.535 response periods were cited from memory; check before relying on a deadline.]
- Every earlier item in `docs/public-careers/ingest.md` "Open items" still stands, except the two Moorpark range questions, which the source now settles.

## Phase 2: Data

Status on 2026-10-28: done locally. Migrations, RLS, seed, sweep importer and data access are built; the data passed two provenance audits and every MUST finding is fixed. Verified by the orchestrator: `npm run check` (900 tests, build) and Playwright (10 of 10) pass. Not yet run against a real Supabase project (none exists).

### What was built

**Database (`supabase/`).**

| File | Contents |
| --- | --- |
| `migrations/20261027000100_extensions_enums.sql` | `extensions` schema, `pg_trgm`, 17 enums (the 16 in SPEC 7 plus `employer_event_kind`) |
| `migrations/20261027000200_tables.sql` | All 20 tables with constraints, indexes (GIN trigram on employer, industry and career type names; GIN on `search_vector`, `region`, `cities`) and an `updated_at` trigger on each |
| `migrations/20261027000300_functions.sql` | City to region mapping (mirrors `lib/geo.ts`), `employers_derive` trigger (region, search columns), max-10 career types trigger, `grace_until` trigger, `news_posts_guard`, policy helpers, RPCs `search_employers`, `get_quiz_session`, and service-role-only `rollup_employer_stats` and `rate_limit_hit` |
| `migrations/20261027000400_rls.sql` | `employers_public` view (`security_invoker`), RLS on every table, column grants, policies, function EXECUTE grants |
| `migrations/20261027000500_storage.sql` | Public `employer-logos` bucket (PNG/SVG, 1 MB) and owner-only storage policies, skipped when there is no storage schema |
| `tests/` | PGlite harness (`bootstrap.sql` stubs Supabase roles, `auth` and `storage`; `db.ts`; `fixtures.ts`) and six test files |

**Data access (`lib/data/`).** Pages never query Supabase directly. Each module uses the cookieless anon client when Supabase is configured and the seed files in `data/` otherwise.

- Queries: `industries.ts`, `careers.ts`, `institutions.ts`, `employers.ts` (`searchEmployers`, `getEmployer`, `getEmployersForCareerTypes`, `getActiveFeaturedPlacements`), `news.ts`, `counts.ts`. Types in `types.ts`; generated-style `database.types.ts`.
- Seed loading: `seed-schema.ts` (zod rules for every data file), `seed-load.ts` (reads and validates `data/`, collects every `[CONFIRM]`), `sweep.ts` (slugs, email domains, cities, publish rule), `seed-model.ts`, `seed-store.ts`, `seed-queries.ts`.

**Scripts.** `scripts/seed.ts` (`--dry-run`, `--confirms`, `--allow-errors`), `scripts/import-sweep.ts` (`--dry-run`, `--allow-errors`), and `scripts/lib/` (pure `buildSeedPlan`, `runSeed`, `runSweepImport`, Supabase and SQL executors, reports). Dry runs need no env vars and no network. `next.config.ts` traces `data/**` into every server function so seed mode works on the host (Netlify since 2026-10-28).

**Data (`data/`).**

- `industries.json` (13), `institutions.json` (14), `career-types.plan.json` and 20 files in `career-types/` with 84 pathway steps. Every file's `new_institutions` is empty: all 14 institutions live in `institutions.json`, and a seed test now fails if a `new_institutions` entry comes back.
- `sources/edd-oews.json`, `sources/edd-projections.json`, `sources/onet.json` (dataset extracts with provenance) and `sources/README.md` (each dataset's publisher, release, as-of date and URL; how entry pay, annual openings, `in_demand`, `paid_training` and `education_level` are computed; the O\*NET CC BY 4.0 attribution sentence; what `accessed` means; how to refresh).
- `employers-sweep.csv` (the 20-row sample until Track B delivers), `employer-career-types.csv` (55 links, each with evidence), `members.json`, `featured.json`, `member-profiles.json` (Curri).

**Commands.** All results are from 2026-10-28, after the round 2 audit fixes.

| Command | What it does | Result |
| --- | --- | --- |
| `npx vitest run lib scripts supabase` | Seed tests, source rules, data access, seed and import idempotency, migrations, RLS, search, triggers | Pass: 21 files, 422 tests |
| `npm run db:test` | The six PGlite database test files | Pass: 6 files, 98 tests |
| `npx tsc --noEmit` | Type check | Pass, no output |
| `npx eslint lib scripts supabase next.config.ts --max-warnings=0` | Lint | Pass, no output |
| `npm run lint:colors` | No raw colors | Pass ("no-raw-colors: clean") |
| `npm run seed -- --dry-run` | Validates `data/` and prints the plan, offline (no env vars needed) | 0 errors, 0 warnings; 13 industries, 14 institutions, 20 career types, 84 steps, 20 employers, 45 links, 1 member profile, 1 membership, 1 featured placement; 113 `[CONFIRM]` items |
| `npm run seed -- --dry-run --confirms` | Also prints every `[CONFIRM]` in `data/` as Markdown | 113 items (109 distinct; 4 appear in two files) |
| `npm run import:sweep -- --dry-run` | Validates the sweep only | 20 valid, 20 published, 0 unpublished, 0 rejected; 45 links |
| `npm run seed` | Seeds Supabase with the service role (`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`) | Not run: no Supabase project yet |

### Data sources and releases

| Dataset | Publisher | Release | As-of date | Used for |
| --- | --- | --- | --- | --- |
| OEWS, Oxnard-Thousand Oaks-Ventura MSA | California EDD, Labor Market Information Division | 2026 1st Quarter wages (May 2025 employment), published June 2026 | 2026-03-31 | Median and entry (25th percentile) pay |
| Long-Term Occupational Employment Projections, Ventura County | California EDD, Labor Market Information Division | 2023-2033, published April 2026 | 2023-01-01 | Annual openings, in-demand flag, typical education and on-the-job training |
| O\*NET 31.0 Database | National Center for O\*NET Development, U.S. Department of Labor | August 2026 release | 2026-08-01 | RIASEC interest scores, tasks and work context (summarized in our words) |

All three were downloaded on 2026-10-27. The round 2 audit (2026-10-28) found the live files byte-identical to the cached ones and re-derived every extract row from the raw files with no differences. `data/sources/README.md` gives the URLs, the field rules and the O\*NET CC BY 4.0 attribution text for modified data, which career type pages and `/about/data` must show. Pathway steps cite college catalogs and fee pages (VCCCD 2026-2027, CSU Channel Islands, California Lutheran University), VCOE, adult schools, the California DMV, FMCSA and state boards. Employers cite city and county ACFR principal employer tables (FY2024-25), the EDD employer database, SEC 10-Ks and the employers' own sites and job boards.

### Career types seeded

All 20 are published: each has riasec, a summary under 160 characters and 3 or more steps. Pay is the OEWS median and 25th percentile for the first SOC code; openings are a yearly average for 2023-2033.

| Career type | Industry | O\*NET codes | Published | Steps | Education | Pay (median / entry) | Openings a year | In demand | Paid training | Linked employers |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| account-manager | sales-marketing | 41-4012.00, 11-2022.00 | yes | 4 | high_school | $78,004 / $58,962 | 293 | no | yes | 0 |
| accountant | finance-business | 13-2011.00 | yes | 5 | bachelor | $91,856 / $74,794 | 207 | no | no | 7 |
| biotech-lab-technician | life-sciences | 19-4021.00 | yes | 4 | bachelor | $59,870 / $48,038 | 13 | no | no | 1 |
| cnc-machinist | manufacturing | 51-4041.00, 51-9161.00 | yes | 4 | high_school | $57,820 / $48,543 | 62 | no | yes | 1 |
| customer-support-specialist | sales-marketing | 43-4051.00 | yes | 4 | high_school | $50,354 / $44,969 | 375 | no | no | 4 |
| data-analyst | technology | 15-2051.00, 15-2051.01 | yes | 4 | bachelor | $129,897 / $97,269 | 44 | no | no | 3 |
| delivery-driver | transportation-logistics | 53-3033.00, 43-5021.00 | yes | 4 | high_school | $45,597 / $40,784 | 306 | yes | no | 0 |
| digital-marketing-specialist | sales-marketing | 13-1161.00 | yes | 5 | bachelor | $81,444 / $63,457 | 147 | yes | no | 1 |
| dispatcher | transportation-logistics | 43-5032.00 | yes | 4 | high_school | $51,685 / $46,003 | 45 | no | yes | 1 |
| electrician | construction-trades | 47-2111.00 | yes | 4 | high_school | $66,597 / $60,259 | 151 | yes | yes | 5 |
| elementary-teacher | education | 25-2021.00 | yes | 5 | bachelor | $102,203 / $68,094 | 173 | no | no | 3 |
| logistics-coordinator | transportation-logistics | 13-1081.00 | yes | 3 | bachelor | $110,158 / $79,431 | 108 | yes | no | 1 |
| medical-assistant | healthcare | 31-9092.00 | yes | 4 | certificate | $51,964 / $48,724 | 290 | yes | no | 3 |
| product-designer | technology | 15-1255.00 | yes | 4 | bachelor | null (EDD does not publish 15-1255 for the MSA) | 19 | no | no | 0 |
| recruiter | finance-business | 13-1071.00 | yes | 5 | bachelor | $81,912 / $65,765 | 154 | no | no | 2 |
| registered-nurse | healthcare | 29-1141.00 | yes | 5 | bachelor | $134,832 / $109,831 | 306 | no | no | 4 |
| sales-representative | sales-marketing | 41-4012.00 | yes | 4 | high_school | $78,004 / $58,962 | 293 | no | yes | 0 |
| software-developer | technology | 15-1252.00 | yes | 4 | bachelor | $163,893 / $130,730 | 162 | yes | no | 5 |
| truck-driver-cdl | transportation-logistics | 53-3032.00 | yes | 4 | certificate | $60,414 / $48,203 | 393 | no | no | 0 |
| warehouse-operations | transportation-logistics | 53-7065.00, 53-7062.00, 53-7051.00 | yes | 4 | high_school | $38,168 / $36,563 | 874 | yes | no | 4 |

### The 20 sample employers

All 20 rows import as `status = basic`, `published = true`. Curri is then seeded as a member (`members.json`) with its founding partner featured placement (`featured.json`).

| Employer | Industry | Sector | Size | County cities | Links | Row source |
| --- | --- | --- | --- | --- | --- | --- |
| Curri (`curri`) | transportation-logistics | private | blank | Ventura | 4 | Curri careers page |
| Haas Automation (`haas-automation`) | manufacturing | private | 1000+ | Oxnard | 4 | City of Oxnard ACFR FY2024-25, Principal Employers |
| Amgen (`amgen`) | life-sciences | private | 1000+ | Thousand Oaks | 1 | County of Ventura ACFR FY2024-25, Principal Employers |
| County of Ventura (`county-of-ventura`) | government-public-safety | public | 1000+ | Ventura, Simi Valley, Santa Paula | 7 | County of Ventura ACFR FY2024-25, Principal Employers |
| City of Oxnard (`city-of-oxnard`) | government-public-safety | public | 1000+ | Oxnard | 1 | City of Oxnard ACFR FY2024-25, Principal Employers |
| City of Camarillo (`city-of-camarillo`) | government-public-safety | public | 50-249 | Camarillo | 3 | EDD employer database (Data Axle), Ventura County |
| City of Thousand Oaks (`city-of-thousand-oaks`) | government-public-safety | public | blank | Thousand Oaks | 1 | City of Thousand Oaks website |
| Community Memorial Healthcare (`community-memorial-healthcare`) | healthcare | nonprofit | 1000+ | Ventura, Ojai, Oxnard, Camarillo, Santa Paula, Fillmore | 4 | County of Ventura ACFR FY2024-25, Principal Employers |
| Dignity Health St. John's Regional Medical Center (`dignity-health-st-johns`) | healthcare | nonprofit | 1000+ | Oxnard, Camarillo | 1 | City of Oxnard ACFR FY2024-25, Principal Employers |
| Adventist Health Simi Valley (`adventist-health-simi-valley`) | healthcare | nonprofit | 250-999 | Simi Valley | 2 | EDD Major Employers, Ventura County |
| Oxnard School District (`oxnard-school-district`) | education | public | 1000+ | Oxnard | 2 | City of Oxnard ACFR FY2024-25, Principal Employers |
| Conejo Valley Unified School District (`conejo-valley-unified-school-district`) | education | public | 1000+ | Thousand Oaks | 1 | County of Ventura ACFR FY2024-25, Principal Employers |
| Simi Valley Unified School District (`simi-valley-unified-school-district`) | education | public | 1000+ | Simi Valley | 1 | County of Ventura ACFR FY2024-25, Principal Employers |
| Moorpark College (`moorpark-college`) | education | public | 250-999 | Moorpark | 6 | EDD Major Employers, Ventura County |
| Limoneira (`limoneira`) | agriculture | private | 50-249 | Santa Paula | 1 | Limoneira Form 10-K, fiscal year 2025 |
| Mission Produce (`mission-produce`) | agriculture | private | 1000+ | Oxnard | 1 | Mission Produce Form 10-K, fiscal year 2025 |
| Port of Hueneme (`port-of-hueneme`) | transportation-logistics | public | 1-49 | Port Hueneme | 0 | EDD employer database (Data Axle), Ventura County |
| Gold Coast Transit District (`gold-coast-transit-district`) | transportation-logistics | public | 50-249 | Oxnard | 1 | Gold Coast Transit District ACFR FY2023-24 |
| The Trade Desk (`the-trade-desk`) | technology | private | blank | Ventura | 3 | The Trade Desk office locations page |
| Harbor Freight Tools (`harbor-freight-tools`) | hospitality-retail | private | 1000+ | Camarillo (HQ Calabasas) | 1 | EDD Major Employers, Ventura County |

Each link in `employer-career-types.csv` names, in `evidence`, the posting or job class seen at its `source_url` and the date. "haas" and "oxnard" both find Haas Automation in seed mode and in the PGlite search tests.

### How the tests prove the acceptance criteria

- **Migrations apply on a fresh project.** `supabase/tests/migrations.test.ts` applies all five files, named the way the Supabase CLI expects, to two fresh PGlite databases and checks that their schemas match. It also applies them with no storage schema, checks the exact table list, RLS and an `updated_at` trigger on every table, `search_path` on SECURITY DEFINER functions, and that anon and authenticated have no TRUNCATE, REFERENCES or TRIGGER. `rls.test.ts` (47 tests) proves what anon, employer users and the service role can read and write, including the `employers_public` view hiding outreach fields and `email_domain`. Caveat: this is PGlite with a Supabase bootstrap, not a real Supabase project.
- **Seed and import are idempotent.** `scripts/seed.test.ts` seeds the real `data/` into freshly migrated PGlite as the service role, then seeds again, and the second run writes nothing. It also shows that a changed summary is updated, extra steps are deleted, and member edits, webhook-owned memberships and an admin pause survive a re-run. `scripts/import-sweep.test.ts` imports twice with identical results, never downgrades a member, lapsed or hidden employer, keeps admin outreach edits, re-imports an employer with 10 links without tripping the max-10 trigger, and reports unpublished and rejected rows.
- **Seed tests pass.** `lib/data/seed-data.test.ts` runs on the real files:
  - Every published career type has riasec (six keys, 0 to 7), a summary under 160 characters and 3 or more steps.
  - Every number has a source and an as-of date. Slug references resolve, slugs are unique, no employer has more than 10 career types, every link has a `source_url` and evidence, and the CSV headers match `data/README.md`.
  - New in this round: step titles start with a capital letter and never with "Or", "And" or "Then"; step bodies have one or two sentences; every `new_institutions` array is empty; summaries and descriptions name no sweep employer.

  `lib/data/sources.test.ts` re-derives every pay, openings, in-demand, education, paid training and riasec value from the extracts, using the rules in `data/sources/README.md`. New in this round, it also checks that `pay_source` and `openings_source` follow the README pattern and name the first SOC code and its EDD title. `lib/data/seed-schema.test.ts` proves each rule rejects bad fictional input.
- **Every [CONFIRM] listed.** The loader collects every `[CONFIRM: ...]` in `data/`: JSON files, CSV cells, the optional CSV `confirm` columns and `data/sources/`. The seed test checks that every file with an item is collected, and `npm run seed -- --dry-run --confirms` prints them. All 113 are below, with the items carried in code.

### Deviations from SPEC section 7, and why

- **Career type cap (SPEC 7 vs 9.3).** SPEC 7 caps an employer at 10 career types; SPEC 9.3 gives Curri 14. The database trigger now binds only employer users (role `authenticated`, the dashboard). Admin writes (service role, seed) may exceed it, and the seed validator and importer exempt employers in `featured.json`. Curri carries all 14 SPEC 9.3 types; the 10 not seen in Curri postings on 2026-10-27 each carry `[CONFIRM: with Curri, SPEC 9.3]`.

1. **Extra columns.**
   - `source_url` on `pathway_steps`, `institutions` and `employer_career_types`, because the data contract carries them.
   - `featured_clicks` and `post_clicks` on `employer_stats_daily`, because the featured click-through rate in SPEC 9.2 needs clicks.
   - `employers.search_text` and `search_vector`, kept current by triggers, so `search_employers` uses one index each instead of joining four tables.
2. **Extra constraints.**
   - A published career type needs riasec and a summary.
   - riasec must have exactly the keys r, i, a, s, e, c, each 0 to 7.
   - Pay needs a source and an as-of date, and so do openings. Pay must be positive.
   - Slugs are lowercase kebab.
   - At most one news post per employer per `period_key`, and a published post needs `published_at`.
3. **Grace rule.** A membership shows posts when active or trialing, or when `status <> 'lapsed'` and `now() <= grace_until`. A membership the webhook has marked lapsed should not keep showing posts.
4. **Stricter than SPEC.**
   - Public news also requires the employer to be published and not hidden.
   - Employers cannot delete a post that moderation hid.
   - The `employers_public` view also filters to published, not-hidden rows.
   - Employer users can read their own team's `employer_users` rows, which the dashboard needs.
5. **No `published` column on `industries` or `institutions`.** SPEC 7 lists none, so all their rows are public.
6. **`claimed_at` stays public.** The view drops only `claim_pending` and `claim_requested_email`. The members-only `description` is not masked in the database; the app shows it by status.
7. **Natural keys.** `stripe_events` (Stripe event id) and `rate_limits` (`key` plus `window_start`) use natural keys instead of a uuid; they keep `created_at`, `updated_at` and the trigger. `quiz_sessions.school_code` is not a foreign key, so a mistyped code cannot make a session insert fail.
8. **Migration order.** Functions come before RLS because the policies call helper functions.
9. **Data contract additions.** Both employer CSVs may carry optional provenance columns that are never imported. `employers-sweep.csv` takes `summary_sources` and `confirm`, and `employer-career-types.csv` takes `evidence` and `confirm`. The audits needed a place for evidence and open questions, and the public `note` column is the wrong place. Track B can leave them out. A pathway step with no program behind it may have `url: null` (dispatcher step 4).
10. **Curri carries all 14 SPEC 9.3 career types.** 4 had a Ventura County posting on 2026-10-27; the other 10 carry [CONFIRM: with Curri]. The max-10 trigger binds employer users only, and the seed validator and importer exempt featured employers (see the cap deviation above).

### Importer report: sweep rows not published

`npm run import:sweep -- --dry-run` on 2026-10-28: 20 valid rows, 20 published, 0 unpublished, 0 rejected, 45 career type links. The unpublished-rows report reads "None: every imported row has a name, a website and a city." No sweep rows need a PROGRESS note under SPEC 11.

### Fixes from the Phase 2 data audits

**Round 1 (2026-10-27), all MUSTs fixed.** Curri cut from 14 unevidenced links to 4 evidenced ones; County and City of Oxnard public safety dispatcher links removed (SOC 43-5031); Adventist bed count and Community Memorial's name corrected; the expired Sergio School of Trucking catalog no longer cited; employer CSVs given `evidence` and `confirm` columns; Amgen sales links removed (SOC 41-4011); redirects updated; "by our math" added to unit-fee totals.

**Round 2 (2026-10-28).** The audit confirmed every number against the raw and live files. Its findings, and what was done. Facts were re-checked live on 2026-10-28 with curl, WebFetch (sec.gov and mycmh.org block scripts) and a browser for the JavaScript-only Haas Paycom board and the CommonSpirit search.

1. **MUST, PROGRESS draft incomplete: fixed.** This section replaces the draft: no placeholder, counts current (84 steps), and all 113 data `[CONFIRM]` items plus the code items are listed below.
2. **MUST, stale employer generator: fixed.** `.cache/employers/build-employers.mjs` now only prints that it is retired and exits 1. The old generator is kept as `build-employers.retired.txt` with a header saying its facts are out of date. `data/sources/README.md` says the employer files are edited directly. The old employers report's "59 links, Curri 14" figures are void; the current figures are in the tables above.
3. **MUST, Mission Produce summary: fixed.** Now "Avocado company headquartered in Oxnard. It farms in Peru and Guatemala, packs fruit in California, Mexico and Peru, and also grows blueberries." This was checked against the FY2025 10-K through WebFetch: it farms in Peru and Guatemala, has packing facilities in Mexico, Peru and California, and has a blueberry farming segment in Peru.
4. **MUST, medical assistant "in Camarillo": fixed, by sourcing the claim, not dropping it.** The audit said the VCOE Career Training: Adults page gives no location. The page fetched on 2026-10-28 has a "Campus Location" block: 465 Horizon Circle, Camarillo, near the Camarillo Airport. The body now says the class runs "at its Camarillo campus". The source label quotes the location and the class times (Mondays and Wednesdays 10 am to 2 pm, Fridays online), and `accessed` is 2026-10-28.
5. **SHOULD, St. John's RN link: fixed.** It now cites RN III ICU at St Johns Regional Medical Center in Oxnard (requisition 2026-498288) and lists four other Oxnard RN postings seen the same day.
   - Found while checking: the hospital's location page says 365 beds, but its job postings say 265.
   - The bed count is now out of the summary, and a new `[CONFIRM]` asks which is right.
6. **SHOULD, school districts and elementary teacher: kept, with a `[CONFIRM]` on each.**
   - EdJoin still returned 502 on 2026-10-28, in curl and in a browser.
   - Oxnard SD and Simi Valley USD now cite their own certificated hiring pages, which link to EdJoin.
   - Conejo's AppliTrack list had four certificated postings that day, none for an elementary classroom.
   - I kept the links because all three districts run elementary schools, and dropping them would leave elementary teacher with no employer. Each row now asks Luke whether to link a district only while an opening is posted.
7. **SHOULD, Haas evidence IDs: re-checked, with the audit's premise not borne out.** The board's keyword search on 2026-10-28 found every cited ID in Oxnard:
   - CNC Operator 3 (46165).
   - CNC Operator 2 (49602, 49634, 50694), each also listed for Henderson, NV.
   - Software Eng 2 (52010).
   - Inventory Assoc 1 Service Parts / E-comm (52030).
   - Cost Accountant (51345).

   The audit had read only the first 20 of 63 postings. The evidence now adds Operator 1 (52043) and Software Test Eng 2 (51757) and says "re-checked 2026-10-28".
8. **SHOULD, Community Memorial: fixed.**
   - The summary now follows the About page: "Nonprofit health system serving Ventura County. It runs hospitals in Ventura and Ojai and health centers for primary and specialty care."
   - `summary_sources` now lists the About page and the job search.
   - Posting 12238 was not gone: on 2026-10-28 it returned Medical Assistant, Ventura, Centers for Family Health Main Street. It was dropped from `summary_sources` anyway, as a posting that will expire.
   - All four CMH link postings (12263, 12238, 11939, 12031) were open and in Ventura, and the evidence says so.
   - The six county cities were all present in that day's postings.
9. **SHOULD, Curri source labels: fixed.**
   - The About and careers labels no longer claim "Ventura headquarters".
   - A new source, the Software Engineer posting, carries "Our headquarters are in Ventura, CA" and the fleet sentence.
   - The sweep row's `summary_sources` now lists that posting.
10. **SHOULD, reading level: partly fixed.**
    - Every career type description is now at grade 10 or below (the audit's FK script), and no description sentence runs 26 words or more. Fifteen sentences were split.
    - Curri's profile description was split the same way.
    - The two electrician bodies were simplified.
    - Declined: the remaining step bodies over grade 12. The two-sentence limit (finding 11) and program names such as "Business Administration 2.0 AS-T" keep them long.
    - Declined: the short government sweep summaries. FK is unreliable on two short sentences full of department names, and rewording them would mean new facts without a source.
11. **SHOULD, step bodies over two sentences: fixed.** All eight are now two sentences, and a seed test enforces the limit.
12. **SHOULD, titles starting with "Or": fixed.** The five titles now start with "Compare", matching the existing Cal Lutheran steps, and a seed test enforces it.
13. **SHOULD, $830: fixed.** All six `cost_text` values now list the three fees and add "($830 a year by our math)". The labels say the same, and the fees were re-checked on Cal Lutheran's page.
14. **SHOULD, facts not on the cited page: fixed.** New `sources` entries were added, each page re-read on 2026-10-28:
    - accountant step 3 and elementary-teacher step 2: the AS-T and AA-T catalog pages ("within 60 units once a student transfers").
    - biotech step 1: the Moorpark fee page ($46.00 per unit).
    - cnc-machinist step 3: the Ventura College fee and financial aid pages.
15. **SHOULD, source string formats: fixed.** Every `pay_source` now reads "<release>, SOC <code> <EDD title>[ (notes)]; entry pay is the 25th percentile", and every `openings_source` reads "<release>, SOC <code> <EDD title>[ (notes)]". `sources.test.ts` checks both patterns against the extracts' titles.
16. **SHOULD, `rules.multi_soc` text: fixed.** It now says the first code decides openings, `in_demand`, `education_level`, `paid_training` and pay, and that riasec averages all the codes.
17. **SHOULD, "may not": fixed.** The elementary teacher `pay_source` now says EDD publishes no hourly wage "because these workers may not work full-time all year-round".
18. **SHOULD, employer names in career copy: fixed.**
    - The dispatcher description no longer has the Gold Coast Transit sentence, and warehouse operations no longer names Harbor Freight Tools and Haas.
    - Their description-only source entries were removed.
    - The dispatcher `[CONFIRM]` about the mention moved to the GCTD link row. Re-checked on 2026-10-28, the class spec still says only MV staff in the On Demand Services transition will be considered.
    - A seed test now fails if a summary or description names a sweep employer.
19. **SHOULD, VCOE Career Education Center city: declined, no change needed.** The institution's `source_url` is the Career Training: Adults page, which on 2026-10-28 gives the campus location as 465 Horizon Circle, Camarillo.
20. **SHOULD, `accessed` dates: fixed by a written convention, not a bulk rewrite.**
    - `data/sources/README.md` now defines `accessed` as the day the entry's fact was last read by the session that wrote or updated it. An audit that only re-reads a page does not edit the files.
    - Entries re-checked and changed in this round carry 2026-10-28. That covers the Cal Lutheran fees, the VCOE adult page, the Sergio pages, the new fee and transfer-degree entries, Curri's About and careers pages and its new Software Engineer posting entry.
    - The truck-driver-cdl label no longer says "Rechecked 2026-10-28" next to an older date. Its Sergio entries were re-read and now carry 2026-10-28, as do the "(checked October 28, 2026)" notes in its and delivery-driver's `duration_text` and `cost_text`.
    - The Sergio home page also says the CDL program can take "as little as four weeks", which is now noted next to "3-5 weeks".
21. **SHOULD, links that did not return 200: partly fixed.**
    - Dispatcher step 4 no longer links the EDD projections page as if it were a program. `url` is null, and `source_url` is the BLS page that defines moderate-term on-the-job training.
    - Noted, unchanged: the bot-blocked pages (bls.gov, dol.gov, sec.gov, haascnc.com, oxnard.gov, mycmh.org home) and the JavaScript-only boards. EdJoin is covered in item 6.

### Next and known gaps

- Apply the migrations to the real Supabase project once it exists (`supabase db push`), then run `npm run seed` and re-run the RLS checks against it.
- Find evidenced Ventura County employers for the five career types with no links: truck-driver-cdl, delivery-driver, product-designer, sales-representative and account-manager. Get Curri's answer on its career types.
- `getActiveFeaturedPlacements()` uses the service role because anon cannot read `featured_placements` (see `[CONFIRM]`).
- The extract build scripts and raw downloads live in `.cache/sources/` (gitignored). `data/sources/README.md` describes how to rebuild without them. Moving the scripts into the repo would mean rewriting them as TypeScript, because `eslint .` would reject the CommonJS build script.
- Three institutions are not used by any step yet: moorpark-adult-school, oxnard-adult-school and charter-college-oxnard.
- Re-check EdJoin (Oxnard SD, Simi Valley USD) once it is back up.
- Notes for later phases, from the schema work:
  - The seed has to look up Curri's membership and featured row by `employer_id`, because they have no Stripe id or unique key.
  - Employer updates must not `select *` on `employers`; use `employers_public` or list the columns.
  - Compute `period_key` in a Server Action, never from the client.
  - Sanitize or rasterize SVG logos before upload.

### [CONFIRM] items

113 items in `data/` (109 distinct, printed by `npm run seed -- --dry-run --confirms`) plus the items carried in code. They are grouped by topic, and each item names the file or files that carry it.

#### Curri: career types, membership and featured placement (5)

- `employer-career-types.csv`: [CONFIRM: Curri's route performance associate is the closest Ventura posting to logistics coordinator (O*NET 13-1081, logisticians). Keep this link?]
- `employers-sweep.csv`: [CONFIRM: Curri. SPEC 9.3 lists 14 career types for Curri, but on 2026-10-27 only 4 had a posting tied to Ventura County (customer support specialist, software developer, recruiter, logistics coordinator), so only those 4 are linked. Which of these does Curri hire for in Ventura County as employees: truck driver (CDL), delivery driver, dispatcher, warehouse operations, sales representative, account manager, data analyst, product designer, digital marketing specialist, accountant? Its drivers sign up as gig drivers and carrier owners, which reads as contract work, and its sales reps are posted in other states. SPEC 7 allows at most 10 career types per employer (a database trigger enforces it), so either pick 10 or decide to raise the cap for admin-set links.]
- `employers-sweep.csv`: [CONFIRM: Curri's size band. No source gives its headcount, so size is blank.]
- `featured.json`: [CONFIRM: Curri featured placement term and whether it is billed (SPEC 9.3, 15 item 2)]
- `members.json`: [CONFIRM: Curri's membership tier, term and whether it is billed (SPEC 15 item 2). Seeded as an active Weekly membership with no Stripe subscription.]

#### Employers in the sweep and their career type links (15)

- `employer-career-types.csv`: [CONFIRM: Oxnard School District had no general elementary classroom opening when checked (EdJoin, 2026-10-27; EdJoin was down on 2026-10-28). The link rests on the district employing elementary teachers. Keep it, or link a district only while an elementary opening is posted?]
- `employer-career-types.csv`: [CONFIRM: Conejo Valley USD had no general elementary classroom opening when checked (2026-10-27 and 2026-10-28). The link rests on the district employing elementary teachers. Keep it, or link a district only while an elementary opening is posted?]
- `employer-career-types.csv`: [CONFIRM: Simi Valley USD had no elementary classroom opening when checked (EdJoin, 2026-10-27; EdJoin was down on 2026-10-28). The link rests on the district employing elementary teachers. Keep it, or link a district only while an elementary opening is posted?]
- `employer-career-types.csv`: [CONFIRM: Limoneira's only accounting posting is a director role. Does Limoneira hire staff accountants in Santa Paula?]
- `employer-career-types.csv`: [CONFIRM: Gold Coast Transit District's Dispatcher/Reservationist (ACCESS rides, which fits O*NET 43-5032) is open only to MV staff going through the On Demand Services transition; other applications are not considered. Keep this link, which rests on the district employing dispatchers, or drop it until the job opens to the public?]
- `employers-sweep.csv`: [CONFIRM: Haas Automation headquarters. Its careers site describes a new Haas headquarters under construction in Henderson, Nevada, and its Oxnard job board posts some roles that move to Henderson after training, while Ventura County Star coverage (via AOL) says Oxnard stays the headquarters. Keep hq_city Oxnard?]
- `employers-sweep.csv`: [CONFIRM: haascnc.com answers scripts with 403, so the company website was not re-checked. The summary uses the Haas job board instead.]
- `employers-sweep.csv`: [CONFIRM: Size band for the City of Camarillo. 50-249 is EDD's figure for the Camarillo City Hall site only, not all city staff. Should size mean all local staff?]
- `employers-sweep.csv`: [CONFIRM: Legal name of Community Memorial. Its website and job posts say Community Memorial Healthcare, the same posts say Community Memorial Health System was formed in 2005, and the County ACFR lists Community Memorial Hospital. Listed as Community Memorial Healthcare; cities are the six county cities in its job posts.]
- `employers-sweep.csv`: [CONFIRM: St. John's website now redirects from dignityhealth.org to commonspirit.org, so the claim email domain is commonspirit.org. Which domain do St. John's staff emails use (dignityhealth.org or commonspirit.org)?]
- `employers-sweep.csv`: [CONFIRM: St. John's bed count. Its CommonSpirit location page says 365 beds, but its job postings (for example RN III ICU, requisition 2026-498288, seen 2026-10-28) say 265. The summary leaves the number out until the hospital confirms it.]
- `employers-sweep.csv`: [CONFIRM: Moorpark College's six career type links rest on Ventura County Community College District job descriptions, which cover all three colleges. Are these roles staffed at Moorpark College, or should the listing be the district (VCCCD) instead?]
- `employers-sweep.csv`: [CONFIRM: Which email domain would Moorpark College staff use to claim the listing: moorparkcollege.edu (derived from the website) or vcccd.edu?]
- `employers-sweep.csv`: [CONFIRM: Size band for Mission Produce. 1000+ counts about 3,800 employees worldwide; its 10-K puts about 500 in the U.S. (Peru 2,100, Mexico 800). If size means U.S. or local staff, it becomes 250-999.]
- `employers-sweep.csv`: [CONFIRM: The Trade Desk's size band. No source gives its Ventura headcount, so size is blank.]

#### Data rules, O*NET code choices and attribution (27)

- `career-types.plan.json`: [CONFIRM: Luke picks the first 20]
- `career-types/account-manager.json`: [CONFIRM: account-manager averages 41-4012.00 and 11-2022.00 (Sales Managers) for riasec. Use only 41-4012.00 for an entry-level account role?]
- `career-types/account-manager.json`: [CONFIRM: Pay, openings, education_level and paid_training all use 41-4012 (first code, multi_soc rule). Sales Managers (11-2022) earn a median $109,527 with a 25th percentile of $76,136 and typically need a bachelor's degree. Is high_school with paid on-the-job training right for account manager?]
- `career-types/account-manager.json`, `sources/edd-projections.json`: [CONFIRM: Luke OK with the first-code rule for multi-SOC career types]
- `career-types/biotech-lab-technician.json`: [CONFIRM: Moorpark's program trains biomanufacturing workers, while O*NET 19-4021 (Biological Technicians) also covers field sampling and animal care. Should this type also map a manufacturing technician code?]
- `career-types/cnc-machinist.json`: [CONFIRM: CNC machinist maps to two SOC codes. Pay, openings, in_demand, education_level and paid_training use Machinists (51-4041) under the first-code rule. The two codes together would show 123 openings a year. OK?]
- `career-types/customer-support-specialist.json`: [CONFIRM: The plan calls this "Customer support specialist"; O*NET and EDD data are for 43-4051 Customer Service Representatives (phone, counter and online service). O*NET 31.0 Job Titles lists "Customer Support Specialist" under both 43-4051.00 and 15-1232.00 Computer User Support Specialists; the second may fit support at a software company like Curri better. Keep 43-4051.00, or should tech support be a separate type?]
- `career-types/data-analyst.json`: [CONFIRM: Pay and openings use SOC 15-2051 Data Scientists, the only EDD code covering this career type. O*NET's 'Data Analyst' title also sits under Business Intelligence Analysts (15-2051.01), which EDD does not report separately. OK to show data scientist pay and openings for 'Data analyst'?]
- `career-types/data-analyst.json`: [CONFIRM: riasec averages 15-2051.00 and 15-2051.01 (see data/sources/onet.json). Use only one?]
- `career-types/delivery-driver.json`: [CONFIRM: delivery-driver averages O*NET 53-3033.00 (Light Truck Drivers) and 43-5021.00 (Couriers and Messengers) for riasec. Curri-style drivers in their own pickup or van may be 53-3033.00 alone.]
- `career-types/delivery-driver.json`: [CONFIRM: Pay, openings, in_demand and education use the first code, 53-3033 Light Truck Drivers, under the multi_soc rule in data/sources/edd-projections.json. Luke OK with the first-code rule?]
- `career-types/digital-marketing-specialist.json`: [CONFIRM: EDD pay and openings for 13-1161 cover market research analysts and marketing specialists together, and the EDD wage tool prints an unexplained asterisk after this title. OK to show them for digital marketing?]
- `career-types/digital-marketing-specialist.json`: [CONFIRM: 13-1161.01 Search Marketing Strategists was considered and not used; keep 13-1161.00 alone?]
- `career-types/logistics-coordinator.json`: [CONFIRM: logistics-coordinator uses 13-1081.00 (Logisticians, job zone 4), so pay ($110,158 median) and the bachelor's education level describe logisticians. Entry-level coordinator jobs may match 43-5011.00 (Cargo and Freight Agents, job zone 1-2) better. Keep 13-1081.00?]
- `career-types/product-designer.json`: [CONFIRM: product-designer uses 15-1255.00 (digital UX/UI). The exact O*NET title 'Product Designer' is under 27-1021.00 (commercial and industrial designers, physical products). Keep 15-1255.00?]
- `career-types/recruiter.json`: [CONFIRM: O*NET has no separate recruiter code; 13-1071 Human Resources Specialists covers recruiters and general HR work, so pay, openings and riasec are for all HR specialists. OK?]
- `career-types/sales-representative.json`: [CONFIRM: sales-representative uses 41-4012.00 (wholesale and manufacturing, the soc_hint). Should it be 41-3091.00 (sales reps of services), closer to how Curri sells delivery services? EDD rows for 41-3091 are not in the extracts yet.]
- `career-types/truck-driver-cdl.json`: [CONFIRM: The O*NET 31.0 interest scores for 53-3032.00 are dated 02/2026 and come from O*NET's machine learning and expert method, not worker surveys. Should the page say so next to the quiz match?]
- `career-types/warehouse-operations.json`: [CONFIRM: Pay, openings and in_demand use the first code, 53-7065 Stockers and Order Fillers, under the multi_soc rule. That makes the type in demand and puts median pay at $38,168, though hand material movers (53-7062) and forklift operators (53-7051) are not in demand and earn more. Keep the first-code rule here?]
- `sources/onet.json`: [CONFIRM: Credit line names 'venturacountycareers.com' as the party that modified O*NET data; is that the right name, or should it be the operating organization?]
- `sources/onet.json`: [CONFIRM: sales-representative uses 41-4012.00 (wholesale and manufacturing, the soc_hint). Should it be 41-3091.00 (sales reps of services), closer to how Curri sells delivery services?]
- `sources/onet.json`: [CONFIRM: logistics-coordinator uses 13-1081.00 (Logisticians, job zone 4). Entry-level coordinator jobs may match 43-5011.00 (Cargo and Freight Agents, job zone 1-2) better. Keep 13-1081.00?]
- `sources/onet.json`: [CONFIRM: product-designer uses 15-1255.00 (Web and Digital Interface Designers, digital UX/UI). If the type should include physical product design, add 27-1021.00.]
- `sources/onet.json`: [CONFIRM: data-analyst averages 15-2051.00 (Data Scientists) and 15-2051.01 (Business Intelligence Analysts). Use only one?]
- `sources/onet.json`: [CONFIRM: account-manager averages 41-4012.00 and 11-2022.00 (Sales Managers). Use only 41-4012.00 for an entry-level account role?]
- `sources/onet.json`: [CONFIRM: delivery-driver averages 53-3033.00 (Light Truck Drivers) and 43-5021.00 (Couriers and Messengers). Curri-style drivers in their own pickup or van may be 53-3033.00 alone.]
- `sources/README.md`: [CONFIRM: the credit line names "venturacountycareers.com" as the party that modified the data; should it name the operating organization instead?]

#### Career types: rule outcomes (in demand, education level, pay and openings shown) (12)

- `career-types/accountant.json`: [CONFIRM: Accountant is not in demand only because growth (+4.33%) is below the all-jobs rate (+5.96%), even with 207 openings a year. Keep the rule as is?]
- `career-types/biotech-lab-technician.json`: [CONFIRM: Ventura County has few of these jobs in EDD's data: about 80 workers in the MSA (employment RSE 19.9%, so rough) and 13 openings a year. OK to publish?]
- `career-types/customer-support-specialist.json`: [CONFIRM: in_demand is false because EDD projects a -9.06% change for 43-4051 in Ventura County even with 375 openings a year. Keep the rule as is?]
- `career-types/data-analyst.json`: [CONFIRM: Not in demand only because Ventura County projects 44 openings a year, under the 50 minimum, even though growth is +27.08%. Keep the 50-openings rule for this type?]
- `career-types/delivery-driver.json`: [CONFIRM: OEWS pay covers wage and salary workers only, not the self-employed. If Curri and similar apps use independent contractor drivers, the page should say the pay shown does not describe them.]
- `career-types/electrician.json`: [CONFIRM: education_level is 'high_school' under the EDD rule, but O*NET's education survey shows 61.7% of electricians say a post-secondary certificate is required. Keep 'high_school'?]
- `career-types/product-designer.json`: [CONFIRM: EDD's 2026 1st Quarter OEWS release does not publish SOC 15-1255 for the Oxnard-Thousand Oaks-Ventura MSA, so pay is null. Use the 2025 1st Quarter values instead (median $106,426, 25th percentile $71,738, as of 2025-03-31, in edd-oews.json prior_release), keep null, or switch codes?]
- `career-types/product-designer.json`: [CONFIRM: Only 19 openings a year and 0% projected growth in Ventura County. OK to publish this type as is?]
- `career-types/recruiter.json`: [CONFIRM: in_demand is false by a small margin: EDD projects +5.81% for 13-1071 vs +5.96% for all jobs (154 openings a year). Keep the strict rule?]
- `career-types/registered-nurse.json`: [CONFIRM: education_level is 'bachelor' from the EDD/BLS typical-entry rule, but data/README.md's example shows 'associate' and the local route to an RN license is an associate degree at Ventura College or Moorpark College. Keep 'bachelor'?]
- `career-types/registered-nurse.json`: [CONFIRM: Registered nurse is not in demand under the rule (+5.32% growth vs +5.96% for all jobs) despite 306 openings a year. Keep the rule as is?]
- `career-types/sales-representative.json`: [CONFIRM: in_demand is false: EDD projects 0% change for 41-4012 in Ventura County (293 openings a year). Keep?]

#### Career types: setting, schedule and training years (12)

- `career-types/account-manager.json`: [CONFIRM: setting is office, judged from 11-2022 work context; 41-4012 alone would read as mixed. Which fits the account managers you have in mind?]
- `career-types/biotech-lab-technician.json`: [CONFIRM: training_years is 4 to 4: a bachelor's degree (EDD's typical entry education) on Moorpark's four-year biomanufacturing plan. Moorpark's 39-unit Biotechnology certificate says it prepares students for entry-level biotech jobs, and CSUCI also posts five- and six-year biology plans. Should the min or max change?]
- `career-types/dispatcher.json`: [CONFIRM: schedule is regular (61.3% regular in O*NET), although the irregular share is flagged low precision and many dispatch desks run long hours. OK?]
- `career-types/electrician.json`: [CONFIRM: schedule 'regular' rests on O*NET Work Schedules values flagged low precision (67% regular, 33% irregular). OK?]
- `career-types/electrician.json`: [CONFIRM: training_years_max of 6 assumes the optional 10-month Conejo Valley Adult Education course before the 5-year apprenticeship. OK, or use 5 for both?]
- `career-types/elementary-teacher.json`: [CONFIRM: schedule is 'regular' per O*NET (98.75% regular), although teachers follow the school year. Keep 'regular', or use 'seasonal'?]
- `career-types/medical-assistant.json`: [CONFIRM: training_years_min of 0.5 uses Simi Institute's fall 2026 session (about 5 months). OK to show half a year?]
- `career-types/product-designer.json`: [CONFIRM: training_years 4 to 4 assumes a full-time bachelor's degree; the CSUCI and Cal Lutheran design pages do not state a length, and the CSUCI catalog (catalog.csuci.edu) blocked automated reading.]
- `career-types/registered-nurse.json`: [CONFIRM: schedule is 'shifts' based on the BLS Occupational Outlook Handbook (hospital nurses work round-the-clock shifts), while O*NET Work Schedules reports 87% 'regular'. OK?]
- `career-types/sales-representative.json`: [CONFIRM: Steps 3 and 4 (AS-T and bachelor's) are optional for this high-school-entry job; training_years_max is 4 to cover them. Use 1 instead?]
- `career-types/truck-driver-cdl.json`: [CONFIRM: schedule is set to shifts because O*NET shows 60.89% of heavy truck drivers on irregular schedules. OK?]
- `career-types/warehouse-operations.json`: [CONFIRM: setting is mixed because one code is mostly indoors (stockers) and two are mostly outdoors every day (hand movers, forklift operators). OK?]

#### Career types: pathway steps, programs, costs and institutions (38)

- `career-types/accountant.json`: [CONFIRM: California CPA licensure rules change on January 1, 2027 (AB 1175: the 150-unit and extra accounting-study requirements drop, 3 ethics units are added for the exam, and the experience rule changes). Step 5 describes the current rules; update it in January 2027.]
- `career-types/accountant.json`: [CONFIRM: Does CSU Channel Islands accept Moorpark's Business Administration 2.0 AS-T for the B.S. in Business, Accounting Emphasis? The 60-units-after-transfer duration in step 3 depends on it.]
- `career-types/accountant.json`: [CONFIRM: The CBA FAQ also lists a $49 hard-copy fingerprint processing fee, and the CPA Exam section fees paid to NASBA were not looked up. Both are left out of cost_text. Add them?]
- `career-types/biotech-lab-technician.json`: [CONFIRM: CSUCI does not list a biotechnology emphasis for the B.S. in Biology on its program pages, and catalog.csuci.edu blocked automated reading. Keep step 4 as a general biology option?]
- `career-types/cnc-machinist.json`: [CONFIRM: Is the VCOE Product Innovation & Design course free to high school students? cost_text is null until confirmed.]
- `career-types/cnc-machinist.json`, `career-types/medical-assistant.json`: [CONFIRM: Simi Institute's pages show two names, 'Simi Institute for Careers & Education' and 'Simi Institute for Careers & Technology' (page titles). Which is current for institutions.json?]
- `career-types/cnc-machinist.json`: [CONFIRM: Simi Institute's NIMS page does not list testing fees or hours. Add them if the school confirms.]
- `career-types/customer-support-specialist.json`: [CONFIRM: The pathway has 4 steps from the VCCCD 2026-2027 catalog and the VACE Business Administration flyer; class schedules for this term were not checked.]
- `career-types/customer-support-specialist.json`: [CONFIRM: VACE lists office jobs (administrative assistant, business support specialist, front office/receptionist) as outcomes of its Business Administration program, not customer service by name. Keep it as a customer support step?]
- `career-types/data-analyst.json`: [CONFIRM: CSUCI's M.S. in Business Analytics overview shows an unlabeled '$21,000', while its Tuition and Fees page says total estimated tuition is under $25,000. Step 4 uses the Tuition and Fees wording. Is $21,000 the actual program tuition?]
- `career-types/data-analyst.json`: [CONFIRM: No associate degree for transfer in data science was found at the VCCCD colleges. Which transfer degree should step 1 point to for CSUCI's Data Science B.S. (for example Moorpark's Mathematics 2.0 AS-T)?]
- `career-types/delivery-driver.json`, `career-types/truck-driver-cdl.json`: [CONFIRM: Sergio School of Trucking's home page advertises Class A training for $1,900 in 3 to 5 weeks, but its newest catalog (for 2025, now expired) listed $4,925 and 6 to 8 weeks. The pathway step quotes the home page. Ask the school for its 2026 catalog and what the $1,900 covers.]
- `career-types/digital-marketing-specialist.json`: [CONFIRM: Ventura College's catalog URL still says social-media-marketing-coa while the program is now titled Digital Marketing; check the link stays stable.]
- `career-types/digital-marketing-specialist.json`, `career-types/recruiter.json`: [CONFIRM: Programs are from the VCCCD 2026-2027 catalog, CSUCI and Cal Lutheran pages; class schedules were not checked.]
- `career-types/dispatcher.json`: [CONFIRM: Step 4 (paid on-the-job training) names no institution and links no program page, because the training happens at the employer (url is null; source_url is the BLS page that defines moderate-term on-the-job training). OK to keep a step like this?]
- `career-types/electrician.json`: [CONFIRM: The apprenticeship wage list ($25.47 an hour in year 1 to $48.10 in year 5, $56.59 for a journeyman) has no date on electricalcareersvc.com (footer says Copyright 2023). Is it current?]
- `career-types/electrician.json`: [CONFIRM: The Ventura County Electrical Apprenticeship says it is revising its selection procedure and has no date for its next application period. Re-check before launch.]
- `career-types/electrician.json`: [CONFIRM: Is Ventura College's Electrician Trainee proficiency award an approved school for DIR electrician trainee registration? Not checked.]
- `career-types/elementary-teacher.json`: [CONFIRM: CSUCI's credential page says candidates must satisfy the Basic Skills requirement, but the CTC leaflet CL-561C (updated Oct 1, 2026) does not list one for the preliminary credential. Which is current? The copy does not mention Basic Skills.]
- `career-types/elementary-teacher.json`: [CONFIRM: The VCOE Teacher Induction Program page lists no cost to the teacher. Is induction free through the hiring district? cost_text is null until confirmed.]
- `career-types/elementary-teacher.json`: [CONFIRM: Steps 4 and 5 have institution null because the CTC and the VCOE Teacher Induction Program are not in institutions.json (and VCOE's only entry is the Career Education Center). Add VCOE as an institution?]
- `career-types/elementary-teacher.json`: [CONFIRM: CSUCI tuition figures are Spring 2027 per-semester totals for California residents before financial aid. OK to show, or show 'see CSUCI tuition page'?]
- `career-types/logistics-coordinator.json`: [CONFIRM: CSU Channel Islands has no supply chain or logistics emphasis; its BS in Business emphases are accounting, entrepreneurship, finance, management and marketing. Recommend one (management?) in step 3?]
- `career-types/logistics-coordinator.json`: [CONFIRM: No LOGI course is on the Business Administration 2.0 AS-T major list; only its 3 to 4 free elective units could take one. Is the 18-unit certificate still worth recommending before transfer, since it adds about a semester?]
- `career-types/logistics-coordinator.json`: [CONFIRM: The CSUCI cost is the Spring 2027 rate; CSU tuition changes by term.]
- `career-types/medical-assistant.json`: [CONFIRM: CCBMA's first-attempt CACMA exam fee is in a fee table we could not read as text (only the $250 retake fee is in the page text). Add the first-attempt fee to step 4?]
- `career-types/medical-assistant.json`: [CONFIRM: Ventura College's certificate page still names the older CCMA-A, CCMA-C and CCMA-AC exams; CCBMA says the CACMA exam replaced them on December 31, 2023. The copy uses CACMA. OK?]
- `career-types/medical-assistant.json`: [CONFIRM: The VCOE flyer lists no fee for the high school ROP Medical Assisting course. Is it free to students? cost_text is null until confirmed.]
- `career-types/product-designer.json`: [CONFIRM: CSUCI has no UX or graphic design degree; step 3 uses its Art B.A. (Studio Art emphasis) as the closest CSU option. Keep it?]
- `career-types/registered-nurse.json`: [CONFIRM: The VCOE CNA flyer lists no fee for high school students. Is the course free to them? Step 1 cost_text says no fee is listed and gives only Ventura College's adult CNA estimate until confirmed.]
- `career-types/registered-nurse.json`: [CONFIRM: Moorpark College's nursing application page does not mention a CNA requirement, while Ventura College requires one. Step 1 says only that Ventura College requires it. OK?]
- `career-types/registered-nurse.json`: [CONFIRM: The CSUCI Extended University fee page ($450 per unit, $13,500 estimate) shows no date. Is it current for 2026-2027?]
- `career-types/sales-representative.json`: [CONFIRM: Programs are from the VCCCD 2026-2027 catalog and CSUCI pages; whether Sales Techniques runs this term was not checked.]
- `career-types/software-developer.json`: [CONFIRM: Does CSU Channel Islands accept the Computer Science AS-T as 'similar' to its B.S. in Computer Science? The 60-units-after-transfer promise in step 3 depends on it, and the CSU ADT search tool needs an interactive lookup.]
- `career-types/software-developer.json`: [CONFIRM: Which Ventura County high schools have Moorpark College partnership dual enrollment classes in computer science? Step 1 points students to their counselor because the partnership class list is not public.]
- `career-types/truck-driver-cdl.json`: [CONFIRM: The FMCSA Training Provider Registry also lists Easy CDL Ventura, Maatson Trucking School, Ventura County Trucking Academy and AGT Trucking School (all in Ventura) for public Class A training. Add any of them to institutions.json?]
- `career-types/warehouse-operations.json`: [CONFIRM: No public forklift class turned up at the VCCCD colleges or the five adult schools in institutions.json, and the workforce board's pages do not name a forklift course, so step 3 points to employer training under Cal/OSHA rules. Is there a local forklift course to add?]
- `career-types/warehouse-operations.json`: [CONFIRM: Step 2 names America's Job Center of California (run with the Workforce Development Board of Ventura County) with institution null, because institutions.json has no type for a public job center. Add a type, or keep it as a step without an institution?]


#### Database and data access (Phase 2 code) (4)

- `supabase/migrations/20261027000500_storage.sql`: [CONFIRM: 1 MB logo upload limit]
- `supabase/migrations/20261027000300_functions.sql` (`rollup_employer_stats`): [CONFIRM: stats days in county local time rather than UTC]
- `supabase/migrations/20261027000200_tables.sql` (one post per period): [CONFIRM: does a hidden post use up the period's post?] Deleting a published post frees its period; Phase 5 decides whether employers may delete published posts.
- `lib/data/employers.ts` (`getActiveFeaturedPlacements`): [CONFIRM: add a narrow anon policy on featured_placements (active rows: employer_id, weight, notes) so this can use the anon client like every other public read (SPEC 5)?]

#### Curri items carried in code (1)

- `supabase/migrations/20261027000200_tables.sql` (`featured_placements.notes`): [CONFIRM: term and whether billed] (same question as `featured.json`; SPEC 15 item 2)
- The `lib/site.ts` and `components/layout/Footer.tsx` founding partner items are closed: no founding partner is named in site copy (Luke, 2026-11-07).

#### Product, legal and launch (carried in code from earlier phases; SPEC section 15)

- `lib/billing/tiers.ts`, `components/ui/PricingTier.tsx`, `app/styleguide/page.tsx`, `.env.example`: [CONFIRM: prices for each tier and the featured add-on (SPEC 15 item 1)]
- `lib/billing/tiers.ts`: [CONFIRM: which tiers can buy it] (the featured add-on)
- `lib/quiz/featured.ts`, `.env.example`: [CONFIRM: attorney review of SPEC 9.5; counsel may prefer no featured card in school sessions at all]
- `lib/analytics.ts`: [CONFIRM: analytics choice (SPEC 15 item 6): Plausible recommended on Netlify] (was "Vercel only or add Plausible")
- `.env.example`: [CONFIRM: provider and notification address] (email)

Not Phase 2: the public careers ingest work (`ingest/gov/`, `docs/public-careers/`) and its records request drafts carry their own `[CONFIRM]` list in `docs/public-careers/ingest.md` and `docs/public-careers/requests.md`. Those are not repeated here, and this phase did not touch `data/public/`.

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
| EmployerCard | `components/ui/EmployerCard.tsx` | featured (`Featured employer`), member, basic (muted `Basic listing` Tag). Every variant links to the profile and reads `View profile` (audit fix Q1). |
| NewsCard, `formatNewsDate()` | `components/ui/NewsCard.tsx` | Dates in Pacific time, with the year when older than 11 months. |
| PricingTier | `components/ui/PricingTier.tsx` | `price: null` shows `Price coming soon`. |

Layout primitives in `components/layout/`: `Container`, `Band`, `SectionHeader`, `Header`, `NavLinks` (client), `MobileDrawer` (client, focus trap, Escape, scroll lock), `Footer`, `Progress` (`progressbar` with `aria-valuetext` "Question n of total").

- Unit tests sit next to each component (`*.test.tsx`, Testing Library in jsdom).
- `/styleguide` (`app/styleguide/page.tsx`, `parts.tsx` and three client demos) has one section per component. Each section opens with a live copy of the brand preview, then shows the other states, with forced hover and focus specimens marked inert. Layout, type and color sections follow. The page is `noindex` and returns 404 in production (since 2026-10-28 `lib/deploy.ts` `showsDevOnlyPages`, which also covers a local `next start`; was `VERCEL_ENV === "production"`).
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

- The domain is venturacountycareers.com (Luke, 2026-11-07); vccareer.com does not serve this site. The brand book line "the domain always vccareer.com" (brand/README.md, read-only) is superseded. `lib/domain-guard.test.ts` fails if the old domain appears anywhere the site reads. The already-applied SQL migrations keep it in comments only.
- Hosting is Netlify, per Luke on 2026-10-28 ("we are hosting on netlify"), replacing SPEC 5's Vercel. SPEC.md is left as written; see "Hosting on Netlify (2026-10-28)" at the top.
- Next.js 15 because SPEC section 5 names it (15.5.28 is the maintained `backport` line; 16.4 is npm `latest`).
- Locally Playwright drives the installed Google Chrome (`channel: "chrome"`), so no browser download is needed; CI installs Playwright Chromium.
- brand/components/EmployerCard/README.md says basic cards link to Join; superseded by audit fix Q1 (Luke, 2026-11-07): every card links to its profile; the claim offer lives on the profile.
- Audit fix 4 (Q5/D2/G2/A13, Q6, Q7, Q11, Q18; Luke, 2026-11-07): the header's accent `Take the quiz` shows at every width, compact beside `Menu` under 768px, still left out on /, /quiz and results; a signed-in employer's `Dashboard` keeps its phone slot (HeaderQuizCta). Primary (never accent) quiz Buttons: under How it works on home (brand/patterns.md Home 2 lists only the steps), in a closing `CareersQuizBand` before the O*NET credit on the careers index and every career type page, and in a brand Callout closing the City and County "Good first jobs" band, plus a text link under that page's search. The quiz intro says what you get and links "We never ask your name" to /privacy; Interests statements get "How does this sound?"; a question ignores answers for its first 300ms (`ANSWER_GUARD_MS`), so a double tap cannot answer it.
- "Most popular" on Monthly (SPEC 10.2 "Monthly marked popular", brand/patterns.md Join "one popular") is superseded by audit fix G16 (Luke, 2026-11-07): no purchase data yet, so no tier is flagged (`lib/billing/tiers.ts` `popular: false` on every tier; PricingTier still supports the flag).
- Audit fix 5 (Q4/G7, Q14/G9, D7/A12, D10, G16, A3, Q23; Luke, 2026-11-07): stat tiles hide a count of 0 and the quiz tile below `QUIZ_TILE_MIN`; the home news band and the /news filters are left out at 0 posts; directory chips that can only return the empty state are hidden but their URLs still work; copy states live counts instead of "every employer". Details under "Audit fix 5" at the end of this file.
- Audit fix 3 (Q2, Q3, Q8, Q9, Q10, Q20, Q21; Luke, 2026-11-07): brand/components/CareerCard/README.md and its preview put the Tags row last with no foot; superseded by audit fix Q3 (Luke, 2026-11-07): Tags (Top match first) sit above the eyebrow and title, and a card linking to a career type page ends with `See how to get there` and an arrow (other links, such as the gov starter-series cards, get no foot unless a `footLabel` is passed). "Why this fits" (lib/quiz/explain.ts) leads with a line from the taker's own answers (strongest interest match down to an O*NET score of 4, else Q34 school, paid training, Q36 setting, Q38 start or routine), drops the median pay line, and names the first-step institution only when it is not the same on every top card. Result employers: each top-3 career type keeps one non-featured card in the nine when an employer for it exists (the featured card never counts); this changes new sessions only, since saved sessions keep their recorded `employer_slugs_shown`. `/directory` takes one `career_type`, so the results link reads `See every employer hiring <career, plural>` instead of promising all three.

## Open [CONFIRM] items

From SPEC section 15, still open:

1. Prices for Annual, Quarterly, Monthly, Weekly and the featured add-on; which tiers can buy the add-on; whether public agencies list free.
2. Curri: whether the featured placement is billed, the career types Curri hires for. (Founding partner wording and logo are moot: the site names no founding partner, Luke, 2026-11-07.)
3. Attorney review: featured-placement disclosure, SOPIPA/COPPA posture for school sessions, Privacy, Terms, Employer terms.
4. Legal name and tax line for footer and About.
5. Email provider (Resend?) and the notification address.
6. Analytics: Plausible is built and recommended on Netlify (on when `NEXT_PUBLIC_PLAUSIBLE_DOMAIN` is set); confirm it, its plan, or another tool.
7. O*NET Web Services API key.
8. The first 20 career types and the first 25 outreach targets.
9. County proposal PDF author; who to name on `/about/schools`.
10. Launch offer for the first 25 members.

## Not yet verified

- CI green on GitHub and the Netlify deploy preview: no remote repository or Netlify site exists yet.

## Audit fix 5: remove what makes the site look unused or overstated (2026-11-07)

Luke approved audit fix 5 (audit/AUDIT_REPORT.md Q4/G7, Q14/G9, D7/A12, D10, G16, A3, Q23). Done:

- Q4/G7 stat tiles: `components/home/stat-tiles.ts` `tileCount` hides a tile whose count is null or 0; `quizTileCount` also needs `QUIZ_TILE_MIN` (100). Join uses the same rules (`joinStatTiles` in `components/join/join-model.ts`) and drops the stat row when fewer than two tiles are left.
- Q14/G9 news: home leaves out Latest news at 0 posts and re-counts the band tones (`homeBands` in `components/home/bands.ts`; Schools turns surface). /news at 0 posts (also with `?type=` or `?industry=` in the URL) hides the filter chips and the count line and shows `NewsStartsSoon`: "Employer news starts soon", the quiz (primary), City and County jobs and pay, local employers, the newsletter (`source: "news"`, added to `NEWSLETTER_SOURCES`; `subscribers.source` is free text) and "Employers: membership opens soon. Tell us you want to post." to `/contact?topic=employers` (ContactForm already preselects from `?topic=`). Nothing on the page links to the closed Join any more. With posts, a filter that matches nothing still says "No posts match these filters".
- Q23: the 404's third link is "See City and County careers" (/directory/government); the h1 is "This page is not here. Start again below." with the highlight on "Start again below.".
- D7/A12 copy, live counts only: directory intro "{n} Ventura County employers to start, public and private, from Amgen and Haas Automation to the County and the Port of Hueneme. More are on the way." (`directoryIntro`; a test checks each named slug is a published row); directory meta description; industry employers band "Employers in {industry} that hire here. Open one to see its careers page."; career pages' who-hires intro "Employers in Ventura County that hire for this career." (`app/quiz/careers/[slug]/page.tsx`, where the line lives); About "We are listing employers across the county from public sources, {n} so far, and adding more." (About now reads `getSiteCounts`, ISR 600s); home Employers band "Open one to see its careers page."; /about/data "Members edit their own listings.".
- D10 zeros: the directory hides industry chips with no employers and Hiring now while no employer has a current opening (a URL that names one still shows its chip pressed and the empty state); the industries index hides industries with no employer (their pages still answer), drops "0 career types" and "No employers listed yet", and adds "Plus every City and County job with its pay" under the Government card; industry pages drop zero eyebrows.
- G16: no tier is flagged "Most popular" (see Assumptions).
- A3: /about/featured has `#founding-partner` "Our founding partner" with only what SPEC 9.3 and `lib/quiz/featured.ts` support (labeled Featured employer; fit gate on the top five career types; one featured employer per results page). "Who can buy it" adds "Curri's placement as our founding partner is explained below". In the About hero and the footer, "Founding partner" links there (`site.foundingPartner.aboutHref`) and "Curri" still links to its profile.

Not changed here: `components/dashboard/BillingPanel.tsx` still says "Members keep their listing current" (signed-in employers only, a description of what membership gives); the sitemap still lists every industry page, including those the index hides; the home hero's "Founding partner: Curri" still links only the name.

### Open [CONFIRM] items (audit fix 5)

- `components/home/stat-tiles.ts` `QUIZ_TILE_MIN`: [CONFIRM: quiz count threshold. At how many finished quizzes should "Quizzes taken" show on home and Join? 100 is a placeholder.]
- `app/about/featured/page.tsx`, what Curri provides as founding partner: closed, the section is gone (see the next section). Whether its placement is billed stays open as SPEC 15 item 2.
- Audit A2: [CONFIRM: Which career types should Curri's featured placement cover? It lists 14 today while members are capped at 10, and 10 of the 14 have no current Curri posting in Ventura County; should it be trimmed to the ones Curri confirms in writing, and should the cap be enforced in featured selection?] Not changed here (needs Luke).
- Audit A4: [CONFIRM: What public contact email (and mailing address, and reply time) should the contact page, footer and legal pages show? `PUBLIC_CONTACT_EMAIL` and `MAILING_ADDRESS` are null.] Not changed here; no address is invented.

## No founding partner named in site copy (Luke, 2026-11-07)

Luke: "remove curri direct mention". Removed:

- The home hero caption "Founding partner: Curri", the same line in the footer and on /about.
- /about/featured: the `#founding-partner` "Our founding partner" section (audit fix 5, A3), the "Who can buy it" pointer to it, and the "Founding partner" Tag in the featured list. "Who can buy it" now reads only "Employers who are members on the … tiers can add a featured placement. Being a member does not make an employer featured."
- /employer-terms: the "Our founding partner" section.
- Sign-in demo copy (previews only): "Curri's listing" is now "a sample listing".
- `lib/site.ts` `foundingPartner`, and `slugFromProfileHref` and `FeaturedListItem.foundingPartner` in `components/about/featured.ts`.

Kept, because they come from the data rather than copy: Curri's directory listing and profile, its featured card in quiz results (labeled Featured employer, fit-gated) and its row in the /about/featured list, which SPEC 9.2 requires for every active featured employer. Also kept: the admin's "Founding partner" placement note (admin only) and Curri as the sample employer on /styleguide (a 404 in production) and in the read-only demo dashboard (previews only).

Tests: `components/home/home.test.tsx`, `components/layout/Header.test.tsx`, `e2e/home.spec.ts` and `e2e/about.spec.ts` check that the hero, footer, /about, /about/featured outside its list, and /employer-terms say neither "founding partner" nor "Curri".
