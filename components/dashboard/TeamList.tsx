import { Tag } from "@/components/ui/Tag";
import type { TeamMember } from "@/lib/data/dashboard";
import { formatDay } from "@/app/dashboard/_lib/dates";

/**
 * The employer's team. Only the signed-in user's email is known to the page (teammates' emails live
 * in Supabase Auth), so other rows show role and dates.
 */
export function TeamList({ members, self }: { members: readonly TeamMember[]; self: { id: string; email: string } }) {
  const sorted = [...members].sort((a, b) => Number(b.userId === self.id) - Number(a.userId === self.id));
  return (
    <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Team members">
      {sorted.map((m) => {
        const you = m.userId === self.id;
        const invited = formatDay(m.invitedAt);
        const accepted = formatDay(m.acceptedAt);
        return (
          <li key={m.userId} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border-thin border-line bg-surface-raised px-4 py-3">
            <span className="type-body font-semibold break-all">{you ? `${self.email} (you)` : m.role === "owner" ? "Account owner" : "Editor"}</span>
            <Tag variant={m.role === "owner" ? "brand" : "default"} size="sm">
              {m.role === "owner" ? "Owner" : "Editor"}
            </Tag>
            {!you ? (
              <span className="type-body-sm text-ink-muted">
                {m.acceptedAt ? (accepted ? `Joined ${accepted}` : "Joined") : invited ? `Invited ${invited}, not accepted yet` : "Invited, not accepted yet"}
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
