import { serializeJsonLd } from "./jsonld";

/** Renders one or more JSON-LD objects. Server Component. Not named JsonLd.tsx: on a case-insensitive disk webpack would resolve "@/lib/seo/jsonld" to it. */
export function JsonLdScript({ data }: { data: Record<string, unknown> | Record<string, unknown>[] }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
