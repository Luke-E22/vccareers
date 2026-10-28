import Link from "next/link";
import { ArrowUpRight, type LucideIcon } from "lucide-react";
import type { ComponentProps, ComponentPropsWithRef, ReactNode } from "react";

/**
 * Button variants (brand/components/Button/README.md):
 * - `primary`: brand fill, on-brand text. One per view region.
 * - `accent`: accent fill, on-accent text. One per page, for the quiz CTA or the hero's main action.
 * - `secondary`: bold line-strong outline, ink text. Pairs beside a primary.
 * - `ghost`: no border, brand-deep text. For `View all` links and `Back`.
 * - `on-ink`: ink-on-dark outline for surface-ink bands (put `vcc-on-ink` on the band so focus rings switch).
 */
export type ButtonVariant = "primary" | "accent" | "secondary" | "ghost" | "on-ink";

/** `md` is 48px (default), `sm` 36px, `lg` 56px (heroes only). */
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonStyleOptions {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}

const variantClass: Record<ButtonVariant, string> = {
  primary: "vcc-btn--primary",
  accent: "vcc-btn--accent",
  secondary: "vcc-btn--secondary",
  ghost: "vcc-btn--ghost",
  "on-ink": "vcc-btn--on-ink",
};

const sizeClass: Record<ButtonSize, string> = {
  // Drawn at 36px; the invisible ::before grows the hit area to the 44px minimum target.
  sm: "vcc-btn--sm relative before:absolute before:inset-x-0 before:-inset-y-1",
  md: "",
  // bundle.css sets radius-md on every focused element; keep the large radius while focused.
  lg: "vcc-btn--lg focus-visible:rounded-lg",
};

// Brand rule: disabled is 45% opacity (bundle.css) and takes no pointer events, so hover never darkens it.
const disabledClass = "disabled:pointer-events-none aria-disabled:pointer-events-none";

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/**
 * The class string for a Button, so other components can style a link or a submit control the same
 * way (`<Link className={buttonClasses({ variant: "ghost" })}>`). Sizes below 44px include a hit-area
 * extension that needs `position: relative`.
 */
export function buttonClasses({ variant = "primary", size = "md", className }: ButtonStyleOptions = {}): string {
  return cx("vcc-btn", variantClass[variant], sizeClass[size], disabledClass, className);
}

function TrailingIcon({ icon: Icon }: { icon: LucideIcon | undefined }) {
  if (!Icon) return null;
  // 20px Lucide icon after the label. size-5/mt-0 keep it 20px even inside a Callout, whose svg rule would
  // otherwise resize it to 24px.
  return <Icon size={20} aria-hidden="true" className="size-5 mt-0 shrink-0" />;
}

interface ButtonOwnProps {
  /** Visual role. Defaults to `primary`. Use `accent` once per page. */
  variant?: ButtonVariant;
  /** Defaults to `md` (48px). `lg` is for heroes only. */
  size?: ButtonSize;
  /** Optional Lucide icon, drawn at 20px after the label. Decorative: hidden from assistive tech. */
  icon?: LucideIcon;
  /** The label: sentence case, 1 to 4 words, a verb first (`Save this career`, not `Submit`). */
  children: ReactNode;
  /** Extra classes for layout around the button (width, margins). */
  className?: string;
}

/** A Button without `href` renders `<button type="button">` unless `type` is given. */
export type ButtonAsButtonProps = ButtonOwnProps &
  Omit<ComponentPropsWithRef<"button">, keyof ButtonOwnProps> & {
    href?: undefined;
    // Link-only props, so passing one without href is a type error rather than silently ignored.
    external?: never;
    externalIcon?: never;
    prefetch?: never;
    replace?: never;
    scroll?: never;
  };

/**
 * A Button with `href` renders an anchor: `next/link` for internal paths, a plain `<a>` for URLs with a
 * scheme (`https:`, `mailto:`, `tel:`) or `//`. External http(s) links get `rel="noopener"`.
 */
export type ButtonAsLinkProps = ButtonOwnProps &
  Omit<ComponentPropsWithRef<"a">, keyof ButtonOwnProps | "href"> &
  Pick<ComponentProps<typeof Link>, "prefetch" | "replace" | "scroll"> & {
    href: string;
    /** Renders `<a aria-disabled="true">` with no href, so it cannot navigate. */
    disabled?: boolean;
    /** Force a plain `<a>` (full page load), e.g. for a route handler that redirects to Stripe. */
    external?: boolean;
    /** Show the Lucide arrow-up-right icon after the label (ignored when `icon` is set). */
    externalIcon?: boolean;
  };

export type ButtonProps = ButtonAsButtonProps | ButtonAsLinkProps;

/** Any URL with a scheme (https:, mailto:, tel:) or protocol-relative `//`. */
const HAS_SCHEME = /^(?:[a-z][a-z\d+.-]*:|\/\/)/i;
const IS_HTTP = /^(?:https?:)?\/\//i;

function withNoopener(rel: string | undefined): string {
  const parts = new Set((rel ?? "").split(/\s+/).filter(Boolean));
  parts.add("noopener");
  return [...parts].join(" ");
}

function ButtonLink({
  href,
  variant,
  size,
  icon,
  externalIcon = false,
  external,
  disabled = false,
  className,
  children,
  rel,
  target,
  prefetch,
  replace,
  scroll,
  onClick,
  ...rest
}: ButtonAsLinkProps) {
  const classes = buttonClasses({ variant, size, className });
  const trailing = icon ?? (externalIcon ? ArrowUpRight : undefined);
  const newTab = target === "_blank";
  const content = (
    <>
      {children}
      {/* A whitespace-only text node renders nothing in the inline-flex box but separates the words in the accessible name. */}
      {newTab && !disabled ? (
        <>
          {" "}
          <span className="sr-only">(opens in a new tab)</span>
        </>
      ) : null}
      <TrailingIcon icon={trailing} />
    </>
  );

  if (disabled) {
    // No href, no handler: the anchor cannot navigate. role="link" keeps it announced as a disabled link.
    return (
      <a {...rest} role="link" aria-disabled="true" className={classes}>
        {content}
      </a>
    );
  }

  const plain = external ?? HAS_SCHEME.test(href);
  if (plain) {
    const needsNoopener = IS_HTTP.test(href) || newTab;
    return (
      <a {...rest} href={href} target={target} rel={needsNoopener ? withNoopener(rel) : rel} onClick={onClick} className={classes}>
        {content}
      </a>
    );
  }

  return (
    <Link
      {...rest}
      href={href}
      target={target}
      rel={rel}
      prefetch={prefetch}
      replace={replace}
      scroll={scroll}
      onClick={onClick}
      className={classes}
    >
      {content}
    </Link>
  );
}

function ButtonElement(props: ButtonAsButtonProps) {
  const { variant, size, icon, className, children, type = "button", ...buttonProps } = props;
  // Drop the link-only keys (always undefined here) so they never reach the DOM.
  const { href: _h, external: _e, externalIcon: _i, prefetch: _p, replace: _r, scroll: _s, ...rest } = buttonProps;
  return (
    <button {...rest} type={type} className={buttonClasses({ variant, size, className })}>
      {children}
      <TrailingIcon icon={icon} />
    </button>
  );
}

/**
 * The one action control (brand/components/Button). Primary for the main path, accent for the single
 * loud call on a page, secondary and ghost for everything else. For an inline reference inside a
 * sentence use a text link, not a Button. Put the primary action on the right in a pair.
 */
export function Button(props: ButtonProps) {
  if (props.href !== undefined) return <ButtonLink {...props} />;
  return <ButtonElement {...props} />;
}
