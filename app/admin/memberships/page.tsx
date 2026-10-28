import type { Metadata } from "next";
import Link from "next/link";
import { AdminPage } from "@/components/admin/AdminPage";
import { AdminTable, Empty, RowHeader, Td, Th } from "@/components/admin/AdminTable";
import { Notice } from "@/components/dashboard/Notice";
import { buttonClasses } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Tag } from "@/components/ui/Tag";
import { employersHref } from "@/lib/admin/employer-filters";
import { formatAdminDate, plural } from "@/lib/admin/format";
import { isStripeTestKey, stripeCustomerUrl } from "@/lib/admin/stripe-links";
import { MEMBERSHIP_STATUSES, MEMBERSHIP_STATUS_LABELS, type MembershipStatus } from "@/lib/admin/types";
import { requireAdmin } from "@/lib/auth/session";
import { tierInfo } from "@/lib/billing/tiers";
import { listAdminMemberships } from "@/lib/data/admin-employers";
import { env } from "@/lib/env";
import { pageMetadata } from "@/lib/seo/metadata";

export const dynamic = "force-dynamic";

export const metadata: Metadata = pageMetadata({
  title: "Admin: memberships",
  description: "Every membership with its tier, status, period end, grace and cancel dates, and a link to the customer in Stripe.",
  path: "/admin/memberships",
  noindex: true,
});

const PATH = "/admin/memberships";

function parseStatus(value: string | string[] | undefined): MembershipStatus | null {
  const v = (Array.isArray(value) ? value[0] : value)?.trim().toLowerCase();
  return v && (MEMBERSHIP_STATUSES as readonly string[]).includes(v) ? (v as MembershipStatus) : null;
}

/**
 * /admin/memberships (SPEC 10.5): status as the Stripe webhooks last wrote it, with a link to the
 * customer in the Stripe dashboard (test mode while the key is sk_test_). Read-only: billing changes
 * happen in Stripe and come back through the webhook.
 */
export default async function AdminMembershipsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const status = parseStatus((await searchParams).status);
  const memberships = await listAdminMemberships(admin, { status });
  const testMode = isStripeTestKey(env.STRIPE_SECRET_KEY);

  return (
    <AdminPage
      title="Memberships"
      id="admin-memberships-title"
      intro="Status comes from Stripe through the webhook. Change cards, tiers and cancellations in Stripe, not here."
    >
      {testMode ? (
        <Notice tone="info" live={false}>
          Stripe is in test mode: the links open the test dashboard.
        </Notice>
      ) : null}
      <form method="get" action={PATH} role="search" aria-label="Filter memberships" className="flex flex-wrap items-end gap-3">
        <Field
          as="select"
          label="Status"
          name="status"
          defaultValue={status ?? ""}
          options={[{ value: "", label: "All statuses" }, ...MEMBERSHIP_STATUSES.map((s) => ({ value: s, label: MEMBERSHIP_STATUS_LABELS[s] }))]}
          className="min-w-56"
        />
        <button type="submit" className={buttonClasses({ variant: "secondary" })}>
          Apply filter
        </button>
        {status ? (
          <Link href={PATH} className={buttonClasses({ variant: "ghost" })}>
            Clear filter
          </Link>
        ) : null}
      </form>

      <p className="type-h4 m-0" role="status">
        {memberships.length === 0
          ? `No memberships${status ? ` with status ${MEMBERSHIP_STATUS_LABELS[status].toLowerCase()}` : ""}.`
          : `${plural(memberships.length, "membership")}${status ? ` with status ${MEMBERSHIP_STATUS_LABELS[status].toLowerCase()}` : ""}, newest first`}
      </p>

      {memberships.length > 0 ? (
        <AdminTable caption="Membership list" id="memberships-table" captionHidden>
          <thead>
            <tr>
              <Th>Employer</Th>
              <Th>Tier</Th>
              <Th>Status</Th>
              <Th>Period ends</Th>
              <Th>Grace until</Th>
              <Th>Cancels on</Th>
              <Th>Stripe</Th>
            </tr>
          </thead>
          <tbody>
            {memberships.map((m) => {
              const url = stripeCustomerUrl(m.stripeCustomerId, testMode);
              return (
                <tr key={m.id}>
                  <RowHeader>
                    {m.employerSlug ? (
                      <Link className="vcc-link inline-flex min-h-11 items-center" href={employersHref({ q: m.employerSlug }, { edit: m.employerSlug, hash: "edit-panel" })}>
                        {m.employerName ?? m.employerSlug}
                      </Link>
                    ) : (
                      <Empty>Listing removed</Empty>
                    )}
                  </RowHeader>
                  <Td>{tierInfo(m.tier).name}</Td>
                  <Td>
                    <Tag size="sm" variant={m.status === "active" || m.status === "trialing" ? "success" : m.status === "past_due" ? "highlight" : "muted"}>
                      {MEMBERSHIP_STATUS_LABELS[m.status]}
                    </Tag>
                  </Td>
                  <Td className="whitespace-nowrap">{formatAdminDate(m.currentPeriodEnd) ?? <Empty />}</Td>
                  <Td className="whitespace-nowrap">{formatAdminDate(m.graceUntil) ?? <Empty />}</Td>
                  <Td className="whitespace-nowrap">{formatAdminDate(m.cancelAt) ?? <Empty />}</Td>
                  <Td>
                    {url ? (
                      <a className="vcc-link inline-flex min-h-11 items-center whitespace-nowrap" href={url} target="_blank" rel="noreferrer">
                        Open customer<span className="sr-only"> for {m.employerName ?? "this membership"} in Stripe (opens in a new tab)</span>
                      </a>
                    ) : (
                      <span className="text-ink-muted">Admin-made, no Stripe customer. Gets no renewal reminders.</span>
                    )}
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </AdminTable>
      ) : null}
    </AdminPage>
  );
}
