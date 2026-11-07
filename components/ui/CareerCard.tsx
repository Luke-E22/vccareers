import Link from "next/link";
import { ArrowRight, Star, type LucideIcon } from "lucide-react";
import { Tag } from "./Tag";

/** Heading levels a card title can render at, so it fits the page's heading order. */
export type CardHeadingLevel = 2 | 3 | 4 | 5 | 6;

/** Read-only Tag variants (brand/components/Tag). `default` is the plain outlined pill. */
export type CareerCardTagVariant = "default" | "brand" | "accent" | "success" | "highlight" | "muted";

/** One Tag on the card: 1 to 3 words, sentence case, optional 16px Lucide icon before the text. */
export type CareerCardTag = { label: string; variant: CareerCardTagVariant; icon?: LucideIcon };

/**
 * One stat, such as `{ value: "$124k", label: "Median pay" }`. `value` is null when no sourced figure
 * is published; the card then says "Not published" instead of showing a number.
 */
export type CareerCardStat = { value: string | null; label: string };

/** Cards never carry more than four Tags (brand/components/CareerCard/README.md). */
export const CAREER_CARD_MAX_TAGS = 4;

/** The foot line on a card that opens a career type page (audit Q3), with the EmployerCard arrow. */
export const CAREER_CARD_FOOT_LABEL = "See how to get there";

/** Career type pages, the only place the default foot promises to lead ("how to get there"). */
const CAREER_PAGE = /^\/quiz\/careers\/[^/?#]+/;

export type CareerCardProps = {
  /** The career page. The whole card is this one link. */
  href: string;
  /** Industry, shown as the uppercase kicker. */
  eyebrow: string;
  /** Career name. */
  title: string;
  /** Heading level for the title, inside the grid's heading order. Default 3. */
  headingLevel?: CardHeadingLevel;
  /** One sentence, under 120 characters, local when possible. */
  summary: string;
  /** Two stats by default (Median pay, Training time). */
  stats: CareerCardStat[];
  /** Up to four Tags, counting the Top match and With more school Tags the card adds itself. */
  tags?: CareerCardTag[];
  /** Quiz results: adds the highlight `Top match` Tag with a star, first. */
  topMatch?: boolean;
  /** Quiz results: adds a muted `With more school` Tag, last. */
  moreSchool?: boolean;
  /** Quiz results: short reasons this career fits the taker. */
  whyThisFits?: string[];
  /**
   * The action line at the foot, with an arrow. Default `See how to get there` when `href` is a
   * career type page (`/quiz/careers/...`); no foot for any other link unless one is passed. `null`
   * hides it.
   */
  footLabel?: string | null;
  className?: string;
};

const FOCUS_RING =
  // Workaround: in bundle.css `.vcc-card:focus-visible` swaps the two-ring focus for shadow-pop and
  // `.vcc-root :focus-visible` shrinks the radius to 12px. Keep the 20px radius and draw the ring as
  // an outline so the sticker lift and the focus ring both show.
  "focus-visible:rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

/**
 * The Tags a card renders: Top match first, the consumer's Tags, With more school last, four at most.
 * One highlight Tag per card (Tag README): with `topMatch` the consumer's highlight Tags are dropped, and
 * without it only the first one is kept.
 */
export function careerCardTags(
  tags: CareerCardTag[],
  { topMatch = false, moreSchool = false }: { topMatch?: boolean; moreSchool?: boolean } = {},
): CareerCardTag[] {
  const head: CareerCardTag[] = topMatch ? [{ label: "Top match", variant: "highlight", icon: Star }] : [];
  const tail: CareerCardTag[] = moreSchool ? [{ label: "With more school", variant: "muted" }] : [];
  let highlightTaken = topMatch;
  const own = tags.filter((tag) => {
    if (tag.variant !== "highlight") return true;
    if (highlightTaken) return false;
    highlightTaken = true;
    return true;
  });
  const room = Math.max(0, CAREER_CARD_MAX_TAGS - head.length - tail.length);
  return [...head, ...own.slice(0, room), ...tail];
}

/** The foot label a card shows: the one passed, else the default on career type pages only. */
export function careerCardFootLabel(href: string, footLabel?: string | null): string | null {
  if (footLabel !== undefined) return footLabel;
  return CAREER_PAGE.test(href) ? CAREER_CARD_FOOT_LABEL : null;
}

/**
 * CareerCard: the explorer's unit. One career as a link card with its Tags (Top match first) above
 * the industry and name, a one-line summary, two stats and a foot line with an arrow (`See how to get
 * there`), like EmployerCard's (audit Q3: the Tags sat below the mobile fold and nothing said the
 * card opens). Use it in career grids (explorer, home, related careers, quiz results). The whole card
 * is one anchor to the career page; never put a Button inside it. Hover and focus give the sticker lift.
 */
export function CareerCard({
  href,
  eyebrow,
  title,
  headingLevel = 3,
  summary,
  stats,
  tags = [],
  topMatch = false,
  moreSchool = false,
  whyThisFits,
  footLabel,
  className,
}: CareerCardProps) {
  const Heading = `h${headingLevel}` as const;
  const cardTags = careerCardTags(tags, { topMatch, moreSchool });
  const reasons = whyThisFits?.filter((reason) => reason.trim() !== "") ?? [];
  const foot = careerCardFootLabel(href, footLabel);

  return (
    <Link href={href} className={["vcc-card", FOCUS_RING, className].filter(Boolean).join(" ")}>
      {cardTags.length > 0 && (
        // mt-0: bundle.css pushes the Tags row to the bottom (margin-top: auto); at the top it must not.
        <div className="vcc-card__tags mt-0">
          {cardTags.map(({ label, variant, icon }, i) => (
            <Tag variant={variant} icon={icon} key={`${i}-${label}`}>
              {label}
            </Tag>
          ))}
        </div>
      )}
      <span className="vcc-card__eyebrow">{eyebrow}</span>
      <Heading className="vcc-card__title">{title}</Heading>
      <p className="vcc-card__summary">{summary}</p>
      {stats.length > 0 && (
        <div className="vcc-card__stats">
          {stats.map((stat, i) => (
            <div className="vcc-card__stat" key={`${stat.label}-${i}`}>
              {stat.value === null ? (
                // No sourced figure: say so in caption text rather than show a number.
                <b className="type-caption flex min-h-6 items-center tracking-normal text-ink-muted">Not published</b>
              ) : (
                <b>{stat.value}</b>
              )}
              <span>{stat.label}</span>
            </div>
          ))}
        </div>
      )}
      {reasons.length > 0 && (
        <div className="flex flex-col gap-1">
          <p className="type-label text-ink">Why this fits</p>
          <ul className="type-body-sm flex list-disc flex-col gap-1 pl-5 text-ink-muted">
            {reasons.map((reason, i) => (
              <li key={`${i}-${reason}`}>{reason}</li>
            ))}
          </ul>
        </div>
      )}
      {foot ? (
        // The EmployerCard foot pattern (bundle.css .vcc-employer__foot), in utilities: space-3 gap, space-2 top padding.
        <div className="vcc-card__foot mt-auto flex items-center justify-between gap-3 pt-2 text-sm font-bold text-brand-deep">
          <span>{foot}</span>
          <ArrowRight size={18} strokeWidth={2.5} aria-hidden="true" />
        </div>
      ) : null}
    </Link>
  );
}
