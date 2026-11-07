/**
 * Polite, auditable downloads of agency pay schedules, and the manual-download inbox.
 *
 * fetchSource only downloads documents the registry marks `auto` (agencies.ts), never a host on
 * BLOCKED_SOURCES, and only after the host's robots.txt allows it for both "*" and "vccareer-bot".
 * It identifies itself with USER_AGENT, honours Crawl-delay, and caches every download under
 * .cache/gov/<agency>/ with a .meta.json sidecar (url, retrieved_at, sha256, bytes).
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { INBOX_DIR, autoFetchDocuments } from "./agencies";
import { slugify } from "./normalize";

export const USER_AGENT = "vccareer-bot/0.1 (+https://venturacountycareers.com/about/data)";
/** The product token matched against robots.txt User-agent lines. */
export const ROBOTS_TOKEN = "vccareer-bot";
export const MAX_BYTES = 50 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const TIMEOUT_MS = 60_000;
/** Longest Crawl-delay we will sit through; a longer one refuses the fetch instead. */
const MAX_CRAWL_DELAY_S = 60;

/**
 * Hosts we never fetch, whatever robots.txt says: their robots.txt, firewall or terms forbid
 * automated access (docs/public-careers/README.md, rule 2). A host matches itself and its subdomains.
 */
export const BLOCKED_SOURCES: readonly { host: string; pathPrefix?: string; reason: string }[] = [
  { host: "governmentjobs.com", reason: "NEOGOV robots.txt allows only named bots and its Terms of Use forbid scraping" },
  { host: "schooljobs.com", reason: "NEOGOV (same robots.txt and Terms of Use as governmentjobs.com)" },
  { host: "calopps.org", reason: "CalOpps content needs written permission to reuse; link only" },
  { host: "oxnard.gov", reason: "oxnard.gov blocks AI crawlers; its pay schedule is a manual download" },
  { host: "cityofventura.ca.gov", reason: "Cloudflare blocks automated access; manual download" },
  { host: "toaks.gov", pathPrefix: "/corecode/", reason: "toaks.gov robots.txt disallows /corecode/*; manual download" },
  { host: "cms7files.revize.com", reason: "robots.txt disallows all but named bots (Camarillo's files); manual download" },
  { host: "cityofcamarillo.org", reason: "robots.txt (served from cms7files.revize.com) disallows all but named bots" },
  { host: "simivalley.org", reason: "simivalley.org refuses automated access (HTTP 403); records request" },
];

export class FetchRefusedError extends Error {
  constructor(
    readonly url: string,
    readonly reason: string,
  ) {
    super(`Refused to fetch ${url}: ${reason}`);
    this.name = "FetchRefusedError";
  }
}

export class FetchFailedError extends Error {
  constructor(
    readonly url: string,
    readonly status: number | null,
    message: string,
  ) {
    super(`Fetch failed for ${url}: ${message}`);
    this.name = "FetchFailedError";
  }
}

/** The blocking rule for a URL, or null when the URL is not on BLOCKED_SOURCES. */
export function blockedReason(url: string): string | null {
  const u = new URL(url);
  const host = u.hostname.toLowerCase();
  for (const b of BLOCKED_SOURCES) {
    const hostMatch = host === b.host || host.endsWith(`.${b.host}`);
    if (!hostMatch) continue;
    if (b.pathPrefix && !u.pathname.toLowerCase().startsWith(b.pathPrefix)) continue;
    return b.reason;
  }
  return null;
}

// ---------------------------------------------------------------------------
// robots.txt
// ---------------------------------------------------------------------------

export interface RobotsRule {
  allow: boolean;
  path: string;
}
export interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
  crawlDelay: number | null;
}

