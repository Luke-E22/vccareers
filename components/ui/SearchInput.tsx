import { useId } from "react";
import type { ChangeEvent, FormEvent, ReactNode } from "react";
import { Search } from "lucide-react";
import { buttonClasses } from "./Button";

/* useId is one of the hooks React supports in Server Components, so this file needs no "use client". */

export type SearchInputProps = {
  /** Accessible name, rendered as a real <label>: visually hidden unless `labelVisible`. */
  label: string;
  /** Show the label above the bar instead of only to screen readers. */
  labelVisible?: boolean;
  /** Placeholder that teaches: example queries and the count, like "Search 120 careers, like nurse, welder, or UX designer". */
  placeholder: string;
  /** Where the GET form submits. Omit to submit to the current page. */
  action?: string;
  /** Query parameter name. Defaults to "q". */
  name?: string;
  /** Initial query, usually the current URL param. */
  defaultValue?: string;
  /** Controlled value, for search-as-you-type in a client parent (pair with onChange). */
  value?: string;
  /** Search as you type in a client parent: debounce 300ms there and show a results count. */
  onChange?: (event: ChangeEvent<HTMLInputElement>) => void;
  /** Optional client-side submit handler. Without it the form is a plain GET that works with no JS. */
  onSubmit?: (event: FormEvent<HTMLFormElement>) => void;
  /** Other URL params to keep on submit (active filters), sent as hidden inputs. */
  hiddenParams?: Record<string, string | readonly string[] | undefined>;
  /** Text of the inline submit Button. Defaults to "Search". */
  submitLabel?: string;
  /**
   * The live results count under the bar (SPEC 13.5), such as "24 careers". Rendered in a polite status
   * region whenever the prop is passed, so pass `""` before the first count to have the region in place
   * before it changes.
   */
  resultsStatus?: ReactNode;
  /** Input id. Generated when omitted. */
  id?: string;
  disabled?: boolean;
  /** Class for the outer form (layout only). */
  className?: string;
};

/**
 * The explorer search bar (`.vcc-search`): 56px, search icon, a placeholder that teaches and an inline
 * primary Button. A GET form with `role="search"`, so server pages read the query from URL params and it
 * works with no JavaScript.
 */
export function SearchInput({
  label,
  labelVisible = false,
  placeholder,
  action,
  name = "q",
  defaultValue,
  value,
  onChange,
  onSubmit,
  hiddenParams,
  submitLabel = "Search",
  resultsStatus,
  id,
  disabled = false,
  className = "",
}: SearchInputProps) {
  const generatedId = useId();
  const inputId = id ?? `search-${generatedId}`;
  const labelId = `${inputId}-label`;
  const hidden = Object.entries(hiddenParams ?? {}).flatMap(([key, val]) =>
    val === undefined ? [] : (typeof val === "string" ? [val] : [...val]).map((v) => [key, v] as const),
  );

  return (
    // aria-labelledby names the search landmark, so a page with two search bars has two distinct landmarks.
    <form
      role="search"
      aria-labelledby={labelId}
      action={action}
      method="get"
      onSubmit={onSubmit}
      className={`flex flex-col gap-2 ${className}`.trim()}
    >
      <label id={labelId} htmlFor={inputId} className={labelVisible ? "type-label text-ink" : "sr-only"}>
        {label}
      </label>
      {hidden.map(([key, val]) => (
        <input key={`${key}=${val}`} type="hidden" name={key} value={val} />
      ))}
      {/* The bundle drops the input's own ring, so the bar carries the two-ring focus while the input has focus. */}
      <div
        className={`vcc-search has-[input:focus-visible]:[box-shadow:0_0_0_2px_var(--surface),0_0_0_4px_var(--focus)] ${
          disabled ? "opacity-45" : ""
        }`.trim()}
      >
        <Search aria-hidden="true" size={22} />
        <input
          id={inputId}
          type="search"
          name={name}
          placeholder={placeholder}
          defaultValue={value === undefined ? defaultValue : undefined}
          value={value}
          onChange={onChange}
          disabled={disabled}
          enterKeyHint="search"
          className="min-h-11 disabled:cursor-not-allowed"
        />
        {/* vcc-btn--sm is 36px; min-h-11 keeps the 44px minimum target inside the 56px bar. When disabled the
            whole bar is at 45%, so the button drops its own 45% rather than compounding to about 20%. */}
        <button
          type="submit"
          className={buttonClasses({ variant: "primary", size: "sm", className: "min-h-11 disabled:opacity-100" })}
          disabled={disabled}
        >
          {submitLabel}
        </button>
      </div>
      {resultsStatus !== undefined ? (
        <p role="status" aria-live="polite" className="type-body-sm text-ink-muted">
          {resultsStatus}
        </p>
      ) : null}
    </form>
  );
}
