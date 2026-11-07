import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  BookOpen,
  Briefcase,
  CalendarDays,
  FileText,
  GraduationCap,
  Info,
  Lightbulb,
  MapPin,
  Sparkles,
  Star,
  TrendingUp,
} from "lucide-react";
import { Band } from "@/components/layout/Band";
import { Container } from "@/components/layout/Container";
import { Header } from "@/components/layout/Header";
import { Progress } from "@/components/layout/Progress";
import { SectionHeader } from "@/components/layout/SectionHeader";
import { Button, type ButtonVariant } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { CareerCard, type CareerCardProps } from "@/components/ui/CareerCard";
import { EmployerCard, type EmployerCardProps } from "@/components/ui/EmployerCard";
import { Field } from "@/components/ui/Field";
import { NewsCard, type NewsCardProps } from "@/components/ui/NewsCard";
import { Pathway, PathwayStep } from "@/components/ui/PathwayStep";
import { PricingTier, type PricingTierProps } from "@/components/ui/PricingTier";
import { ResourceRow } from "@/components/ui/ResourceRow";
import { SearchInput } from "@/components/ui/SearchInput";
import { Tag } from "@/components/ui/Tag";
import { showsDevOnlyPages } from "@/lib/deploy";
import { FilterTagDemo } from "./FilterTagDemo";
import { LikertScaleDemo, LikertScaleSpecimens } from "./LikertScaleDemo";
import { QuizOptionDemo, QuizOptionSpecimens } from "./QuizOptionDemo";
import {
  Block,
  FORCED_LIFT,
  FORCED_NOTE,
  FORCED_OUTLINE_RING,
  FORCED_RING,
  FORCED_RING_ON_INK,
  ForcedStates,
  PreviewFrame,
  Section,
  Specimen,
} from "./parts";

/*
 * Dev-only styleguide (SPEC section 4 and section 14 Phase 1): every component in every documented
 * state, with the sample text of each brand/components/<Name>/preview.html so the two can be compared
 * side by side (npm run visual:compare). It renders in next dev and on Netlify deploy previews and
 * branch deploys, and 404s in production, including a local production build (next start).
 */

export const metadata: Metadata = {
  title: "Styleguide",
  description: "Development reference for the VC Careers components. Not a public page.",
  robots: { index: false, follow: false },
};

const SECTIONS = [
  { id: "button", label: "Button" },
  { id: "tag", label: "Tag" },
  { id: "career-card", label: "CareerCard" },
  { id: "quiz-option", label: "QuizOption" },
  { id: "likert-scale", label: "LikertScale" },
  { id: "search-input", label: "SearchInput and Field" },
  { id: "pathway-step", label: "PathwayStep" },
  { id: "resource-row", label: "ResourceRow" },
  { id: "callout", label: "Callout" },
  { id: "employer-card", label: "EmployerCard" },
  { id: "news-card", label: "NewsCard" },
  { id: "pricing-tier", label: "PricingTier" },
  { id: "layout", label: "Layout" },
  { id: "type", label: "Type" },
  { id: "color", label: "Color" },
] as const;

/* ---------- Sample data, copied from the brand previews ---------- */

const NURSE: CareerCardProps = {
  href: "#career-card",
  eyebrow: "Healthcare",
  title: "Registered Nurse",
  summary: "Care for patients at Community Memorial, Ventura County Medical Center and clinics across the county.",
  stats: [
    { value: "$124k", label: "Median pay" },
    { value: "2 to 4 yrs", label: "Training" },
  ],
  tags: [
    { label: "In demand", variant: "success" },
    { label: "Associate degree", variant: "muted" },
  ],
};

const ELECTRICIAN: CareerCardProps = {
  href: "#career-card",
  eyebrow: "Skilled trades",
  title: "Electrician",
  summary: "Wire homes, farms and the port. Earn while you learn through a paid apprenticeship.",
  stats: [
    { value: "$78k", label: "Median pay" },
    { value: "4 yrs", label: "Apprenticeship" },
  ],
  tags: [
    { label: "Paid training", variant: "accent" },
    { label: "High school", variant: "muted" },
  ],
};

const CURRI: EmployerCardProps = {
  href: "#employer-card",
  name: "Curri",
  city: "Ventura",
  industry: "Logistics tech",
  summary:
    "Same-day delivery platform for construction and industrial supply, built in Ventura. Hires drivers, dispatch, sales and software.",
  status: "featured",
  hiringFor: ["Software developer", "Logistics coordinator", "Sales rep"],
};

const CMH: EmployerCardProps = {
  href: "#employer-card",
  name: "Community Memorial Health",
  city: "Ventura",
  industry: "Healthcare",
  summary: "Hospitals in Ventura and Ojai plus clinics across the county. New-grad nursing residency twice a year.",
  status: "member",
  hiringFor: ["Registered nurse", "Medical assistant"],
};

const HAAS: EmployerCardProps = {
  href: "#employer-card",
  name: "Haas Automation",
  city: "Oxnard",
  industry: "Manufacturing",
  summary: "Machine tool manufacturer, about 1,500 employees in Oxnard.",
  status: "basic",
};

/** Pinned so the dates read as in the preview (no year) and screenshots stay stable. */
const NEWS_NOW = new Date("2026-10-27T12:00:00-07:00");

