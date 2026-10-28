import { describe, expect, it } from "vitest";
import { defaultSiteUrl } from "./env";

describe("defaultSiteUrl", () => {
  it("is the canonical domain in Vercel production, never localhost", () => {
    expect(defaultSiteUrl({ vercelEnv: "production", vercelUrl: "vccareer-abc.vercel.app" })).toBe("https://vccareer.com");
  });

  it("is the deployment URL on a preview, and the dev server locally", () => {
    expect(defaultSiteUrl({ vercelEnv: "preview", vercelUrl: "vccareer-git-x.vercel.app" })).toBe("https://vccareer-git-x.vercel.app");
    expect(defaultSiteUrl({ vercelEnv: "preview", vercelUrl: "bad/host" })).toBe("http://localhost:3400");
    expect(defaultSiteUrl({})).toBe("http://localhost:3400");
  });
});
