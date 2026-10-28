VC Careers (Ventura County Careers, vccareer.com) helps students and early-career people in Ventura County find the job they want, see exactly what it takes to get it, and get the local resources to actually land it. The tagline is **Start Local. Stay Local.** Everything in this system exists to make a 17-year-old at Oxnard High and a 24-year-old finishing at CSU Channel Islands feel that a good career is already within reach, here.

Three principles decide every call:

1. **Bright, not loud.** One big color block per view, white space everywhere else. Pacific blue leads, Sunrise orange points, Citrus yellow underlines. Never all three at full strength in one component.
2. **Specific, not inspirational.** Real pay, real schools, real employers, real steps. A number beats an adjective.
3. **Open, not gated.** No accounts, no dark patterns, no walls. The mark is an open pin: start here, door's open.

## Content fundamentals

- Write to one reader as **you**. The organization is **we**, never "VC Careers believes". Sentence case for headings, buttons and labels (`Take the quiz`, not `Take The Quiz`).
- Lead with the job, then the path, then the help: *Registered Nurse. $124k median in Ventura County. Two years at Ventura College. Here's how.*
- Numbers are concrete and sourced: `$124,000`, `2 to 4 years`, `38 openings this month`. Pay is the county median; say so in a Callout once per page (`Pay figures are county medians`). Never round a salary to a vague "six figures".
- Name places. Oxnard, Camarillo, Simi Valley, Moorpark College, Port Hueneme, The Trade Desk, Amgen. Local names are the product.
- Short sentences. One idea each. No career-services jargon: write `jobs that are hiring now`, not `high-demand occupational clusters`.
- Headlines get one highlighted phrase with `.vcc-highlight` (the Citrus marker). One per page, on the phrase that is the promise: *Find the job you want. Right here.* with the marker behind "Right here."
- No emoji in UI or copy. No exclamation points in UI copy; one per page in marketing copy at most.
- Empty states and errors say what to do next: `No careers match. Clear a filter or try "nurse".`
- Quiz copy is plain and friendly, second person, no personality-test mysticism: `On a good day at work, you are mostly...`, never `Discover your true calling`.
- Casing for the name: `VC Careers` in running text, `Ventura County Careers` on first mention in formal or press copy, the domain always `vccareer.com`.
- Paid placement is always labeled. A paying employer in quiz results is an EmployerCard with the `Featured employer` Tag, shown only when that employer hires for one of the taker's top career types, never more than one per result set, and never styled as a match. Members in the directory carry the `Member` Tag; unclaimed listings say `Basic listing`. Readers, many of them under 18, can always tell what is paid.
- Employer-written news is theirs: keep their words, add nothing in their voice, and show the employer name and date on every post.

## Logo

Files are in `assets/Logos` (SVG masters, PNG exports). The mark is an open map pin drawn in one stroke: the C of Careers in `brand`, the V of Ventura in `accent`. Read it as "start here, the door is open".

- Default lockup: `vc-careers-logo-horizontal.svg` (mark, wordmark, tagline) on `surface` and `surface-warm`.
- On `surface-ink` and photos: `vc-careers-logo-horizontal-reverse.svg`. On a `brand` fill: `vc-careers-logo-horizontal-mono-white.svg`.
- Stacked lockups for square spaces (social avatars, print): `vc-careers-logo-stacked*.svg`.
- Below 40px tall use `vc-careers-logo-horizontal-no-tagline.svg`; below 24px use the mark alone. The mark alone is never smaller than 16px.
- Favicon: `favicon.svg` plus `favicon-32.png`; app and PWA icon: `vc-careers-app-icon.svg` (white mark on a `brand` tile). Social preview: `vc-careers-og-image-1200x630.png`.
- Clear space equals the height of the wordmark's C on every side. Nothing inside it.
- Do not recolor the mark outside the pairs above, rotate it, add a drop shadow, outline it, or put a dot inside the pin. Do not set the wordmark in any other face; the SVGs carry outlined type, so no font is needed.
- The two-color mark is a logo, not an icon: in lists and buttons use the Lucide `map-pin` icon instead.

## Color

Roles, not swatches. Every token's usage note names its grounds; the pairs below are the whole contract.

- **Grounds.** `surface` is the page. Section bands alternate `surface` and `surface-warm`; never two warm bands in a row. Cards sit on either as `surface-raised` with a `line` border (`border-thin`). Dark bands (`surface-ink`) are for the footer, the home hero and one CTA strip; text there is `ink-on-dark` and `ink-muted-on-dark`.
- **Text.** `ink` for headings and body, `ink-muted` for metadata, captions and summaries. Both read on `surface`, `surface-warm`, `surface-raised` and every `-tint`. Inline links are `link`, underlined.
- **Brand (Pacific blue).** `brand` fills primary Buttons, selected filter Tags, the active nav item and the quiz option key. Text on it is `on-brand`. `brand-deep` is hover and blue text on `brand-tint`. `brand-tint` is the soft fill for selected quiz tiles, info Callouts and the progress track. Never place `brand` on `surface-ink`.
- **Accent (Sunrise orange).** One loud thing per page: the quiz CTA, the progress fill, the current PathwayStep, a big stat. As a fill it carries `on-accent` (navy), never white. As text or a small icon on a light ground use `accent-deep`; `accent` alone is only for 24px+ text and shapes.
- **Highlight (Citrus yellow).** A marker, never a message: the `.vcc-highlight` stroke behind one headline phrase, the `Top match` Tag, stars, and the focus ring on dark bands (`focus-on-dark`). `highlight-tint` is the Did-you-know Callout.
- **Status.** `success` (+ `success-tint`) for In demand, Saved, Done; `danger` (+ `danger-tint`) for errors and invalid fields. Each always has a word or an icon. The success green is a blue-green and both are dark, so they are never told apart by hue alone.
- **Focus.** Every interactive element shows `0 0 0 2px <ground>, 0 0 0 4px var(--focus)` on `:focus-visible`; on `surface-ink` use `focus-on-dark`. The 2px ground gap keeps the ring visible on `brand` and `accent` fills.
- **Overlay.** `overlay` dims the page behind dialogs and the mobile drawer.
- Dark theme is defined for every token. Build with the variables, never the hex values, and both themes work.

