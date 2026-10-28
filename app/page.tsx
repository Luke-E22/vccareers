import Link from "next/link";
import { Container } from "@/components/layout/Container";

export default function HomePage() {
  return (
    <section className="bg-surface py-12 md:py-24">
      <Container className="flex flex-col gap-6">
        <p className="type-eyebrow text-brand-deep">Ventura County Careers</p>
        <h1 className="type-display-xl max-w-[16ch] text-ink">
          Find the job you want. <span className="vcc-highlight">Right here.</span>
        </h1>
        <p className="type-body-lg max-w-measure text-ink-muted">
          A free career quiz and a directory of the employers hiring in Ventura County. No account, no email.
        </p>
        <div className="flex flex-wrap gap-3">
          <Link href="/quiz" className="vcc-btn vcc-btn--accent vcc-btn--lg">
            Take the quiz
          </Link>
          <Link href="/directory" className="vcc-btn vcc-btn--secondary vcc-btn--lg">
            Browse the directory
          </Link>
        </div>
      </Container>
    </section>
  );
}
