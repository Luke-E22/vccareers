import type { ReactNode } from "react";
import { buttonClasses } from "@/components/ui/Button";
import { Field, type FieldOption } from "@/components/ui/Field";
import { SearchInput } from "@/components/ui/SearchInput";
import { GOV_SEARCH_PATH, formatCount } from "./format";
import { GovFilterForm } from "./GovFilterForm";

export type GovSearchFormProps = {
  /** Every class across the agencies with data, for the placeholder. */
  total: number;
  q?: string;
  agency?: string | null;
  series?: string | null;
  /** One of the agency's own job families (from the agency page); kept as a hidden field. */
  family?: string | null;
  agencies: readonly FieldOption[];
  series_options: readonly FieldOption[];
  /** The polite live count under the bar ("24 jobs match"); omit on the landing. */
  resultsStatus?: ReactNode;
  /** Show the agency and series selects (the search page); the landing shows only the bar. */
  showFilters?: boolean;
  labelVisible?: boolean;
};

/**
 * The City and County job search: a GET form to /directory/government/search (q, agency, series), so
 * every state is a URL and it works with no JavaScript. The filters are a second GET form that keeps q
 * (and an agency job family, which the page drops if the agency changes).
 */
export function GovSearchForm({
  total,
  q = "",
  agency = null,
  series = null,
  family = null,
  agencies,
  series_options,
  resultsStatus,
  showFilters = false,
  labelVisible = true,
}: GovSearchFormProps) {
  return (
    <div className="flex flex-col gap-6">
      <SearchInput
        label="Search City and County jobs"
        labelVisible={labelVisible}
        placeholder={`Search ${formatCount(total)} jobs, like accounting, lifeguard or police`}
        action={GOV_SEARCH_PATH}
        defaultValue={q}
        hiddenParams={{ agency: agency ?? undefined, series: series ?? undefined, family: family ?? undefined }}
        resultsStatus={resultsStatus}
        className="max-w-measure"
      />
      {showFilters ? (
        <GovFilterForm
          action={GOV_SEARCH_PATH}
          label="Filter jobs"
          className="grid max-w-measure grid-cols-1 items-end gap-4 sm:grid-cols-[1fr_1fr_auto]"
        >
          {q ? <input type="hidden" name="q" value={q} /> : null}
          {/* Dropped by the search page when the agency changes: a family belongs to one agency. */}
          {family ? <input type="hidden" name="family" value={family} /> : null}
          <Field as="select" label="Agency" name="agency" options={[{ value: "", label: "All agencies" }, ...agencies]} defaultValue={agency ?? ""} />
          <Field
            as="select"
            label="Job family"
            name="series"
            options={[{ value: "", label: "All job families" }, ...series_options]}
            defaultValue={series ?? ""}
          />
          <button type="submit" className={buttonClasses({ variant: "secondary" })}>
            Apply filters
          </button>
        </GovFilterForm>
      ) : null}
    </div>
  );
}