## Typography

Two hosted Google faces, no files to ship: **Bricolage Grotesque** (display, 500 to 800, optical size 12 to 96) and **Figtree** (sans, 400 to 700). Load them once in the document head:

`https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..800&family=Figtree:wght@400..700&display=swap`

- Headlines are `display-xl` (home hero only), `display-lg`, `h1`, `h2`, `h3`, `h4`: all Bricolage, tight leading, negative tracking at 44px and up. Set `font-variation-settings: 'opsz'` as each style lists so the large sizes get the display cut.
- Body is Figtree `body-lg` (intros), `body` (default), `body-sm` (metadata), `caption` (labels under stats). Max measure is `measure` (65ch).
- `eyebrow` is the uppercase kicker above a heading (`HEALTHCARE · 14 CAREERS`) in `ink-muted`, `brand-deep` or `accent-deep`.
- `stat` is for one big number with a `caption` label beneath it; never a paragraph of stats.
- UI text is `button`, `button-sm`, `label`. Buttons are always 700.
- Under 768px: `display-xl` becomes `display-lg`, `display-lg` becomes `h1`, `h1` is 34px, `h2` is 26px. Body sizes do not change.
- Never letterspace lowercase text. Never use Bricolage below 20px except in `stat`-style numbers inside cards.

## Spacing and layout

- 4px grid, tokens `space-1` (4px) to `space-24` (96px). Component padding is `space-4` to `space-6`; gaps between sections are `space-16` on desktop and `space-12` on mobile; section padding is `space-20` desktop and `space-12` mobile.
- Content sits in `container` (1200px) with `space-6` side gutters, `space-4` under 768px. Running text never exceeds `measure`.
- Grids: careers and resources use a 12-column grid with `space-6` gutters; CareerCards are 3-up at 1200px, 2-up at 768px, 1-up below. Quiz screens are a single 640px column, centered.
- Alignment is left. Center only the quiz and the stacked logo.

## Shape, borders, shadows

- Radii: `radius-md` (12px) for buttons, inputs and menus; `radius-lg` (20px) for CareerCard, ResourceRow, Callout and photos; `radius-xl` (28px) for QuizOption tiles and hero panels; `radius-pill` for Tags and the progress bar; `radius-sm` for checkboxes and thumbnails.
- Two border weights: `border-thin` in `line` for rest states and dividers; `border-bold` in `line-strong` for the sticker state (selected QuizOption, hovered CareerCard, secondary Button, focused input).
- The sticker lift is the brand's one flourish: `shadow-pop` (a hard 4px offset in `line-strong`) plus a 2px translate up-left, with the `border-bold` border. Use it on a hovered CareerCard and a selected QuizOption, nowhere else.
- `shadow-sm` for inputs at rest, `shadow-md` only for things that float (menus, dialogs, the drawer). No soft shadow on cards in a grid, no gradients, no glassmorphism, no colored left-border cards.

## Iconography

- Icon set is **Lucide** (ISC license), outline style, 2px stroke, round caps and joins, at 20px inside buttons and tags and 24px standalone. The site should install `lucide-react`; the SVGs in `assets/Icons` are the subset this system uses (a single-ink set: color them with the text color of their context).
- Icons never carry meaning alone: `In demand` is the trending-up icon plus the words.
- No emoji. No illustrated icon packs. The logo mark is not an icon.

## Imagery

- Photos are of real Ventura County students, workplaces and places (the pier, the port, the fields, a Moorpark College lab), shot in daylight, people at work rather than posed. No stock handshakes, no laptops on beaches.
- Photos get `radius-lg` and sit on `surface` or `surface-warm`. Text over a photo needs a `surface-ink` panel or an `overlay` scrim, not a gradient.
- Until real photos exist, use color blocks in `brand-tint`, `accent-tint` and `highlight-tint` with the mark, never placeholder stock.

## Motion

- 150ms ease-out for color and border changes, 250ms for the progress bar and quiz transitions. The sticker lift transitions transform and box-shadow at 150ms.
- Respect `prefers-reduced-motion: reduce`: every transition drops to none.

## States and accessibility

- Hover darkens a fill one step (`brand` to `brand-deep`, `accent` to `accent-deep`) or adds the sticker border; it never changes size.
- Disabled is 45% opacity, no pointer events, never gray fills.
- Minimum tap target is 44px. Buttons are 48px tall by default.
- Every pair in this system meets WCAG AA (4.5:1 text, 3:1 large text, icons and borders) in both themes; the exact ratios are in the token usage notes. The one soft pair is `accent` as small text, so that is not allowed.
- Quiz options are `role="radio"` inside a `radiogroup`; filter Tags are buttons with `aria-pressed`; the progress bar has `role="progressbar"` with a value.

## Components

Reference styles live in `components/bundle.css` (classes prefixed `vcc-`), each with a live preview and guidelines: Button, Tag, CareerCard, QuizOption, LikertScale, SearchInput, PathwayStep, ResourceRow, Callout, EmployerCard, NewsCard, PricingTier. The site rebuilds these in React with the same tokens and class contracts; `patterns.md` shows how they compose into the five sections (Quiz, Directory, News, Join, About).
