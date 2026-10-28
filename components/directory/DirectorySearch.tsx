"use client";

import { useEffect, useRef, useState } from "react";
import { SearchInput } from "@/components/ui/SearchInput";
import { DIRECTORY_PATH, directoryHiddenParams, directoryPlaceholder, withSearch } from "@/lib/data/directory";
import { track } from "@/lib/analytics";
import { useDirectory } from "./DirectoryProvider";

export interface DirectorySearchProps {
  /** Every listed employer (the live count the placeholder carries). */
  listed: number;
  /** Results for the query the server rendered, for the directory_search event. */
  total: number;
}

/**
 * The directory's SearchInput: a GET form to /directory that keeps the active filters as hidden
 * inputs (works with no JavaScript); with JavaScript it pushes the URL without a reload.
 * Sends `directory_search` with the query length and the result count, never the text (SPEC 13.4).
 */
export function DirectorySearch({ listed, total }: DirectorySearchProps) {
  const { query, serverQuery, navigate } = useDirectory();
  const [value, setValue] = useState(query.q ?? "");

  // Back, Forward and Clear filters change the URL's q under the input; follow it.
  const urlQ = query.q ?? "";
  useEffect(() => {
    setValue(urlQ);
  }, [urlQ]);

  // One event per distinct search the server rendered, including a page opened with ?q=.
  const tracked = useRef<string | null>(null);
  const renderedQ = serverQuery.q;
  useEffect(() => {
    if (!renderedQ) {
      tracked.current = null;
      return;
    }
    if (tracked.current === renderedQ) return;
    tracked.current = renderedQ;
    track("directory_search", { query_length: renderedQ.length, results: total });
  }, [renderedQ, total]);

  return (
    <div className="flex max-w-measure flex-col gap-2">
      <SearchInput
        label="Search employers"
        placeholder={directoryPlaceholder(listed)}
        action={DIRECTORY_PATH}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onSubmit={(e) => {
          e.preventDefault();
          navigate(withSearch(query, value));
        }}
        hiddenParams={directoryHiddenParams(query)}
      />
      {/* Under 640px the placeholder is cut off after "by", and the label is screen-reader only, so the
          hint that teaches the search is repeated here. */}
      <p className="type-body-sm text-ink-muted sm:hidden">Try a name, a city like Oxnard, or a role like nurse.</p>
    </div>
  );
}
