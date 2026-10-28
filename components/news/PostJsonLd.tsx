import { breadcrumbs, event, serializeJsonLd } from "@/lib/seo/jsonld";

/*
 * Renders the same <script> as lib/seo/JsonLd.tsx. That file cannot be imported here: on a
 * case-insensitive file system (macOS) TypeScript resolves "@/lib/seo/JsonLd" to jsonld.ts and fails
 * with TS1149, as noted in app/directory/page.tsx.
 */
export type PostJsonLdProps = {
  slug: string;
  title: string;
  excerpt: string;
  type: "opening" | "update" | "event";
  eventStartsAt: string | null;
  eventLocation: string | null;
  employerName: string;
};

/** BreadcrumbList for every post, and Event for an event post with a start time (SPEC 13.1). */
export function PostJsonLd({ slug, title, excerpt, type, eventStartsAt, eventLocation, employerName }: PostJsonLdProps) {
  const data: Record<string, unknown>[] = [
    breadcrumbs([
      { name: "News", path: "/news" },
      { name: title, path: `/news/${slug}` },
    ]),
  ];
  if (type === "event" && eventStartsAt) {
    data.push(
      event({ slug, title, excerpt, startsAt: eventStartsAt, location: eventLocation, employerName, url: null }),
    );
  }
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
