import Link from "next/link";
import { Pathway, PathwayStep } from "@/components/ui/PathwayStep";
import type { GovLadderStep } from "@/lib/data/gov-types";
import { GOV_COPY, agencyInSentence, edgeBasisLabel, sentenceStart } from "./format";
import { JobTitle, jobRowMeta } from "./GovJobList";

/** The step title as a link, with the Proposed Tag when the step's pay is from a proposed schedule (review finding 6). */
function StepTitle({ step }: { step: GovLadderStep }) {
  return (
    <Link href={step.class.href} className="vcc-link inline-flex min-h-11 flex-wrap items-center gap-x-1">
      <JobTitle job={step.class} />
    </Link>
  );
}

/**
 * The line under every ladder: check the official description, with the class spec link when the
 * agency posts one. The link is a keyword search of the agency's job descriptions, so it says so
 * (review finding 15). [CONFIRM: build County spec links from the class code?]
 */
export function CheckSpecLine({
  classSpecUrl,
  title,
  agencyName,
  testId = "check-spec",
}: {
  classSpecUrl: string | null;
  title: string;
  agencyName: string;
  testId?: string;
}) {
  return (
    <p className="type-body-sm max-w-measure text-ink-muted" data-testid={testId}>
      {GOV_COPY.ladderCheckSpec}{" "}
      {classSpecUrl ? (
        <a href={classSpecUrl} className="vcc-link inline-flex min-h-11 items-center">
          {`Search the official job descriptions for ${title}`}
          <span className="sr-only">{` (${agencyName} job site)`}</span>
        </a>
      ) : (
        <span>{`${sentenceStart(agencyInSentence(agencyName))} does not post its job descriptions online, so ask its HR office.`}</span>
      )}
    </p>
  );
}

/**
 * Steps grouped by depth, in the order given: one rail step per depth. Two classes at the same depth
 * are alternatives ("A or B"), so they share a step rather than reading as a chain.
 */
export function groupByDepth(steps: readonly GovLadderStep[]): GovLadderStep[][] {
  const groups: GovLadderStep[][] = [];
  for (const step of steps) {
    const last = groups[groups.length - 1];
    if (last && last[0]!.depth === step.depth) last.push(step);
    else groups.push([step]);
  }
  return groups;
}

function Steps({ steps }: { steps: readonly GovLadderStep[] }) {
  return groupByDepth(steps).map((group, i) => {
    const labels = [...new Set(group.map((s) => edgeBasisLabel(s.edge)))];
    return (
      <PathwayStep
        key={group.map((s) => s.class.slug).join("+")}
        number={i + 1}
        title={
          group.length === 1 ? (
            <StepTitle step={group[0]!} />
          ) : (
            group.map((s, j) => (
              <span key={s.class.slug}>
                {j > 0 ? " or " : null}
                <StepTitle step={s} />
              </span>
            ))
          )
        }
        body={group.length === 1 ? jobRowMeta(group[0]!.class, { showAgency: false }) : group.map((s) => `${s.class.title}: ${jobRowMeta(s.class, { showAgency: false })}.`).join(" ")}
        meta={labels.map((label) => ({ label, tone: "muted" as const }))}
      />
    );
  });
}

export type LadderBelowProps = {
  title: string;
  agencyName: string;
  /** Lower classes that lead here, nearest first (GovLadder.below). */
  steps: readonly GovLadderStep[];
  classSpecUrl: string | null;
  labelledBy: string;
};

/**
 * "How to get here": the lower jobs that lead to this one, lowest first, then this job as the current
 * step. Every step says how it was derived (rule 5); today that is always "Typical progression,
 * inferred from job titles and pay".
 */
export function LadderBelow({ title, agencyName, steps, classSpecUrl, labelledBy }: LadderBelowProps) {
  const ordered = [...steps].sort((a, b) => b.depth - a.depth);
  return (
    <div className="flex flex-col gap-6">
      {ordered.length > 0 ? (
        <div data-testid="ladder-below">
          <Pathway aria-labelledby={labelledBy} className="max-w-measure">
            <Steps steps={ordered} />
            <PathwayStep number={groupByDepth(ordered).length + 1} title={title} body="This job." state="current" />
          </Pathway>
        </div>
      ) : (
        <p className="type-body max-w-measure text-ink" data-testid="ladder-below-empty">
          {`We did not find a lower job in the same family at ${agencyInSentence(agencyName)}.`}
        </p>
      )}
      <CheckSpecLine classSpecUrl={classSpecUrl} title={title} agencyName={agencyName} />
    </div>
  );
}

export type LadderAboveProps = {
  title: string;
  agencyName: string;
  classSpecUrl: string | null;
  /** Higher classes this one leads to, nearest first (GovLadder.above). */
  steps: readonly GovLadderStep[];
  labelledBy: string;
};

/**
 * "Where it leads": the jobs this one leads to, nearest first, each labeled with how it was derived,
 * with the same check line under it (review finding 16).
 */
export function LadderAbove({ title, agencyName, classSpecUrl, steps, labelledBy }: LadderAboveProps) {
  if (steps.length === 0) {
    return (
      <p className="type-body max-w-measure text-ink" data-testid="ladder-above-empty">
        {`We did not find a higher job in the same family at ${agencyInSentence(agencyName)}.`}
      </p>
    );
  }
  const ordered = [...steps].sort((a, b) => a.depth - b.depth);
  return (
    <div className="flex flex-col gap-6">
      <div data-testid="ladder-above">
        <Pathway aria-labelledby={labelledBy} className="max-w-measure">
          <Steps steps={ordered} />
        </Pathway>
      </div>
      <CheckSpecLine classSpecUrl={classSpecUrl} title={title} agencyName={agencyName} testId="check-spec-above" />
    </div>
  );
}
