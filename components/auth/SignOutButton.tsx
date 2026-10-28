import { buttonClasses, type ButtonVariant } from "@/components/ui/Button";
import { SIGN_OUT_PATH } from "@/lib/auth/config";

export type SignOutButtonProps = {
  /** Defaults to `secondary`. */
  variant?: ButtonVariant;
  size?: "sm" | "md";
  className?: string;
};

/**
 * `Sign out`: a plain POST form to /auth/sign-out, so it works without JavaScript and cannot be
 * triggered by a link or a prefetch. For the dashboard, the admin pages and /sign-in.
 */
export function SignOutButton({ variant = "secondary", size = "md", className }: SignOutButtonProps) {
  return (
    <form action={SIGN_OUT_PATH} method="post" className={className}>
      <button type="submit" className={buttonClasses({ variant, size })}>
        Sign out
      </button>
    </form>
  );
}
