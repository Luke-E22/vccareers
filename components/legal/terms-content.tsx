import { A, Li, P, Ul } from "./Prose";
import { GOVERNING_LAW, OPERATOR_NAME, operatorLegalName } from "./entity";
import type { LegalSection } from "./LegalPage";
import { LegalContact } from "./privacy-content";

/*
 * Terms of use (SPEC 13.6), in plain words at a 9th-grade level, describing what this build does.
 * Legal wording that the code and SPEC cannot settle carries a [CONFIRM].
 *
 * [CONFIRM: attorney review before launch (SPEC 13.6, 15 item 3)]
 */

export const TERMS_PATH = "/terms";

export function termsSections(): LegalSection[] {
  return [
    {
      id: "about",
      title: "About these terms",
      body: (
        <>
          {/* [CONFIRM: legal entity name (SPEC 15 item 4); operatorLegalName() shows "VC Careers" until then] */}
          <P>
            These terms cover your use of venturacountycareers.com, which {operatorLegalName()} runs (&ldquo;we&rdquo; and
            &ldquo;us&rdquo;). By using the site, you agree to them. If you do not agree, please do not use the site.
          </P>
          {/* [CONFIRM: wording for users under 18] */}
          <P>If you are under 18, read these terms with a parent or guardian.</P>
          <P>
            Employers with a listing or a membership also agree to the <A href="/employer-terms">Employer terms</A>. Our{" "}
            <A href="/privacy">Privacy policy</A> explains what we do with information.
          </P>
        </>
      ),
    },
    {
      // SPEC 1, 3, 12 (zero cost for schools)
      id: "what-it-is",
      title: "What VC Careers is",
      body: (
        <P>
          {OPERATOR_NAME} is a free career quiz, a directory of employers in Ventura County, and news from local employers.
          Students and schools do not pay. Employers pay for membership, which adds a full profile, news posts and a place
          ahead of basic listings in quiz results when they fit.
        </P>
      ),
    },
    {
      // SPEC 3 "the quiz is deterministic and explainable", lib/quiz/scoring.ts
      id: "quiz-guidance",
      title: "The quiz is guidance, not advice",
      body: (
        <>
          <P>
            The quiz suggests career types from your answers and from public data. It uses the same rules for everyone, and
            the same answers always give the same results.
          </P>
          <P>
            It is a starting point. It is not career, school, legal or money advice. Talk with a counselor, a teacher or
            someone who does the work before you make a big decision.
          </P>
        </>
      ),
    },
    {
      // data/sources/README.md, components/careers/OnetAttribution.tsx
      id: "numbers",
      title: "Numbers come from public sources and can change",
      body: (
        <>
          <P>
            Pay, openings and training times come from public sources, such as the California Employment Development
            Department and O*NET. Each number shows its source and date. Pay figures are county medians: half of workers
            earn more, and half earn less.
          </P>
          <P>
            Numbers change, and a source can be wrong or out of date. Check with the school, program or employer before you
            count on a number. <A href="/about/data">Data and sources</A> explains where each number comes from.
          </P>
        </>
      ),
    },
    {
      // SPEC 10.3 (Report), brand README (employer news is theirs), Phase 4 (members first, Basic listing)
      id: "listings-and-news",
      title: "Employer listings and news",
      body: (
        <>
          <P>
            Basic listings come from public sources. Members write their own listing and news posts, and those words are
            theirs. We do not check every claim an employer makes.
          </P>
          <P>
            In the directory, members show first and carry the Member tag. Listings that are not members say Basic listing.
          </P>
          <P>
            A news post is not a job offer from us. To apply, go to the employer. If something looks wrong, use Report on the
            post, or tell us through the <A href="/contact?topic=listing">contact form</A>.
          </P>
        </>
      ),
    },
    {
      // SPEC 9.2, lib/quiz/featured.ts
      id: "featured",
      title: "Paid placement is always labeled",
      body: (
        <>
          <P>
            Some employers pay for featured placement. In quiz results, their card carries the label &ldquo;Featured
            employer.&rdquo; It shows only when that employer hires for one of your top career types. It is never shown as
            one of your career matches, and a results page never has more than one.
          </P>
          <P>
            <A href="/about/featured">How featured results work</A> explains the rules and lists the employers who are
            featured now.
          </P>
        </>
      ),
    },
    {
      id: "links",
      title: "Links to other sites",
      body: (
        <P>
          We link to employer websites, careers pages, job applications, schools and public agencies. Those sites are not
          ours. Their own terms and privacy policies apply, and we are not responsible for what they say or do.
        </P>
      ),
    },
    {
      // Forms: app/contact, the school form, news reports (honeypot and rate limits)
      id: "what-you-send",
      title: "What you send us",
      body: (
        <>
          <P>When you send us a message, a form or a report, keep it true and about you or your organization. Do not send:</P>
          <Ul>
            <Li>anything that breaks the law</Li>
            <Li>threats, harassment or hate</Li>
            <Li>another person&apos;s private information</Li>
            <Li>spam or ads</Li>
          </Ul>
          <P>We may delete messages that break these rules.</P>
        </>
      ),
    },
    {
      // [CONFIRM: rules on automated access and copying (scraping)]
      id: "fair-use",
      title: "Using the site fairly",
      body: (
        <>
          <P>Please do not:</P>
          <Ul>
            <Li>try to get into parts of the site or its database that are not public</Li>
            <Li>send automated traffic that slows the site down, or fill our forms with fake entries</Li>
            <Li>copy large parts of the site to build another product</Li>
            <Li>pretend to be someone else, such as an employer or a school</Li>
          </Ul>
          <P>We may block anyone who does.</P>
        </>
      ),
    },
    {
      // [CONFIRM: ownership of the VC Careers name, logo and writing (trademark)]
      id: "our-content",
      title: "Our name, logo and writing",
      body: (
        <P>
          The {OPERATOR_NAME} name, logo, design and writing belong to us. Employers&apos; names, logos and posts belong to
          them. Data from public sources keeps its own license: O*NET data is used under the{" "}
          <A href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0 license</A>.
        </P>
      ),
    },
    {
      id: "no-promises",
      title: "What we can and cannot promise",
      body: (
        <>
          {/* [CONFIRM: attorney wording for the warranty disclaimer and the limit of liability] */}
          <P>
            We work to keep the site correct and running, but we cannot promise that it always is correct, complete or
            available. We offer the site as it is.
          </P>
          <P>
            As far as the law allows, we are not responsible for decisions you make based on the site, or for losses that
            come from using it.
          </P>
        </>
      ),
    },
    {
      id: "changes",
      title: "Changes to the site and these terms",
      body: (
        // [CONFIRM: notice for a material change to the terms]
        <P>
          We may change the site or these terms. When we change the terms, we post the new version here and change the date
          at the top. If you keep using the site after that, the new terms apply.
        </P>
      ),
    },
    {
      id: "disputes",
      title: "Problems and disputes",
      body: (
        <>
          <P>
            If you have a problem with the site, tell us through the <A href="/contact">contact form</A> first. Most problems
            can be fixed that way.
          </P>
          {/* [CONFIRM: governing law and venue] GOVERNING_LAW is null until counsel gives the wording. */}
          {GOVERNING_LAW ? <P>{GOVERNING_LAW}</P> : null}
        </>
      ),
    },
    {
      id: "contact",
      title: "Contact us",
      body: <LegalContact />,
    },
  ];
}
