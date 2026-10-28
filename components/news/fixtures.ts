/**
 * Fictional posts for component and page tests (seed mode has no posts). Employer names are
 * placeholders, never real Ventura County employers.
 */
import type { NewsPost } from "@/lib/data/types";

export const NEWS_NOW = new Date("2026-10-28T17:00:00Z");

export function newsPostFixture(over: Partial<NewsPost> & { slug: string }): NewsPost {
  return {
    id: "00000000-0000-4000-8000-000000000000",
    type: "update",
    title: `Title for ${over.slug}`,
    excerpt: `Excerpt for ${over.slug}.`,
    body: "",
    link_url: null,
    link_label: null,
    event_starts_at: null,
    event_location: null,
    published_at: "2026-10-27T16:00:00Z",
    employer: { slug: "example-clinic", name: "Example Clinic", logo_url: null, industry: "healthcare" },
    ...over,
  };
}

export const OPENING = newsPostFixture({
  id: "00000000-0000-4000-8000-000000000101",
  slug: "now-hiring-medical-assistants-2026-10-26",
  type: "opening",
  title: "Now hiring medical assistants",
  excerpt: "Two full-time openings at our Oxnard clinic.",
  body: "We have **two full-time openings** at our Oxnard clinic.\n\n- Day shift\n- Paid training\n\n[Read the job description](https://example.com/jobs/ma)",
  link_url: "https://example.com/jobs/ma",
  link_label: "Apply",
  published_at: "2026-10-26T18:00:00Z",
});

export const EVENT = newsPostFixture({
  id: "00000000-0000-4000-8000-000000000102",
  slug: "open-house-2026-10-25",
  type: "event",
  title: "Open house for students",
  excerpt: "See the shop floor and meet the team.",
  body: "Come see the shop floor.",
  event_starts_at: "2026-11-12T02:00:00Z",
  event_location: "Example Works, 100 Example Way, Camarillo",
  link_url: "https://example.com/register",
  link_label: null,
  published_at: "2026-10-25T18:00:00Z",
  employer: { slug: "example-works", name: "Example Works", logo_url: null, industry: "manufacturing" },
});

export const UPDATE = newsPostFixture({
  id: "00000000-0000-4000-8000-000000000103",
  slug: "new-clinic-hours-2026-10-20",
  type: "update",
  title: "New clinic hours",
  excerpt: null,
  body: "Our *Ventura* clinic now opens at 7am.",
  published_at: "2026-10-20T18:00:00Z",
});