/** Parse robots.txt into groups (RFC 9309; Crawl-delay kept). Unknown lines are ignored. */
export function parseRobots(text: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let lastWasAgent = false;
  for (const rawLine of text.split(/\r?\n|\r/)) {
    const line = rawLine.replace(/#.*$/, "").trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m || m[1] === undefined || m[2] === undefined) continue;
    const key = m[1].toLowerCase();
    const value = m[2].trim();
    if (key === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [], crawlDelay: null };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (!current) continue;
    if (key === "allow" || key === "disallow") {
      if (value === "") continue; // "Disallow:" with no path allows everything
      current.rules.push({ allow: key === "allow", path: value });
    } else if (key === "crawl-delay") {
      const n = Number(value);
      if (Number.isFinite(n) && n >= 0) current.crawlDelay = n;
    }
  }
  return groups;
}

function patternToRegExp(pattern: string): RegExp {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

/** RFC 9309 rule evaluation: the longest matching rule wins; on a tie Allow wins. No rule: allowed. */
export function rulesAllow(rules: readonly RobotsRule[], pathAndQuery: string): boolean {
  let best: RobotsRule | null = null;
  for (const rule of rules) {
    if (!patternToRegExp(rule.path).test(pathAndQuery)) continue;
    if (!best || rule.path.length > best.path.length || (rule.path.length === best.path.length && rule.allow && !best.allow)) {
      best = rule;
    }
  }
  return best ? best.allow : true;
}

function groupsFor(groups: readonly RobotsGroup[], token: string): RobotsGroup[] {
  const t = token.toLowerCase();
  if (t === "*") return groups.filter((g) => g.agents.includes("*"));
  return groups.filter((g) => g.agents.some((a) => a !== "*" && (a === t || t.startsWith(a))));
}

export interface RobotsVerdict {
  allowed: boolean;
  reason: string;
  crawlDelay: number | null;
}

/**
 * Stricter than RFC 9309 on purpose: the path must be allowed both by the "*" group and by any
 * group naming vccareer-bot. Crawl-delay comes from the vccareer-bot group, else "*".
 */
export function robotsVerdict(robotsTxt: string, pathAndQuery: string, token: string = ROBOTS_TOKEN): RobotsVerdict {
  const groups = parseRobots(robotsTxt);
  const mine = groupsFor(groups, token);
  const star = groupsFor(groups, "*");
  const mineRules = mine.flatMap((g) => g.rules);
  const starRules = star.flatMap((g) => g.rules);
  const crawlDelay = mine.find((g) => g.crawlDelay !== null)?.crawlDelay ?? star.find((g) => g.crawlDelay !== null)?.crawlDelay ?? null;
  if (mine.length > 0 && !rulesAllow(mineRules, pathAndQuery)) {
    return { allowed: false, reason: `robots.txt disallows ${pathAndQuery} for ${token}`, crawlDelay };
  }
  if (star.length > 0 && !rulesAllow(starRules, pathAndQuery)) {
    return { allowed: false, reason: `robots.txt disallows ${pathAndQuery} for *`, crawlDelay };
  }
  return { allowed: true, reason: "allowed by robots.txt", crawlDelay };
}

// ---------------------------------------------------------------------------
// Fetching
// ---------------------------------------------------------------------------

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface FetchOptions {
  /** Download again even when a cached copy exists (a changed file keeps the old copy beside it). */
  refresh?: boolean;
  /** Defaults to <cwd>/.cache/gov. */
  cacheRoot?: string;
  /** Injected for tests; defaults to global fetch. */
  fetchImpl?: FetchLike;
  /** Injected for tests; defaults to a real timer. */
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  log?: (message: string) => void;
}

export interface RobotsRecord {
  url: string;
  status: number | null;
  verdict: string;
  crawl_delay: number | null;
}

export interface FetchedSource {
  agency: string;
  /** The registry URL (what classes.json cites). */
  url: string;
  /** Where the bytes came from after redirects. */
  final_url: string;
  /** Absolute path of the cached file. */
  path: string;
  retrieved_at: string;
  sha256: string;
  bytes: number;
  content_type: string | null;
  last_modified: string | null;
  etag: string | null;
  robots: RobotsRecord[];
  /** sha256 of the copy this download replaced, if it differed. */
  previous_sha256: string | null;
  from_cache: boolean;
}

const robotsCache = new Map<string, { status: number | null; text: string | null; verdict: "ok" | "allow_all" | "deny_all"; url: string }>();
const lastRequestAt = new Map<string, number>();

/** Forget robots.txt results and crawl timers (tests). */
export function resetFetchState(): void {
  robotsCache.clear();
  lastRequestAt.clear();
}

function sha256Hex(buf: Uint8Array): string {
  return createHash("sha256").update(buf).digest("hex");
}

async function politeWait(origin: string, crawlDelay: number | null, opts: Required<Pick<FetchOptions, "sleep">>): Promise<void> {
  const delayMs = Math.max(1, crawlDelay ?? 1) * 1000;
  const last = lastRequestAt.get(origin);
  if (last !== undefined) {
    const wait = last + delayMs - Date.now();
    if (wait > 0) await opts.sleep(wait);
  }
  lastRequestAt.set(origin, Date.now());
}

async function getRobots(origin: string, fetchImpl: FetchLike, log: (m: string) => void) {
  const cached = robotsCache.get(origin);
  if (cached) return cached;
  let url = `${origin}/robots.txt`;
  let result: { status: number | null; text: string | null; verdict: "ok" | "allow_all" | "deny_all"; url: string };
  try {
    let res: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      res = await fetchImpl(url, { headers: { "User-Agent": USER_AGENT }, redirect: "manual", signal: AbortSignal.timeout(TIMEOUT_MS) });
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location) {
        url = new URL(location, url).toString();
        continue;
      }
      break;
    }
    if (!res) throw new Error("no response");
    if (res.status >= 200 && res.status < 300) result = { status: res.status, text: await res.text(), verdict: "ok", url };
    // 401/403 on robots.txt usually means "go away": treated as disallow (stricter than RFC 9309).
    else if (res.status === 401 || res.status === 403) result = { status: res.status, text: null, verdict: "deny_all", url };
    else if (res.status >= 400 && res.status < 500 && res.status !== 429) result = { status: res.status, text: null, verdict: "allow_all", url };
    else result = { status: res.status, text: null, verdict: "deny_all", url };
  } catch (err) {
    log(`robots.txt for ${origin} unreachable: ${(err as Error).message}`);
    result = { status: null, text: null, verdict: "deny_all", url };
  }
  robotsCache.set(origin, result);
  return result;
}

