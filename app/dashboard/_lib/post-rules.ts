/**
 * The news composer's rules (SPEC 10.3, brand patterns.md "News"), pure so they are unit-tested
 * with frozen time: form validation (zod), the limited markdown check, and the quota decision the
 * Server Action re-checks before every write. The database backs the quota with the unique index
 * news_posts_one_per_period_idx (one post per employer per period_key).
 */
import { z } from "zod";
import { membershipAllowsPosting, periodKey, quotaState, remainingLine, type MembershipStatus } from "@/lib/billing/quotas";
import { tierInfo, type Cadence, type Tier } from "@/lib/billing/tiers";
import { formatOpensOn, parsePacificLocal, toDate } from "./dates";

/** news_posts.title: char_length(title) < 80. */
export const TITLE_MAX = 79;
/** news_posts.excerpt: char_length(excerpt) < 160, plain text. */
export const EXCERPT_MAX = 159;
/** Body length cap: a technical default, not a SPEC number. [CONFIRM: post body length limit] */
export const BODY_MAX = 5000;
export const LOCATION_MAX = 120;
export const URL_MAX = 2000;

export const POST_TYPES = ["opening", "update", "event"] as const;
export type PostType = (typeof POST_TYPES)[number];

export const POST_TYPE_LABEL: Record<PostType, string> = { opening: "Opening", update: "Update", event: "Event" };

/** The post page's one Button (brand patterns.md "News"). */
export const LINK_LABELS = ["Apply", "Register", "Read more"] as const;
export type LinkLabel = (typeof LINK_LABELS)[number];

export const DEFAULT_LINK_LABEL: Record<PostType, LinkLabel> = { opening: "Apply", update: "Read more", event: "Register" };

export type PostIntent = "draft" | "publish";

export type PostField = "title" | "type" | "body" | "excerpt" | "link_url" | "link_label" | "event_starts_at" | "event_location";

export type FieldErrors<F extends string> = Partial<Record<F, string>>;

/** A validated post, ready for news_posts (excerpt is the employer's own, or null for auto). */
export interface PostInput {
  title: string;
  type: PostType;
  body: string;
  excerpt: string | null;
  linkUrl: string | null;
  linkLabel: LinkLabel | null;
  eventStartsAt: string | null;
  eventLocation: string | null;
}

// ---------------------------------------------------------------------------------------------
// Limited markdown: paragraphs, lists and links (SPEC 10.3). Everything else is named so the
// employer knows what to change. The news page renders with the same element allowlist.
// ---------------------------------------------------------------------------------------------

const HTML_TAG = /<\/?[a-z][\w-]*(?:\s[^>]*)?\/?>|<!--/i;
const IMAGE = /!\[[^\]]*\]\([^)]*\)/;
const ATX_HEADING = /^ {0,3}#{1,6}(?:\s|$)/m;
const RULE_LINE = /^ {0,3}([-*_=])(?:[ \t]*\1){2,}[ \t]*$/m;
const CODE_FENCE = /^ {0,3}(?:`{3,}|~{3,})/m;
const BLOCKQUOTE = /^ {0,3}>/m;
const TABLE_DIVIDER = /^[ \t]*\|?[ \t]*:?-{3,}:?[ \t]*(?:\|[ \t]*:?-{3,}:?[ \t]*)+\|?[ \t]*$/m;
const LINK = /\[([^\]]*)\]\(\s*([^)\s]*)(?:\s+"[^"]*")?\s*\)/g;
const SAFE_LINK = /^(?:https?:\/\/[^\s]+|mailto:[^\s@]+@[^\s@]+)$/i;

/** What in a body is outside paragraphs, lists and links, in plain words. Empty when it is fine. */
export function markdownIssues(markdown: string): string[] {
  const issues: string[] = [];
  if (HTML_TAG.test(markdown)) issues.push("Remove the HTML tags. Posts take plain text, lists and links.");
  if (IMAGE.test(markdown)) issues.push("Remove the image. Posts take text, lists and links only.");
  if (ATX_HEADING.test(markdown)) issues.push("Remove the heading (a line that starts with #). Use a short paragraph instead.");
  if (RULE_LINE.test(markdown)) issues.push("Remove the line of dashes, stars or equals signs.");
  if (CODE_FENCE.test(markdown)) issues.push("Remove the code block (the line that starts with ``` or ~~~).");
  if (BLOCKQUOTE.test(markdown)) issues.push("Remove the quote marker (a line that starts with >).");
  if (TABLE_DIVIDER.test(markdown)) issues.push("Remove the table. Use a list instead.");
  for (const match of markdown.matchAll(LINK)) {
    const [, text, url] = match;
    if (!text?.trim()) {
      issues.push("Give every link some text, like [Apply here](https://example.com).");
      break;
    }
    if (!url || !SAFE_LINK.test(url)) {
      issues.push("Links must start with https:// or mailto:.");
      break;
    }
  }
  return issues;
}

