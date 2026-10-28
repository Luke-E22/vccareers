/**
 * The /admin/employers URL contract: q (name, slug or city), status, outreach, page, and edit (the
 * slug whose inline editor is open). Parsing drops unknown values, so a bad link shows everything
 * instead of an error. The CSV export takes the same params (without page and edit).
 */
import { EMPLOYER_STATUSES, OUTREACH_STATUSES, type EmployerStatus, type OutreachStatus } from "./types";

export const ADMIN_EMPLOYERS_PATH = "/admin/employers";
export const ADMIN_EMPLOYERS_EXPORT_PATH = "/admin/employers/export";
export const ADMIN_EMPLOYERS_PER_PAGE = 50;
const MAX_Q = 100;

export interface EmployerFilters {
  q: string;
  status: EmployerStatus | null;
  outreach: OutreachStatus | null;
  /** 1-based. */
  page: number;
}

export type SearchParamsLike = Record<string, string | string[] | undefined> | URLSearchParams;

function first(params: SearchParamsLike, key: string): string | undefined {
  if (params instanceof URLSearchParams) return params.get(key) ?? undefined;
  const value = params[key];
  return Array.isArray(value) ? value[0] : value;
}

function oneOf<T extends string>(value: string | undefined, allowed: readonly T[]): T | null {
  const v = value?.trim().toLowerCase();
  return v && (allowed as readonly string[]).includes(v) ? (v as T) : null;
}

export function parseEmployerFilters(params: SearchParamsLike): EmployerFilters {
  const q = (first(params, "q") ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_Q);
  const page = Number.parseInt(first(params, "page") ?? "", 10);
  return {
    q,
    status: oneOf(first(params, "status"), EMPLOYER_STATUSES),
    outreach: oneOf(first(params, "outreach"), OUTREACH_STATUSES),
    page: Number.isFinite(page) && page >= 1 && page <= 10_000 ? page : 1,
  };
}

/** The slug whose editor is open, or null. */
export function parseEditSlug(params: SearchParamsLike): string | null {
  const value = first(params, "edit")?.trim().toLowerCase();
  return value && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) && value.length <= 120 ? value : null;
}

/** Query string in a fixed order: q, status, outreach, page (page 1 and blanks left out), then edit. */
export function employerFilterQuery(filters: Partial<EmployerFilters>, extra: { edit?: string | null } = {}): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.status) params.set("status", filters.status);
  if (filters.outreach) params.set("outreach", filters.outreach);
  if (filters.page && filters.page > 1) params.set("page", String(filters.page));
  if (extra.edit) params.set("edit", extra.edit);
  return params.toString();
}

export function employersHref(filters: Partial<EmployerFilters>, extra: { edit?: string | null; hash?: string } = {}): string {
  const query = employerFilterQuery(filters, extra);
  return `${ADMIN_EMPLOYERS_PATH}${query ? `?${query}` : ""}${extra.hash ? `#${extra.hash}` : ""}`;
}

/** The CSV export of the current filtered view (every page). */
export function employersExportHref(filters: Partial<EmployerFilters>): string {
  const query = employerFilterQuery({ q: filters.q, status: filters.status, outreach: filters.outreach });
  return `${ADMIN_EMPLOYERS_EXPORT_PATH}${query ? `?${query}` : ""}`;
}

/** True when any filter narrows the list. */
export function hasEmployerFilters(filters: EmployerFilters): boolean {
  return Boolean(filters.q || filters.status || filters.outreach);
}
