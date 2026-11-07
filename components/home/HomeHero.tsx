import Image from "next/image";
import Link from "next/link";
import { Band } from "@/components/layout/Band";
import { Button } from "@/components/ui/Button";
import { site } from "@/lib/site";
import { HomeStatTiles } from "./HomeStatTiles";
import type { HomeStatTile } from "./stat-tiles";

export const HOME_TITLE_ID = "home-title";

export interface HomeHeroProps {
  tiles: readonly HomeStatTile[];
  asOf: string;
}

/**
 * Home band 1 on `surface` (brand patterns.md "Home" 1): the display-xl headline with the page's one
 * `.vcc-highlight` phrase, a body-lg line, the page's one accent Button (`Take the quiz`; the header
 * hides its own on "/") beside the secondary `Browse the directory`, and the founding partner
 * caption. Right column from 1024px: the stacked logo on a brand-tint panel, until real photos
 * exist (brand README "Imagery"). Under it, the live-count stat tiles.
 */
export function HomeHero({ tiles, asOf }: HomeHeroProps) {
  return (
    <Band tone="surface" id="home-hero" aria-labelledby={HOME_TITLE_ID} containerClassName="flex flex-col gap-12 md:gap-16">
      <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-16">
        <div className="flex flex-col gap-6">
          <p className="type-eyebrow text-brand-deep">{site.formalName}</p>
          <h1 id={HOME_TITLE_ID} className="type-display-xl max-w-[16ch] text-ink">
            Find the job you want. <span className="vcc-highlight">Right here.</span>
          </h1>
          <p className="type-body-lg max-w-measure text-ink-muted">
            A free 6-minute career quiz for Ventura County students. See which jobs fit you, what they pay here and who hires
            for them, from Oxnard to Simi Valley. No account, no email.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button href="/quiz" variant="accent" size="lg">
              Take the quiz
            </Button>
            <Button href="/directory" variant="secondary" size="lg">
              Browse the directory
            </Button>
          </div>
          {/* [CONFIRM: Curri logo files and approval (SPEC 4, 15 item 2)] Until then the partner is named in text. */}
          <p className="type-caption text-ink-muted" data-testid="founding-partner">
            Founding partner:{" "}
            <Link
              href={site.foundingPartner.href}
              className="inline-flex min-h-11 items-center rounded-md text-link underline underline-offset-2 hover:no-underline"
            >
              {site.foundingPartner.name}
            </Link>
          </p>
        </div>
        <div className="hidden aspect-[4/3] items-center justify-center rounded-xl bg-brand-tint p-10 lg:flex">
          <Image
            src="/brand/vc-careers-logo-stacked.svg"
            alt={`${site.name} logo`}
            width={535}
            height={313}
            className="h-auto w-full max-w-[320px]"
          />
        </div>
      </div>
      <HomeStatTiles tiles={tiles} asOf={asOf} />
    </Band>
  );
}
