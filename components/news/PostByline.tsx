import Image from "next/image";
import Link from "next/link";
import { employerInitials } from "@/components/ui/EmployerCard";
import { NEWS_TYPE_TAG } from "@/components/ui/NewsCard";
import { Tag } from "@/components/ui/Tag";
import type { NewsTypeValue } from "./filters";

export type PostBylineProps = {
  employer: { slug: string; name: string; logoUrl: string | null };
  type: NewsTypeValue;
};

/**
 * Who posted: the employer's logo (56px tile, as on EmployerCard), the name linking to their
 * directory profile, and the post type Tag.
 */
export function PostByline({ employer, type }: PostBylineProps) {
  const tag = NEWS_TYPE_TAG[type];
  return (
    <div className="flex items-center gap-4">
      {employer.logoUrl ? (
        <span className="vcc-employer__logo">
          <Image src={employer.logoUrl} alt={`${employer.name} logo`} width={56} height={56} />
        </span>
      ) : (
        <span className="vcc-employer__logo" aria-hidden="true">
          {employerInitials(employer.name)}
        </span>
      )}
      <div className="flex min-w-0 flex-col items-start gap-1.5">
        <Link
          href={`/directory/${employer.slug}`}
          className="type-label text-link underline underline-offset-2"
        >
          {employer.name}
        </Link>
        <Tag variant={tag.variant} size="sm">
          {tag.label}
        </Tag>
      </div>
    </div>
  );
}
