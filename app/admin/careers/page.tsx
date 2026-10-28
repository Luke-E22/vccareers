import type { Metadata } from "next";
import Link from "next/link";
import { Info } from "lucide-react";
import { AdminPage, AdminSection } from "@/components/admin/AdminPage";
import { AdminTable, RowHeader, Td, Th } from "@/components/admin/AdminTable";
import { Pager } from "@/components/admin/Pager";
import { ActionButton } from "@/components/admin/ops/ActionButton";
import { EmptyState } from "@/components/admin/ops/EmptyState";
import { opsNote, type OpsNote } from "@/components/admin/ops/notes";
import { SegmentedLinks } from "@/components/admin/ops/SegmentedLinks";
import { Notice } from "@/components/dashboard/Notice";
import { buttonClasses } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { Field } from "@/components/ui/Field";
import { Tag } from "@/components/ui/Tag";
import { DEMO_WRITE_ERROR } from "@/lib/auth/config";
import { isDemo, requireAdmin } from "@/lib/auth/session";
import {
  getCareersReview,
  parseCareersReviewQuery,
  REVIEW_PAGE_SIZE,
  type CareersReviewQuery,
  type ReviewDecision,
} from "@/lib/data/admin-ops";
import { getCareerTypes } from "@/lib/data/careers";
import { govClassHref } from "@/lib/data/gov-types";
import { opsServiceDb } from "@/lib/admin/ops-db";
import { pageMetadata } from "@/lib/seo/metadata";
import { reviewGovItemAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Admin: public careers review",
  description: "Review the proposed job ladder steps and career type links in the City and County careers catalog.",
  path: "/admin/careers",
  noindex: true,
});

const NOTES: Record<string, OpsNote> = {
  approved: { tone: "success", text: "Approved. It left the review list." },
  rejected: { tone: "success", text: "Rejected. It no longer shows on the public pages." },
};

const BASIS_LABEL: Record<string, string> = {
  title_pattern: "Inferred from job titles and pay",
  minimum_qualifications: "Official minimum qualifications",
  distinguishing_characteristics: "Official class description",
  career_path: "Official career path",
};

function href(q: CareersReviewQuery, patch: Partial<CareersReviewQuery>): string {
  const next = { ...q, ...patch };
  const params = new URLSearchParams();
  if (next.view === "links") params.set("view", "links");
  if (next.agency) params.set("agency", next.agency);
  if (next.page > 1) params.set("page", String(next.page));
  const s = params.toString();
  return s ? `/admin/careers?${s}` : "/admin/careers";
}

function ReviewForm({ id, q, context, readOnly }: { id: string | null; q: CareersReviewQuery; context: string; readOnly: boolean }) {
  const buttons: { decision: ReviewDecision; label: string; variant: "secondary" | "ghost" }[] = [
    { decision: "approved", label: "Approve", variant: "secondary" },
    { decision: "rejected", label: "Reject", variant: "ghost" },
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {buttons.map((b) => (
        <form key={b.decision} action={reviewGovItemAction}>
          <input type="hidden" name="id" value={id ?? ""} />
          <input type="hidden" name="decision" value={b.decision} />
          <input type="hidden" name="view" value={q.view} />
          {q.agency ? <input type="hidden" name="agency" value={q.agency} /> : null}
          <input type="hidden" name="page" value={String(q.page)} />
          <ActionButton label={b.label} context={context} variant={b.variant} disabled={readOnly || !id} />
        </form>
      ))}
    </div>
  );
}

/**
 * Public careers review (docs/public-careers/README.md rule 5): the ladder steps inferred from job
 * titles and pay, and the keyword links from job classes to career types, wait here until a
 * person approves or rejects each. Approving never upgrades a step: a title_pattern step stays
 * "inferred" on the class pages; only a step whose basis is the official minimum qualifications
 * may later be called part of the official ladder (ladderStepLabel). Seed mode reads
 * data/public/<agency>/series.json and is read-only.
 */
