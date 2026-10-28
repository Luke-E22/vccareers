import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";

export interface CheckboxChoice {
  value: string;
  label: string;
}

export interface CheckboxGroupProps {
  /** The fieldset legend, styled like a Field label. */
  legend: string;
  /** Form field name; every checked box sends one value. */
  name: string;
  id: string;
  choices: readonly CheckboxChoice[];
  checked: ReadonlySet<string>;
  onToggle: (value: string, on: boolean) => void;
  help?: ReactNode;
  error?: string;
  /** Columns from 768px. */
  columns?: 2 | 3;
  disabled?: boolean;
}

/**
 * A set of checkboxes in a fieldset (the Field pattern for multiple choice): legend, optional help
 * and an error in danger with the icon, both linked from the fieldset by aria-describedby. Each
 * row is at least 44px tall so the whole label is the target.
 */
export function CheckboxGroup({ legend, name, id, choices, checked, onToggle, help, error, columns = 2, disabled = false }: CheckboxGroupProps) {
  const helpId = help ? `${id}-help` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [helpId, errorId].filter(Boolean).join(" ") || undefined;
  return (
    <fieldset id={id} aria-describedby={describedBy} aria-invalid={error ? true : undefined} disabled={disabled} className="vcc-field m-0 min-w-0 border-0 p-0">
      <legend className="vcc-field__label mb-2 p-0">{legend}</legend>
      {help ? (
        <p id={helpId} className="type-body-sm m-0 text-ink-muted">
          {help}
        </p>
      ) : null}
      <div className={`grid gap-x-6 gap-y-1 ${columns === 3 ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
        {choices.map((choice) => {
          const boxId = `${id}-${choice.value.replace(/[^a-z0-9-]+/gi, "-").toLowerCase()}`;
          return (
            <label key={choice.value} htmlFor={boxId} className="type-body flex min-h-11 cursor-pointer items-center gap-3">
              <input
                id={boxId}
                type="checkbox"
                name={name}
                value={choice.value}
                checked={checked.has(choice.value)}
                onChange={(e) => onToggle(choice.value, e.target.checked)}
                className="size-5 shrink-0 cursor-pointer rounded-sm accent-brand"
              />
              <span>{choice.label}</span>
            </label>
          );
        })}
      </div>
      {error ? (
        <p id={errorId} className="vcc-field__error m-0">
          <CircleAlert aria-hidden="true" size={16} strokeWidth={2.5} />
          <span>{error}</span>
        </p>
      ) : null}
    </fieldset>
  );
}
