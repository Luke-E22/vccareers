import type { ReactNode } from "react";
import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { Notice } from "./Notice";
import { PostRules } from "./PostRules";
import { QuotaCallout } from "./QuotaCallout";

export interface ComposerPageProps {
  employerName: string;
  title: string;
  intro: string;
  quota: { title: string; body: string };
  demoMessage: string | null;
  children: ReactNode;
  after?: ReactNode;
}

/**
 * The composer's page frame (brand patterns.md "News" composer): the quota Callout and the posting
 * rule first, then the form. On wide screens the Callout and rule sit in a column on the right.
 */
export function ComposerPage({ employerName, title, intro, quota, demoMessage, children, after }: ComposerPageProps) {
  return (
    <Band tone="surface" aria-labelledby="composer-title" containerClassName="flex flex-col gap-8">
      <div>
        <Button href="/dashboard#posts" variant="ghost" size="sm">
          Back to dashboard
        </Button>
      </div>
      <SectionHeader as="h1" id="composer-title" eyebrow={employerName} title={title} intro={intro} flush />
      {demoMessage ? (
        <Notice tone="info" live={false}>
          {demoMessage}
        </Notice>
      ) : null}
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <div className="flex flex-col gap-6 lg:col-start-2 lg:row-start-1">
          <QuotaCallout title={quota.title} body={quota.body} headingLevel={2} />
          <PostRules />
        </div>
        <div className="flex min-w-0 max-w-measure flex-col gap-8 lg:col-start-1 lg:row-start-1">
          {children}
          {after}
        </div>
      </div>
    </Band>
  );
}
