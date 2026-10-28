import Link from "next/link";
import type { ReactNode } from "react";
import { Check, Minus } from "lucide-react";
import { buttonClasses } from "./Button";
import { Tag } from "./Tag";

export type PricingFeature = {
  label: ReactNode;
  /** Excluded features keep their place in the list (rendered with class `off`) so the row reads as a table. */
  included: boolean;
};

export type PricingTierProps = {
  /** Tier name: Annual, Quarterly, Monthly, Weekly. */
  name: string;
  /** Posting cadence line, like "Post news every month". */
  cadence: string;
  /** Display price supplied by the page, like "$1,200". `null` shows "Price coming soon"; never invent one. */
  price: string | null;
  /** Billing period shown with the price, like "per year". Hidden while price is null. */
  period?: string;
  /** Same length and order on every tier. */
  features: readonly PricingFeature[];
  /** The one popular tier: `vcc-tier--popular` and the "Most popular" highlight Tag. Never more than one. */
  popular?: boolean;
  /** The tier's one Button: primary on the popular tier, secondary elsewhere. */
  action: { href: string; label: string };
  className?: string;
};

function isExternal(href: string) {
  return /^(https?:)?\/\//i.test(href);
}

/**
 * A membership tier on the Join page (`.vcc-tier`): name, posting cadence, price with its billing period,
 * the feature list with checks, and one Button. No strike-through prices, no countdowns.
 */
export function PricingTier({
  name,
  cadence,
  price,
  period,
  features,
  popular = false,
  action,
  className = "",
}: PricingTierProps) {
  const buttonClass = buttonClasses({ variant: popular ? "primary" : "secondary" });
  const buttonContent = (
    <>
      {action.label}
      <span className="sr-only">{`: ${name}`}</span>
    </>
  );

  return (
    <div className={`vcc-tier ${popular ? "vcc-tier--popular" : ""} ${className}`.trim()}>
      {popular ? (
        <Tag variant="highlight" className="vcc-tier__flag">
          Most popular
        </Tag>
      ) : null}
      <h3 className="vcc-tier__name">{name}</h3>
      <p className="vcc-tier__cadence">{cadence}</p>
      {/* min-h-10 matches the 40px price line so feature lists stay aligned across tiers when a price is missing. */}
      <div className={price === null ? "vcc-tier__price min-h-10 items-end" : "vcc-tier__price"}>
        {price === null ? (
          // [CONFIRM: tier prices, SPEC section 15] The page passes null until prices are set.
          <b className="type-h4 tracking-normal text-ink-muted">Price coming soon</b>
        ) : (
          <>
            <b>{price}</b>
            {period ? <span>{period}</span> : null}
          </>
        )}
      </div>
      <ul className="vcc-tier__list">
        {features.map((feature, i) => (
          <li key={i} className={feature.included ? undefined : "off"}>
            {/* Excluded rows get a different shape and words, not only the muted color. */}
            {feature.included ? (
              <Check aria-hidden="true" size={18} strokeWidth={2.5} />
            ) : (
              // text-ink-muted overrides bundle.css `li.off svg { color: var(--line) }` (1.36:1). The dash is the
              // non-color cue for an excluded row, so it needs 3:1 against the tier (WCAG 1.4.11).
              <Minus aria-hidden="true" size={18} strokeWidth={2.5} className="text-ink-muted" />
            )}
            <span>
              {feature.included ? null : <span className="sr-only">Not included: </span>}
              {feature.label}
            </span>
          </li>
        ))}
      </ul>
      {isExternal(action.href) ? (
        <a href={action.href} className={buttonClass}>
          {buttonContent}
        </a>
      ) : (
        <Link href={action.href} className={buttonClass}>
          {buttonContent}
        </Link>
      )}
    </div>
  );
}
