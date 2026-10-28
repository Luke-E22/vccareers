import { describe, expect, it } from "vitest";
import { DIRECTORY_DEFAULT_OG_IMAGE, DIRECTORY_DEFAULT_TWITTER_IMAGE, directoryPageMetadata } from "./directoryMetadata";

describe("directoryPageMetadata", () => {
  it("adds the brand OG and X images to pageMetadata", () => {
    const m = directoryPageMetadata({ title: "Employers in Ventura County", description: "d", path: "/directory" });
    expect(m.title).toBe("Employers in Ventura County");
    expect(m.alternates).toEqual({ canonical: "/directory" });
    expect(m.openGraph?.images).toEqual([DIRECTORY_DEFAULT_OG_IMAGE]);
    expect(DIRECTORY_DEFAULT_OG_IMAGE).toMatchObject({ url: "/opengraph-image.png", width: 1200, height: 630 });
    expect(m.twitter?.images).toEqual([DIRECTORY_DEFAULT_TWITTER_IMAGE]);
    expect(m.twitter).toMatchObject({ card: "summary_large_image" });
  });

  it("keeps a page's own image", () => {
    const m = directoryPageMetadata({ title: "t", description: "d", path: "/x", image: "/custom.png" });
    expect(m.openGraph?.images).toEqual([{ url: "/custom.png" }]);
  });

  it("keeps noindex", () => {
    const m = directoryPageMetadata({ title: "t", description: "d", path: "/x", noindex: true });
    expect(m.robots).toEqual({ index: false, follow: false });
  });
});
