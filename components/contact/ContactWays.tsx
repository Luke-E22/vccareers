import { Briefcase, Flag, GraduationCap, LogIn, Mail, ShieldCheck } from "lucide-react";
import { ResourceRow } from "@/components/ui/ResourceRow";
import { MAILING_ADDRESS, PUBLIC_CONTACT_EMAIL } from "@/components/legal/entity";

/**
 * "Other ways to reach us" on /contact: only ways that exist in this build. The public email and
 * mailing address show once they are confirmed in components/legal/entity.ts; until then they
 * are left out rather than made up. [CONFIRM: public contact email and mailing address]
 */
export function ContactWays({ headingId = "contact-ways-title" }: { headingId?: string }) {
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <h2 id={headingId} className="type-h2 text-ink">
          Other ways to reach us
        </h2>
        <p className="type-body text-ink-muted">Some requests have their own place on the site.</p>
      </div>
      <ul className="m-0 flex list-none flex-col gap-4 p-0">
        <li>
          <ResourceRow
            href="/about/schools"
            icon={GraduationCap}
            title="Bring VC Careers to your school"
            meta="For schools · a form for counselors and districts"
            action="Visit"
            titleAs="h3"
          />
        </li>
        <li>
          <ResourceRow
            href="/join#claim"
            icon={Briefcase}
            variant="accent"
            title="Claim your listing or join"
            meta="Join · for employers"
            action="Visit"
            titleAs="h3"
          />
        </li>
        <li>
          <ResourceRow
            href="/sign-in"
            icon={LogIn}
            title="Edit your listing and posts"
            meta="Sign in · for members"
            action="Visit"
            titleAs="h3"
          />
        </li>
        <li>
          <ResourceRow
            href="/news"
            icon={Flag}
            variant="highlight"
            title="Report a news post"
            meta="News · use Report on the post itself"
            action="Visit"
            titleAs="h3"
          />
        </li>
        <li>
          <ResourceRow
            href="/privacy#your-rights"
            icon={ShieldCheck}
            title="See your privacy rights"
            meta="Privacy policy · what we keep and how to ask"
            action="Visit"
            titleAs="h3"
          />
        </li>
        {PUBLIC_CONTACT_EMAIL ? (
          <li>
            <ResourceRow
              href={`mailto:${PUBLIC_CONTACT_EMAIL}`}
              icon={Mail}
              title={PUBLIC_CONTACT_EMAIL}
              meta="Email"
              action="Write"
              titleAs="h3"
            />
          </li>
        ) : null}
      </ul>
      {MAILING_ADDRESS ? (
        <div className="flex flex-col gap-2">
          <h3 className="type-h4 text-ink">By mail</h3>
          <address className="type-body not-italic text-ink">
            {MAILING_ADDRESS.map((line) => (
              <span key={line} className="block">
                {line}
              </span>
            ))}
          </address>
        </div>
      ) : null}
    </section>
  );
}
