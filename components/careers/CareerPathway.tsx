import { Pathway, PathwayStep, type PathwayMeta } from "@/components/ui/PathwayStep";
import type { PathwayStep as PathwayStepData } from "@/lib/data/types";

/** Meta Tags for a step: its duration and its cost, as written in the data. Missing ones are left out. */
export function stepMeta(step: Pick<PathwayStepData, "duration_text" | "cost_text">): PathwayMeta[] {
  const meta: PathwayMeta[] = [];
  if (step.duration_text?.trim()) meta.push(step.duration_text.trim());
  if (step.cost_text?.trim()) meta.push(step.cost_text.trim());
  return meta;
}

/** Normalizes a URL for comparison (no trailing slash, no hash, lowercase host). */
function sameUrl(a: string | null, b: string | null): boolean {
  if (!a || !b) return false;
  const norm = (u: string) => {
    try {
      const url = new URL(u);
      return `${url.protocol}//${url.host.toLowerCase()}${url.pathname.replace(/\/+$/, "")}${url.search}`;
    } catch {
      return u.replace(/\/+$/, "");
    }
  };
  return norm(a) === norm(b);
}

export interface StepLinks {
  /** The institution's name and home page, when the step has an institution with a URL. */
  institution: { name: string; href: string } | null;
  /** The program or requirement page for this step, when it differs from the institution's page. */
  details: string | null;
  /** The institution's name when it has no URL to link. */
  institutionName: string | null;
}

export function stepLinks(step: Pick<PathwayStepData, "url" | "institution">): StepLinks {
  const inst = step.institution;
  const institution = inst?.url ? { name: inst.name, href: inst.url } : null;
  const details = step.url && !sameUrl(step.url, inst?.url ?? null) ? step.url : null;
  return { institution, details, institutionName: inst && !inst.url ? inst.name : null };
}

function StepBody({ step }: { step: PathwayStepData }) {
  const links = stepLinks(step);
  const hasLinks = links.institution || links.details || links.institutionName;
  return (
    <>
      {step.body}
      {hasLinks ? (
        // A block span keeps the links inside the step's one paragraph (PathwayStep renders body in a <p>).
        <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {links.institution ? (
            <a href={links.institution.href} className="vcc-link inline-flex min-h-11 items-center">
              {links.institution.name}
            </a>
          ) : null}
          {links.institutionName ? <span className="inline-flex min-h-11 items-center">{links.institutionName}</span> : null}
          {links.details ? (
            <a href={links.details} className="vcc-link inline-flex min-h-11 items-center">
              {/* The whitespace text node separates the words in the accessible name inside the inline-flex box. */}
              More details{" "}
              <span className="sr-only">{`about step ${step.position}`}</span>
            </a>
          ) : null}
        </span>
      ) : null}
    </>
  );
}

export type CareerPathwayProps = {
  steps: readonly PathwayStepData[];
  /** Id of the band heading that names the list. */
  labelledBy: string;
};

/**
 * "How to get there": every pathway step in order on the rail, each with its title, body, Tags for
 * duration and cost, the institution name linked to its site, and a link to the program page.
 */
export function CareerPathway({ steps, labelledBy }: CareerPathwayProps) {
  const ordered = [...steps].sort((a, b) => a.position - b.position);
  return (
    <Pathway aria-labelledby={labelledBy} className="max-w-measure">
      {ordered.map((step, i) => {
        const links = stepLinks(step);
        const hasBody = Boolean(step.body?.trim() || links.institution || links.details || links.institutionName);
        return (
          <PathwayStep
            key={`${step.position}-${step.title}`}
            number={i + 1}
            title={step.title}
            body={hasBody ? <StepBody step={{ ...step, position: i + 1 }} /> : undefined}
            meta={stepMeta(step)}
          />
        );
      })}
    </Pathway>
  );
}
