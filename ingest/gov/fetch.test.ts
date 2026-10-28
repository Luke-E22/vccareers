import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  FetchFailedError,
  FetchRefusedError,
  USER_AGENT,
  blockedReason,
  fetchSource,
  parseRobots,
  readInbox,
  resetFetchState,
  robotsVerdict,
  rulesAllow,
} from "./fetch";

const COUNTY_PDF = "http://vcportal.venturacounty.gov/CEO/HR/docs/classsalary.pdf";
const SP_2627 = "https://www.spcity.org/DocumentCenter/View/6174";
const SP_2526 = "https://www.spcity.org/DocumentCenter/View/6175";

type Route = (init?: RequestInit) => Response;

/** A fake fetch that serves fixed routes and records every request. */
function fakeFetch(routes: Record<string, Route>) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const impl = async (url: string, init?: RequestInit): Promise<Response> => {
    calls.push({ url, headers: Object.fromEntries(new Headers(init?.headers).entries()) });
    const route = routes[url];
    return route ? route(init) : new Response("not found", { status: 404 });
  };
  return { impl, calls };
}

const pdf = (body: string, headers: Record<string, string> = {}) => () =>
  new Response(body, { status: 200, headers: { "content-type": "application/pdf", ...headers } });
const text = (body: string, status = 200) => () => new Response(body, { status, headers: { "content-type": "text/plain" } });

let tmp: string;
const noSleep: number[] = [];
const sleep = async (ms: number) => {
  noSleep.push(ms);
};

beforeEach(async () => {
  resetFetchState();
  noSleep.length = 0;
  tmp = await mkdtemp(path.join(os.tmpdir(), "vccareer-gov-"));
});
afterEach(async () => {
  await rm(tmp, { recursive: true, force: true });
});

describe("blockedReason", () => {
  it("blocks hosts that forbid automated access, including subdomains", () => {
    for (const url of [
      "https://www.governmentjobs.com/careers/ventura/classspecs",
      "https://www.governmentjobs.com/SearchEngine/JobsFeed?agency=ventura",
      "https://www.calopps.org/city-of-simi-valley",
      "https://www.oxnard.gov/wp-content/uploads/x.pdf",
      "https://www.cityofventura.ca.gov/DocumentCenter/View/39604",
      "https://toaks.gov/corecode/storage/uber_resource/uploaded_pdfs/x.pdf",
      "https://cms7files.revize.com/camarilloca/x.pdf",
      "https://simivalley.org/home/showpublisheddocument/28476/1",
    ]) {
      expect(blockedReason(url), url).not.toBeNull();
    }
  });

  it("allows the auto-fetch hosts", () => {
    for (const url of [COUNTY_PDF, SP_2627, "https://ojai.ca.gov/DocumentCenter/View/3042/Salary-Schedule", "https://www.toaks.gov/salary"]) {
      expect(blockedReason(url), url).toBeNull();
    }
  });
});

