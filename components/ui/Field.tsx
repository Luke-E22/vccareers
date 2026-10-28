import { useId } from "react";
import type { ComponentPropsWithoutRef, ReactNode } from "react";
import { ChevronDown, CircleAlert } from "lucide-react";

/* useId is one of the hooks React supports in Server Components, so this file needs no "use client". */

export type FieldInputType =
  | "text"
  | "email"
  | "url"
  | "number"
  | "date"
  | "datetime-local"
  | "tel"
  | "password";

export type FieldOption = { value: string; label: string; disabled?: boolean };

type FieldCommon = {
  /** Visible label, always above the control. Never replaced by placeholder text. */
  label: ReactNode;
  /** Form field name, sent with the form. */
  name: string;
  /** Control id. Generated when omitted. */
  id?: string;
  /** Short help under the control, linked with aria-describedby. */
  help?: ReactNode;
  /** Error message: rendered in danger with the circle-alert icon; sets aria-invalid. Say what to do next. */
  error?: ReactNode;
  /** Marks the field required: native `required` plus the word "(required)" after the label. */
  required?: boolean;
  /** Class for the outer `.vcc-field` wrapper (layout only). */
  className?: string;
};

type Reserved = keyof FieldCommon | "children" | "className";

export type FieldInputProps = FieldCommon & {
  as?: "input";
  type?: FieldInputType;
} & Omit<ComponentPropsWithoutRef<"input">, Reserved | "type">;

export type FieldTextareaProps = FieldCommon & {
  as: "textarea";
} & Omit<ComponentPropsWithoutRef<"textarea">, Reserved>;

export type FieldSelectProps = FieldCommon & {
  as: "select";
  options: readonly FieldOption[];
  /** First, empty option such as "Choose one". Selected by default when no defaultValue is given. */
  placeholder?: string;
} & Omit<ComponentPropsWithoutRef<"select">, Reserved>;

export type FieldProps = FieldInputProps | FieldTextareaProps | FieldSelectProps;

/**
 * The standard form field (`.vcc-field`): label above the control, optional help text, and on error
 * a message in `danger` with the circle-alert icon, linked by `aria-describedby`, plus `aria-invalid`.
 * Renders an input (text, email, url, number, date, datetime-local, tel, password), a textarea
 * (`as="textarea"`) or a select (`as="select"` with `options`). Native attributes such as
 * defaultValue, autoComplete, inputMode, min, max and rows pass through to the control.
 */
export function Field(props: FieldProps) {
  const generatedId = useId();
  const { label, name, id, help, error, required, className } = props;
  const controlId = id ?? `field-${generatedId}`;
  const helpId = help ? `${controlId}-help` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;
  const invalid = Boolean(error);

  const describedBy =
    [props["aria-describedby"], helpId, errorId].filter(Boolean).join(" ") || undefined;
  const shared = {
    id: controlId,
    name,
    required,
    "aria-describedby": describedBy,
    "aria-invalid": invalid ? true : props["aria-invalid"],
  } as const;
  const controlClass = "vcc-field__input w-full disabled:cursor-not-allowed disabled:opacity-45";

  let control: ReactNode;
  if (props.as === "textarea") {
    const { as: _as, label: _l, name: _n, id: _i, help: _h, error: _e, required: _r, className: _c, rows, ...rest } = props;
    control = <textarea {...rest} {...shared} rows={rows ?? 4} className={`${controlClass} py-3`} />;
  } else if (props.as === "select") {
    const {
      as: _as, label: _l, name: _n, id: _i, help: _h, error: _e, required: _r, className: _c,
      options, placeholder, defaultValue, ...rest
    } = props;
    const initial = defaultValue ?? (placeholder !== undefined && rest.value === undefined ? "" : undefined);
    control = (
      <div className="relative">
        <select {...rest} {...shared} defaultValue={initial} className={`${controlClass} appearance-none pr-12`}>
          {placeholder !== undefined ? (
            <option value="" disabled={required}>
              {placeholder}
            </option>
          ) : null}
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          size={20}
          className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-ink-muted"
        />
      </div>
    );
  } else {
    const { as: _as, label: _l, name: _n, id: _i, help: _h, error: _e, required: _r, className: _c, type, ...rest } = props;
    control = <input {...rest} {...shared} type={type ?? "text"} className={controlClass} />;
  }

  return (
    <div className={`vcc-field ${invalid ? "vcc-field--invalid" : ""} ${className ?? ""}`.trim()}>
      <label className="vcc-field__label" htmlFor={controlId}>
        {label}
        {required ? (
          // The native `required` attribute already tells screen readers; this is the visible word.
          <span aria-hidden="true" className="type-body-sm text-ink-muted">
            {" "}
            (required)
          </span>
        ) : null}
      </label>
      {control}
      {help ? (
        <p id={helpId} className="type-body-sm m-0 text-ink-muted">
          {help}
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="vcc-field__error m-0">
          <CircleAlert aria-hidden="true" size={16} strokeWidth={2.5} />
          <span>{error}</span>
        </p>
      ) : null}
    </div>
  );
}
