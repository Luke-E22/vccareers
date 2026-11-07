import { Band, type BandTone } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";
import { Pathway, PathwayStep } from "@/components/ui/PathwayStep";

/**
 * The three steps, as plain copy. The quiz length and time come from the quiz itself (SPEC 8: 40
 * questions, about six minutes, no account); results show three career types.
 */
export const HOW_IT_WORKS_STEPS = [
  {
    title: "Take the quiz",
    body: "Answer 40 quick questions about what you like to do and how you like to work.",
    meta: ["About 6 minutes", "No account"],
  },
  {
    title: "See your career types",
    body: "Get three kinds of work that fit you, with the training each one takes and the pay where it is published.",
    meta: ["3 career types", "Free"],
  },
  {
    title: "Meet the employers hiring for them",
    body: "See which Ventura County employers hire for your career types, and visit their profiles and news.",
    meta: ["Local employers"],
  },
] as const;

/**
 * Home band 2 (brand patterns.md "Home" 2): three PathwaySteps as columns. Every step is `upcoming`:
 * the current-step accent circle would be a second loud accent on the page. Under the steps, a
 * primary (brand, not accent) `Take the quiz`, so a phone reader who scrolled past the hero can act
 * here (audit Q5); the hero keeps the page's one accent Button.
 */
export function HowItWorks({ tone }: { tone: BandTone }) {
  return (
    <Band tone={tone} id="how-it-works" aria-labelledby="how-it-works-title">
      <SectionHeader
        id="how-it-works-title"
        eyebrow="How it works"
        title="From a quiz to local employers in three steps"
      />
      <Pathway layout="columns" aria-labelledby="how-it-works-title">
        {HOW_IT_WORKS_STEPS.map((step, i) => (
          <PathwayStep key={step.title} number={i + 1} title={step.title} body={step.body} meta={step.meta} />
        ))}
      </Pathway>
      <div className="mt-8 md:mt-10">
        <Button href="/quiz" variant="primary">
          Take the quiz
        </Button>
      </div>
    </Band>
  );
}