describe("robots.txt", () => {
  it("parses groups, rules and crawl-delay", () => {
    const groups = parseRobots("# c\nUser-agent: Googlebot\nUser-agent: bingbot\nAllow: /\n\nUser-agent: *\nCrawl-delay: 10\nDisallow: /RSSFeed.aspx # rss\nDisallow:\n");
    expect(groups).toEqual([
      { agents: ["googlebot", "bingbot"], rules: [{ allow: true, path: "/" }], crawlDelay: null },
      { agents: ["*"], rules: [{ allow: false, path: "/RSSFeed.aspx" }], crawlDelay: 10 },
    ]);
  });

  it("refuses NEOGOV-style files that allow only named bots", () => {
    const txt = "User-agent: Googlebot\nAllow: /\n\nUser-agent: *\nDisallow: /\n";
    expect(robotsVerdict(txt, "/careers/ventura/classspecs").allowed).toBe(false);
  });

  it("allows CivicPlus DocumentCenter and reports the crawl delay", () => {
    const txt = "User-agent: *\nCrawl-delay: 10\nDisallow: /RSSFeed.aspx\nDisallow: /Calendar.aspx\n\nUser-agent: ClaudeBot\nDisallow: /RSSFeed.aspx\n";
    expect(robotsVerdict(txt, "/DocumentCenter/View/807/Public-Pay-Schedule---PDF")).toEqual({ allowed: true, reason: "allowed by robots.txt", crawlDelay: 10 });
    expect(robotsVerdict(txt, "/RSSFeed.aspx?ModID=66").allowed).toBe(false);
  });

  it("refuses a path disallowed for * even when vccareer-bot is allowed, and the reverse", () => {
    expect(robotsVerdict("User-agent: vccareer-bot\nAllow: /\n\nUser-agent: *\nDisallow: /\n", "/x.pdf").allowed).toBe(false);
    expect(robotsVerdict("User-agent: *\nAllow: /\n\nUser-agent: vccareer-bot\nDisallow: /docs/\n", "/docs/x.pdf").allowed).toBe(false);
    expect(robotsVerdict("User-agent: *\nAllow: /\n\nUser-agent: vccareer-bot\nDisallow: /docs/\n", "/other.pdf").allowed).toBe(true);
    expect(robotsVerdict("User-agent: vccareer\nDisallow: /\n", "/x.pdf").allowed).toBe(false);
  });

  it("handles wildcards, end anchors and longest match", () => {
    expect(robotsVerdict("User-agent: *\nCrawl-delay: 15\nDisallow: /corecode/*\n", "/corecode/storage/x.pdf").allowed).toBe(false);
    expect(robotsVerdict("User-agent: *\nCrawl-delay: 15\nDisallow: /corecode/*\n", "/salary").allowed).toBe(true);
    expect(rulesAllow([{ allow: false, path: "/*.pdf$" }], "/a/x.pdf")).toBe(false);
    expect(rulesAllow([{ allow: false, path: "/*.pdf$" }], "/a/x.pdf?download=1")).toBe(true);
    const rules = [
      { allow: false, path: "/a" },
      { allow: true, path: "/a/b" },
    ];
    expect(rulesAllow(rules, "/a/b/c")).toBe(true);
    expect(rulesAllow(rules, "/a/c")).toBe(false);
    expect(rulesAllow([{ allow: false, path: "/p" }, { allow: true, path: "/p" }], "/p")).toBe(true);
  });

  it("keeps Content-Signal lines inside their group (oxnard.gov style)", () => {
    const txt = "User-agent: *\nContent-Signal: search=yes,ai-train=no,use=reference\nAllow: /\n\nUser-agent: ClaudeBot\nDisallow: /\n";
    expect(robotsVerdict(txt, "/x.pdf").allowed).toBe(true);
    expect(robotsVerdict(txt, "/x.pdf", "ClaudeBot").allowed).toBe(false);
  });
});

