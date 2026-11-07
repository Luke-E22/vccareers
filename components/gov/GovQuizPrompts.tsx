import Link from "next/link";
import { Lightbulb } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";

/*
 * The quiz on the City and County landing (audit Q5 and G2): the County's pages are long, and a
 * student who does not know what to search for has nowhere to start. The copy repeats only what the
 * quiz is (SPEC 8: 40 questions, about six minutes, no account) and that the search takes it from
 * there. Both are brand, never accent: the header's `Take the quiz` is the page's one accent Button.
 */

/** A text link under the search bar, for someone who does not know what to type yet. */
export function GovQuizLink() {
  return (
    <p className="type-body text-ink-muted" data-testid="gov-quiz-link">
      {"Not sure what you'd like to do? "}
      <Link href="/quiz" className="inline-flex min-h-11 items-center text-link underline underline-offset-2 hover:no-underline">
        Take the 6-minute quiz first
      </Link>
    </p>
  );
}

/** A brand Callout after the "Good first jobs" cards. */
export function GovQuizCallout({ className }: { className?: string }) {
  return (
    <Callout
      variant="brand"
      icon={Lightbulb}
      title="Not sure which of these fits you?"
      body="Take the free career quiz: 40 quick questions, about 6 minutes, no account. Then search here for jobs on your top career types."
      actions={
        <Button href="/quiz" variant="primary">
          Take the quiz
        </Button>
      }
      className={className}
      data-testid="gov-quiz-callout"
    />
  );
}
