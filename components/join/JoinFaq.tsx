import Link from "next/link";
import type { ReactNode } from "react";
import { addOnTierList } from "./join-model";

interface FaqItem {
  question: string;
  answer: ReactNode;
}

const link = "text-link underline underline-offset-2";

/*
 * Answers restate SPEC 9.2, 10.1 and 10.2. The lapse, claim and refund wording must match the
 * Employer terms once they exist. [CONFIRM: attorney review of the Employer terms (SPEC 13.6)]
 */
function faqItems(): FaqItem[] {
  return [
    {
      question: "What happens if my membership lapses?",
      answer: (
        <>
          <p>
            If you cancel or a payment fails, your membership stays on to the end of the period you paid for, plus
            14 days of grace. We email you 14 days before your period ends.
          </p>
          <p>
            After the grace period your profile goes back to a basic listing, your news posts are hidden and any
            featured placement ends. Join again to bring your profile and posts back.
          </p>
        </>
      ),
    },
    {
      question: "How does featured placement work?",
      answer: (
        <>
          {/* [CONFIRM: which tiers can buy the featured add-on, and whether it bills monthly or yearly (SPEC 10.1)] */}
          <p>
            Featured placement is an add-on for {addOnTierList()} members. When you hire for one of a quiz
            taker&apos;s top career types, your card can show first in the employers section of their results,
            labeled Featured employer.
          </p>
          <p>
            It never shows as a career match, and a results page never has more than one. When several featured
            employers fit, they take turns. Your dashboard shows appearances, clicks and click-through rate. You can
            add it from your dashboard once you join.{" "}
            <Link href="/about/featured" className={link}>
              How featured results work
            </Link>
          </p>
        </>
      ),
    },
    {
      question: "Can I claim a listing that is already here?",
      answer: (
        <p>
          Yes. Search for it above and choose Claim and join. If the email you pay with matches the domain of the
          listing&apos;s website, the listing is yours right away. If not, we check the claim within one business day,
          and you can set up your listing in the meantime.
        </p>
      ),
    },
    {
      question: "Do unused posts roll over?",
      answer: (
        <p>
          No. You get one post each period, and an unused post does not carry over. Periods follow the calendar in
          Pacific time: a Monthly member gets one post in October and one in November, for example. Editing a
          published post does not use up another one.
        </p>
      ),
    },
    {
      question: "Can I get a refund?",
      answer: (
        // [CONFIRM: refund policy for memberships and the featured add-on (SPEC 13.6, attorney review)]
        <p>
          Refunds follow our{" "}
          <Link href="/employer-terms" className={link}>
            employer terms
          </Link>
          . If a charge looks wrong, write to us through the{" "}
          <Link href="/contact" className={link}>
            contact page
          </Link>
          .
        </p>
      ),
    },
  ];
}

/** Join FAQ (brand patterns.md "Join"): h3 questions with body answers, kept to measure. */
export function JoinFaq() {
  return (
    <div className="flex max-w-measure flex-col gap-8">
      {faqItems().map((item) => (
        <div key={item.question} className="flex flex-col gap-3">
          <h3 className="type-h3 text-ink">{item.question}</h3>
          <div className="type-body flex flex-col gap-3 text-ink-muted">{item.answer}</div>
        </div>
      ))}
    </div>
  );
}