describe("fetchSource", () => {
  it("refuses blocked, unregistered and wrong-agency URLs without touching the network", async () => {
    const { impl, calls } = fakeFetch({});
    const opts = { fetchImpl: impl, cacheRoot: tmp, sleep };
    await expect(fetchSource("https://www.governmentjobs.com/careers/ventura/classspecs", "county-of-ventura", opts)).rejects.toBeInstanceOf(FetchRefusedError);
    await expect(fetchSource("https://www.spcity.org/DocumentCenter/View/9999", "city-of-santa-paula", opts)).rejects.toThrow(/not an auto-fetch document/);
    await expect(fetchSource(SP_2627, "city-of-ojai", opts)).rejects.toThrow(/not an auto-fetch document of city-of-ojai/);
    await expect(fetchSource(COUNTY_PDF, "../etc", opts)).rejects.toThrow(/bad agency slug/);
    await expect(fetchSource("file:///etc/passwd", "county-of-ventura", opts)).rejects.toThrow(/only http/);
    expect(calls).toEqual([]);
  });

  it("refuses when robots.txt disallows, is forbidden or is unreachable", async () => {
    for (const robots of [text("User-agent: *\nDisallow: /\n"), text("forbidden", 403), text("oops", 503)]) {
      resetFetchState();
      const { impl, calls } = fakeFetch({ "http://vcportal.venturacounty.gov/robots.txt": robots, [COUNTY_PDF]: pdf("%PDF") });
      await expect(fetchSource(COUNTY_PDF, "county-of-ventura", { fetchImpl: impl, cacheRoot: tmp, sleep })).rejects.toBeInstanceOf(FetchRefusedError);
      expect(calls.map((c) => c.url)).toEqual(["http://vcportal.venturacounty.gov/robots.txt"]);
    }
  });

  it("downloads with the vccareer-bot User-Agent, caches with sha256, and serves the cache next time", async () => {
    const body = "%PDF-1.4 county salary listing";
    const { impl, calls } = fakeFetch({ [COUNTY_PDF]: pdf(body, { "last-modified": "Tue, 22 Sep 2026 15:00:00 GMT" }) }); // robots.txt -> 404 = allowed
    const now = () => new Date("2026-10-27T20:00:00.000Z");
    const first = await fetchSource(COUNTY_PDF, "county-of-ventura", { fetchImpl: impl, cacheRoot: tmp, sleep, now });
    expect(first).toMatchObject({
      agency: "county-of-ventura",
      url: COUNTY_PDF,
      final_url: COUNTY_PDF,
      retrieved_at: "2026-10-27T20:00:00.000Z",
      sha256: createHash("sha256").update(body).digest("hex"),
      bytes: Buffer.byteLength(body),
      content_type: "application/pdf",
      last_modified: "Tue, 22 Sep 2026 15:00:00 GMT",
      previous_sha256: null,
      from_cache: false,
    });
    expect(first.robots[0]).toMatchObject({ url: "http://vcportal.venturacounty.gov/robots.txt", status: 404 });
    expect(first.path.startsWith(path.join(tmp, "county-of-ventura"))).toBe(true);
    expect(first.path.endsWith(".pdf")).toBe(true);
    expect(await readFile(first.path, "utf8")).toBe(body);
    expect(calls.every((c) => c.headers["user-agent"] === USER_AGENT)).toBe(true);
    const meta = JSON.parse(await readFile(first.path.replace(/\.pdf$/, ".meta.json"), "utf8")) as Record<string, unknown>;
    expect(meta).toMatchObject({ url: COUNTY_PDF, sha256: first.sha256, bytes: first.bytes, retrieved_at: first.retrieved_at });

    const before = calls.length;
    const second = await fetchSource(COUNTY_PDF, "county-of-ventura", { fetchImpl: impl, cacheRoot: tmp, sleep });
    expect(second).toMatchObject({ from_cache: true, sha256: first.sha256, retrieved_at: first.retrieved_at });
    expect(calls.length).toBe(before);
  });

  it("on refresh keeps the replaced version beside the new one", async () => {
    let version = "v1";
    const { impl } = fakeFetch({ [COUNTY_PDF]: () => pdf(`%PDF ${version}`)() });
    const opts = { fetchImpl: impl, cacheRoot: tmp, sleep };
    const first = await fetchSource(COUNTY_PDF, "county-of-ventura", opts);
    version = "v2";
    const second = await fetchSource(COUNTY_PDF, "county-of-ventura", { ...opts, refresh: true });
    expect(second.previous_sha256).toBe(first.sha256);
    expect(second.sha256).not.toBe(first.sha256);
    const files = (await readdir(path.join(tmp, "county-of-ventura"))).sort();
    expect(files).toHaveLength(3); // current, archived, meta
    expect(files.some((f) => f.includes(`.${first.sha256.slice(0, 8)}.pdf`))).toBe(true);
  });

  it("follows redirects, checking each hop", async () => {
    const moved = "https://www.spcity.org/DocumentCenter/View/6174/Salary-Schedule-FY-26-27";
    const { impl, calls } = fakeFetch({
      "https://www.spcity.org/robots.txt": text("User-agent: *\nCrawl-delay: 10\nDisallow: /RSSFeed.aspx\n"),
      [SP_2627]: () => new Response(null, { status: 302, headers: { location: "/DocumentCenter/View/6174/Salary-Schedule-FY-26-27" } }),
      [moved]: pdf("%PDF sp"),
    });
    const got = await fetchSource(SP_2627, "city-of-santa-paula", { fetchImpl: impl, cacheRoot: tmp, sleep });
    expect(got.url).toBe(SP_2627);
    expect(got.final_url).toBe(moved);
    expect(calls.map((c) => c.url)).toEqual(["https://www.spcity.org/robots.txt", SP_2627, moved]);
    // The second request to the same host waited out the 10 second crawl delay.
    expect(noSleep.length).toBe(1);
    expect(noSleep[0]).toBeGreaterThan(9000);
  });

  it("refuses a redirect to a blocked host", async () => {
    const { impl, calls } = fakeFetch({
      [COUNTY_PDF]: () => new Response(null, { status: 301, headers: { location: "https://www.governmentjobs.com/careers/ventura" } }),
    });
    await expect(fetchSource(COUNTY_PDF, "county-of-ventura", { fetchImpl: impl, cacheRoot: tmp, sleep })).rejects.toThrow(/redirected from/);
    expect(calls.some((c) => c.url.includes("governmentjobs.com"))).toBe(false);
  });

  it("waits out the crawl delay between documents on the same host", async () => {
    const { impl } = fakeFetch({
      "https://www.spcity.org/robots.txt": text("User-agent: *\nCrawl-delay: 10\n"),
      [SP_2627]: pdf("%PDF a"),
      [SP_2526]: pdf("%PDF b"),
    });
    await fetchSource(SP_2627, "city-of-santa-paula", { fetchImpl: impl, cacheRoot: tmp, sleep });
    expect(noSleep).toEqual([]);
    await fetchSource(SP_2526, "city-of-santa-paula", { fetchImpl: impl, cacheRoot: tmp, sleep });
    expect(noSleep.length).toBe(1);
    expect(noSleep[0]).toBeGreaterThan(9000);
  });

  it("fails on HTTP errors and empty bodies", async () => {
    const { impl } = fakeFetch({ [COUNTY_PDF]: text("gone", 410) });
    await expect(fetchSource(COUNTY_PDF, "county-of-ventura", { fetchImpl: impl, cacheRoot: tmp, sleep })).rejects.toBeInstanceOf(FetchFailedError);
    resetFetchState();
    const empty = fakeFetch({ [COUNTY_PDF]: pdf("") });
    await expect(fetchSource(COUNTY_PDF, "county-of-ventura", { fetchImpl: empty.impl, cacheRoot: tmp, sleep })).rejects.toThrow(/empty body/);
  });
});

