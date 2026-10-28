import Link from "next/link";
import Image from "next/image";
import type { MouseEventHandler } from "react";
import { ArrowRight, MapPin } from "lucide-react";
import type { CardHeadingLevel } from "./CareerCard";
import { Tag } from "./Tag";

/** Listing status, which picks the card variant. */
export type EmployerStatus = "featured" | "member" | "basic";

/** The paid placement label. Exactly this text; never shortened, hidden or restyled (SPEC section 9.2). */
export const FEATURED_EMPLOYER_LABEL = "Featured employer";

/** A card lists at most four career types the employer hires for. */
export const EMPLOYER_CARD_MAX_HIRING = 4;

type EmployerCardBaseProps = {
  /** The employer profile. The whole card is this one link (basic listings link to `claimHref` instead). */
  href: string;
  name: string;
  city: string;
  industry: string;
  /** Under 160 characters, factual: what they do, where, what they hire. */
  summary: string;
  /** Logo image; without one (and always for basic listings) the card shows initials from `name`. */
  logoUrl?: string | null;
  /** Up to four career type names. Not shown on basic listings. */
  hiringFor?: string[];
  /** Heading level for the employer name. Default 3. */
  headingLevel?: CardHeadingLevel;
  /** For analytics (employer_view, featured_click). */
  onClick?: MouseEventHandler<HTMLAnchorElement>;
  className?: string;
};

/** A claimed listing: `featured` (paid add-on, one per set, first) or `member` (the default). */
export type ClaimedEmployerCardProps = EmployerCardBaseProps & {
  status?: "featured" | "member";
  claimHref?: never;
};

/**
 * An unclaimed listing from the employer sweep. Its foot reads `Work here? Claim this listing`, so the
 * card links to the claim flow on Join (README), not to the profile.
 */
export type BasicEmployerCardProps = EmployerCardBaseProps & {
  status: "basic";
  /** The Join page's claim flow for this employer. The card links here instead of `href`. */
  claimHref: string;
};

export type EmployerCardProps = ClaimedEmployerCardProps | BasicEmployerCardProps;

const FOCUS_RING =
  // Workaround: in bundle.css `.vcc-employer:focus-visible` swaps the two-ring focus for shadow-pop and
  // `.vcc-root :focus-visible` shrinks the radius to 12px. Keep the 20px radius and draw the ring as
  // an outline so the sticker lift and the focus ring both show.
  "focus-visible:rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

const NAME_STOP_WORDS = new Set(["the", "of", "and", "a", "an", "at", "for", "in"]);
const NAME_SUFFIXES = new Set(["inc", "llc", "llp", "ltd", "corp", "corporation", "co", "company", "pc"]);

/**
 * Two-letter initials for a logo fallback: the first letters of the first two significant words
 * (`Community Memorial Health` -> `CM`), or the first two letters of a one-word name (`Curri` -> `Cu`).
 */
export function employerInitials(name: string): string {
  const words = name
    .split(/[\s/-]+/)
    .map((word) => word.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter((word) => word !== "");
  const significant = words.filter((word) => {
    const lower = word.toLowerCase();
    return !NAME_STOP_WORDS.has(lower) && !NAME_SUFFIXES.has(lower);
  });
  const picked = significant.length > 0 ? significant : words;
  const [first, second] = picked;
  if (!first) return "";
  if (second) return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
  return `${first.charAt(0).toUpperCase()}${first.slice(1, 2).toLowerCase()}`;
}

function variantClassName(status: EmployerStatus): string {
  if (status === "featured") return "vcc-employer vcc-employer--featured";
  if (status === "basic") return "vcc-employer vcc-employer--basic";
  return "vcc-employer";
}

const FOOT_LABEL: Record<EmployerStatus, string> = {
  featured: "See open roles",
  member: "View profile",
  basic: "Work here? Claim this listing",
};

/**
 * EmployerCard: a directory listing as one link card. Logo or initials, name, city and industry, a
 * status badge, a summary, the career types it hires for, and one action line. Variants: `featured`
 * (paid placement, labeled exactly "Featured employer"; the consumer shows it first and never more
 * than one per set), `member` and `basic` (unclaimed: dashed border, initials, no hiring tags, and the
 * card links to `claimHref`, the claim flow on Join). No
 * ratings, no other sponsored styling, no Button inside.
 */
export function EmployerCard(props: EmployerCardProps) {
  const { href, name, city, industry, summary, logoUrl, hiringFor = [], headingLevel = 3, onClick, className } = props;
  const status: EmployerStatus = props.status ?? "member";
  const Heading = `h${headingLevel}` as const;
  const isBasic = status === "basic";
  const logo = isBasic ? null : logoUrl || null;
  const hiring = isBasic ? [] : hiringFor.slice(0, EMPLOYER_CARD_MAX_HIRING);
  const target = props.status === "basic" ? props.claimHref : href;

  return (
    <Link
      href={target}
      onClick={onClick}
      className={[variantClassName(status), FOCUS_RING, className].filter(Boolean).join(" ")}
    >
      {status === "featured" && (
        <Tag variant="highlight" className="vcc-employer__badge">
          {FEATURED_EMPLOYER_LABEL}
        </Tag>
      )}
      {status === "member" && (
        <Tag variant="brand" className="vcc-employer__badge">
          Member
        </Tag>
      )}
      <div className="vcc-employer__top">
        {logo ? (
          <span className="vcc-employer__logo">
            <Image src={logo} alt={`${name} logo`} width={56} height={56} />
          </span>
        ) : (
          <span className="vcc-employer__logo" aria-hidden="true">
            {employerInitials(name)}
          </span>
        )}
        <div>
          <Heading className="vcc-employer__name">{name}</Heading>
          {/* my-3.5: the preview keeps the browser's 14px paragraph margins here (bundle.css never resets them). */}
          <p className="vcc-employer__meta my-3.5">
            <MapPin size={16} aria-hidden="true" />
            {city} · {industry}
          </p>
        </div>
      </div>
      <p className="vcc-employer__summary">
        {isBasic ? `Basic listing. ${summary.replace(/^\s*basic listing\.?\s*/i, "")}` : summary}
      </p>
      {hiring.length > 0 && (
        <div className="vcc-employer__hiring">
          <span className="vcc-label">Hiring for</span>
          <div className="vcc-employer__tags">
            {hiring.map((careerType, i) => (
              <Tag variant="muted" key={`${i}-${careerType}`}>
                {careerType}
              </Tag>
            ))}
          </div>
        </div>
      )}
      <div className="vcc-employer__foot">
        <span>{FOOT_LABEL[status]}</span>
        <ArrowRight size={18} strokeWidth={2.5} aria-hidden="true" />
      </div>
    </Link>
  );
}