/** Adds https:// to a bare address ("curri.com/careers"), then checks it is a real http(s) URL. */
export function normalizeWebUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  const withScheme = /^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value.replace(/^\/+/, "")}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function collapseWhitespace(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

const text = (max = 20_000) =>
  z
    .unknown()
    .transform((v) => (typeof v === "string" ? v : ""))
    .pipe(z.string().max(max * 4)); // generous guard; the real limits are checked below with plain messages

const postFormSchema = z.object({
  title: text(),
  type: z.unknown(),
  body: text(),
  excerpt: text(),
  link_url: text(),
  link_label: text(),
  event_starts_at: text(),
  event_location: text(),
});

export type PostFormResult = { ok: true; data: PostInput } | { ok: false; fieldErrors: FieldErrors<PostField> };

/**
 * Validates the composer form. Drafts need only a title (news_posts.title is not null); publishing
 * needs the body, and for events the date (not in the past) and the place. Everything that is
 * filled in is checked either way, so a draft never holds what could not be published.
 */
export function parsePostForm(raw: Record<string, unknown>, intent: PostIntent, now: Date): PostFormResult {
  const base = postFormSchema.safeParse(raw);
  if (!base.success) return { ok: false, fieldErrors: { body: "Something in the form could not be read. Try again." } };
  const v = base.data;
  const errors: FieldErrors<PostField> = {};
  const publishing = intent === "publish";

  const title = collapseWhitespace(v.title);
  if (!title) errors.title = "Add a title.";
  else if (title.length > TITLE_MAX) errors.title = `Keep the title under 80 characters. It is ${title.length} now.`;
  else if (HTML_TAG.test(title)) errors.title = "Remove the HTML tags from the title.";

  const typeParse = z.enum(POST_TYPES).safeParse(v.type);
  if (!typeParse.success) errors.type = "Choose a post type: opening, update or event.";
  const type = typeParse.success ? typeParse.data : "update";

  const body = v.body.replace(/\r\n?/g, "\n").replace(/\s+$/, "");
  if (publishing && !body.trim()) errors.body = "Write the post before you publish it.";
  else if (body.length > BODY_MAX) errors.body = `Keep the post under ${BODY_MAX.toLocaleString("en-US")} characters. It is ${body.length.toLocaleString("en-US")} now.`;
  else {
    const issues = markdownIssues(body);
    if (issues.length > 0) errors.body = issues[0];
  }

  const excerpt = collapseWhitespace(v.excerpt);
  if (excerpt.length > EXCERPT_MAX) errors.excerpt = `Keep the summary under 160 characters. It is ${excerpt.length} now.`;
  else if (HTML_TAG.test(excerpt)) errors.excerpt = "The summary is plain text. Remove the HTML tags.";

  let linkUrl: string | null = null;
  if (v.link_url.trim()) {
    linkUrl = normalizeWebUrl(v.link_url);
    if (!linkUrl || linkUrl.length > URL_MAX) {
      errors.link_url = "Enter a full web address, like https://example.com/apply.";
      linkUrl = null;
    }
  }

  let linkLabel: LinkLabel | null = null;
  if (linkUrl) {
    const label = z.enum(LINK_LABELS).safeParse(v.link_label.trim() || DEFAULT_LINK_LABEL[type]);
    if (label.success) linkLabel = label.data;
    else errors.link_label = "Choose Apply, Register or Read more.";
  }

  let eventStartsAt: string | null = null;
  let eventLocation: string | null = null;
  if (type === "event") {
    const when = v.event_starts_at.trim();
    if (when) {
      const at = parsePacificLocal(when);
      if (!at) errors.event_starts_at = "Enter the date and time of the event.";
      else if (publishing && at.getTime() < now.getTime()) errors.event_starts_at = "That date has passed. Pick the date of an upcoming event.";
      else eventStartsAt = at.toISOString();
    } else if (publishing) {
      errors.event_starts_at = "Add the date and time of the event.";
    }

    const where = collapseWhitespace(v.event_location);
    if (where.length > LOCATION_MAX) errors.event_location = `Keep the place under ${LOCATION_MAX} characters.`;
    else if (where) eventLocation = where;
    else if (publishing) errors.event_location = "Add where the event is, or write Online.";
  }

  if (Object.keys(errors).length > 0) return { ok: false, fieldErrors: errors };
  return {
    ok: true,
    data: { title, type, body, excerpt: excerpt || null, linkUrl, linkLabel, eventStartsAt, eventLocation },
  };
}

// ---------------------------------------------------------------------------------------------
// Quota decisions
// ---------------------------------------------------------------------------------------------

export interface MembershipLike {
  tier: Tier;
  status: MembershipStatus;
  graceUntil: Date | string | null;
}

export interface ExistingPostLike {
  status: "draft" | "published" | "hidden";
  periodKey: string | null;
  publishedAt: string | null;
}

export type PostSaveMode = "draft" | "publish" | "edit-published";

export type PostDecision =
  | { ok: true; mode: PostSaveMode; status: "draft" | "published"; periodKey: string | null; publishedAt: string | null; consumesPost: boolean }
  | { ok: false; error: string };

export interface PostDecisionInput {
  intent: PostIntent;
  /** The post being edited, or null for a new post. */
  existing: ExistingPostLike | null;
  membership: MembershipLike | null;
  /**
   * period_key of every other post of this employer that holds one (published or hidden by
   * moderation): the same rows the unique index counts. [CONFIRM: does a hidden post use up the
   * period's post?]
   */
  takenPeriodKeys: readonly string[];
  now: Date;
}

export const HIDDEN_POST_ERROR = "This post was hidden after a review, so it can't be changed. Contact us if you think that is a mistake.";

/**
 * What a save does, decided on the server before every write:
 * - a draft saves as a draft and uses nothing;
 * - publishing a new post or a draft needs a membership that allows posting and an unused post this
 *   period, and stamps period_key from the tier (lib/billing/quotas periodKey);
 * - saving a published post inside its own period keeps its period_key and published_at, so the
 *   edit does not use a post; once its period has ended it can no longer be edited;
 * - a post hidden by moderation cannot be changed.
 */
export function decidePostSave({ intent, existing, membership, takenPeriodKeys, now }: PostDecisionInput): PostDecision {
  if (existing?.status === "hidden") return { ok: false, error: HIDDEN_POST_ERROR };

  if (existing?.status === "published") {
    if (intent === "draft") return { ok: false, error: "This post is already published. Save your changes instead." };
    if (!membership || !membershipAllowsPosting(membership.status, toDate(membership.graceUntil), now)) {
      return { ok: false, error: "Your membership is not active, so published posts can't be changed. Renew it to edit again." };
    }
    const cadence = tierInfo(membership.tier).cadence;
    if (!existing.periodKey || existing.periodKey !== periodKey(membership.tier, now)) {
      return { ok: false, error: `This post's ${cadence} has ended, so it can't be edited. Write a new post instead.` };
    }
    return {
      ok: true,
      mode: "edit-published",
      status: "published",
      periodKey: existing.periodKey,
      publishedAt: existing.publishedAt,
      consumesPost: false,
    };
  }

  if (intent === "draft") {
    return { ok: true, mode: "draft", status: "draft", periodKey: null, publishedAt: null, consumesPost: false };
  }

  if (!membership) {
    return { ok: false, error: "Publishing news comes with a membership. You can still save this as a draft." };
  }
  const state = quotaState({
    tier: membership.tier,
    status: membership.status,
    graceUntil: toDate(membership.graceUntil),
    now,
    publishedPeriodKeys: takenPeriodKeys,
  });
  if (!state.canPublish) {
    const opens = formatOpensOn(state.nextOpensAt, now);
    const membershipOk = membershipAllowsPosting(membership.status, toDate(membership.graceUntil), now);
    return {
      ok: false,
      error: membershipOk
        ? `${state.reason ?? "You've used this period's post."} Your next post opens on ${opens}. You can save this as a draft.`
        : `${state.reason ?? "Your membership is not active."} You can save this as a draft.`,
    };
  }
  return {
    ok: true,
    mode: "publish",
    status: "published",
    periodKey: state.periodKey,
    publishedAt: now.toISOString(),
    consumesPost: true,
  };
}

/** What the composer Callout and the Publish button say (SPEC 10.3). */
export interface ComposerQuota {
  /** Callout title: "1 of 1 post left this month". */
  title: string;
  /** One sentence on what publishing does now. */
  body: string;
  /** Publish (or Save changes) is enabled. */
  canPublish: boolean;
  /** Shown next to a disabled Publish button: when it opens again. */
  publishHint: string | null;
  /** The post cannot be changed at all (hidden, or a published post whose period has ended). */
  readOnly: boolean;
  cadence: Cadence | null;
  periodKey: string | null;
}

export function composerQuota({
  membership,
  takenPeriodKeys,
  now,
  editing = null,
}: {
  membership: MembershipLike | null;
  takenPeriodKeys: readonly string[];
  now: Date;
  editing?: ExistingPostLike | null;
}): ComposerQuota {
  if (editing?.status === "hidden") {
    return { title: "Hidden after review", body: HIDDEN_POST_ERROR, canPublish: false, publishHint: null, readOnly: true, cadence: null, periodKey: null };
  }
  if (!membership) {
    return {
      title: "No posts available",
      body: "Publishing news comes with a membership. You can still save drafts.",
      canPublish: false,
      publishHint: "Publishing needs an active membership.",
      readOnly: false,
      cadence: null,
      periodKey: null,
    };
  }

  const cadence = tierInfo(membership.tier).cadence;
  const graceUntil = toDate(membership.graceUntil);
  const state = quotaState({ tier: membership.tier, status: membership.status, graceUntil, now, publishedPeriodKeys: takenPeriodKeys });
  const title = remainingLine(state, cadence);
  const opens = formatOpensOn(state.nextOpensAt, now);
  const membershipOk = membershipAllowsPosting(membership.status, graceUntil, now);

  if (editing?.status === "published") {
    if (!membershipOk) {
      return { title, body: "Your membership is not active, so this post can't be changed.", canPublish: false, publishHint: "Renew your membership to edit again.", readOnly: true, cadence, periodKey: state.periodKey };
    }
    if (editing.periodKey !== state.periodKey) {
      return { title, body: `This post's ${cadence} has ended, so it can't be edited. Write a new post instead.`, canPublish: false, publishHint: null, readOnly: true, cadence, periodKey: state.periodKey };
    }
    return { title, body: "Saving changes to this post does not use another post.", canPublish: true, publishHint: null, readOnly: false, cadence, periodKey: state.periodKey };
  }

  if (!membershipOk) {
    return { title, body: `${state.reason ?? "Your membership is not active."} You can still save drafts.`, canPublish: false, publishHint: "Renew your membership to publish.", readOnly: false, cadence, periodKey: state.periodKey };
  }
  if (!state.canPublish) {
    return {
      title,
      body: `You've used this ${cadence}'s post. Your next post opens on ${opens}. You can still save drafts.`,
      canPublish: false,
      publishHint: `Publishing opens again on ${opens}.`,
      readOnly: false,
      cadence,
      periodKey: state.periodKey,
    };
  }
  return {
    title,
    body: `Publishing uses this ${cadence}'s post. Your next one opens on ${opens}.`,
    canPublish: true,
    publishHint: null,
    readOnly: false,
    cadence,
    periodKey: state.periodKey,
  };
}

/** The keys the unique index counts: every other post that holds a period_key. */
export function takenPeriodKeys(posts: readonly { id: string; periodKey: string | null }[], exceptId?: string | null): string[] {
  return posts.filter((p) => p.id !== exceptId && p.periodKey).map((p) => p.periodKey as string);
}

/** Reads the composer's fields out of FormData (strings only; files are ignored). */
export function postFormRecord(formData: FormData): Record<PostField, string> {
  const get = (k: PostField) => {
    const v = formData.get(k);
    return typeof v === "string" ? v : "";
  };
  return {
    title: get("title"),
    type: get("type"),
    body: get("body"),
    excerpt: get("excerpt"),
    link_url: get("link_url"),
    link_label: get("link_label"),
    event_starts_at: get("event_starts_at"),
    event_location: get("event_location"),
  };
}
