/**
 * DOM ids shared by the directory's server and client parts. A plain module, because a constant
 * exported from a "use client" file reaches Server Components as a client reference, not a string.
 */

/** The results heading: where focus goes when the control a reader used goes away. */
export const DIRECTORY_RESULTS_HEADING_ID = "directory-results-heading";

/** The results list. Each card's item carries `data-directory-index`. */
export const DIRECTORY_RESULTS_LIST_ID = "directory-results-list";
