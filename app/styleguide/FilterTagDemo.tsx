"use client";

import { useState } from "react";
import { Tag, TagGroup, type TagSize } from "@/components/ui/Tag";

const LEVELS = ["High school", "Certificate", "Associate degree", "Bachelor's"] as const;

export type FilterTagDemoProps = {
  /** Group label; must be unique on the page. */
  label?: string;
  size?: TagSize;
  className?: string;
};

/**
 * The Tag preview's education-level chip row, live: `All` clears the set, the others toggle. Each chip is a
 * `<button aria-pressed>` inside a labelled group.
 */
export function FilterTagDemo({ label = "Education level", size, className }: FilterTagDemoProps) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());

  function toggle(level: string) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(level)) next.delete(level);
      else next.add(level);
      return next;
    });
  }

  return (
    <TagGroup label={label} className={className}>
      <Tag variant="filter" size={size} pressed={selected.size === 0} onClick={() => setSelected(new Set())}>
        All
      </Tag>
      {LEVELS.map((level) => (
        <Tag key={level} variant="filter" size={size} pressed={selected.has(level)} onClick={() => toggle(level)}>
          {level}
        </Tag>
      ))}
    </TagGroup>
  );
}
