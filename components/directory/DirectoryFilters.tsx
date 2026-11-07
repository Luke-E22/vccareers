"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { buttonClasses } from "@/components/ui/Button";
import { TagGroup } from "@/components/ui/Tag";
import {
  DIRECTORY_CITIES,
  DIRECTORY_PARAMS,
  DIRECTORY_SIZES,
  clearDirectoryFilters,
  hasDirectoryFilters,
  isChoiceSelected,
  toggleChoice,
  toggleFlag,
  type DirectoryChoiceKey,
  type DirectoryFlagKey,
} from "@/lib/data/directory";
import { track } from "@/lib/analytics";
import { DirectoryLink } from "./DirectoryLink";
import { useDirectory } from "./DirectoryProvider";

/*
 * The filter Tag look (components/ui/Tag.tsx, variant `filter`, size `md`) on a link instead of a
 * button, so every filter works with no JavaScript. Same classes Tag uses: the 32px pill, the pill
 * focus ring, the 44px minimum width and the ::before that grows the hit area to 44px tall.
 * From 768px the rows wrap, and static Tags' wrap rule keeps a long industry name inside the column;
 * under 768px each group is one row that scrolls sideways, so the results are not 1,000px down.
 */
const FILTER_TAG_CLASS =
  "vcc-tag vcc-tag--filter focus-visible:rounded-pill min-w-11 justify-center relative before:absolute before:inset-x-0 before:-inset-y-1.5 shrink-0 md:shrink md:max-w-full md:whitespace-normal md:py-1 md:text-center";

/*
 * Under 768px: one row per group that scrolls sideways, bleeding to the screen edge (-mx-4 px-4
 * undoes the Container gutter). py-2 keeps the 44px hit areas and the 4px focus ring inside the
 * scroller, which clips both overflow directions once overflow-x is auto.
 */
const GROUP_CLASS =
  "min-w-0 flex-1 gap-y-3 max-md:-mx-4 max-md:flex-nowrap max-md:overflow-x-auto max-md:px-4 max-md:py-2 max-md:-my-2";

export interface DirectoryIndustryOption {
  slug: string;
  name: string;
}

export interface DirectoryFiltersProps {
  /** The industry chips to show (the page leaves out industries with no employers, audit D10). */
  industries: readonly DirectoryIndustryOption[];
  /** Title of the career type in the URL (the quiz links here), for the removable chip. */
  careerTypeTitle: string | null;
  /**
   * Show the Hiring now chip and its caption. The page turns it off while no employer has a
   * current opening post (audit D10). Default true.
   */
  showHiringNow?: boolean;
}

function FilterRow({ label, groupLabel, children }: { label: string; groupLabel?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2 md:flex-row md:items-start md:gap-4">
      {/* The group's accessible name comes from TagGroup's aria-label; this is the same word for sighted readers. */}
      <span aria-hidden="true" className="type-label text-ink md:w-24 md:shrink-0 md:pt-2">
        {label}
      </span>
      <TagGroup label={groupLabel ?? label} className={GROUP_CLASS}>
        {children}
      </TagGroup>
    </div>
  );
}

/**
 * Directory filter Tags (brand patterns.md "Directory"): industry, city, size, Hiring now and
 * Members only, plus a removable `Hiring for {career type}` chip when the URL names one. Each Tag
 * is a link to the URL with that param toggled; `aria-pressed` shows its state with or without
 * JavaScript. Hiring now is left out while `showHiringNow` is false.
 */