const NEWS: NewsCardProps[] = [
  {
    href: "#news-card",
    employer: { name: "Curri" },
    date: "2026-10-24",
    title: "Hiring 12 CDL drivers in Ventura and Oxnard, start in November",
    excerpt: "Paid onboarding, local routes, home every night. Class A or B. Apply by October 31.",
    type: "opening",
    now: NEWS_NOW,
  },
  {
    href: "#news-card",
    employer: { name: "Ventura College" },
    date: "2026-10-22",
    title: "Spring welding certificate applications open",
    excerpt: "Two semesters, evening sections available, Promise program covers tuition for first-time students.",
    type: "update",
    now: NEWS_NOW,
  },
  {
    href: "#news-card",
    employer: { name: "Community Memorial Health" },
    date: "2026-10-20",
    title: "Nursing career night, November 6, Ventura",
    excerpt: "Meet nurse managers, tour the units, ask about the new-grad residency. Free, register ahead.",
    type: "event",
    linkLabel: "Register",
    now: NEWS_NOW,
  },
];

const TIER_FEATURES = (posts: string, addOn: boolean): PricingTierProps["features"] => [
  { label: "Directory listing with logo and roles", included: true },
  { label: posts, included: true },
  { label: "Show up in quiz results that fit", included: true },
  addOn
    ? { label: "Featured placement add-on available", included: true }
    : { label: "Featured placement add-on", included: false },
];

/*
 * The preview's tiers. "TBD" is the preview's placeholder, not a price.
 * [CONFIRM: tier prices, SPEC section 15]
 */
const TIERS: PricingTierProps[] = [
  {
    name: "Annual",
    cadence: "Post news once a year",
    price: "TBD",
    period: "per year",
    features: TIER_FEATURES("1 news post a year", false),
    action: { href: "#pricing-tier", label: "Join at this level" },
  },
  {
    name: "Monthly",
    cadence: "Post news every month",
    price: "TBD",
    period: "per year",
    features: TIER_FEATURES("12 news posts a year", true),
    popular: true,
    action: { href: "#pricing-tier", label: "Join at this level" },
  },
  {
    name: "Weekly",
    cadence: "Post news every week",
    price: "TBD",
    period: "per year",
    features: TIER_FEATURES("52 news posts a year", true),
    action: { href: "#pricing-tier", label: "Join at this level" },
  },
];

/* ---------- Forced-state classes (literal strings so Tailwind generates them) ---------- */

const BUTTON_HOVER: Record<ButtonVariant, string> = {
  primary: "bg-brand-deep border-brand-deep",
  accent: "bg-accent-deep border-accent-deep text-on-brand",
  secondary: "bg-brand-tint",
  ghost: "bg-brand-tint",
  "on-ink": "bg-ink-on-dark text-surface-ink",
};

const BUTTON_ROWS: { variant: ButtonVariant; label: string }[] = [
  { variant: "primary", label: "Take the quiz" },
  { variant: "accent", label: "Explore careers" },
  { variant: "secondary", label: "Save for later" },
  { variant: "ghost", label: "View all resources" },
];

const TYPE_STYLES = [
  { cls: "type-display-xl", spec: "Bricolage 800, 72px (56px under 768px). Home hero only.", sample: "Find the job you want. Right here." },
  { cls: "type-display-lg", spec: "Bricolage 800, 56px (44px under 768px).", sample: "Your top career types" },
  { cls: "type-h1", spec: "Bricolage 800, 44px (34px under 768px).", sample: "Employers in Ventura County" },
  { cls: "type-h2", spec: "Bricolage 700, 32px (26px under 768px).", sample: "Employers hiring for these here" },
  { cls: "type-h3", spec: "Bricolage 700, 24px.", sample: "Registered Nurse" },
  { cls: "type-h4", spec: "Bricolage 700, 20px.", sample: "Earn your prerequisites at Ventura, Oxnard or Moorpark College" },
  { cls: "type-stat", spec: "Bricolage 800, 40px. One big number with a caption under it.", sample: "$124k" },
  { cls: "type-body-lg", spec: "Figtree 400, 19px. Intros.", sample: "A free career quiz and a directory of the employers hiring in Ventura County. No account, no email." },
  { cls: "type-body", spec: "Figtree 400, 16px. Default body.", sample: "Care for patients at Community Memorial, Ventura County Medical Center and clinics across the county." },
  { cls: "type-body-sm", spec: "Figtree 400, 14px. Metadata.", sample: "Ventura County Community College District · Financial aid" },
  { cls: "type-caption", spec: "Figtree 500, 12px. Labels under stats.", sample: "Median pay" },
  { cls: "type-eyebrow", spec: "Figtree 700, 13px, uppercase, 0.08em.", sample: "Healthcare · 14 careers" },
  { cls: "type-button", spec: "Figtree 700, 16px.", sample: "Take the quiz" },
  { cls: "type-button-sm", spec: "Figtree 700, 14px.", sample: "Search" },
  { cls: "type-label", spec: "Figtree 600, 14px. Form labels.", sample: "Email" },
] as const;

