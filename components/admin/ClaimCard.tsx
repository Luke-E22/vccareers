import { AdminForm, type AdminAction } from "./AdminForm";
import { AdminTable, Empty, RowHeader, Td, Th } from "./AdminTable";
import { Tag } from "@/components/ui/Tag";
import { formatAdminDate, formatAdminDateTime, plural } from "@/lib/admin/format";
import { stripeCustomerUrl } from "@/lib/admin/stripe-links";
import { EMPLOYER_STATUS_LABELS, MEMBERSHIP_STATUS_LABELS, type AdminMembership, type ClaimRequest } from "@/lib/admin/types";
import { checkClaimDomain } from "@/lib/billing/claims";
import { tierInfo } from "@/lib/billing/tiers";

export interface ClaimCardProps {
  claim: ClaimRequest;
  /** Position in the queue, for unique ids. */
  index: number;
  approveAction: AdminAction;
  rejectAction: AdminAction;
  /** STRIPE_SECRET_KEY, only to pick the test or live dashboard for links. Never rendered. */
  /** The Stripe key is a test key (dashboard links go under /test). Never the key itself. */
  stripeTestMode: boolean;
  /** Stripe is configured, so a rejection cancels the subscriptions there too. */
  stripeConnected: boolean;
}

/*
 * One request in the claim queue (/admin/claims): the listing, the requester, how their email
 * domain compares with the listing's, the listing's memberships, and the Approve and Reject forms.
 * A server component; the forms are AdminForm client components.
 */

const LIVE = new Set<AdminMembership["status"]>(["active", "trialing", "past_due"]);
/** A membership started within this long before the request is treated as the request's purchase. */
const PURCHASE_WINDOW_MS = 10 * 60 * 1000;

export function domainLine(claim: ClaimRequest): string {
  const check = checkClaimDomain(claim.requesterEmail, claim.emailDomain ?? claim.website);
  if (check.match) return `Matches the listing's domain, ${check.employerDomain}.`;
  switch (check.reason) {
    case "no_email_domain":
      return "No email address on file.";
    case "no_employer_domain":
      return "The listing has no website domain to check against.";
    case "free_mail":
      return `${check.emailDomain} is a free mail provider, so it proves nothing about the employer.`;
    case "shared_site":
      return `The listing's website is on a shared site (${check.employerDomain}), so a domain match proves nothing.`;
    default:
      return `${check.emailDomain} is not the listing's domain, ${check.employerDomain}.`;
  }
}

function heldReason(claim: ClaimRequest): string {
  if (claim.employerStatus === "hidden") return "the listing is hidden";
  if (claim.claimPending) return "another claim was already waiting on the listing";
  if (claim.employerStatus === "member") return "the listing already has a member";
  return "it needed a hand review";
}

export function isRequestPurchase(m: AdminMembership, claim: ClaimRequest): boolean {
  if (!LIVE.has(m.status)) return false;
  if (!m.createdAt || !claim.requestedAt) return claim.kind === "pending";
  return Date.parse(m.createdAt) >= Date.parse(claim.requestedAt) - PURCHASE_WINDOW_MS;
}

function MembershipRows({ claim, id, stripeTestMode }: { claim: ClaimRequest; id: string; stripeTestMode: boolean }) {
  if (claim.memberships.length === 0) return <p className="type-body m-0 text-ink-muted">No memberships on this listing.</p>;
  return (
    <AdminTable caption={`Memberships on ${claim.employerName}`} id={id}>
      <thead>
        <tr>
          <Th>Tier</Th>
          <Th>Status</Th>
          <Th>Started</Th>
          <Th>Period ends</Th>
          <Th>Stripe</Th>
        </tr>
      </thead>
      <tbody>
        {claim.memberships.map((m) => {
          const url = stripeCustomerUrl(m.stripeCustomerId, stripeTestMode);
          return (
            <tr key={m.id}>
              <RowHeader>{tierInfo(m.tier).name}</RowHeader>
              <Td>{MEMBERSHIP_STATUS_LABELS[m.status]}</Td>
              <Td>{formatAdminDate(m.createdAt) ?? <Empty />}</Td>
              <Td>{formatAdminDate(m.currentPeriodEnd) ?? <Empty />}</Td>
              <Td>
                {url ? (
                  <a className="vcc-link inline-flex min-h-11 items-center" href={url} target="_blank" rel="noreferrer">
                    Open customer<span className="sr-only"> in Stripe (opens in a new tab)</span>
                  </a>
                ) : (
                  <Empty>Admin-made</Empty>
                )}
              </Td>
            </tr>
          );
        })}
      </tbody>
    </AdminTable>
  );
}

