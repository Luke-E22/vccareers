import { addOnTierList } from "@/components/join/join-model";
import { TIERS } from "@/lib/billing/tiers";
import { GRACE_DAYS_TEXT, REMINDER_DAYS_TEXT } from "./employer-terms-facts";
import { A, H3, Li, P, Ul } from "./Prose";
import { GOVERNING_LAW, OPERATOR_NAME, operatorLegalName } from "./entity";
import type { LegalSection } from "./LegalPage";
import { LegalContact } from "./privacy-content";

/*
 * Employer terms (SPEC 10.1 to 10.3, 9.2, 13.6: who can post what, refunds, lapse rules), in plain
 * words at a 9th-grade level. Each rule restates what the code does; the comment above each part
 * names the code. Wording must stay in step with the Join FAQ (components/join/JoinFaq.tsx).
 *
 * [CONFIRM: attorney review before launch (SPEC 13.6, 15 item 3)]
 */

export interface EmployerTermsOptions {
  /** env.FEATURED_IN_SCHOOL_SESSIONS (SPEC 9.5). */
  featuredInSchoolSessions: boolean;
}

export const EMPLOYER_TERMS_PATH = "/employer-terms";

export function employerTermsSections({ featuredInSchoolSessions }: EmployerTermsOptions): LegalSection[] {
  return [
    {
      id: "about",
      title: "Who these terms cover",
      body: (
        <>
          {/* [CONFIRM: legal entity name (SPEC 15 item 4)] */}
          <P>
            These terms are between {operatorLegalName()} (&ldquo;we&rdquo;) and any organization with a listing on
            venturacountycareers.com, and the people who manage that listing. By claiming a listing, joining, or posting news, you agree
            to them. Our <A href="/terms">Terms of use</A> and <A href="/privacy">Privacy policy</A> apply too.
          </P>
        </>
      ),
    },
    {
      // SPEC 7 employers, 11 (the sweep); components/join/listing-schema.ts (limits); Phase 4 profiles
      id: "listings",
      title: "Your listing",
      body: (
        <>
          <H3>Basic listings</H3>
          <P>
            We list employers we find in public sources, like an employer&apos;s website or a chamber of commerce directory. A
            basic listing shows your name, industry, cities, size, a one-line summary and where we found it. If something in
            it is wrong, tell us through the <A href="/contact?topic=listing">contact form</A>.
          </P>
          {/* [CONFIRM: whether we take down a basic listing when the employer asks] */}
          <H3>Member listings</H3>
          <P>Members get a full profile. You can add:</P>
          <Ul>
            <Li>a logo: a PNG or SVG up to 1 MB, and a PNG must be at least 512 by 512 pixels</Li>
            <Li>a summary under 160 characters, in plain text</Li>
            <Li>a description up to 4,000 characters, with paragraphs, lists and links only</Li>
            <Li>up to 10 career types you hire for</Li>
            <Li>the cities where you have sites, your website and your careers page</Li>
          </Ul>
          <P>
            Keep your listing true. Pick only career types you hire for, and use only a logo and words you have the right to
            use.
          </P>
          {/* [CONFIRM: license wording for employer content] */}
          <P>
            You let us show your listing, logo and posts on {OPERATOR_NAME}, in quiz results, and in the preview image we make
            when someone shares your profile.
          </P>
        </>
      ),
    },
    {
      // lib/billing/claims.ts (domain match, free mail never verifies), SPEC 10.2 step 3, Phase 5 claim guard
      id: "claims",
      title: "Claiming a listing",
      body: (
        <>
          <P>To claim a basic listing, find it on the <A href="/join#claim">Join page</A> and join at any tier.</P>
          <Ul>
            <Li>
              If the email you pay with is on your listing&apos;s website domain, the listing is yours right away. A free email
              address, such as Gmail, never counts.
            </Li>
            <Li>If not, we check the claim by hand within one business day.</Li>
          </Ul>
          <P>
            While we check, you can sign in and write news posts, but your posts stay hidden and you cannot change the
            listing, its logo, its career types or your team until we approve the claim. Any featured placement waits too.
          </P>
          {/* [CONFIRM: what proof we ask for when a claim does not match by domain] */}
          <P>We may ask you to show that you work for the employer.</P>
        </>
      ),
    },
    {
      // lib/billing/tiers.ts, lib/billing/quotas.ts (Pacific time calendar periods), news_posts_quota_guard
      id: "membership",
      title: "Membership and posting",
      body: (
        <>
          <P>
            Every tier includes the full listing and a place in quiz results when you fit. Tiers differ only by how often you
            can post news, and every tier is billed yearly.
          </P>
          <Ul>
            {TIERS.map((tier) => (
              <Li key={tier.tier}>
                {tier.name}: {tier.cadenceLine}
              </Li>
            ))}
          </Ul>
          <P>
            Periods follow the calendar in Pacific time. A year starts on January 1. Quarters start in January, April, July
            and October. Months start on the 1st, and weeks start on Monday.
          </P>
          <Ul>
            <Li>You get one post each period. An unused post does not carry over to the next period.</Li>
            <Li>Drafts do not count. A post counts when you publish it.</Li>
            <Li>
              You can edit a published post during its own period without using another post. After its period ends, it
              can no longer be edited.
            </Li>
            <Li>A published post cannot go back to being a draft.</Li>
          </Ul>
        </>
      ),
    },
    {
      // components/dashboard/PostRules.tsx, app/dashboard/_lib/post-rules.ts (limits, limited markdown)
      id: "posting-rules",
      title: "What you can post",
      body: (
        <>
          <P>
            Post openings, company news and events for people in Ventura County. Posts may not include:
          </P>
          <Ul>
            <Li>discriminatory language</Li>
            <Li>multi-level marketing</Li>
            <Li>ads for unpaid &ldquo;internships&rdquo;</Li>
          </Ul>
          <P>A post has a title under 80 characters, a summary under 160, and a body up to 5,000 characters with paragraphs, lists and links only. It can have one link button labeled Apply, Register or Read more. Links must start with https:// or http://.</P>
          <P>Events show their date and place, and they leave the news feed after their date.</P>
          {/* [CONFIRM: other posting rules, for example pay stated in openings or equal opportunity wording] */}
          <P>Your posts must follow the law, including the laws on hiring.</P>
        </>
      ),
    },
    {
      // app/news/[slug]/actions.ts (3 reports hide a post), SPEC 10.3 moderation, admin hide
      id: "moderation",
      title: "Reports and removal",
      body: (
        <>
          <P>
            Posts go live as soon as you publish. Anyone can report a post. When a post gets three reports, it is hidden
            until we review it.
          </P>
          {/* [CONFIRM: ending a membership for breaking these terms, and whether any refund applies] */}
          <P>
            We can hide any post, and change or hide any listing, that breaks these terms or the law. If you break these
            terms, we may end your membership.
          </P>
        </>
      ),
    },
    {
      // SPEC 9.2, lib/quiz/featured.ts (fit gate, one per set, rotation), lib/billing/featured.ts, tiers.featuredAddOn
      id: "featured",
      title: "Featured placement",
      body: (
        <>
          {/* [CONFIRM: which tiers can buy the add-on, and whether it bills monthly, yearly or both (SPEC 10.1)] */}
          <P>
            Featured placement is an add-on for {addOnTierList()} members. You can add it from your dashboard once you join.
          </P>
          <H3>How it shows</H3>
          <Ul>
            <Li>Your card is labeled &ldquo;Featured employer,&rdquo; every time.</Li>
            <Li>
              It shows only when at least one of the career types you hire for is in the quiz taker&apos;s top five career
              types.
            </Li>
            <Li>It shows first in the employers part of the results, never as one of the taker&apos;s career matches.</Li>
            <Li>A results page never has more than one featured employer. When several fit, they take turns.</Li>
            <Li>Featured placement is in quiz results only. The directory and the news feed are never featured.</Li>
            <Li>
              {featuredInSchoolSessions
                ? "Quizzes taken through a school link follow the same rules."
                : "In quizzes taken through a school link, your card shows only when you are the one featured employer that fits."}
            </Li>
          </Ul>
          <P>
            We cannot promise a number of appearances. Your dashboard shows appearances, clicks and the click-through rate.
            The <A href="/about/featured">How featured results work</A> page lists the employers who are featured now.
          </P>
          <P>Featured placement ends when your membership lapses or you remove the add-on.</P>
        </>
      ),
    },
    {
      // lib/billing/checkout.ts (cards only), app/dashboard/billing/portal (owner only), lib/billing/webhooks.ts (reminder)
      id: "payment",
      title: "Payment and renewal",
      body: (
        <>
          <Ul>
            <Li>You pay through Stripe, by card. We never see your card number.</Li>
            {/* [CONFIRM: prices for each tier and the add-on (SPEC 15 item 1)] */}
            <Li>Prices are shown on the Join page and in checkout.</Li>
            <Li>Your membership renews each year until you cancel.</Li>
            <Li>We email the account owner {REMINDER_DAYS_TEXT} before a period ends.</Li>
            {/* [CONFIRM: Customer Portal settings (cards, invoices, tier changes, cancel at period end)] */}
            <Li>
              The account owner can change the card, see invoices, switch tiers or cancel under Manage billing in the
              dashboard. That opens Stripe&apos;s billing page.
            </Li>
            <Li>If you cancel, your membership stays on to the end of the period you paid for.</Li>
            {/* [CONFIRM: proration when the add-on is added partway through a period] */}
            <Li>When you add featured placement, it is added to your current membership&apos;s billing.</Li>
            {/* [CONFIRM: Stripe receipt emails are turned on; sales tax] */}
            <Li>Stripe emails your receipts.</Li>
          </Ul>
        </>
      ),
    },
    {
      // lib/billing/webhooks.ts (GRACE_DAYS from the paid-through date, planBillingCron daily lapse), JoinFaq
      id: "lapse",
      title: "If your membership lapses",
      body: (
        <>
          {/* [CONFIRM: grace runs from the paid-through date; SPEC 7 says period end plus 14 days] */}
          <P>
            If you cancel or a payment fails, your membership stays on to the end of the period you paid for, plus{" "}
            {GRACE_DAYS_TEXT} of grace. When a renewal payment fails, the {GRACE_DAYS_TEXT} count from the end of the last
            period you paid for.
          </P>
          <P>We check every day. After the grace period:</P>
          <Ul>
            <Li>your profile goes back to a basic listing</Li>
            <Li>your news posts are hidden, not deleted</Li>
            <Li>any featured placement ends</Li>
            <Li>we email the account owner</Li>
          </Ul>
          <P>
            <A href="/join">Join again</A> to bring your profile and posts back.
          </P>
        </>
      ),
    },
    {
      id: "refunds",
      title: "Refunds",
      body: (
        // [CONFIRM: refund policy for memberships and the featured add-on (SPEC 13.6). The Join FAQ points here.]
        <P>
          If a charge looks wrong, write to us through the <A href="/contact?topic=employers">contact form</A> and choose
          Employers and membership. We will look into it.
        </P>
      ),
    },
    {
      // lib/auth/session.ts (owner-only billing and team), app/dashboard/_lib/invite.ts, app/dashboard/listing/actions.ts
      id: "team",
      title: "Your team",
      body: (
        <P>
          The person who pays is the account owner. The owner can invite editors by email from the dashboard. Editors can
          edit the listing and write posts. Only the owner can manage billing and the team. You are responsible for what
          your team posts.
        </P>
      ),
    },
    {
      // lib/data/dashboard.ts, employer_events (counts only)
      id: "stats",
      title: "Your stats",
      body: (
        <P>
          Your dashboard shows counts for the last 30 days: profile views, appearances in quiz results, featured
          appearances, clicks to your site and post views. They are counts only. We never tell you who looked or who took
          the quiz.
        </P>
      ),
    },
    {
      // app/join/page.tsx "Public agencies and schools" Callout; SPEC 10.1
      id: "public-agencies",
      title: "Public agencies and schools",
      body: (
        // [CONFIRM: free Annual-level listing for public agencies and schools (SPEC 10.1, 15 item 1)]
        <P>
          Cities, the County, school districts and colleges get a free listing at the Annual level. To set one up, write to us
          through the <A href="/contact?topic=employers">contact form</A>.
        </P>
      ),
    },
    {
      // SPEC 9.3, lib/site.ts foundingPartner
      id: "founding-partner",
      title: "Our founding partner",
      body: (
        // [CONFIRM: Curri's terms, founding partner wording, and whether its featured placement is billed (SPEC 15 item 2)]
        <P>
          Curri is our founding partner. When Curri is featured in quiz results, its card follows the same label and the same
          fit rules as every other featured employer.
        </P>
      ),
    },
    {
      id: "changes",
      title: "Changes to these terms",
      body: (
        <>
          {/* [CONFIRM: notice to members before a change to what they pay or can post takes effect] */}
          <P>We may change these terms. When we do, we post the new version here and change the date at the top.</P>
          {/* [CONFIRM: governing law and venue] */}
          {GOVERNING_LAW ? <P>{GOVERNING_LAW}</P> : null}
        </>
      ),
    },
    {
      id: "contact",
      title: "Contact us",
      body: <LegalContact topic="employers" />,
    },
  ];
}