/** Check robots.txt for one URL (fetching and caching the host's robots.txt). */
export async function checkRobots(
  url: string,
  opts: Pick<FetchOptions, "fetchImpl" | "log"> = {},
): Promise<RobotsVerdict & { record: RobotsRecord }> {
  const u = new URL(url);
  const fetchImpl = opts.fetchImpl ?? fetch;
  const robots = await getRobots(u.origin, fetchImpl, opts.log ?? (() => {}));
  const pathAndQuery = `${u.pathname}${u.search}`;
  let verdict: RobotsVerdict;
  if (robots.verdict === "allow_all") verdict = { allowed: true, reason: `no robots.txt (HTTP ${robots.status})`, crawlDelay: null };
  else if (robots.verdict === "deny_all") {
    verdict = { allowed: false, reason: `robots.txt unavailable (${robots.status === null ? "unreachable" : `HTTP ${robots.status}`}): treated as disallow`, crawlDelay: null };
  } else verdict = robotsVerdict(robots.text ?? "", pathAndQuery);
  return { ...verdict, record: { url: robots.url, status: robots.status, verdict: verdict.reason, crawl_delay: verdict.crawlDelay } };
}

function cacheBase(url: string): string {
  const u = new URL(url);
  const tail = u.pathname.split("/").filter(Boolean).slice(-3).join("-");
  const hash = createHash("sha256").update(url).digest("hex").slice(0, 8);
  return `${slugify(tail || u.hostname).slice(0, 60) || "file"}-${hash}`;
}

function extensionFor(contentType: string | null, url: string): string {
  if (contentType?.includes("pdf")) return ".pdf";
  if (contentType?.includes("spreadsheetml")) return ".xlsx";
  if (contentType?.includes("csv")) return ".csv";
  const ext = path.extname(new URL(url).pathname).toLowerCase();
  return /^\.[a-z0-9]{1,5}$/.test(ext) ? ext : ".bin";
}

const AGENCY_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

async function readJson<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return null;
  }
}

