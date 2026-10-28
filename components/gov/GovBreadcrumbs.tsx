import Link from "next/link";
import { ChevronRight } from "lucide-react";
// @ts-expect-error TS5097: a .ts extension needs allowImportingTsExtensions; the module still resolves and is typed.
import { breadcrumbs, serializeJsonLd } from "@/lib/seo/jsonld.ts";

/*
 * "@/lib/seo/jsonld" and "@/lib/seo/JsonLd" are one path on a case-insensitive file system (macOS), so
 * the builders are imported by full file name, the same workaround as components/careers/seo.ts and
 * components/directory/ProfileJsonLd.tsx.
 */

export interface GovCrumb {
  name: string;
  path: string;
}

/** The trail from Directory down to `items`' last entry, which is the current page. */
export function govTrail(...items: GovCrumb[]): GovCrumb[] {
  return [{ name: "Directory", path: "/directory" }, { name: "City and County careers", path: "/directory/government" }, ...items];
}

/** BreadcrumbList JSON-LD (SPEC 13.1) for the trail. */
export function GovBreadcrumbJsonLd({ items }: { items: readonly GovCrumb[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbs(items)) }} />;
}

/**
 * The visible breadcrumb, matching the JSON-LD. The last item is the current page. Links are 44px
 * tall targets.
 */
export function GovBreadcrumbs({ items, className = "" }: { items: readonly GovCrumb[]; className?: string }) {
  const trail = items.slice(0, -1);
  const current = items[items.length - 1];
  return (
    <nav aria-label="Breadcrumb" className={className}>
      <ol className="type-body-sm flex flex-wrap items-center gap-x-2 text-ink-muted">
        {trail.map((item) => (
          <li key={item.path} className="flex items-center gap-2">
            <Link
              href={item.path}
              className="inline-flex min-h-11 items-center text-link underline underline-offset-2 hover:no-underline"
            >
              {item.name}
            </Link>
            <ChevronRight size={16} aria-hidden="true" className="shrink-0" />
          </li>
        ))}
        {current ? (
          <li className="flex min-h-11 items-center">
            <span aria-current="page">{current.name}</span>
          </li>
        ) : null}
      </ol>
    </nav>
  );
}
