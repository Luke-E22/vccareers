import { BookOpen, Briefcase } from "lucide-react";
import { OutboundClicks } from "@/components/analytics/OutboundClicks";
import { ResourceRow } from "@/components/ui/ResourceRow";
import { agencyInSentence, sentenceStart } from "./format";

export type OfficialLinksProps = {
  agencyName: string;
  title: string;
  classSpecUrl: string | null;
  /** Null hides the openings row (no link, or an elected or single-incumbent office). */
  openingsUrl: string | null;
  /** The employer value outbound_click carries: the agency's directory slug, else the agency slug. */
  analyticsEmployer: string;
};

/** "governmentjobs.com" from a URL, so a reader sees which site the link opens. */
export function hostOf(url: string): string | null {
  try {
    return new URL(url).host.replace(/^www\./, "");
  } catch {
    return null;
  }
}

function siteMeta(lead: string, url: string): string {
  const host = hostOf(url);
  return `${lead}${host ? ` · ${host}` : ""}`;
}

/**
 * "Official links": the official job description and current openings, each labeled as the agency's
 * own site. These are plain links built in the catalog; the site never fetches them. The spec link is
 * a keyword search of the agency's job descriptions, not the description itself, so the row says
 * "Find" and "Search" (review finding 15). County payroll titles are often abbreviated, so a search
 * can come back empty. [CONFIRM: build County spec links from the class code?]
 */
export function OfficialLinks({ agencyName, title, classSpecUrl, openingsUrl, analyticsEmployer }: OfficialLinksProps) {
  return (
    <OutboundClicks employer={analyticsEmployer}>
      <ul className="flex max-w-measure flex-col gap-3" data-testid="official-links">
        {classSpecUrl ? (
          <li>
            <ResourceRow
              href={classSpecUrl}
              icon={BookOpen}
              title="Find the official job description"
              meta={siteMeta(`Search ${agencyName}'s job descriptions for ${title}`, classSpecUrl)}
              action="Search"
              titleAs="h3"
            />
          </li>
        ) : (
          <li className="type-body text-ink">
            {`${sentenceStart(agencyInSentence(agencyName))} does not post its job descriptions online. Ask its HR office for the description of ${title}.`}
          </li>
        )}
        {openingsUrl ? (
          <li>
            <ResourceRow
              href={openingsUrl}
              icon={Briefcase}
              variant="accent"
              title="Current openings"
              meta={siteMeta(`${agencyName} job board`, openingsUrl)}
              action="Visit"
              titleAs="h3"
            />
          </li>
        ) : null}
      </ul>
    </OutboundClicks>
  );
}
