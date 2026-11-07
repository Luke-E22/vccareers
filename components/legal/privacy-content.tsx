import { A, Code, Definitions, H3, Li, P, Ul } from "./Prose";
import { MAILING_ADDRESS, OPERATOR_NAME, PUBLIC_CONTACT_EMAIL } from "./entity";
import type { LegalSection } from "./LegalPage";

/*
 * The Privacy policy (SPEC 13.6), in plain words at a 9th-grade level. Every statement describes
 * what this build does; the code each part rests on is named in the comment above it. Anything the
 * code cannot prove carries a [CONFIRM] here and in PROGRESS.md.
 *
 * [CONFIRM: attorney review before launch (SPEC 13.6, 15 item 3)]
 */

export interface PrivacyOptions {
  /** env.FEATURED_IN_SCHOOL_SESSIONS (SPEC 9.5): the featured card's rule in school sessions. */
  featuredInSchoolSessions: boolean;
  /**
   * The analytics provider this build runs (components/analytics/config.ts analyticsConfig()), or
   * null when none is configured: the page names only what actually runs.
   */
  analytics: "plausible" | null;
}

export const PRIVACY_PATH = "/privacy";

export function privacySections({ featuredInSchoolSessions, analytics }: PrivacyOptions): LegalSection[] {
  return [
    {
      id: "short-version",
      title: "The short version",
      body: (
        <Ul>
          <Li>You can take the quiz with no account, no email and no name. We do not save anything that tells us who you are.</Li>
          <Li>We do not sell or share your personal information, and the site has no ad trackers.</Li>
          <Li>
            Employers who pay us can show up as a Featured employer. That card is always labeled, and it shows only when the
            employer hires for one of your top career types.
          </Li>
          <Li>If you give us your email, for the newsletter or a message, we use it only for that.</Li>
          <Li>You can ask to see, correct or delete what we have about you through the contact form.</Li>
        </Ul>
      ),
    },
    {
      // lib/data/quiz-sessions.ts, the quiz_sessions table, lib/quiz/session-id.ts, lib/quiz/featured.ts
      id: "quiz",
      title: "If you take the quiz",
      body: (
        <>
          <P>You do not need an account. We never ask for your name, email, age or school.</P>
          <H3>What we save when you finish</H3>
          <P>When you answer the last question, we save one quiz session. It holds:</P>
          <Ul>
            <Li>your answers to the 40 questions, and the scores we work out from them</Li>
            <Li>the career types in your results</Li>
            <Li>the employers we showed you, including a Featured employer if there was one</Li>
            <Li>the school code, if you came from a school link</Li>
            <Li>the part of the county you picked, and what you said you do now (for example, in high school or working)</Li>
            <Li>the quiz version and the date and time</Li>
          </Ul>
          <H3>What we do not save</H3>
          <P>
            We do not save your name, your email, your IP address (the internet address of your device), or anything about
            your device or browser. A quiz session is not linked to you or to any other session.
          </P>
          <H3>Your results link</H3>
          <P>
            Your results page has its own link. Anyone who has the link can open your results, so share it only with people
            you choose. Results pages are kept out of search engines.
          </P>
          <P>
            Sometimes we cannot save a session, for example on a test copy of the site. Then your answers are packed into the
            results link itself, and we store nothing.
          </P>
          <H3>How we choose the employers you see</H3>
          <P>
            Your results show employers that hire for your top career types. If you picked a part of the county, employers
            with sites there come first.
          </P>
          <P>
            One card may be a Featured employer: an employer that pays us. It is always labeled &ldquo;Featured
            employer,&rdquo; it shows only when that employer hires for one of your top five career types, and a results
            page never has more than one. We pick it using your top career types only. When more than one featured employer
            fits, they take turns. <A href="/about/featured">How featured results work</A>.
          </P>
          <P>
            When your results show an employer, we add one to that employer&apos;s count of appearances. The count is a
            number. It says nothing about you.
          </P>
        </>
      ),
    },
    {
      // app/s/[schoolCode]/handler.ts, lib/quiz/school-code.ts (vcc_school, 90 days), SPEC 7 school_codes, 9.5
      id: "school-codes",
      title: "School links and school codes",
      body: (
        <>
          <P>
            A school can give its students a link that starts with venturacountycareers.com/s/ and ends with a short code for the school.
            The code names a school, never a student.
          </P>
          <P>
            When you open a school link, we save the school code in a cookie on your device for 90 days, so a quiz you take
            there counts for that school. Your saved quiz session then carries the school code. The quiz start screen shows
            the school&apos;s name, with a link to clear it.
          </P>
          {/* [CONFIRM: whether and how per-school totals are shared with schools, districts, the County or VCOE] */}
          <P>
            We use school codes to count quizzes for each school and to see the most common career types there. We look at
            totals only, never at one student&apos;s results.
          </P>
          {/* [CONFIRM: attorney review of SPEC 9.5 (FEATURED_IN_SCHOOL_SESSIONS) before /about/schools goes live] */}
          <P>
            {featuredInSchoolSessions
              ? "Quizzes taken through a school link follow the same Featured employer rules as any other quiz."
              : "In quizzes taken through a school link, a Featured employer card shows only when it is the one featured employer that fits your top career types."}
          </P>
        </>
      ),
    },
    {
      // SPEC 2 (high school students 14 to 18), 9.4, 9.5, 13.6
      id: "students",
      title: "Students under 18 and children under 13",
      body: (
        <>
          <P>
            VC Careers is built for high school students and older, and many people who take the quiz are under 18. That is
            why the quiz asks for nothing that identifies you, and why every paid card is labeled.
          </P>
          {/* [CONFIRM: attorney review of the COPPA posture: no age gate on the newsletter or the contact form] */}
          <P>
            We do not knowingly collect personal information from children under 13. If you are under 13, please do not sign
            up for the newsletter or send us a message. Ask a parent, guardian or teacher to write to us instead. If we learn
            that we have personal information from a child under 13, we will delete it.
          </P>
          {/* [CONFIRM: attorney review of the SOPIPA posture for school use (SPEC 9.5)] */}
          <P>When a school uses VC Careers:</P>
          <Ul>
            <Li>We do not sell student information.</Li>
            <Li>We share it only with the companies that run the site for us.</Li>
            <Li>We do not use it for ads from ad networks.</Li>
            <Li>We do not build profiles of students.</Li>
          </Ul>
          <P>
            Parents, guardians and schools can ask us about any of this through the{" "}
            <A href="/contact?topic=privacy">contact form</A>.
          </P>
        </>
      ),
    },
    {
      // app/newsletter/actions.ts, lib/newsletter.ts (7-day link), the subscribers table
      id: "newsletter",
      title: "The newsletter",
      body: (
        <>
          <P>The newsletter sign-up is on quiz results pages, and it is optional. If you sign up, we save:</P>
          <Ul>
            <Li>your email address</Li>
            <Li>the group you picked, if any: high school, college, early career, parent or counselor, or employer</Li>
            <Li>where you signed up and when you agreed</Li>
          </Ul>
          <P>
            We then email you a link to confirm. You are not signed up until you open it, and the link stops working after 7
            days. Your sign-up is not linked to your quiz results.
          </P>
          {/* [CONFIRM: add a one-click unsubscribe link to every newsletter email before the first send] */}
          <P>
            We use your address only to send VC Careers news. To stop getting it, ask us through the{" "}
            <A href="/contact">contact form</A>. If you unsubscribe, we keep a note of it so we do not email you again.
          </P>
        </>
      ),
    },
    {
      // app/contact/actions.ts (contact_messages, admin notice), school_inquiries (the /about/schools form)
      id: "forms",
      title: "Messages and forms you send us",
      body: (
        <>
          <P>
            When you use the contact form or the form for schools, we save what you send: your name, your email, your
            organization if you give one, your role on the school form, your message and the topic you picked. We also email
            a copy to the person at {OPERATOR_NAME} who answers messages.
          </P>
          <P>We use it to answer you and to follow up on what you asked. Please do not send passwords, card numbers or other private details.</P>
        </>
      ),
    },
    {
      // lib/auth (magic links, employer_users), app/dashboard/_lib/invite.ts, employers outreach fields (admin only),
      // lib/billing (Stripe ids on memberships), employer_events and employer_stats_daily
      id: "employers",
      title: "Employers and their teams",
      body: (
        <>
          <H3>Accounts</H3>
          <P>
            Employers sign in with a link we email to them. There are no passwords. We keep your email address, the listing
            you manage, and whether you are its owner or an editor. When an owner invites an editor, we keep the editor&apos;s
            email address to send the invitation.
          </P>
          {/* [CONFIRM: what Supabase Auth's audit log keeps (it can include the IP address) and for how long] */}
          <P>Our sign-in provider keeps its own record of each sign-in, which can include the internet address you signed in from.</P>
          <H3>Listings and news posts</H3>
          <P>What you put in your listing and your news posts is public. We show it on {OPERATOR_NAME} and in quiz results.</P>
          {/* [CONFIRM: outreach contacts come from public pages (SPEC 11); attorney review of notice to those contacts] */}
          <P>
            Basic listings come from public sources, like an employer&apos;s website or a chamber of commerce directory. To
            reach employers about joining, we may also keep a business contact&apos;s name, job title, work email and work
            phone, with notes on when we were in touch. Only the people who run {OPERATOR_NAME} can see these.
          </P>
          <H3>Payments</H3>
          <P>
            Payments go through Stripe. Stripe collects and holds your card details; we never see or store card numbers. We
            keep what Stripe tells us about your membership: your Stripe customer and subscription numbers, your tier, its
            status and its dates. Stripe&apos;s own <A href="https://stripe.com/privacy">privacy policy</A> covers what it
            keeps.
          </P>
          <H3>Stats</H3>
          <P>
            Members see counts for their listing: profile views, appearances in quiz results, featured appearances, clicks to
            their site and post views. Each count is a number with a date. We never tell an employer who looked or who took
            the quiz.
          </P>
        </>
      ),
    },
    {
      // lib/analytics.ts (SPEC 13.4 events, scrubbed by components/analytics/scrub.ts),
      // components/analytics/config.ts (Plausible only when configured, production only),
      // quiz_starts_daily (admin migration), employer_events
      id: "analytics",
      title: "Analytics and counts",
      body: (
        <>
          {/* [CONFIRM: analytics choice (SPEC 15 item 6): Plausible recommended on Netlify; check Plausible's current data policy (plausible.io/data-policy) before launch] */}
          {analytics === "plausible" ? (
            <>
              <P>
                We use Plausible Analytics to see how the site is used. It does not use cookies, and it does not keep
                anything on your device that could follow you from one day to the next. It sees things like the page you
                are on, the site you came from, your kind of device and browser, and roughly where you are (country, region
                and city, worked out from your internet address). It uses your internet address to tell visits apart for
                one day and does not store the address.
              </P>
              <P>
                Before a page address is sent, we take out saved quiz result codes, email addresses and search words, and
                keep only our own page settings, like a filter or a school code. Nothing is sent from the employer
                dashboard or the admin pages.
              </P>
              <P>
                We also send it a short list of events, such as &ldquo;quiz started&rdquo; or &ldquo;filter used.&rdquo; The
                details of an event are things like a career type&apos;s short name, a yes or no, or a count. A search sends
                how long it was and how many results it found, not what you typed. Events never include your answers, your
                name, your email or anything you write.
              </P>
            </>
          ) : (
            <P>
              We do not use an analytics service on this site right now. If we add one, it will be one that does not use
              cookies, and we will name it here.
            </P>
          )}
          <P>
            We also count how many quizzes are started each day, and for which school code when there is one. That count is a
            number and nothing else.
          </P>
        </>
      ),
    },
    {
      // lib/quiz/school-code.ts, components/quiz/progress-storage.ts, lib/auth/config.ts (vcc_employer, 30 days),
      // components/join/CheckoutCompleteEvent.tsx, Supabase SSR auth cookies
      id: "cookies",
      title: "Cookies and browser storage",
      body: (
        <>
          <P>We do not use advertising or tracking cookies. This is everything the site stores in your browser:</P>
          <Definitions
            items={[
              {
                term: (
                  <>
                    <Code>vcc_school</Code> cookie
                  </>
                ),
                details:
                  "The school code from a school link, set when you open one. It lasts 90 days, or until you clear it on the quiz start screen.",
              },
              {
                term: (
                  <>
                    <Code>vcc-quiz-v1</Code> session storage
                  </>
                ),
                details:
                  "Your answers and your place while you take the quiz, so a refresh does not lose them. It is cleared when you finish or close the tab.",
              },
              {
                term: (
                  <>
                    <Code>vcc_employer</Code> cookie
                  </>
                ),
                details: "Only for employers who sign in. It holds the number 1, so the header can show the Dashboard link. It lasts 30 days or until you sign out.",
              },
              {
                term: "Sign-in cookies",
                // [CONFIRM: Supabase auth cookie names and lifetime]
                details: "Only for employers and the people who run the site. They keep you signed in, and our sign-in provider, Supabase, sets them. They end when you sign out.",
              },
              {
                term: (
                  <>
                    <Code>vcc-checkout-complete</Code> session storage
                  </>
                ),
                details: "Only for employers right after they pay, so a reload does not count a purchase twice. It is cleared when you close the tab.",
              },
            ]}
          />
          <P>Stripe&apos;s checkout and billing pages are on Stripe&apos;s own site, and Stripe sets its own cookies there.</P>
        </>
      ),
    },
    {
      // Hosting on Netlify (Luke, 2026-10-28; SPEC 5 said Vercel), Supabase, Stripe, Resend, the
      // analytics provider when configured, lib/rate-limit.ts (HMAC of the IP)
      id: "sharing",
      title: "Who else sees your information",
      body: (
        <>
          <P>
            We do not sell your personal information, and we do not share it for advertising. We use a few companies to run
            the site, and they handle information only to do that work for us:
          </P>
          {/* [CONFIRM: email provider (SPEC 15 item 5)] */}
          <Ul>
            <Li>Netlify hosts the website.</Li>
            {analytics === "plausible" ? <Li>Plausible counts visits to the site for us, without cookies.</Li> : null}
            <Li>Supabase hosts our database and runs employer sign-in.</Li>
            <Li>Stripe handles payments for memberships.</Li>
            <Li>Resend sends our emails.</Li>
          </Ul>
          {/* [CONFIRM: what Netlify and Supabase keep in their request logs, and for how long] */}
          <P>
            Like any web host, Netlify and Supabase see the internet address of each visit while they serve it. Our own code
            does not save it.
          </P>
          <P>
            To stop spam, our forms count how often they are sent from one place. We turn the internet address into a
            scrambled code first, so the count never holds the address itself.
          </P>
          {/* [CONFIRM: wording for disclosures the law requires] */}
          <P>
            Listings, news posts and the employer details on them are public. We may also give out information when the law
            requires it.
          </P>
        </>
      ),
    },
    {
      id: "retention",
      title: "How long we keep it",
      body: (
        <>
          {/* [CONFIRM: retention periods for quiz sessions, messages, subscribers, employer records and event counts] */}
          <P>We have not set fixed time limits yet. Until we do, this is what happens:</P>
          <Ul>
            <Li>Saved quiz sessions stay, so your results link keeps working.</Li>
            <Li>Messages and school forms stay, so we can answer and follow up.</Li>
            <Li>Newsletter sign-ups stay until you ask us to take you off the list.</Li>
            <Li>Employer accounts, listings and membership records stay while you are listed or a member. Stripe keeps its own payment records.</Li>
            <Li>Spam counters hold only a scrambled code, a time window and a count.</Li>
          </Ul>
          <P>
            You can ask us to delete your information at any time. See <A href="#your-rights">your rights</A>.
          </P>
        </>
      ),
    },
    {
      // SPEC 13.6 "CCPA request route via /contact"; components/contact (privacy topic)
      id: "your-rights",
      title: "Your rights and how to use them",
      body: (
        <>
          {/* [CONFIRM: whether the CCPA applies to VC Careers (its thresholds), and attorney review of this list] */}
          <P>If you live in California, the California Consumer Privacy Act (CCPA) gives you the right to:</P>
          <Ul>
            <Li>know what personal information we have about you and how we use it</Li>
            <Li>get a copy of it</Li>
            <Li>correct it if it is wrong</Li>
            <Li>have it deleted</Li>
            <Li>tell us not to sell or share it (we do not sell or share it anyway)</Li>
            <Li>be treated the same if you use any of these rights</Li>
          </Ul>
          {/* [CONFIRM: how requests are verified, authorized agent rules, and the deadline for answering] */}
          <P>
            To use them, open the <A href="/contact?topic=privacy">contact form</A> and choose Privacy request. Tell us what
            you want, and we will reply to the email you give. To protect you, we may ask you to confirm the request from the
            email address we have on file. Someone else can ask for you if you give them written permission.
          </P>
          {/* [CONFIRM: the steps for deleting a quiz session by its id] */}
          <P>
            We cannot tell which saved quiz results are yours, because we do not know who took the quiz. If you want saved
            results deleted, send us the results link.
          </P>
        </>
      ),
    },
    {
      // supabase/migrations RLS: service-role-only tables; get_quiz_session(id) for one result by id
      id: "security",
      title: "How we protect it",
      body: (
        <>
          <P>
            Our database lets the public read only public things, like listings and career pages, plus a saved quiz result to
            anyone who has its link. Quiz sessions, messages, sign-ups and outreach notes can be read only by our own server
            code and the people who run {OPERATOR_NAME}.
          </P>
          <P>No system is perfect, so we keep as little about you as we can.</P>
        </>
      ),
    },
    {
      id: "changes",
      title: "Changes to this policy",
      body: (
        // [CONFIRM: how members and subscribers are told about a material change]
        <P>If we change this policy, we will post the new version here and change the date at the top.</P>
      ),
    },
    {
      id: "contact",
      title: "Contact us",
      body: <LegalContact topic="privacy" />,
    },
  ];
}

/**
 * The closing "Contact us" text the three legal pages share: the contact form, plus the public
 * email and mailing address once they are confirmed (components/legal/entity.ts).
 */
export function LegalContact({ topic }: { topic?: "privacy" | "employers" | "general" }) {
  const href = topic ? `/contact?topic=${topic}` : "/contact";
  return (
    <>
      <P>
        {OPERATOR_NAME} runs venturacountycareers.com. For questions about this page, use the <A href={href}>contact form</A>
        {topic === "privacy" ? " and choose Privacy request." : "."}
      </P>
      {PUBLIC_CONTACT_EMAIL ? (
        <P>
          Email: <A href={`mailto:${PUBLIC_CONTACT_EMAIL}`}>{PUBLIC_CONTACT_EMAIL}</A>
        </P>
      ) : null}
      {MAILING_ADDRESS ? (
        <address className="type-body not-italic text-ink">
          {MAILING_ADDRESS.map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
        </address>
      ) : null}
    </>
  );
}
