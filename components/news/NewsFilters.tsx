import type { ReactNode } from "react";
import { TagGroup } from "@/components/ui/Tag";
import { NewsFilterForm } from "./NewsFilterForm";
import { NEWS_TYPE_FILTER_LABEL, NEWS_TYPE_VALUES, type NewsTypeValue } from "./filters";

/*
 * Same classes as the `filter` Tag in components/ui/Tag.tsx (vcc-tag--filter, the 44px-wide minimum,
 * the pill focus ring and the invisible ::before that grows the hit area to 44px). That Tag is a
 * `type="button"`; these chips are submit buttons so the filters work without JavaScript.
 */
const CHIP_CLASS =
  "vcc-tag vcc-tag--filter focus-visible:rounded-pill min-w-11 justify-center relative before:absolute before:inset-x-0 before:-inset-y-1.5";

export type FilterChipProps = {
  name: "type" | "industry";
  /** The value this chip selects. */
  value: string;
  pressed: boolean;
  children: ReactNode;
};

/**
 * A filter chip that submits its group's form: `<button type="submit" aria-pressed>`. A pressed chip
 * submits an empty value, so pressing it again clears that filter.
 */
export function FilterChip({ name, value, pressed, children }: FilterChipProps) {
  return (
    <button type="submit" name={name} value={pressed ? "" : value} aria-pressed={pressed} className={CHIP_CLASS}>
      {children}
    </button>
  );
}

export type NewsFiltersProps = {
  type: NewsTypeValue | null;
  /** Selected industry slug. */
  industry: string | null;
  industries: readonly { slug: string; name: string }[];
};

/**
 * The /news filters (brand patterns.md "News"): one chip row by post type and one by industry, each
 * a labelled group of `aria-pressed` buttons with `All` first.
 */
export function NewsFilters({ type, industry, industries }: NewsFiltersProps) {
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        {/* The visible label; the group carries the same name for assistive tech. */}
        <p className="type-label text-ink" aria-hidden="true">
          Type
        </p>
        <NewsFilterForm keep={{ industry }}>
          <TagGroup label="Type">
            <FilterChip name="type" value="" pressed={type === null}>
              All
            </FilterChip>
            {NEWS_TYPE_VALUES.map((t) => (
              <FilterChip key={t} name="type" value={t} pressed={type === t}>
                {NEWS_TYPE_FILTER_LABEL[t]}
              </FilterChip>
            ))}
          </TagGroup>
        </NewsFilterForm>
      </div>
      {industries.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="type-label text-ink" aria-hidden="true">
            Industry
          </p>
          <NewsFilterForm keep={{ type }}>
            <TagGroup label="Industry">
              <FilterChip name="industry" value="" pressed={industry === null}>
                All
              </FilterChip>
              {industries.map((i) => (
                <FilterChip key={i.slug} name="industry" value={i.slug} pressed={industry === i.slug}>
                  {i.name}
                </FilterChip>
              ))}
            </TagGroup>
          </NewsFilterForm>
        </div>
      ) : null}
    </div>
  );
}