const COLOR_GROUPS: { name: string; tokens: { token: string; cls: string }[] }[] = [
  {
    name: "Grounds",
    tokens: [
      { token: "surface", cls: "bg-surface" },
      { token: "surface-warm", cls: "bg-surface-warm" },
      { token: "surface-raised", cls: "bg-surface-raised" },
      { token: "surface-ink", cls: "bg-surface-ink" },
    ],
  },
  {
    name: "Text",
    tokens: [
      { token: "ink", cls: "bg-ink" },
      { token: "ink-muted", cls: "bg-ink-muted" },
      { token: "ink-on-dark", cls: "bg-ink-on-dark" },
      { token: "ink-muted-on-dark", cls: "bg-ink-muted-on-dark" },
    ],
  },
  {
    name: "Lines",
    tokens: [
      { token: "line", cls: "bg-line" },
      { token: "line-strong", cls: "bg-line-strong" },
    ],
  },
  {
    name: "Brand",
    tokens: [
      { token: "brand", cls: "bg-brand" },
      { token: "brand-deep", cls: "bg-brand-deep" },
      { token: "brand-tint", cls: "bg-brand-tint" },
      { token: "on-brand", cls: "bg-on-brand" },
    ],
  },
  {
    name: "Accent",
    tokens: [
      { token: "accent", cls: "bg-accent" },
      { token: "accent-deep", cls: "bg-accent-deep" },
      { token: "accent-tint", cls: "bg-accent-tint" },
      { token: "on-accent", cls: "bg-on-accent" },
    ],
  },
  {
    name: "Highlight",
    tokens: [
      { token: "highlight", cls: "bg-highlight" },
      { token: "highlight-tint", cls: "bg-highlight-tint" },
      { token: "on-highlight", cls: "bg-on-highlight" },
    ],
  },
  {
    name: "Status",
    tokens: [
      { token: "success", cls: "bg-success" },
      { token: "success-tint", cls: "bg-success-tint" },
      { token: "danger", cls: "bg-danger" },
      { token: "danger-tint", cls: "bg-danger-tint" },
    ],
  },
  {
    name: "Focus, link and overlay",
    tokens: [
      { token: "focus", cls: "bg-focus" },
      { token: "focus-on-dark", cls: "bg-focus-on-dark" },
      { token: "link", cls: "bg-link" },
      { token: "overlay", cls: "bg-overlay" },
    ],
  },
];

const RADII = [
  { name: "radius-sm", cls: "rounded-sm", use: "Checkboxes, thumbnails" },
  { name: "radius-md", cls: "rounded-md", use: "Buttons, inputs, menus" },
  { name: "radius-lg", cls: "rounded-lg", use: "Cards, rows, callouts" },
  { name: "radius-xl", cls: "rounded-xl", use: "Quiz tiles, tiers" },
  { name: "radius-pill", cls: "rounded-pill", use: "Tags, progress" },
] as const;

const SHADOWS = [
  { name: "shadow-sm", cls: "shadow-sm", use: "Inputs at rest" },
  { name: "shadow-md", cls: "shadow-md", use: "Menus, dialogs, the drawer" },
  { name: "shadow-pop", cls: "shadow-pop", use: "The sticker lift" },
] as const;

const cardGrid = "grid grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-6";

