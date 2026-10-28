"use client";

import { useEffect, useId, useRef, type KeyboardEvent as ReactKeyboardEvent, type Ref } from "react";

/** How a selection was made, so the quiz page can decide whether to auto-advance. */
export type SelectSource = "activate" | "arrow" | "shortcut";

export type QuizOptionKey = "A" | "B" | "C" | "D" | "E";

export interface QuizOptionItem {
  key: QuizOptionKey;
  /** Under 60 characters; keep options parallel in form. */
  label: string;
  /** Under 50 characters; the concrete job families, e.g. `Trades, manufacturing, field work`. */
  hint?: string;
}

/*
 * Focus styling shared by the quiz tiles and the Likert points (brand/README.md "States and accessibility").
 * Two bundle.css collisions are worked around here with utilities:
 * - `.vcc-root :focus-visible` sets `border-radius: var(--radius-md)`, which outranks the tile's own radius,
 *   so the radius is restated with a utility.
 * - `.vcc-quiz-option[aria-checked="true"]` (and `.vcc-likert__opt[aria-checked="true"]`) sets `box-shadow`
 *   to the sticker lift with equal specificity and later order, which removes the focus ring from the
 *   selected tile. The ring is drawn as a 2px outline 2px out instead, the same geometry as the two-ring
 *   box shadow, so it survives the lift.
 */
export const radioFocusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";
}

interface RovingRadioGroupOptions<K extends string | number> {
  keys: readonly K[];
  value: K | null | undefined;
  onChange: (key: K, source: SelectSource) => void;
  /** Maps a KeyboardEvent.key to an option key, for the letter or number shortcuts. */
  shortcut: (eventKey: string) => K | undefined;
  /** Also listen on the document, so the shortcut works when focus is outside the group. */
  autoKeyboard: boolean;
}

/**
 * Radio group keyboard behavior (WAI-ARIA radio group pattern) shared by QuizOptionGroup and LikertScale:
 * roving tabindex (the checked item, or the first, is the one tab stop), arrow keys move focus and select
 * with wrap-around, shortcut keys select, and Space or Enter activate the focused native button.
 */
export function useRovingRadioGroup<K extends string | number>({
  keys,
  value,
  onChange,
  shortcut,
  autoKeyboard,
}: RovingRadioGroupOptions<K>) {
  const groupRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const checkedIndex = value == null ? -1 : keys.indexOf(value);
  const tabbableIndex = checkedIndex >= 0 ? checkedIndex : 0;

  function select(index: number, source: SelectSource, moveFocus: boolean) {
    const key = keys[index];
    if (key === undefined) return;
    if (moveFocus) itemRefs.current[index]?.focus();
    onChange(key, source);
  }

  function onKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const focused = itemRefs.current.findIndex((el) => el !== null && el === event.target);
    const from = focused >= 0 ? focused : tabbableIndex;
    const count = keys.length;
    if (count === 0) return;

    switch (event.key) {
      case "ArrowDown":
      case "ArrowRight":
        event.preventDefault();
        select((from + 1) % count, "arrow", true);
        return;
      case "ArrowUp":
      case "ArrowLeft":
        event.preventDefault();
        select((from - 1 + count) % count, "arrow", true);
        return;
      default: {
        if (event.repeat) return;
        const key = shortcut(event.key);
        if (key === undefined) return;
        event.preventDefault();
        select(keys.indexOf(key), "shortcut", true);
      }
    }
  }

  // The document listener reads the latest render's keys and onChange through this ref, so it subscribes
  // once per autoKeyboard change. (useEffectEvent would do this, but eslint-plugin-react-hooks 5.2 does not
  // recognize it yet.)
  const documentKeyDown = useRef<(event: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    documentKeyDown.current = (event) => {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return;
      // Inside the group the group's own handler already ran.
      if (event.target instanceof Node && groupRef.current?.contains(event.target)) return;
      if (isEditableTarget(event.target)) return;
      const key = shortcut(event.key);
      if (key === undefined) return;
      event.preventDefault();
      select(keys.indexOf(key), "shortcut", false);
    };
  });

  useEffect(() => {
    if (!autoKeyboard) return;
    const listener = (event: KeyboardEvent) => documentKeyDown.current(event);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, [autoKeyboard]);

  return {
    groupRef,
    onKeyDown,
    tabbableIndex,
    checkedIndex,
    itemRef: (index: number) => (el: HTMLButtonElement | null) => {
      itemRefs.current[index] = el;
    },
    select,
  };
}

