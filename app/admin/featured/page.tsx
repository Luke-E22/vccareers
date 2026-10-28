import type { Metadata } from "next";
import Link from "next/link";
import { AdminForm } from "@/components/admin/AdminForm";
import { AdminPage, AdminSection } from "@/components/admin/AdminPage";
import { AdminTable, Empty, RowHeader, Td, Th } from "@/components/admin/AdminTable";
import { buttonClasses } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Tag } from "@/components/ui/Tag";
import { employersHref } from "@/lib/admin/employer-filters";
import { formatAdminDate, plural } from "@/lib/admin/format";
import { FEATURED_STATUS_LABELS, HELD_PLACEMENT_NOTE, type AdminPlacement } from "@/lib/admin/types";
import { requireAdmin } from "@/lib/auth/session";
import { listAdminPlacements, listFeaturableEmployers } from "@/lib/data/admin-employers";
import { pageMetadata } from "@/lib/seo/metadata";
import { addPlacementAction, updatePlacementAction } from "./actions";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Admin: featured placements",
  description: "Featured employer placements in quiz results: add one, pause or resume it, change its weight, or end it.",
  path: "/admin/featured",
  noindex: true,
});

const PATH = "/admin/featured";

function source(p: AdminPlacement): string {
  if (p.stripeSubscriptionItemId) return `Stripe, item ${p.stripeSubscriptionItemId}`;
  // The founding partner's row is made by the seed with notes "Founding partner".
  // [CONFIRM: Curri featured placement term and whether it is billed (SPEC 9.3, 15 item 2)]
  return "Admin-made, not billed through Stripe";
}

function RowActions({ p }: { p: AdminPlacement }) {
  const name = p.employerName ?? "this employer";
  const hidden = (intent: string) => (
    <>
      <input type="hidden" name="placement_id" value={p.id} />
      <input type="hidden" name="intent" value={intent} />
    </>
  );
  return (
    <div className="flex min-w-64 flex-col gap-3">
      <div className="flex flex-wrap gap-3">
        {p.status === "active" ? (
          <AdminForm action={updatePlacementAction} submitLabel="Pause" pendingLabel="Pausing" variant="secondary" label={`Pause ${name}'s placement`} focusMessage={false}>
            {hidden("pause")}
          </AdminForm>
        ) : (
          <AdminForm action={updatePlacementAction} submitLabel="Resume" pendingLabel="Resuming" variant="secondary" label={`Resume ${name}'s placement`} focusMessage={false}>
            {hidden("resume")}
          </AdminForm>
        )}
        {p.status !== "ended" ? (
          <AdminForm action={updatePlacementAction} submitLabel="End" pendingLabel="Ending" variant="ghost" label={`End ${name}'s placement`} focusMessage={false}>
            {hidden("end")}
          </AdminForm>
        ) : null}
      </div>
      <AdminForm
        action={updatePlacementAction}
        submitLabel="Save weight"
        variant="secondary"
        layout="inline"
        label={`Change ${name}'s weight`}
        focusMessage={false}
      >
        {hidden("weight")}
        <Field type="number" label="Weight" name="weight" defaultValue={p.weight} min={1} max={100} step={1} inputMode="numeric" className="w-28" />
      </AdminForm>
    </div>
  );
}

/**
 * /admin/featured (SPEC 9.2, 10.5): every placement with its employer, status, weight, dates and
 * notes; pause, resume, end, change weight; add an admin-made placement for a member. Placements
 * bought in Stripe arrive through the webhook; the webhook never overrides a pause.
 */
