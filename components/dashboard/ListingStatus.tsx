import { CircleCheck, Clock, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Tag } from "@/components/ui/Tag";
import type { DashboardEmployer } from "@/app/dashboard/_lib/context";

/**
 * Listing status (SPEC 10.4): published or not, member status, and a pending claim. Every Tag
 * carries words; the icons are decorative. An unpublished listing links to the welcome page,
 * where onboarding has Publish listing (SPEC 10.2 step 4): employer users have no grant on
 * employers.published, so the edit page cannot publish.
 */
export function ListingStatus({ employer, role = "owner" }: { employer: DashboardEmployer; role?: "owner" | "editor" }) {
  const visible = employer.published && employer.status !== "hidden";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2" aria-label="Listing status" role="group">
        {visible ? (
          <Tag variant="success" icon={CircleCheck}>
            Published
          </Tag>
        ) : (
          <Tag variant="muted" icon={EyeOff}>
            {employer.status === "hidden" ? "Hidden by VC Careers" : "Not public yet"}
          </Tag>
        )}
        {employer.status === "member" ? <Tag variant="brand">Member</Tag> : null}
        {employer.status === "lapsed" ? <Tag variant="default">Membership lapsed</Tag> : null}
        {employer.status === "basic" ? <Tag variant="default">Basic listing</Tag> : null}
        {employer.claimPending ? (
          <Tag variant="accent" icon={Clock}>
            Claim pending
          </Tag>
        ) : null}
      </div>
      {employer.claimPending ? (
        <p className="type-body m-0 max-w-measure text-ink-muted">
          We&rsquo;re confirming that you work at {employer.name}, because your email address is not on the company&rsquo;s web
          domain. This usually takes one business day. Until then you can draft and publish news, which shows once we confirm.
          You can change the listing after that.
        </p>
      ) : null}
      {!employer.published && employer.status !== "hidden" && !employer.claimPending ? (
        <div className="flex flex-col gap-3">
          <p className="type-body m-0 max-w-measure text-ink-muted">
            Your listing is not in the directory yet. Add your summary, cities and career types, then publish it.
            {role === "owner" ? null : " Your account owner publishes it."}
          </p>
          {role === "owner" ? (
            <div>
              <Button href="/join/welcome" variant="primary">
                Finish and publish your listing
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {employer.status === "lapsed" ? (
        <p className="type-body m-0 max-w-measure text-ink-muted">
          Your listing shows as a basic listing and your posts are hidden until you renew.
        </p>
      ) : null}
    </div>
  );
}
