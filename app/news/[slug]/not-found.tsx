import { Band } from "@/components/layout/Band";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button } from "@/components/ui/Button";

/** A post that does not exist, was taken down, or whose employer's membership has lapsed. */
export default function NewsPostNotFound() {
  return (
    <Band tone="surface" aria-labelledby="post-missing-title">
      <SectionHeader
        as="h1"
        id="post-missing-title"
        title="This post is not available"
        intro="It may have been taken down by the employer or by us. See the latest news from local employers instead."
      />
      <Button href="/news" variant="primary">
        See all news
      </Button>
    </Band>
  );
}