export default async function AdminCareersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const params = await searchParams;
  const parsed = parseCareersReviewQuery(params);
  // Null in demo mode: the demo admin never reads with the service role.
  const db = opsServiceDb(admin);
  const demo = isDemo();
  const readOnly = demo || !db;
  const careerTypes = await getCareerTypes();
  const review = await getCareersReview(db, parsed, new Map(careerTypes.map((c) => [c.slug, c.title])));
  const q: CareersReviewQuery = { view: review.view, agency: review.agency, page: review.page };
  const note = opsNote(params.note, NOTES);
  const agencyName = review.agencies.find((a) => a.slug === review.agency)?.name ?? null;
  const total = review.view === "edges" ? review.edgeTotal : review.linkTotal;

  return (
    <AdminPage
      title="Public careers review"
      id="admin-careers-title"
      intro="The City and County catalog proposes job ladder steps from job titles and pay, and links job classes to career types by keyword. Each waits here for a person to approve or reject it."
    >
      {note ? <Notice tone={note.tone}>{note.text}</Notice> : null}
      {review.mode === "seed" ? (
        <Notice tone="info" live={false}>
          {demo ? `${DEMO_WRITE_ERROR} ` : ""}This list is read from the catalog files in data/public. Approving and rejecting need the database.
        </Notice>
      ) : readOnly ? (
        <Notice tone="info" live={false}>
          {DEMO_WRITE_ERROR}
        </Notice>
      ) : null}
      <Callout
        variant="brand"
        icon={Info}
        headingLevel={2}
        title="Approved does not mean official"
        body="Approving a step says a person checked it. Steps inferred from job titles and pay stay labeled inferred on the class pages, even when approved. Only a step based on an agency's official minimum qualifications may be called part of its official ladder."
      />

      <AdminSection
        title={review.view === "edges" ? "Ladder steps to review" : "Career type links to review"}
        id="careers-list"
        intro={`${total.toLocaleString("en-US")} waiting${agencyName ? ` at ${agencyName}` : " across every agency"}.`}
      >
        <SegmentedLinks
          label="What to review"
          items={[
            { href: href(q, { view: "edges", page: 1 }), label: `Ladder steps (${review.edgeTotal.toLocaleString("en-US")})`, current: review.view === "edges" },
            { href: href(q, { view: "links", page: 1 }), label: `Career type links (${review.linkTotal.toLocaleString("en-US")})`, current: review.view === "links" },
          ]}
        />
        <form method="get" action="/admin/careers" className="flex flex-col gap-4 md:flex-row md:items-end" aria-label="Filter by agency">
          {review.view === "links" ? <input type="hidden" name="view" value="links" /> : null}
          <Field
            as="select"
            label="Agency"
            name="agency"
            defaultValue={review.agency ?? ""}
            options={[{ value: "", label: "Every agency" }, ...review.agencies.map((a) => ({ value: a.slug, label: a.name }))]}
            className="md:w-80"
          />
          <button type="submit" className={buttonClasses({ variant: "secondary" })}>
            Show
          </button>
        </form>

        {review.view === "edges" ? (
          review.edges.length === 0 ? (
            <EmptyState title="Nothing to review">Every proposed ladder step{agencyName ? ` at ${agencyName}` : ""} has been reviewed.</EmptyState>
          ) : (
            <AdminTable id="careers-edges" caption={`Proposed ladder steps, page ${review.page} of ${review.pageCount}`} captionHidden>
              <thead>
                <tr>
                  <Th>Step</Th>
                  <Th>Agency</Th>
                  <Th>Basis</Th>
                  <Th className="text-right">Confidence</Th>
                  <Th>Actions</Th>
                </tr>
              </thead>
              <tbody>
                {review.edges.map((e) => (
                  <tr key={`${e.agencySlug}/${e.from.key}/${e.to.key}`}>
                    <RowHeader>
                      <Link className="vcc-link inline-flex min-h-11 items-center" href={govClassHref(e.agencySlug, e.from.slug)}>
                        {e.from.title}
                      </Link>
                      <span className="text-ink-muted"> leads to </span>
                      <Link className="vcc-link inline-flex min-h-11 items-center" href={govClassHref(e.agencySlug, e.to.slug)}>
                        {e.to.title}
                      </Link>
                      {e.heldForReview ? (
                        <span className="mt-2 flex flex-wrap items-center gap-2">
                          <Tag variant="accent" size="sm">
                            Held for review
                          </Tag>
                          {e.reviewNote ? <span className="text-ink-muted">{e.reviewNote}</span> : null}
                        </span>
                      ) : null}
                    </RowHeader>
                    <Td>{e.agencyName}</Td>
                    <Td>
                      {BASIS_LABEL[e.basisSection] ?? e.basisSection}
                      {e.reason ? <span className="block text-ink-muted">{e.reason}</span> : null}
                    </Td>
                    <Td className="text-right tabular-nums">{Math.round(e.confidence * 100)}%</Td>
                    <Td>
                      <ReviewForm id={e.id} q={q} context={`${e.from.title} to ${e.to.title}`} readOnly={readOnly} />
                    </Td>
                  </tr>
                ))}
              </tbody>
            </AdminTable>
          )
        ) : review.links.length === 0 ? (
          <EmptyState title="Nothing to review">Every career type link{agencyName ? ` at ${agencyName}` : ""} has been reviewed.</EmptyState>
        ) : (
          <AdminTable id="careers-links" caption={`Unreviewed career type links, page ${review.page} of ${review.pageCount}`} captionHidden>
            <thead>
              <tr>
                <Th>Job class</Th>
                <Th>Career type</Th>
                <Th>Agency</Th>
                <Th>Matched by</Th>
                <Th>Actions</Th>
              </tr>
            </thead>
            <tbody>
              {review.links.map((l) => (
                <tr key={`${l.agencySlug}/${l.jobClass.key}/${l.careerTypeSlug}`}>
                  <RowHeader>
                    <Link className="vcc-link inline-flex min-h-11 items-center" href={govClassHref(l.agencySlug, l.jobClass.slug)}>
                      {l.jobClass.title}
                    </Link>
                  </RowHeader>
                  <Td>
                    {l.careerTypeTitle ? (
                      <Link className="vcc-link inline-flex min-h-11 items-center" href={`/quiz/careers/${l.careerTypeSlug}`}>
                        {l.careerTypeTitle}
                      </Link>
                    ) : (
                      <>
                        {l.careerTypeSlug}
                        <span className="block text-ink-muted">Not a published career type yet</span>
                      </>
                    )}
                  </Td>
                  <Td>{l.agencyName}</Td>
                  <Td>
                    {l.matchBasis === "keyword" ? "Keyword" : l.matchBasis === "official" ? "Official text" : "By hand"}
                    {l.rule ? <span className="block text-ink-muted">Rule: {l.rule}</span> : null}
                  </Td>
                  <Td>
                    <ReviewForm id={l.id} q={q} context={`${l.jobClass.title} as ${l.careerTypeTitle ?? l.careerTypeSlug}`} readOnly={readOnly} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </AdminTable>
        )}
        <Pager page={review.page} perPage={REVIEW_PAGE_SIZE} total={total} href={(page) => href(q, { page })} label="Pages" />
      </AdminSection>
    </AdminPage>
  );
}