describe("readInbox", () => {
  it("lists dropped files with sha256 and ignores README, dotfiles and partial downloads", async () => {
    const dir = path.join(tmp, "city-of-oxnard");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, "new-classification-and-salary-listing-fy-26-27-final-5.29.26.pdf"), "%PDF ox");
    await writeFile(path.join(dir, "resolution-16067-06162026.pdf"), "%PDF reso");
    await writeFile(path.join(dir, "README.md"), "notes");
    await writeFile(path.join(dir, ".DS_Store"), "x");
    await writeFile(path.join(dir, "other.pdf.crdownload"), "x");
    await mkdir(path.join(dir, "old"));
    const files = await readInbox("city-of-oxnard", { inboxRoot: tmp });
    expect(files.map((f) => f.name)).toEqual(["new-classification-and-salary-listing-fy-26-27-final-5.29.26.pdf", "resolution-16067-06162026.pdf"]);
    expect(files[0]).toMatchObject({ agency: "city-of-oxnard", bytes: 7, sha256: createHash("sha256").update("%PDF ox").digest("hex") });
    expect(Number.isNaN(Date.parse(files[0]?.modified_at ?? ""))).toBe(false);
  });

  it("treats a missing folder as empty and rejects bad slugs", async () => {
    expect(await readInbox("city-of-ventura", { inboxRoot: tmp })).toEqual([]);
    await expect(readInbox("../secrets", { inboxRoot: tmp })).rejects.toThrow(/bad agency slug/);
  });
});
