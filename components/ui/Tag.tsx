import type { LucideIcon } from "lucide-react";
import type { ComponentPropsWithRef, MouseEventHandler, ReactNode } from "react";

/**
 * Tag variants (brand/components/Tag/README.md):
 * - `default`: surface-raised pill with a line border, for places and plain facts.
 * - `filter`: a pressable chip, rendered as `<button aria-pressed>`; brand fill when pressed.
 * - `brand`: categories such as an industry.
 * - `accent`: `New`, `Paid training` (accent-deep text, never accent).
 * - `success`: `In demand`.
 * - `highlight`: `Top match`, `Featured employer`. One per card.
 * - `muted`: quiet facts such as education level and duration.
 */
export type TagVariant = "default" | "filter" | "brand" | "accent" | "success" | "highlight" | "muted";

/** `md` (default) is the 32px pill from bundle.css; `sm` is a 24px pill for dense rows. */
export type TagSize = "sm" | "md";

const variantClass: Record<TagVariant, string> = {
  default: "",
  // bundle.css sets radius-md on every focused element; keep the pill shape while focused. min-w-11 keeps
  // a one-word chip such as `All` at the 44px minimum target width (the ::before only grows the height).
  filter: "vcc-tag--filter focus-visible:rounded-pill min-w-11 justify-center",
  brand: "vcc-tag--brand",
  accent: "vcc-tag--accent",
  success: "vcc-tag--success",
  highlight: "vcc-tag--highlight",
  muted: "vcc-tag--muted",
};

const sizeClass: Record<TagSize, string> = {
  md: "",
  sm: "min-h-6 px-2 type-caption",
};

// Filter chips are drawn at 32px (or 24px) tall; the invisible ::before grows the hit area to 44px.
const filterHitArea: Record<TagSize, string> = {
  md: "relative before:absolute before:inset-x-0 before:-inset-y-1.5",
  sm: "relative before:absolute before:inset-x-0 before:-inset-y-2.5",
};

// size-* overrides `.vcc-tag svg` (16px) for the small size and `.vcc-callout svg` (24px) inside a Callout;
// shrink-0 keeps the icon round in tight rows.
const iconClass: Record<TagSize, string> = {
  md: "size-4 mt-0 shrink-0",
  sm: "size-3.5 mt-0 shrink-0",
};

function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

interface TagOwnProps {
  /** The text: 1 to 3 words, sentence case. Every status Tag carries a word, never an icon alone. */
  children: ReactNode;
  /** Optional Lucide icon before the text (16px; 14px at `sm`). Decorative: hidden from assistive tech. */
  icon?: LucideIcon;
  /** Defaults to `md`. */
  size?: TagSize;
  /** Extra classes for layout around the tag. */
  className?: string;
}

/** A read-only label: status, category or a quiet fact. Renders a `<span>`. */
export type StaticTagProps = TagOwnProps &
  Omit<ComponentPropsWithRef<"span">, keyof TagOwnProps> & {
    variant?: Exclude<TagVariant, "filter">;
  };

/**
 * A filter chip: `<button type="button" aria-pressed>`. The consumer owns the pressed state and
 * wraps the set in a `TagGroup` with an `aria-label`.
 */
export type FilterTagProps = TagOwnProps &
  Omit<ComponentPropsWithRef<"button">, keyof TagOwnProps | "type" | "aria-pressed"> & {
    variant: "filter";
    /** Whether this filter is on. Sets `aria-pressed`. */
    pressed: boolean;
    onClick?: MouseEventHandler<HTMLButtonElement>;
  };

export type TagProps = StaticTagProps | FilterTagProps;

function TagIcon({ icon: Icon, size }: { icon: LucideIcon | undefined; size: TagSize }) {
  if (!Icon) return null;
  return <Icon size={size === "sm" ? 14 : 16} aria-hidden="true" className={iconClass[size]} />;
}

function FilterTag({ variant, icon, size = "md", pressed, className, children, ...rest }: FilterTagProps) {
  return (
    <button
      {...rest}
      type="button"
      aria-pressed={pressed}
      className={cx("vcc-tag", variantClass[variant], sizeClass[size], filterHitArea[size], className)}
    >
      <TagIcon icon={icon} size={size} />
      {children}
    </button>
  );
}

// bundle.css makes every .vcc-tag nowrap, so a long label (`Promise program covers tuition`) would widen its
// column and push the layout past a 320px viewport (WCAG 1.4.10). Static Tags may wrap instead, within their box.
// The vertical padding only shows once the text wraps (one line stays inside the min-height).
const staticWrapClass: Record<TagSize, string> = {
  md: "max-w-full whitespace-normal py-1",
  sm: "max-w-full whitespace-normal py-0.5",
};

function StaticTag({ variant = "default", icon, size = "md", className, children, ...rest }: StaticTagProps) {
  return (
    <span {...rest} className={cx("vcc-tag", variantClass[variant], sizeClass[size], staticWrapClass[size], className)}>
      <TagIcon icon={icon} size={size} />
      {children}
    </span>
  );
}

/**
 * Small pill for a filter, a status or a category (brand/components/Tag). Filters are pressable
 * buttons; the rest are read-only labels. Never use a Tag for navigation (that is a ghost Button), and
 * keep to four Tags on a CareerCard with one highlight Tag at most.
 */
export function Tag(props: TagProps) {
  if (props.variant === "filter") return <FilterTag {...props} />;
  return <StaticTag {...props} />;
}

export interface TagGroupProps extends Omit<ComponentPropsWithRef<"div">, "role" | "aria-label" | "children"> {
  /** Names the set for assistive tech, e.g. `Education level`. */
  label: string;
  children: ReactNode;
}

/** A chip row: `role="group"` with an `aria-label`, wrapping with `space-2` gaps. */
export function TagGroup({ label, className, children, ...rest }: TagGroupProps) {
  return (
    <div {...rest} role="group" aria-label={label} className={cx("flex flex-wrap items-center gap-2", className)}>
      {children}
    </div>
  );
}