export interface QuizOptionProps {
  /** The letter shown in the key cap; also the keyboard shortcut. */
  optionKey: QuizOptionKey;
  label: string;
  hint?: string;
  checked: boolean;
  /** Roving tabindex: 0 for the group's one tab stop, -1 for the rest. */
  tabIndex: 0 | -1;
  onSelect: () => void;
  ref?: Ref<HTMLButtonElement>;
}

/**
 * A large selectable tile for one quiz answer, with a letter key, a label and an optional hint.
 * Rest, hover (`line-strong` border), selected (`brand-tint` fill, sticker lift, the key fills `brand`), focus.
 * No icons or images in tiles. Render inside QuizOptionGroup, which owns the radio keyboard behavior.
 */
export function QuizOption({ optionKey, label, hint, checked, tabIndex, onSelect, ref }: QuizOptionProps) {
  const id = useId();
  const keyId = `${id}-key`;
  const labelId = `${id}-label`;
  const hintId = `${id}-hint`;

  return (
    <button
      ref={ref}
      type="button"
      role="radio"
      aria-checked={checked}
      aria-labelledby={`${keyId} ${labelId}`}
      aria-describedby={hint ? hintId : undefined}
      aria-keyshortcuts={optionKey}
      tabIndex={tabIndex}
      onClick={onSelect}
      className={`vcc-quiz-option rounded-xl ${radioFocusRing}`}
    >
      <span className="vcc-quiz-option__key" id={keyId}>
        {optionKey}
      </span>
      <span className="vcc-quiz-option__text">
        <span className="vcc-quiz-option__label" id={labelId}>
          {label}
        </span>
        {hint ? (
          <span className="vcc-quiz-option__hint" id={hintId}>
            {hint}
          </span>
        ) : null}
      </span>
    </button>
  );
}

export interface QuizOptionGroupProps {
  /** Three to five options, keyed A to E in order. */
  options: readonly QuizOptionItem[];
  /** The selected key, or null when unanswered. */
  value: QuizOptionKey | null | undefined;
  /**
   * Called on every selection, including re-selecting the current value (so Enter confirms an answer
   * after Back). The quiz page owns the 250ms auto-advance; `source` tells it how the answer was picked.
   */
  onChange: (key: QuizOptionKey, source: SelectSource) => void;
  /** id of the question heading (the page renders it in an h2). */
  labelledBy: string;
  /** Bind the A to E shortcuts on the whole document, not only while focus is inside the group. */
  autoKeyboard?: boolean;
  className?: string;
}

/**
 * One multiple-choice quiz question's answers: a `radiogroup` of QuizOption tiles labelled by the question.
 * Arrow keys move and select, letters A to E select, Space and Enter select the focused tile.
 */
export function QuizOptionGroup({
  options,
  value,
  onChange,
  labelledBy,
  autoKeyboard = false,
  className = "",
}: QuizOptionGroupProps) {
  const keys = options.map((option) => option.key);
  const radio = useRovingRadioGroup<QuizOptionKey>({
    keys,
    value,
    onChange,
    shortcut: (eventKey) => {
      const upper = eventKey.toUpperCase();
      return keys.find((key) => key === upper);
    },
    autoKeyboard,
  });

  return (
    <div
      ref={radio.groupRef}
      role="radiogroup"
      aria-labelledby={labelledBy}
      onKeyDown={radio.onKeyDown}
      className={`flex flex-col gap-3 ${className}`}
    >
      {options.map((option, index) => (
        <QuizOption
          key={option.key}
          ref={radio.itemRef(index)}
          optionKey={option.key}
          label={option.label}
          hint={option.hint}
          checked={index === radio.checkedIndex}
          tabIndex={index === radio.tabbableIndex ? 0 : -1}
          onSelect={() => radio.select(index, "activate", false)}
        />
      ))}
    </div>
  );
}
