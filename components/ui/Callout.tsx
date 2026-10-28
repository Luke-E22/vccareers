import type { LucideIcon } from "lucide-react";
import type { ComponentPropsWithRef, ReactNode } from "react";

/**
 * Callout variants (brand/components/Callout/README.md):
 * - `highlight` (default): highlight-tint `Did you know` tips.
 * - `brand`: brand-tint data notes such as `Pay figures are county medians`.
 * - `accent`: accent-tint warm notices such as a new program.
 * - `ink`: the one dark CTA strip per page; adds `vcc-on-ink` so focus rings switch to focus-on-dark.
 */
export type CalloutVariant = "highlight" | "brand" | "accent" | "ink";

const variantClass: Record<CalloutVariant, string> = {
  highlight: "",
  brand: "vcc-callout--brand",
  accent: "vcc-callout--accent",
  ink: "vcc-callout--ink vcc-on-ink",
};

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

export interface CalloutProps extends Omit<ComponentPropsWithRef<"div">, "title" | "children"> {
  /** Defaults to `highlight`. Use `ink` once per page. */
  variant?: CalloutVariant;
  /** Optional Lucide icon (lightbulb, info, sparkles), drawn at 24px before the text. Decorative. */
  icon?: LucideIcon;
  /** The heading: under 40 characters, sentence case. */
  title: string;
  /** One or two sentences, under 200 characters, factual and with its source. */
  body?: ReactNode;
  /** Up to two Buttons (for the ink variant: accent plus on-ink). */
  actions?: ReactNode;
  /** Heading element for the title, to fit the page outline. Defaults to 3 (the style is the same at any level). */
  headingLevel?: 2 | 3 | 4 | 5 | 6;
}

/**
 * A tinted panel for one aside: a tip, a data note or a closing call to action
 * (brand/components/Callout). One Callout per band; never stacked, never for errors, never with a form.
 */
export function Callout({
  variant = "highlight",
  icon: Icon,
  title,
  body,
  actions,
  headingLevel = 3,
  className,
  ...rest
}: CalloutProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <div {...rest} className={cx("vcc-callout", variantClass[variant], className)}>
      {Icon ? <Icon size={24} aria-hidden="true" /> : null}
      <div>
        {/* last:mb-0: a title-only callout drops the 4px gap meant for the body, so it centers on the icon. */}
        <Heading className="vcc-callout__title last:mb-0">{title}</Heading>
        {body != null && body !== false && body !== "" ? <p className="vcc-callout__body">{body}</p> : null}
        {actions ? <div className="vcc-callout__actions">{actions}</div> : null}
      </div>
    </div>
  );
}
