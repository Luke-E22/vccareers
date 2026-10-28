/**
 * Domain types that pages and lib/quiz use. lib/data returns these shapes whether it reads
 * Supabase or the seed files in data/ (SPEC 5: pages never query Supabase directly).
 *
 * Entity types (Industry, Institution, CareerType, EmployerPublic, NewsPost) keep the database
 * column names, with foreign keys replaced by slugs (`industry: "healthcare"`). View types built
 * for components (EmployerCardData, FeaturedPlacement, Paged) use camelCase like the component
 * props they feed.
 */
import type {
  EducationLevel,
  EmployerStatus,
  FeaturedStatus,
  InstitutionType,
  NewsType,
  Region,
  Schedule,
  Sector,
  Setting,
  SizeBand,
} from "./database.types";

export type {
  EducationLevel,
  EmployerStatus,
  FeaturedStatus,
  InstitutionType,
  NewsType,
  Region,
  Schedule,
  Sector,
  Setting,
  SizeBand,
};

export type RiasecKey = "r" | "i" | "a" | "s" | "e" | "c";

/** O*NET Interest profile, OI scale (1 to 7). */
export type Riasec = Record<RiasecKey, number>;

export interface Industry {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  /** lucide-react icon name. */
  icon: string | null;
  sort_order: number;
}

export interface Institution {
  id: string;
  slug: string;
  name: string;
  type: InstitutionType;
  city: string | null;
  url: string | null;
  /** Where the name and type were verified. */
  source_url: string | null;
}

export interface PathwayStep {
  position: number;
  title: string;
  body: string | null;
  duration_text: string | null;
  cost_text: string | null;
  url: string | null;
  source_url: string | null;
  institution: Institution | null;
}

/**
 * A published career type. Satisfies lib/quiz's ScorableCareerType and ExplainableCareerType.
 * Every number is null or comes with its *_source and *_as_of (CLAUDE.md).
 */
export interface CareerType {
  id: string;
  slug: string;
  title: string;
  /** Industry slug. */
  industry: string;
  summary: string;
  description: string | null;
  day_in_life: string[];
  skills: string[];
  onet_codes: string[];
  riasec: Riasec | null;
  riasec_source: string | null;
  education_level: EducationLevel;
  training_years_min: number | null;
  training_years_max: number | null;
  paid_training: boolean;
  setting: Setting;
  schedule: Schedule;
  median_pay_annual: number | null;
  entry_pay_annual: number | null;
  pay_source: string | null;
  pay_as_of: string | null;
  openings_annual: number | null;
  openings_source: string | null;
  openings_as_of: string | null;
  in_demand: boolean;
  in_demand_basis: string | null;
  related_slugs: string[];
  published: boolean;
}

/** A career type with its pathway steps in order, each with its institution. */
export interface CareerTypeDetail extends CareerType {
  pathway_steps: PathwayStep[];
}

/** The public columns of an employer (employers_public), with the industry as a slug. */
export interface EmployerPublic {
  id: string;
  slug: string;
  name: string;
  website: string | null;
  careers_url: string | null;
  /** Industry slug. */
  industry: string | null;
  sector: Sector | null;
  size: SizeBand | null;
  hq_city: string | null;
  cities: string[];
  region: Region[];
  summary: string | null;
  /** Markdown. Members only: null unless status is member (SPEC 7). */
  description: string | null;
  logo_url: string | null;
  status: EmployerStatus;
  claimed_at: string | null;
  source: string | null;
  source_url: string | null;
}

/** A career type an employer hires for (employer_career_types). */
export interface HiringFor {
  slug: string;
  title: string;
  note: string | null;
}

/** An employer profile page: the public fields, the industry name, and what they hire for. */
export interface EmployerProfile extends EmployerPublic {
  industry_name: string | null;
  hiringFor: HiringFor[];
}

/** What an EmployerCard needs (components/ui/EmployerCard). */
export interface EmployerCardData {
  slug: string;
  href: string;
  name: string;
  /** The city to show: the HQ when it is one of the county sites, else the first site. */
  city: string | null;
  cities: string[];
  region: Region[];
  /** Industry name. */
  industry: string | null;
  industrySlug: string | null;
  summary: string | null;
  logoUrl: string | null;
  /** Card variant. A lapsed employer shows as basic (SPEC 10.2 step 5). */
  status: "member" | "basic";
  /** Career type titles the employer hires for. */
  hiringFor: string[];
}

/** An employer in quiz results (SPEC 9.1). */
export interface EmployerMatch extends EmployerCardData {
  /** The taker's career type slugs this employer hires for. */
  matchedCareerTypes: string[];
  /** Has a site in the taker's region (always false when no region was picked). */
  inRegion: boolean;
}

export interface EmployerSearchParams {
  q?: string;
  /** Industry slug. */
  industry?: string;
  city?: string;
  size?: SizeBand;
  region?: Region;
  /** Career type slug. */
  careerType?: string;
  membersOnly?: boolean;
  hiringNow?: boolean;
  /** 1-based. */
  page?: number;
  perPage?: number;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  perPage: number;
}

/** An active featured placement (SPEC 9.2), ready for lib/quiz/featured's FeaturedCandidate. */
export interface FeaturedPlacement {
  employerSlug: string;
  employerName: string;
  weight: number;
  notes: string | null;
  /** Career types the employer hires for: the fit gate input. */
  careerTypeSlugs: string[];
}

export interface NewsPostEmployer {
  slug: string;
  name: string;
  logo_url: string | null;
  /** Industry slug. */
  industry: string | null;
}

export interface NewsPost {
  id: string;
  slug: string;
  type: NewsType;
  title: string;
  excerpt: string | null;
  body: string;
  link_url: string | null;
  link_label: string | null;
  event_starts_at: string | null;
  event_location: string | null;
  published_at: string;
  employer: NewsPostEmployer;
}

export interface NewsQuery {
  type?: NewsType;
  /** Industry slug. */
  industry?: string;
  /** Employer slug. */
  employer?: string;
  page?: number;
  perPage?: number;
}

export interface SiteCounts {
  /** Published, non-hidden employers. */
  employersListed: number;
  /** Published career types. */
  careerTypes: number;
}
