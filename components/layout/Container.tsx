import type { ReactNode } from "react";

const sizes = {
  /** The 1200px content column every band uses. */
  content: "max-w-content",
  /** The 640px centered column for quiz screens (brand README "Spacing and layout"). */
  quiz: "max-w-quiz",
} as const;

export type ContainerSize = keyof typeof sizes;

export type ContainerProps = {
  children: ReactNode;
  /** Column width. Defaults to the 1200px content column. */
  size?: ContainerSize;
  className?: string;
};

/**
 * The content column: 1200px (or the 640px quiz column) centered, with `space-6` side gutters
 * (`space-4` under 768px). Content never touches the viewport edge.
 */
export function Container({ children, size = "content", className = "" }: ContainerProps) {
  return <div className={`mx-auto w-full px-4 md:px-6 ${sizes[size]} ${className}`.trim()}>{children}</div>;
}