export default async function AdminFeaturedPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const rawFind = (await searchParams).find;
  const find = (Array.isArray(rawFind) ? rawFind[0] : rawFind)?.trim().slice(0, 100) ?? "";
  const [placements, candidates] = await Promise.all([listAdminPlacements(admin), listFeaturableEmployers(admin, find)]);
  const active = placements.filter((p) => p.status === "active").length;

  return (
    <AdminPage
      title="Featured placements"
      id="admin-featured-title"
      intro="A featured employer shows first among the employers in quiz results, labeled Featured employer, only when it hires for one of the taker's top five career types. When several fit, weight sets how often each one shows."
      action={
        <Link href="/about/featured" className={buttonClasses({ variant: "ghost" })}>
          See the public disclosure
        </Link>
      }
    >
      <p className="type-h4 m-0" role="status">
        {placements.length === 0 ? "No placements yet." : `${plural(placements.length, "placement")}, ${active} active`}
      </p>

      {placements.length > 0 ? (
        <AdminTable caption="Placement list" id="featured-table" captionHidden>
          <thead>
            <tr>
              <Th>Employer</Th>
              <Th>Status</Th>
              <Th>Weight</Th>
              <Th>Starts</Th>
              <Th>Ends</Th>
              <Th>Notes</Th>
              <Th>Source</Th>
              <Th>Actions</Th>
            </tr>
          </thead>
          <tbody>
            {placements.map((p) => (
              <tr key={p.id}>
                <RowHeader>
                  {p.employerSlug ? (
                    <Link className="vcc-link inline-flex min-h-11 items-center" href={employersHref({ q: p.employerSlug }, { edit: p.employerSlug, hash: "edit-panel" })}>
                      {p.employerName ?? p.employerSlug}
                    </Link>
                  ) : (
                    <Empty>Listing removed</Empty>
                  )}
                  {p.employerStatus && p.employerStatus !== "member" ? (
                    <span className="block text-ink-muted">Not a member, so it does not show</span>
                  ) : null}
                </RowHeader>
                <Td>
                  <Tag size="sm" variant={p.status === "active" ? "success" : p.status === "paused" ? "highlight" : "muted"}>
                    {FEATURED_STATUS_LABELS[p.status]}
                  </Tag>
                </Td>
                <Td>{p.weight}</Td>
                <Td className="whitespace-nowrap">{formatAdminDate(p.startsAt) ?? <Empty>Not set</Empty>}</Td>
                <Td className="whitespace-nowrap">{formatAdminDate(p.endsAt) ?? <Empty>No end date</Empty>}</Td>
                <Td className="min-w-40">
                  {p.notes === HELD_PLACEMENT_NOTE ? "Held until the listing claim is approved (see Claims)" : (p.notes ?? <Empty />)}
                </Td>
                <Td className="min-w-40">
                  {p.stripeSubscriptionItemId ? source(p) : <Tag size="sm" variant="muted">Admin-made</Tag>}
                  {p.stripeSubscriptionItemId ? null : <span className="mt-1 block text-ink-muted">{source(p)}</span>}
                </Td>
                <Td>
                  <RowActions p={p} />
                </Td>
              </tr>
            ))}
          </tbody>
        </AdminTable>
      ) : null}

      <AdminSection
        title="Add a placement"
        id="add-placement-title"
        intro="For a placement agreed outside Stripe, like the founding partner's. Placements bought in Stripe arrive by themselves. Only members can be featured."
      >
        <form method="get" action={PATH} role="search" aria-label="Find a member employer" className="flex max-w-measure flex-wrap items-end gap-3">
          <Field label="Find a member" name="find" defaultValue={find} autoComplete="off" maxLength={100} className="min-w-56 flex-1" />
          <button type="submit" className={buttonClasses({ variant: "secondary" })}>
            Find
          </button>
          {find ? (
            <Link href={PATH} className={buttonClasses({ variant: "ghost" })}>
              Show all members
            </Link>
          ) : null}
        </form>
        {candidates.length === 0 ? (
          <p className="type-body m-0">{find ? `No member matches "${find}".` : "No member listings yet."}</p>
        ) : (
          <AdminForm action={addPlacementAction} submitLabel="Add placement" pendingLabel="Adding" label="Add a placement" className="max-w-measure">
            <Field
              as="select"
              label="Employer"
              name="employer_id"
              required
              placeholder="Choose a member"
              options={candidates.map((c) => ({ value: c.id, label: c.name }))}
              help={`${plural(candidates.length, "member")}${find ? ` matching "${find}"` : ""}.`}
            />
            <Field type="number" label="Weight" name="weight" defaultValue={1} min={1} max={100} step={1} inputMode="numeric" required help="1 is the usual. A weight of 2 shows twice as often as 1 when both fit." />
            <Field label="Notes" name="notes" maxLength={200} help="Keep it plain: notes can appear on the public disclosure page." />
            <Field type="date" label="Ends on" name="ends_on" help="Leave blank for no end date." />
          </AdminForm>
        )}
      </AdminSection>
    </AdminPage>
  );
}