async function exists(file: string): Promise<boolean> {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

/**
 * Download one registry document for an agency, or return the cached copy.
 * Refuses (FetchRefusedError) when the URL is not an `auto` document of that agency, is on
 * BLOCKED_SOURCES (also checked on every redirect hop), or robots.txt disallows it.
 */
export async function fetchSource(url: string, agencySlug: string, opts: FetchOptions = {}): Promise<FetchedSource> {
  if (!AGENCY_SLUG.test(agencySlug)) throw new FetchRefusedError(url, `bad agency slug "${agencySlug}"`);
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new FetchRefusedError(url, "not a URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new FetchRefusedError(url, "only http(s) URLs");
  const blocked = blockedReason(url);
  if (blocked) throw new FetchRefusedError(url, blocked);
  const allowed = autoFetchDocuments().some((d) => d.agency.slug === agencySlug && d.document.url === url);
  if (!allowed) throw new FetchRefusedError(url, `not an auto-fetch document of ${agencySlug} in ingest/gov/agencies.ts`);

  const fetchImpl = opts.fetchImpl ?? fetch;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const log = opts.log ?? (() => {});
  const now = opts.now ?? (() => new Date());
  const dir = path.join(opts.cacheRoot ?? path.join(process.cwd(), ".cache", "gov"), agencySlug);
  const metaPath = path.join(dir, `${cacheBase(url)}.meta.json`);

  const cachedMeta = await readJson<Omit<FetchedSource, "from_cache">>(metaPath);
  if (cachedMeta && !opts.refresh && (await exists(cachedMeta.path))) {
    const data = await readFile(cachedMeta.path);
    if (sha256Hex(data) === cachedMeta.sha256) return { ...cachedMeta, from_cache: true };
    log(`cache for ${url} does not match its sha256; downloading again`);
  }

  // Follow redirects by hand so every hop is checked against the block list and its robots.txt.
  const robots: RobotsRecord[] = [];
  let current = url;
  let res: Response | null = null;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const hopBlocked = blockedReason(current);
    if (hopBlocked) throw new FetchRefusedError(current, `${hopBlocked} (redirected from ${url})`);
    const verdict = await checkRobots(current, { fetchImpl, log });
    robots.push(verdict.record);
    if (!verdict.allowed) throw new FetchRefusedError(current, verdict.reason);
    if (verdict.crawlDelay !== null && verdict.crawlDelay > MAX_CRAWL_DELAY_S) {
      throw new FetchRefusedError(current, `Crawl-delay ${verdict.crawlDelay}s is longer than ${MAX_CRAWL_DELAY_S}s`);
    }
    await politeWait(new URL(current).origin, verdict.crawlDelay, { sleep });
    log(`GET ${current}`);
    res = await fetchImpl(current, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/pdf,application/octet-stream;q=0.9,*/*;q=0.8" },
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const location = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && location) {
      current = new URL(location, current).toString();
      res = null;
      continue;
    }
    break;
  }
  if (!res) throw new FetchFailedError(url, null, `more than ${MAX_REDIRECTS} redirects`);
  if (res.status !== 200) throw new FetchFailedError(url, res.status, `HTTP ${res.status}`);
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > MAX_BYTES) throw new FetchFailedError(url, res.status, `${declared} bytes is over the ${MAX_BYTES} byte limit`);
  const data = new Uint8Array(await res.arrayBuffer());
  if (data.byteLength === 0) throw new FetchFailedError(url, res.status, "empty body");
  if (data.byteLength > MAX_BYTES) throw new FetchFailedError(url, res.status, `${data.byteLength} bytes is over the limit`);

  const sha256 = sha256Hex(data);
  const contentType = res.headers.get("content-type");
  const filePath = path.join(dir, `${cacheBase(url)}${extensionFor(contentType, current)}`);
  await mkdir(dir, { recursive: true });

  let previous: string | null = null;
  if (cachedMeta && cachedMeta.sha256 !== sha256 && (await exists(cachedMeta.path))) {
    // Keep the replaced version for diffs: <base>.<old sha8><ext>.
    const ext = path.extname(cachedMeta.path);
    await rename(cachedMeta.path, cachedMeta.path.slice(0, -ext.length || undefined) + `.${cachedMeta.sha256.slice(0, 8)}${ext}`);
    previous = cachedMeta.sha256;
  }
  const tmp = `${filePath}.part`;
  await writeFile(tmp, data);
  await rename(tmp, filePath);

  const record: FetchedSource = {
    agency: agencySlug,
    url,
    final_url: current,
    path: filePath,
    retrieved_at: now().toISOString(),
    sha256,
    bytes: data.byteLength,
    content_type: contentType,
    last_modified: res.headers.get("last-modified"),
    etag: res.headers.get("etag"),
    robots,
    previous_sha256: previous ?? (cachedMeta && cachedMeta.sha256 === sha256 ? (cachedMeta.previous_sha256 ?? null) : null),
    from_cache: false,
  };
  const { from_cache: _fromCache, ...meta } = record;
  await writeFile(metaPath, `${JSON.stringify(meta, null, 2)}\n`);
  return record;
}

// ---------------------------------------------------------------------------
// Manual-download inbox
// ---------------------------------------------------------------------------

export interface InboxFile {
  agency: string;
  name: string;
  /** Absolute path. */
  path: string;
  bytes: number;
  sha256: string;
  /** File modification time, ISO 8601: the best available "retrieved_at" for a manual download. */
  modified_at: string;
}

/** Absolute path of an agency's inbox folder (data/public/inbox/<agency>/). */
export function inboxDir(agencySlug: string, inboxRoot: string = path.join(process.cwd(), INBOX_DIR)): string {
  if (!AGENCY_SLUG.test(agencySlug)) throw new Error(`bad agency slug "${agencySlug}"`);
  return path.join(inboxRoot, agencySlug);
}

/**
 * Files Luke dropped into data/public/inbox/<agency>/, sorted by name, with sha256. Dotfiles,
 * README files and partial downloads are ignored. A missing folder is an empty inbox.
 */
export async function readInbox(agencySlug: string, opts: { inboxRoot?: string } = {}): Promise<InboxFile[]> {
  const dir = inboxDir(agencySlug, opts.inboxRoot);
  let names: string[];
  try {
    names = await readdir(dir);
  } catch {
    return [];
  }
  const files: InboxFile[] = [];
  for (const name of names.sort()) {
    if (name.startsWith(".") || /^readme(\.|$)/i.test(name) || /\.(part|crdownload|download|tmp)$/i.test(name)) continue;
    const full = path.join(dir, name);
    const st = await stat(full);
    if (!st.isFile()) continue;
    const data = await readFile(full);
    files.push({ agency: agencySlug, name, path: full, bytes: st.size, sha256: sha256Hex(data), modified_at: st.mtime.toISOString() });
  }
  return files;
}