export default function StyleguidePage() {
  // Development and previews only (lib/deploy.ts): production, and a production build with no host
  // context, get the 404.
  if (!showsDevOnlyPages()) notFound();

  return (
    <div className="pb-8">
      <div className="py-12 md:py-16">
        <Container className="flex flex-col gap-6">
          <p className="type-eyebrow text-brand-deep">Development only</p>
          <h1 className="type-h1 text-ink">Styleguide</h1>
          <p className="type-body-lg max-w-measure text-ink-muted">
            Every component and layout primitive in each documented state. Each section starts with a live copy of
            its brand preview, then the other states. This page is not indexed and returns 404 in production.
          </p>
          <Callout
            variant="brand"
            icon={Info}
            title="Sample content from the brand previews."
            body="Not real data."
            headingLevel={2}
            className="max-w-measure"
          />
          <nav aria-label="Styleguide sections">
            <ul className="flex flex-wrap gap-x-4">
              {SECTIONS.map((section) => (
                <li key={section.id}>
                  <Link
                    href={`#${section.id}`}
                    className="vcc-link type-body-sm inline-flex min-h-11 min-w-11 items-center justify-center"
                  >
                    {section.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </Container>
      </div>

      {/* ---------- Button ---------- */}
      <Section
        id="button"
        group="Actions"
        title="Button"
        preview="Button"
        summary="The one action control: primary for the main path, accent for the single loud call on a page, secondary and ghost for everything else."
      >
        <Block label="As in the preview">
          <PreviewFrame>
            <div className="flex flex-wrap items-center gap-3 p-4">
              <Button icon={ArrowRight}>Take the quiz</Button>
              <Button variant="accent">Explore careers</Button>
              <Button variant="secondary">Save for later</Button>
              <Button variant="ghost">View all resources</Button>
              <Button disabled>Loading</Button>
            </div>
            <div className="flex flex-wrap items-center gap-3 p-4">
              <Button size="sm">Small</Button>
              <Button>Medium</Button>
              <Button size="lg">Large, for heroes</Button>
            </div>
            <div className="vcc-on-ink flex flex-wrap items-center gap-3 bg-surface-ink p-4">
              <Button variant="accent">Start local</Button>
              <Button variant="on-ink">Talk to a counselor</Button>
            </div>
          </PreviewFrame>
        </Block>

        <Block
          label="As links and with icons"
          note="With href a Button renders an anchor: next/link for internal paths, a plain anchor for URLs. A disabled link has no href."
        >
          <div className="flex flex-wrap items-center gap-3">
            <Button href="#button" icon={ArrowRight}>
              Internal link
            </Button>
            <Button href="https://example.com/" variant="secondary" externalIcon>
              External link
            </Button>
            <Button href="https://example.com/" variant="ghost" target="_blank" externalIcon>
              Opens in a new tab
            </Button>
            <Button href="#button" variant="secondary" disabled>
              Disabled link
            </Button>
            <Button size="sm" variant="secondary" icon={ArrowRight}>
              Small with icon
            </Button>
            <Button size="lg" variant="accent" icon={ArrowRight}>
              Large with icon
            </Button>
          </div>
        </Block>

        <Block label="States" note={`${FORCED_NOTE} The 1px press on primary cannot be pictured statically.`}>
          <ForcedStates className="flex flex-col gap-4">
            {BUTTON_ROWS.map(({ variant, label }) => (
              <div key={variant} className="flex flex-wrap items-start gap-6">
                <Specimen caption={`${variant}, rest`}>
                  <div>
                    <Button variant={variant}>{label}</Button>
                  </div>
                </Specimen>
                <Specimen caption={`${variant}, hover`}>
                  <div>
                    <Button variant={variant} className={BUTTON_HOVER[variant]}>
                      {label}
                    </Button>
                  </div>
                </Specimen>
                <Specimen caption={`${variant}, focus`}>
                  <div>
                    <Button variant={variant} className={FORCED_RING}>
                      {label}
                    </Button>
                  </div>
                </Specimen>
                <Specimen caption={`${variant}, disabled`}>
                  <div>
                    <Button variant={variant} disabled>
                      {label}
                    </Button>
                  </div>
                </Specimen>
              </div>
            ))}
            <div className="vcc-on-ink flex flex-wrap items-start gap-6 bg-surface-ink p-4 text-ink-muted-on-dark">
              <Specimen caption={<span className="text-ink-muted-on-dark">on-ink, rest</span>}>
                <div>
                  <Button variant="on-ink">Talk to a counselor</Button>
                </div>
              </Specimen>
              <Specimen caption={<span className="text-ink-muted-on-dark">on-ink, hover</span>}>
                <div>
                  <Button variant="on-ink" className={BUTTON_HOVER["on-ink"]}>
                    Talk to a counselor
                  </Button>
                </div>
              </Specimen>
              <Specimen caption={<span className="text-ink-muted-on-dark">on-ink, focus (focus-on-dark)</span>}>
                <div>
                  <Button variant="on-ink" className={FORCED_RING_ON_INK}>
                    Talk to a counselor
                  </Button>
                </div>
              </Specimen>
              <Specimen caption={<span className="text-ink-muted-on-dark">accent on ink, focus</span>}>
                <div>
                  <Button variant="accent" className={FORCED_RING_ON_INK}>
                    Start local
                  </Button>
                </div>
              </Specimen>
            </div>
          </ForcedStates>
        </Block>
      </Section>

      {/* ---------- Tag ---------- */}
      <Section
        id="tag"
        group="Data display"
        title="Tag"
        preview="Tag"
        summary="Small pill for a filter, a status or a category: filters are pressable buttons, the rest are read-only labels."
      >
        <Block label="As in the preview">
          <PreviewFrame>
            <FilterTagDemo className="p-4" />
            <div className="flex flex-wrap items-center gap-2 p-4">
              <Tag variant="success" icon={TrendingUp}>
                In demand
              </Tag>
              <Tag variant="brand">Healthcare</Tag>
              <Tag variant="accent">New</Tag>
              <Tag variant="highlight" icon={Star}>
                Top match
              </Tag>
              <Tag icon={MapPin}>Oxnard</Tag>
              <Tag variant="muted">2 years</Tag>
            </div>
          </PreviewFrame>
        </Block>

        <Block label="Small size" note="24px pill with a 14px icon, for dense rows. Small filter chips keep a 44px hit area.">
          <div className="flex flex-col gap-3">
            <FilterTagDemo label="Education level, small" size="sm" />
            <div className="flex flex-wrap items-center gap-2">
              <Tag size="sm" variant="success" icon={TrendingUp}>
                In demand
              </Tag>
              <Tag size="sm" variant="brand">
                Healthcare
              </Tag>
              <Tag size="sm" variant="accent">
                New
              </Tag>
              <Tag size="sm" variant="highlight" icon={Star}>
                Top match
              </Tag>
              <Tag size="sm" icon={MapPin}>
                Oxnard
              </Tag>
              <Tag size="sm" variant="muted">
                2 years
              </Tag>
            </div>
          </div>
        </Block>

        <Block label="Filter states" note={FORCED_NOTE}>
          <ForcedStates className="flex flex-wrap items-start gap-6">
            <Specimen caption="Rest">
              <div>
                <Tag variant="filter" pressed={false}>
                  Certificate
                </Tag>
              </div>
            </Specimen>
            <Specimen caption="Hover: line-strong border">
              <div>
                <Tag variant="filter" pressed={false} className="border-line-strong">
                  Certificate
                </Tag>
              </div>
            </Specimen>
            <Specimen caption="Pressed: brand fill">
              <div>
                <Tag variant="filter" pressed>
                  Certificate
                </Tag>
              </div>
            </Specimen>
            <Specimen caption="Focus">
              <div>
                <Tag variant="filter" pressed={false} className={FORCED_RING}>
                  Certificate
                </Tag>
              </div>
            </Specimen>
            <Specimen caption="Pressed with focus">
              <div>
                <Tag variant="filter" pressed className={FORCED_RING}>
                  Certificate
                </Tag>
              </div>
            </Specimen>
          </ForcedStates>
        </Block>
      </Section>

      {/* ---------- CareerCard ---------- */}
      <Section
        id="career-card"
        group="Data display"
        title="CareerCard"
        preview="CareerCard"
        summary="The explorer's unit: one career as a link card with its industry, name, one-line summary, two stats and up to four Tags."
      >
        <Block label="As in the preview">
          <PreviewFrame>
            <div className={`${cardGrid} bg-surface-warm p-6`}>
              <CareerCard {...NURSE} />
              <CareerCard {...ELECTRICIAN} />
            </div>
          </PreviewFrame>
        </Block>

        <Block
          label="Quiz results and missing data"
          note="Top match comes first and With more school last; a card never carries more than four Tags, so extra Tags are cut. A stat without a sourced figure says Not published."
        >
          <div className={`${cardGrid} bg-surface-warm p-6`}>
            <CareerCard
              {...NURSE}
              topMatch
              moreSchool
              whyThisFits={["You picked helping people one on one", "You said you would train for two to four years"]}
            />
            <CareerCard
              {...ELECTRICIAN}
              stats={[
                { value: null, label: "Median pay" },
                { value: "4 yrs", label: "Apprenticeship" },
              ]}
              tags={[
                { label: "Paid training", variant: "accent" },
                { label: "High school", variant: "muted" },
                { label: "Oxnard", variant: "default", icon: MapPin },
                { label: "In demand", variant: "success", icon: TrendingUp },
                { label: "Cut at four", variant: "brand" },
              ]}
            />
          </div>
        </Block>

        <Block label="States" note={FORCED_NOTE}>
          <ForcedStates className={`${cardGrid} bg-surface-warm p-6`}>
            <Specimen caption="Rest">
              <CareerCard {...NURSE} />
            </Specimen>
            <Specimen caption="Hover: the sticker lift">
              <CareerCard {...NURSE} className={FORCED_LIFT} />
            </Specimen>
            <Specimen caption="Focus: the lift plus the focus ring">
              <CareerCard {...NURSE} className={`${FORCED_LIFT} ${FORCED_OUTLINE_RING}`} />
            </Specimen>
          </ForcedStates>
        </Block>
      </Section>

      {/* ---------- QuizOption ---------- */}
      <Section
        id="quiz-option"
        group="Quiz"
        title="QuizOption"
        preview="QuizOption"
        summary="A large selectable tile for one quiz answer, with a letter key, a label and an optional hint, in sets of three to five under a progress bar."
      >
        <Block
          label="As in the preview"
          note="Live: arrow keys move and select, letters A to C select, Tab reaches only the selected tile. The question uses type-h2 (32px); the preview sets 28px by hand."
        >
          <PreviewFrame>
            <QuizOptionDemo />
          </PreviewFrame>
        </Block>

        <Block label="States" note={FORCED_NOTE}>
          <ForcedStates>
            <QuizOptionSpecimens />
          </ForcedStates>
        </Block>
      </Section>

      {/* ---------- LikertScale ---------- */}
      <Section
        id="likert-scale"
        group="Quiz"
        title="LikertScale"
        preview="LikertScale"
        summary="One statement of the 40-question quiz with a five-point scale from Not for me to Sounds great."
      >
        <Block
          label="As in the preview"
          note="Live: number keys 1 to 5 and arrow keys select. Under 480px the word labels hide and the end labels carry the meaning."
        >
          <PreviewFrame>
            <LikertScaleDemo />
          </PreviewFrame>
        </Block>

        <Block label="States" note={FORCED_NOTE}>
          <ForcedStates>
            <LikertScaleSpecimens />
          </ForcedStates>
        </Block>
      </Section>

      {/* ---------- SearchInput and Field ---------- */}
      <Section
        id="search-input"
        group="Forms"
        title="SearchInput and Field"
        preview="SearchInput"
        summary="The explorer search bar (56px, icon, a placeholder that teaches, inline Button) and the standard form field with label, help and error."
      >
        <Block label="As in the preview">
          <PreviewFrame>
            <div className="flex max-w-quiz flex-col gap-6 p-6">
              <SearchInput
                id="sg-search"
                label="Search careers"
                placeholder="Search 120 careers, like nurse, welder, or UX designer"
              />
              <div className="grid grid-cols-2 gap-4">
                <Field id="sg-email" name="email" label="Email" type="email" placeholder="you@school.edu" />
                <Field
                  id="sg-zip"
                  name="zip"
                  label="ZIP code"
                  defaultValue="9300"
                  inputMode="numeric"
                  error="Enter a 5-digit ZIP code"
                />
              </div>
            </div>
          </PreviewFrame>
        </Block>

        <Block label="More fields" note="Help text, required, textarea, select, and disabled at 45% opacity.">
          <div className="grid max-w-quiz gap-6 sm:grid-cols-2">
            <Field
              id="sg-name"
              name="name"
              label="Your name"
              required
              autoComplete="name"
              help="As you want it on the message."
            />
            <Field
              id="sg-audience"
              name="audience"
              label="I am a"
              as="select"
              placeholder="Choose one"
              options={[
                { value: "high-school", label: "High school student" },
                { value: "college", label: "College student" },
                { value: "early-career", label: "Early career" },
                { value: "parent", label: "Parent or counselor" },
                { value: "employer", label: "Employer" },
              ]}
            />
            <Field
              id="sg-message"
              name="message"
              label="Message"
              as="textarea"
              className="sm:col-span-2"
              help="Plain text, a few sentences."
            />
            <Field id="sg-disabled" name="school-code" label="School code" disabled defaultValue="Not needed" />
          </div>
          <div className="flex max-w-quiz flex-col gap-6">
            <SearchInput
              id="sg-search-visible"
              label="Search employers"
              labelVisible
              placeholder="Search 400 employers by name, city or role"
            />
            <SearchInput id="sg-search-disabled" label="Search resources, disabled" labelVisible disabled placeholder="Search is off" />
          </div>
        </Block>

        <Block label="Focus states" note={FORCED_NOTE}>
          <ForcedStates className="grid max-w-quiz gap-6">
            <Specimen caption="Search bar with the input focused: line-strong border plus the two-ring focus">
              <SearchInput
                id="sg-search-focus"
                label="Search careers"
                placeholder="Search 120 careers, like nurse, welder, or UX designer"
                className="[&_.vcc-search]:border-line-strong [&_.vcc-search]:[box-shadow:0_0_0_2px_var(--surface),0_0_0_4px_var(--focus)]"
              />
            </Specimen>
            <Specimen caption="Field focus: line-strong border plus the two-ring focus">
              <Field
                id="sg-email-focus"
                name="email-focus"
                label="Email"
                type="email"
                placeholder="you@school.edu"
                className="[&_input]:border-line-strong [&_input]:[box-shadow:0_0_0_2px_var(--surface),0_0_0_4px_var(--focus)]"
              />
            </Specimen>
          </ForcedStates>
        </Block>
      </Section>

      {/* ---------- PathwayStep ---------- */}
      <Section
        id="pathway-step"
        group="Data display"
        title="PathwayStep"
        preview="PathwayStep"
        summary="One step in the How to get there timeline on a career page: a numbered circle on a dashed rail, a title, a short body, and Tags for time and cost."
      >
        <Block label="As in the preview" note="Done, current and upcoming.">
          <PreviewFrame>
            <div className="max-w-quiz p-6">
              <Pathway aria-label="How to get there">
                <PathwayStep
                  number={1}
                  state="done"
                  title="Finish high school or a GED"
                  body="Take biology and chemistry if you can. Volunteer hours at a clinic help your application later."
                  meta={["Free"]}
                />
                <PathwayStep
                  number={2}
                  state="current"
                  title="Earn your prerequisites at Ventura, Oxnard or Moorpark College"
                  body="Anatomy, physiology and microbiology. Most students finish in two to three semesters."
                  meta={["1 to 1.5 yrs", { label: "Promise program covers tuition", tone: "accent" }]}
                />
                <PathwayStep
                  number={3}
                  title="Complete the ADN program and pass the NCLEX"
                  body="Ventura College's nursing program is two years. Clinical rotations happen at local hospitals."
                  meta={["2 yrs"]}
                />
              </Pathway>
            </div>
          </PreviewFrame>
        </Block>

        <Block label="Columns layout" note="The home How it works strip: horizontal from 768px, stacked on the rail below.">
          <Pathway layout="columns" aria-label="How it works">
            <PathwayStep number={1} title="Take the quiz" body="40 quick questions. No account, no email." />
            <PathwayStep number={2} title="See your career types" body="Pay, training and the path to get there." />
            <PathwayStep number={3} title="Meet the employers hiring for them" body="Local employers, members first." />
          </Pathway>
        </Block>
      </Section>

      {/* ---------- ResourceRow ---------- */}
      <Section
        id="resource-row"
        group="Data display"
        title="ResourceRow"
        preview="ResourceRow"
        summary="A single resource as a horizontal link row: an icon tile, a title, provider and type on one line, and exactly one action."
      >
        <Block label="As in the preview" note="Placeholder hrefs at example.com stand in for the provider sites.">
          <PreviewFrame>
            <div className="flex max-w-[720px] flex-col gap-3 p-6">
              <ResourceRow
                href="https://example.com/"
                icon={GraduationCap}
                title="Ventura College Promise: two years tuition-free"
                meta="Ventura County Community College District · Financial aid"
                action="Apply"
                titleAs="h3"
              />
              <ResourceRow
                href="https://example.com/"
                icon={Briefcase}
                variant="accent"
                title="America's Job Center of California, Oxnard"
                meta="Workforce Development Board of Ventura County · In person help"
                action="Visit"
                titleAs="h3"
              />
              <ResourceRow
                href="https://example.com/resume-template.docx"
                kind="file"
                icon={BookOpen}
                variant="highlight"
                title="Resume template that passes applicant tracking systems"
                meta="VC Careers · Download, DOCX"
                action="Download"
                titleAs="h3"
              />
            </div>
          </PreviewFrame>
        </Block>

        <Block label="Other actions" note="A page on this site gets arrow-right; a PDF opens in a new tab and says so to screen readers.">
          <div className="flex max-w-[720px] flex-col gap-3">
            <ResourceRow
              href="#resource-row"
              icon={CalendarDays}
              title="Sample page on this site"
              meta="VC Careers · Guide"
              action="Read"
              titleAs="h3"
            />
            <ResourceRow
              href="https://example.com/guide.pdf"
              kind="file"
              icon={FileText}
              variant="accent"
              title="Sample PDF"
              meta="VC Careers · Download, PDF"
              action="Download"
              titleAs="h3"
            />
          </div>
        </Block>

        <Block label="States" note={FORCED_NOTE}>
          <ForcedStates className="flex max-w-[720px] flex-col gap-6">
            <Specimen caption="Hover: line-strong border">
              <ResourceRow
                href="#resource-row"
                icon={GraduationCap}
                title="Ventura College Promise: two years tuition-free"
                meta="Ventura County Community College District · Financial aid"
                action="Apply"
                titleAs="h3"
                className="border-line-strong"
              />
            </Specimen>
            <Specimen caption="Focus: the two-ring focus on the whole row">
              <ResourceRow
                href="#resource-row"
                icon={GraduationCap}
                title="Ventura College Promise: two years tuition-free"
                meta="Ventura County Community College District · Financial aid"
                action="Apply"
                titleAs="h3"
                className={FORCED_RING}
              />
            </Specimen>
          </ForcedStates>
        </Block>
      </Section>

      {/* ---------- Callout ---------- */}
      <Section
        id="callout"
        group="Feedback"
        title="Callout"
        preview="Callout"
        summary="A tinted panel for one aside: a tip, a data note, or a closing call to action, with an optional icon, a title, one short body and up to two Buttons."
      >
        <Block label="As in the preview" note="Highlight tip, brand data note, and the ink CTA strip.">
          <PreviewFrame>
            <div className="flex max-w-[720px] flex-col gap-4 p-6">
              <Callout
                icon={Lightbulb}
                title="Did you know"
                body="Most Ventura County employers in the trades hire apprentices straight out of high school. You get paid from day one."
              />
              <Callout
                variant="brand"
                icon={Info}
                title="Pay figures are county medians"
                body="Source: California EDD, Oxnard-Thousand Oaks-Ventura metro, updated yearly. Your first job will usually start below the median."
              />
              <Callout
                variant="ink"
                title="Not sure where to start?"
                body="Ten questions, two minutes, three careers that fit you and exist here."
                actions={
                  <>
                    <Button variant="accent">Take the quiz</Button>
                    <Button variant="on-ink">Browse careers</Button>
                  </>
                }
              />
            </div>
          </PreviewFrame>
        </Block>

        <Block label="Other variants" note="The accent warm notice and a title-only callout.">
          <div className="flex max-w-[720px] flex-col gap-4">
            <Callout
              variant="accent"
              icon={Sparkles}
              title="Sample warm notice"
              body="Use the accent callout for a new program or an opening date, with its source."
            />
            <Callout variant="highlight" icon={Lightbulb} title="Title only, no body" />
          </div>
        </Block>
      </Section>

      {/* ---------- EmployerCard ---------- */}
      <Section
        id="employer-card"
        group="Directory"
        title="EmployerCard"
        preview="EmployerCard"
        summary="A directory listing as a link card: logo or initials, name, city and industry, a status badge, a summary, the career types it hires for, and one action line."
      >
        <Block
          label="As in the preview"
          note="Featured (the paid add-on, labeled Featured employer), member, and an unclaimed basic listing with its muted Basic listing tag. Every card links to the employer profile and says View profile; the claim offer is on the basic profile only (audit fix Q1). With logoUrl the initials become the logo image; no employer logo files exist yet."
        >
          <PreviewFrame>
            <div className={`${cardGrid} bg-surface-warm p-6`}>
              <EmployerCard {...CURRI} />
              <EmployerCard {...CMH} />
              <EmployerCard {...HAAS} />
            </div>
          </PreviewFrame>
        </Block>

        <Block label="States" note={FORCED_NOTE}>
          <ForcedStates className={`${cardGrid} bg-surface-warm p-6`}>
            <Specimen caption="Hover: the sticker lift">
              <EmployerCard {...CMH} className={FORCED_LIFT} />
            </Specimen>
            <Specimen caption="Focus: the lift plus the focus ring">
              <EmployerCard {...CMH} className={`${FORCED_LIFT} ${FORCED_OUTLINE_RING}`} />
            </Specimen>
            <Specimen caption="Basic listing, hover">
              <EmployerCard {...HAAS} className={FORCED_LIFT} />
            </Specimen>
          </ForcedStates>
        </Block>
      </Section>

      {/* ---------- NewsCard ---------- */}
      <Section
        id="news-card"
        group="News"
        title="NewsCard"
        preview="NewsCard"
        summary="An employer's news post as a link card: who posted and when, a title, a short excerpt, a type Tag and one link."
      >
        <Block label="As in the preview" note="Opening, update and event.">
          <PreviewFrame>
            <div className={`${cardGrid} p-6`}>
              {NEWS.map((post) => (
                <NewsCard key={post.title} {...post} />
              ))}
            </div>
          </PreviewFrame>
        </Block>

        <Block
          label="Older post, Apply and a long name"
          note="A post older than 11 months shows the year. The excerpt always shows in full (the employer's words are not cut); the 160-character limit is checked where posts are written. A long employer name wraps beside the avatar and the date follows it."
        >
          <div className={cardGrid}>
            <NewsCard
              href="#news-card"
              employer={{ name: "Curri" }}
              date="2025-10-24"
              title="Hiring 12 CDL drivers in Ventura and Oxnard, start in November"
              excerpt="Paid onboarding, local routes, home every night. Class A or B. Apply by October 31."
              type="opening"
              linkLabel="Apply"
              now={NEWS_NOW}
            />
            <NewsCard
              href="#news-card"
              employer={{ name: "Ventura County Community College District" }}
              date="2026-10-22"
              title="Spring welding certificate applications open"
              excerpt="Two semesters, evening sections available, Promise program covers tuition for first-time students."
              type="update"
              now={NEWS_NOW}
            />
          </div>
        </Block>

        <Block label="States" note={FORCED_NOTE}>
          <ForcedStates className={cardGrid}>
            <Specimen caption="Hover: line-strong border">
              <NewsCard {...(NEWS[0] as NewsCardProps)} className="border-line-strong" />
            </Specimen>
            <Specimen caption="Focus: the two-ring focus">
              <NewsCard {...(NEWS[0] as NewsCardProps)} className={`border-line-strong ${FORCED_RING}`} />
            </Specimen>
          </ForcedStates>
        </Block>
      </Section>

      {/* ---------- PricingTier ---------- */}
      <Section
        id="pricing-tier"
        group="Join"
        title="PricingTier"
        preview="PricingTier"
        summary="A membership tier on the Join page: name, posting cadence, price, feature list with checks, and one Button."
      >
        <Block label="As in the preview" note="TBD is the preview's placeholder. Prices are open items for Luke.">
          <PreviewFrame>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-6 bg-surface-warm px-6 pt-10 pb-6">
              {TIERS.map((tier) => (
                <PricingTier key={tier.name} {...tier} />
              ))}
            </div>
          </PreviewFrame>
        </Block>

        <Block label="No price yet" note="With price null the tier says Price coming soon and hides the period. Excluded features get a minus.">
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-6 bg-surface-warm px-6 pt-10 pb-6">
            <PricingTier
              name="Annual"
              cadence="Post news once a year"
              price={null}
              period="per year"
              features={TIER_FEATURES("1 news post a year", false)}
              action={{ href: "#pricing-tier", label: "Join at this level" }}
            />
          </div>
        </Block>
      </Section>

      {/* ---------- Layout ---------- */}
      <Section
        id="layout"
        group="Layout"
        title="Layout primitives"
        summary="Band, SectionHeader, Progress and Container, plus the Header. The Footer at the bottom of this page is the Footer component."
      >
        <Block label="Band tones" note="Bands alternate surface and warm; one ink band per page at most. Each band opens with a SectionHeader.">
          <div className="flex flex-col overflow-hidden border border-dashed border-line">
            <Band tone="surface" aria-labelledby="sg-band-surface">
              <SectionHeader
                id="sg-band-surface"
                as="h3"
                eyebrow="Band tone surface"
                title="Employers hiring here"
                action={
                  <Button href="#layout" variant="ghost" icon={ArrowRight}>
                    See the whole directory
                  </Button>
                }
                flush
              />
            </Band>
            <Band tone="warm" aria-labelledby="sg-band-warm">
              <SectionHeader
                id="sg-band-warm"
                as="h3"
                eyebrow="Band tone warm"
                title="How it works"
                intro="Take the quiz, see your career types, meet the employers hiring for them."
                flush
              />
            </Band>
            <Band tone="ink" aria-labelledby="sg-band-ink">
              <SectionHeader
                id="sg-band-ink"
                as="h3"
                eyebrow="Band tone ink"
                title="Hire local. Get listed."
                action={
                  <>
                    <Button href="#layout" variant="accent">
                      Join
                    </Button>
                    <Button href="#layout" variant="on-ink">
                      See membership
                    </Button>
                  </>
                }
                flush
              />
            </Band>
          </div>
        </Block>

        <Block label="SectionHeader" note="Eyebrow tones on light grounds: brand (default), muted, accent. One highlighted phrase per page.">
          <div className="flex flex-col gap-8">
            <SectionHeader
              as="h3"
              eyebrow="Ventura County Careers"
              title={
                <>
                  Find the job you want. <span className="vcc-highlight">Right here.</span>
                </>
              }
              intro="A free career quiz and a directory of the employers hiring in Ventura County. No account, no email."
              flush
            />
            <SectionHeader as="h3" eyebrow="Healthcare · 14 careers" eyebrowTone="muted" title="Eyebrow tone muted" flush />
            <SectionHeader as="h3" eyebrow="For employers" eyebrowTone="accent" title="Eyebrow tone accent" flush />
          </div>
        </Block>

        <Block label="Progress" note="A progressbar from 1 to total; the fill is current over total and moves over 250ms.">
          <div className="flex max-w-quiz flex-col gap-6">
            {[
              { current: 1, total: 10 },
              { current: 3, total: 10 },
              { current: 14, total: 40 },
              { current: 10, total: 10 },
            ].map(({ current, total }) => (
              <Specimen key={`${current}-${total}`} caption={`Question ${current} of ${total}`}>
                <Progress current={current} total={total} />
              </Specimen>
            ))}
          </div>
        </Block>

        <Block label="Container" note="content is the 1200px column with 24px gutters (16px under 768px); quiz is the 640px column.">
          <div className="flex flex-col gap-3 border border-dashed border-line py-4">
            <Container>
              <p className="type-label rounded-md bg-brand-tint p-4 text-ink">Container size content</p>
            </Container>
            <Container size="quiz">
              <p className="type-label rounded-md bg-accent-tint p-4 text-ink">Container size quiz</p>
            </Container>
          </div>
        </Block>

        <Block label="Radii and shadows">
          <div className="flex flex-wrap gap-6">
            {RADII.map((radius) => (
              <Specimen key={radius.name} caption={`${radius.name}: ${radius.use}`} className="w-40">
                <div className={`h-20 border-2 border-line-strong bg-brand-tint ${radius.cls}`} />
              </Specimen>
            ))}
          </div>
          <div className="flex flex-wrap gap-6 pt-2">
            {SHADOWS.map((shadow) => (
              <Specimen key={shadow.name} caption={`${shadow.name}: ${shadow.use}`} className="w-48">
                <div className={`h-20 rounded-lg border border-line bg-surface-raised ${shadow.cls}`} />
              </Specimen>
            ))}
          </div>
        </Block>

        <Block
          label="Header, signed in"
          note="Signed in adds the ghost Dashboard Button. Under 768px the nav moves into MobileDrawer behind Menu; open it from this page's header to try the focus trap. The open drawer cannot be pictured statically. This copy is inert, so the page keeps one Primary nav landmark."
        >
          <div inert className="overflow-hidden border border-dashed border-line">
            <Header signedIn />
          </div>
        </Block>
      </Section>

      {/* ---------- Type ---------- */}
      <Section
        id="type"
        group="Foundations"
        title="Type"
        summary="Every type utility from app/globals.css. Bricolage Grotesque for display, Figtree for body and UI. Components never set font sizes directly."
      >
        <div className="flex flex-col divide-y divide-line border-y border-line">
          {TYPE_STYLES.map((style) => (
            <div key={style.cls} className="flex flex-col gap-2 py-5">
              <p className={`${style.cls} text-ink`}>{style.sample}</p>
              <p className="type-caption text-ink-muted">
                <code>{style.cls}</code> · {style.spec}
              </p>
            </div>
          ))}
        </div>
      </Section>

      {/* ---------- Color ---------- */}
      <Section
        id="color"
        group="Foundations"
        title="Color"
        summary="Every color token as a swatch, drawn with its bg-token class. Light theme; the dark values are defined in app/globals.css for a later toggle."
      >
        <div className="flex flex-col gap-8">
          {COLOR_GROUPS.map((group) => (
            <Block key={group.name} label={group.name}>
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
                {group.tokens.map(({ token, cls }) => (
                  <li key={token} className="flex flex-col gap-2">
                    <div className={`h-16 rounded-md border border-line ${cls}`} aria-hidden="true" />
                    <div>
                      <p className="type-label text-ink">{token}</p>
                      <p className="type-caption text-ink-muted">
                        <code>{cls}</code>
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </Block>
          ))}
        </div>
      </Section>
    </div>
  );
}
