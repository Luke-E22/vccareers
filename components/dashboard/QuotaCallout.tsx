import { CalendarClock } from "lucide-react";
import type { ReactNode } from "react";
import { Callout } from "@/components/ui/Callout";

/**
 * The composer and Posts Callout (brand patterns.md "News"): brand-tint, the posts left this
 * period as the title ("1 of 1 post left this month") and one sentence on what publishing does.
 */
export function QuotaCallout({ title, body, actions, headingLevel = 2 }: { title: string; body: string; actions?: ReactNode; headingLevel?: 2 | 3 }) {
  return <Callout variant="brand" icon={CalendarClock} title={title} body={body} actions={actions} headingLevel={headingLevel} data-testid="quota-callout" />;
}
