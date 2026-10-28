"use client";

import { buttonClasses } from "@/components/ui/Button";
import { nextDirectoryPage, type DirectoryQuery } from "@/lib/data/directory";
import { DirectoryLink } from "./DirectoryLink";

export interface DirectoryLoadMoreProps {
  /** The query the server rendered. */
  query: DirectoryQuery;
  /** Pages of 24 the grid shows now. */
  pagesShown: number;
  /** Cards the grid shows now: focus moves to the first new one. */
  shown: number;
}

/**
 * `Load more`: a ghost link to the next page's URL (`?page=2` shows the first 48). With JavaScript
 * the new cards render in place and focus moves to the first of them.
 */
export function DirectoryLoadMore({ query, pagesShown, shown }: DirectoryLoadMoreProps) {
  return (
    <div className="mt-10 flex justify-center">
      <DirectoryLink to={nextDirectoryPage(query, pagesShown)} focus={shown} className={buttonClasses({ variant: "ghost" })}>
        Load more
      </DirectoryLink>
    </div>
  );
}