export function ClaimCard({ claim, index, approveAction, rejectAction, stripeTestMode, stripeConnected }: ClaimCardProps) {
  const titleId = `claim-${index}-title`;
  const requester = claim.requesterEmail ?? "an address we do not have";
  const live = claim.memberships.filter((m) => LIVE.has(m.status));
  return (
    <article aria-labelledby={titleId} className="flex flex-col gap-5 rounded-lg border border-line p-4 md:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id={titleId} className="type-h3 m-0">
            {claim.employerName}
          </h2>
          <p className="type-body-sm m-0 text-ink-muted">
            {claim.employerSlug} · {EMPLOYER_STATUS_LABELS[claim.employerStatus]} listing{claim.published ? "" : ", unpublished"}
          </p>
        </div>
        <Tag size="sm" variant={claim.kind === "pending" ? "highlight" : "accent"}>
          {claim.kind === "pending" ? "Claim waiting" : "Purchase held"}
        </Tag>
      </div>

      <dl className="type-body m-0 grid gap-x-6 gap-y-3 md:grid-cols-[max-content_1fr]">
        <dt className="type-label">Requested by</dt>
        <dd className="m-0 break-all">{requester}</dd>
        <dt className="type-label">Email domain</dt>
        <dd className="m-0">{domainLine(claim)}</dd>
        <dt className="type-label">Requested</dt>
        <dd className="m-0">{formatAdminDateTime(claim.requestedAt) ?? "Date not recorded"}</dd>
        <dt className="type-label">What it means</dt>
        <dd className="m-0">
          {claim.kind === "pending"
            ? "Their email domain did not match. They can sign in and draft news, but they cannot change the listing, and their posts stay off the site until you decide."
            : `We held this purchase because ${heldReason(claim)}. They cannot open the listing until you approve.`}
        </dd>
        <dt className="type-label">Team</dt>
        <dd className="m-0">{claim.otherTeamMembers > 0 ? `${plural(claim.otherTeamMembers, "other member")} can already edit this listing.` : "Nobody else manages this listing."}</dd>
      </dl>

      <MembershipRows claim={claim} id={`claim-${index}-memberships`} stripeTestMode={stripeTestMode} />

      <div className="grid gap-6 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <h3 className="type-h4 m-0">Approve</h3>
          {claim.userId ? (
            <AdminForm action={approveAction} submitLabel="Approve claim" pendingLabel="Approving" label={`Approve ${requester} for ${claim.employerName}`}>
              <input type="hidden" name="employer_id" value={claim.employerId} />
              <input type="hidden" name="user_id" value={claim.userId} />
              <p className="type-body-sm m-0 text-ink-muted">
                The listing becomes a claimed member listing, {requester} becomes its owner, and placements held for the claim start running. We email them.
              </p>
              {claim.otherTeamMembers > 0 || (claim.claimPending && claim.kind === "held") ? (
                <label className="type-body flex min-h-11 cursor-pointer items-center gap-3">
                  <input type="checkbox" name="remove_others" className="size-5 shrink-0 cursor-pointer rounded-sm accent-brand" />
                  <span>Remove everyone else on the listing&rsquo;s team (the listing changed hands)</span>
                </label>
              ) : null}
            </AdminForm>
          ) : (
            <p className="type-body m-0">No account is attached to this claim, so it can only be rejected.</p>
          )}
        </div>
        <div className="flex flex-col gap-3">
          <h3 className="type-h4 m-0">Reject</h3>
          <AdminForm action={rejectAction} submitLabel="Reject claim" pendingLabel="Rejecting" variant="secondary" label={`Reject ${requester} for ${claim.employerName}`}>
            <input type="hidden" name="employer_id" value={claim.employerId} />
            <input type="hidden" name="user_id" value={claim.userId ?? ""} />
            <p className="type-body-sm m-0 text-ink-muted">
              They leave the listing, which keeps its status. {claim.kind === "pending" ? "Posts they wrote while waiting are hidden. " : ""}We email them.
            </p>
            {live.length > 0 ? (
              <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
                <legend className="type-label mb-1 p-0">End these memberships</legend>
                {live.map((m) => (
                  <label key={m.id} className="type-body flex min-h-11 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      name="end_membership"
                      value={m.id}
                      defaultChecked={isRequestPurchase(m, claim)}
                      className="size-5 shrink-0 cursor-pointer rounded-sm accent-brand"
                    />
                    <span>
                      {tierInfo(m.tier).name}, {MEMBERSHIP_STATUS_LABELS[m.status].toLowerCase()}, started {formatAdminDate(m.createdAt) ?? "on a date not recorded"}
                    </span>
                  </label>
                ))}
                <p className="type-body-sm m-0 text-ink-muted">
                  {stripeConnected ? "We end them here and cancel them in Stripe. " : "We end them here. Cancel them in Stripe yourself. "}
                  Nothing is refunded automatically: refund in Stripe if the refund policy says to.
                </p>
              </fieldset>
            ) : null}
          </AdminForm>
        </div>
      </div>
    </article>
  );
}