export function DirectoryFilters({ industries, careerTypeTitle, showHiringNow = true }: DirectoryFiltersProps) {
  const { query, serverQuery } = useDirectory();
  const ref = useRef<HTMLElement>(null);
  const lastPressed = useRef(new Map<string, string>());

  // Under 768px a pressed Tag can sit past the edge of its sideways row (Oxnard, Ventura): bring
  // it into view when the page opens and when Back or Forward changes it. A row the reader has
  // scrolled is left alone unless its pressed Tag changed. Only the row scrolls, never the page.
  useEffect(() => {
    for (const row of ref.current?.querySelectorAll<HTMLElement>("[role=group]") ?? []) {
      const pressed = row.querySelector<HTMLElement>("[aria-pressed=true]");
      const key = row.getAttribute("aria-label") ?? "";
      const value = pressed?.textContent ?? "";
      if (lastPressed.current.get(key) === value) continue;
      lastPressed.current.set(key, value);
      if (!pressed || row.scrollWidth <= row.clientWidth) continue;
      const r = row.getBoundingClientRect();
      const c = pressed.getBoundingClientRect();
      if (c.left < r.left || c.right > r.right) row.scrollLeft += c.left - r.left - 16;
    }
  }, [serverQuery]);

  function choice(key: DirectoryChoiceKey, value: string | null, label: string, param = value) {
    const pressed = isChoiceSelected(query, key, value);
    return (
      <DirectoryLink
        key={value ?? "all"}
        to={toggleChoice(query, key, value)}
        pressed={pressed}
        className={FILTER_TAG_CLASS}
        onNavigate={() => {
          if (!pressed && value !== null) track("filter_apply", { filter: `${DIRECTORY_PARAMS[key]}:${param}` });
        }}
      >
        {label}
      </DirectoryLink>
    );
  }

  function flag(key: DirectoryFlagKey, label: string) {
    const pressed = query[key];
    return (
      <DirectoryLink
        to={toggleFlag(query, key)}
        pressed={pressed}
        className={FILTER_TAG_CLASS}
        onNavigate={() => {
          if (!pressed) track("filter_apply", { filter: DIRECTORY_PARAMS[key] });
        }}
      >
        {label}
      </DirectoryLink>
    );
  }

  return (
    <section ref={ref} aria-labelledby="directory-filters-heading" className="flex flex-col gap-5">
      <h2 id="directory-filters-heading" className="sr-only">
        Filters
      </h2>

      {query.careerType ? (
        <div className="flex flex-col gap-2 md:flex-row md:items-start md:gap-4">
          <span className="type-label text-ink md:w-24 md:shrink-0 md:pt-2">Career type</span>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <DirectoryLink
              to={toggleChoice(query, "careerType", null)}
              focus="results"
              aria-label={`Remove filter: Hiring for ${careerTypeTitle ?? query.careerType}`}
              className="vcc-tag vcc-tag--filter focus-visible:rounded-pill relative min-w-11 max-w-full whitespace-normal border-brand bg-brand py-1 text-on-brand before:absolute before:inset-x-0 before:-inset-y-1.5 hover:border-brand-deep hover:bg-brand-deep"
            >
              Hiring for {careerTypeTitle ?? query.careerType}
              <X size={16} aria-hidden="true" className="size-4 shrink-0" />
            </DirectoryLink>
          </div>
        </div>
      ) : null}

      <FilterRow label="Industry">
        {choice("industry", null, "All")}
        {industries.map((i) => choice("industry", i.slug, i.name))}
      </FilterRow>

      <FilterRow label="City">
        {choice("city", null, "All")}
        {DIRECTORY_CITIES.map((c) => choice("city", c.name, c.name, c.param))}
      </FilterRow>

      <FilterRow label="Size" groupLabel="Size, in employees">
        {choice("size", null, "All")}
        {DIRECTORY_SIZES.map((s) => choice("size", s.value, s.label, s.param))}
      </FilterRow>

      <div className="flex flex-col gap-2">
        <FilterRow label="Show only">
          {showHiringNow ? flag("hiringNow", "Hiring now") : null}
          {flag("membersOnly", "Members only")}
        </FilterRow>
        {showHiringNow ? (
          <p className="type-caption text-ink-muted md:pl-28">Hiring now means an opening posted in the last 30 days.</p>
        ) : null}
      </div>

      {hasDirectoryFilters(query) ? (
        // In the Tag column from 768px (label column w-24 plus gap-4); -ml-4 cancels the small ghost
        // Button's padding so its text lines up with the Tags above.
        <div className="md:pl-28">
          <DirectoryLink
            to={clearDirectoryFilters(query)}
            focus="results"
            className={buttonClasses({ variant: "ghost", size: "sm", className: "-ml-4" })}
          >
            Clear filters
          </DirectoryLink>
        </div>
      ) : null}
    </section>
  );
}
