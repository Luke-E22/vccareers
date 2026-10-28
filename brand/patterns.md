# Page patterns

How the components compose into the five sections of vccareer.com: Quiz, Directory, News, Join, About. Every pattern uses the tokens by name; nothing here introduces a new value.

## Band rhythm

Pages are stacks of full-width bands. Alternate `surface` and `surface-warm`; one `surface-ink` band per page at most (the home hero or the closing CTA strip, never both). Each band has `space-20` vertical padding on desktop, `space-12` on mobile, and its content inside `container`. A band opens with an `eyebrow`, an `h2`, and an optional `body-lg` intro, left-aligned, max `measure` wide.

## Home

1. Hero on `surface`: `display-xl` headline with one `.vcc-highlight` phrase, a `body-lg` line, two Buttons (accent `Take the quiz`, secondary `Browse the directory`). Right column: the stacked logo on a `brand-tint` panel until photos exist. A `caption` line under the hero: `Founding partner: Curri` with the Curri logo at 24px tall.
2. "How it works" on `surface-warm`: three PathwaySteps as columns (take the quiz, see your career types, meet the employers hiring for them).
3. "Employers hiring here" on `surface`: six EmployerCards (members first, then basic listings), ghost Button `See the whole directory`.
4. "Latest news" on `surface-warm`: three NewsCards, ghost Button `All news`.
5. "For schools and the County" on `surface`: Callout brand variant with the standardization pitch and a secondary Button to About.
6. Closing CTA strip on `surface-ink`: Callout ink variant for employers: `Hire local. Get listed.` with accent Button `Join` and on-ink Button `See membership`.
7. Footer on `surface-ink`: reverse logo, five section links plus Privacy, Terms and `How featured results work`, the line `Keeping Ventura County talent in Ventura County.`

## Quiz

- Intro screen: h1 `Find careers that fit you`, body `40 quick questions. About 6 minutes. No account, no email.`, accent Button `Start`.
- One question per screen in a 640px centered column. Top: `eyebrow` meta (`Question 14 of 40` and the block name: Interests, Work style, Practical) and the `.vcc-progress` bar. Statement questions use LikertScale; multiple-choice questions use QuizOption. Selecting advances after 250ms; ghost Button `Back` bottom-left. Block transitions get a one-screen interstitial: `h2` `Nice. Now, how you like to work.` with a primary Button `Keep going`.
- Results: `display-lg` `Your top career types`, a `body-lg` sentence built from the top two interest areas. Then three CareerCards (career types; the first with the `Top match` Tag), each linking to its career type page. Under them, `h2` `Employers hiring for these here`: if a featured employer fits, one `vcc-employer--featured` card first, then up to six member EmployerCards, then basic listings. Then a Callout highlight-tint `Share with a counselor or parent` (Share, Print), secondary Button `Retake`, and the optional newsletter field. A `caption` line at the bottom: `Featured employers pay for placement and appear only when they hire for your top career types.` linking to How featured results work.
- Career type page (`/quiz/careers/[slug]`): header band with eyebrow (industry), h1, body-lg summary, Tags; stat row (median pay, entry pay, openings, training) with the sources `caption`; `What you'd do`; `How to get there` PathwaySteps on `surface-warm`; `Who hires for this here` EmployerCards (members first); `Related career types`.

## Directory

- Header: h1 `Employers in Ventura County`, body-lg `Every employer we could find, public and private. Members keep their listing current and post news.`, SearchInput (`Search 400 employers by name, city or role`), filter Tags by industry, city, size, `Hiring now` (has an opening post in the last 30 days), and `Members only`.
- Grid: EmployerCards 3/2/1, members first within any sort, featured never pinned here (featured is a quiz-results placement only). Count line in `body-sm`.
- Employer profile: header band with logo at 96px, name h1, city, industry, size, website Button (secondary) and `Member since` or `Basic listing`; `About` body; `Hiring for` career type Tags linking to career type pages; `Latest news` NewsCards; for basic listings a Callout brand-tint `Work here? Claim this listing` with a primary Button to Join.
- Empty state: `No employers match. Clear a filter or try a city name.`

## News

- Header: h1 `News from local employers`, filter Tags by type (Openings, Updates, Events) and industry.
- Feed: NewsCards 3/2/1, newest first, 24 per page with a ghost `Load more`. Events with a past date drop out. Posts from lapsed memberships hide.
- Post page: employer by-line with logo, h1 title, date, body in `body` at `measure`, one Button for the post's link (`Apply`, `Register`, `Read more`), then `More from {employer}` NewsCards.
- Employer composer (dashboard): Fields for title, type, body, link, event date; a Callout brand-tint showing posts remaining in the current period (`3 of 4 posts left this month`); primary Button `Publish`.

## Join

- Hero on `surface`: eyebrow `For employers`, h1 `Hire local. Get in front of the next class.`, body-lg on who takes the quiz and how members appear. Stat tiles from live counts: quizzes taken, employers listed, schools reached.
- Tiers: three or four PricingTiers in a row on `surface-warm`, one popular. Under the row a Callout highlight-tint explaining the featured placement add-on and its fit gate, and a Callout brand-tint for public agencies and schools (free listing, [CONFIRM]).
- `Already listed? Claim your listing` SearchInput that finds a basic listing and starts checkout with it attached.
- Checkout handoff: primary Button to Stripe Checkout; after payment, the employer dashboard onboarding (logo, summary, hiring-for career types, website, careers URL).
- FAQ: h3 questions, body answers (what happens when a membership lapses, how featured placement works, refunds).

## About

1. Mission band: eyebrow `About`, h1 with one highlighted phrase, body-lg mission, the Curri founding-partner line.
2. `How it works for students` and `How it works for employers`: two columns of PathwaySteps.
3. `For Ventura County schools` on `surface-warm`: the standardization pitch (one quiz, every campus, free for students and schools), a Callout brand-tint with what a school gets (counselor results view, print packs, a campus link), and a primary Button `Bring VC Careers to your school` to a short form; a secondary Button `Read the County proposal` to a PDF.
4. `How featured results work` (its own page, linked from results and the footer): plain-language disclosure.
5. `Data and sources`: pay, openings and interest profiles with sources and update cadence.
6. `Who is behind this`: the team, the Startup Ventura connection, contact.

## Forms and newsletter

- Fields use `.vcc-field`; errors use `danger` text with the icon and `aria-describedby`. Submit is a primary Button. Success replaces the form with a success-tint Callout.
- Newsletter block: `h3`, one `body` line on what you'll get and how often, an email field and Button on one row at desktop, stacked on mobile. Audience picker as filter Tags (High school, College, Early career, Parent or counselor, Employer).
