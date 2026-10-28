import type { ReactNode } from "react";

/** The 1200px content column with 24px gutters (16px under 768px). */
export function Container({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`mx-auto w-full max-w-content px-4 md:px-6 ${className}`}>{children}</div>;
}
