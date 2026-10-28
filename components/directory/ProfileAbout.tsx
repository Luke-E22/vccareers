import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import type { EmployerProfile } from "@/lib/data/types";
import { ProfileDescription } from "./ProfileDescription";
import { httpUrl, isMemberProfile } from "./ProfileHeader";

/**
 * The profile's About band. Members: their description (markdown), or the summary until they
 * write one. Basic listings: the summary from the employer sweep, with where the listing came from.
 */
export function ProfileAbout({ employer }: { employer: EmployerProfile }) {
  const member = isMemberProfile(employer);
  const description = member ? employer.description?.trim() : null;
  const summary = employer.summary?.trim() || null;
  const sourceUrl = httpUrl(employer.source_url);

  return (
    <Band tone="warm" aria-labelledby="about-heading">
      <SectionHeader as="h2" id="about-heading" title="About" eyebrow={employer.name} />
      {description ? (
        <ProfileDescription markdown={description} />
      ) : summary ? (
        <p className="type-body-lg max-w-measure text-ink">{summary}</p>
      ) : (
        <p className="type-body-lg max-w-measure text-ink-muted">
          {member
            ? `${employer.name} has not added a description yet.`
            : "No summary yet. Work here? Claim this listing to add one."}
        </p>
      )}
      {!member && employer.source ? (
        <p className="type-body-sm mt-6 max-w-measure text-ink-muted">
          {"Listing source: "}
          {sourceUrl ? (
            <a href={sourceUrl} rel="nofollow" className="text-link underline underline-offset-2 hover:no-underline">
              {employer.source}
            </a>
          ) : (
            employer.source
          )}
        </p>
      ) : null}
    </Band>
  );
}
